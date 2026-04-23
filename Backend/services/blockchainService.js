/**
 * ============================================
 * SecurePay Ledger - Blockchain Service
 * ============================================
 * 
 * Connects to the TransactionAudit smart contract via ethers.js
 * and provides two operations matching the contract interface:
 * 
 *   logTransactionOnChain()  → calls storeTransactionHash(hash)
 *   getAllOnChainRecords()    → calls getAllTransactions()
 * 
 * Falls back to simulated mode when no blockchain node is running.
 */

const { ethers } = require('ethers');
const BlockchainAudit = require('../models/BlockchainAudit');

// ── Contract ABI (matches TransactionAudit.sol) ─────────
const CONTRACT_ABI = [
  'function storeTransactionHash(string memory hash) public',
  'function getAllTransactions() public view returns (tuple(string hash, uint256 timestamp)[])',
  'function getTransactionCount() public view returns (uint256)',
  'event TransactionStored(string hash, uint256 timestamp, uint256 index)',
];

// ── Provider & Contract State ───────────────────────────
let provider = null;
let contract = null;
let wallet = null;

/**
 * Initialize blockchain connection (lazy — called on first use)
 */
const initBlockchain = () => {
  try {
    provider = new ethers.JsonRpcProvider(
      process.env.ETHEREUM_RPC_URL || 'http://127.0.0.1:8545'
    );

    if (process.env.DEPLOYER_PRIVATE_KEY) {
      wallet = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY, provider);
    }

    if (process.env.CONTRACT_ADDRESS && wallet) {
      contract = new ethers.Contract(process.env.CONTRACT_ADDRESS, CONTRACT_ABI, wallet);
    }

    return true;
  } catch (error) {
    console.warn('⚠️  Blockchain init failed:', error.message);
    console.warn('   Blockchain features will be simulated.');
    return false;
  }
};

/**
 * Check if blockchain is connected
 */
const isBlockchainAvailable = () => {
  if (!contract) initBlockchain();
  return contract !== null;
};

// ─────────────────────────────────────────────────────────
// STORE HASH ON-CHAIN
// ─────────────────────────────────────────────────────────

/**
 * Log a transaction hash on the Ethereum blockchain
 * Calls storeTransactionHash(hash) on the smart contract
 * 
 * @param {string} transactionId    - MongoDB transaction ID
 * @param {string} transactionHash  - SHA-256 hash string
 * @returns {Object} BlockchainAudit record
 */
const logTransactionOnChain = async (transactionId, transactionHash) => {
  try {
    if (isBlockchainAvailable()) {
      // Call storeTransactionHash(hash) on the smart contract
      const tx = await contract.storeTransactionHash(transactionHash);

      // Wait for the transaction to be mined
      const receipt = await tx.wait();

      // Save audit record in MongoDB with blockchain receipt data
      const auditRecord = await BlockchainAudit.create({
        transactionId,
        transactionHash: `0x${transactionHash}`,
        blockchainTxId: receipt.hash,
        verificationStatus: 'verified',
        blockNumber: Number(receipt.blockNumber),
        gasUsed: Number(receipt.gasUsed),
        network: 'ganache',
      });

      console.log(`✅ Hash stored on-chain (Block #${receipt.blockNumber})`);
      return auditRecord;

    } else {
      // ── Simulated mode (no blockchain node running) ────
      console.warn('⚠️  Blockchain not available. Simulating.');

      const auditRecord = await BlockchainAudit.create({
        transactionId,
        transactionHash: `0x${transactionHash}`,
        blockchainTxId: `SIM-${Date.now().toString(16)}`,
        verificationStatus: 'pending',
        blockNumber: Math.floor(Math.random() * 1000000) + 18000000,
        gasUsed: 21000,
        network: 'simulated',
      });

      return auditRecord;
    }
  } catch (error) {
    console.error('❌ Blockchain logging error:', error.message);

    // Still create audit record even if on-chain call fails
    const auditRecord = await BlockchainAudit.create({
      transactionId,
      transactionHash: `0x${transactionHash}`,
      blockchainTxId: null,
      verificationStatus: 'pending',
      blockNumber: 0,
      gasUsed: 0,
      network: 'failed',
    });

    return auditRecord;
  }
};

// ─────────────────────────────────────────────────────────
// GET ALL ON-CHAIN RECORDS
// ─────────────────────────────────────────────────────────

/**
 * Retrieve all transaction records stored on the blockchain
 * Calls getAllTransactions() on the smart contract
 * 
 * @returns {Array} Array of { hash, timestamp } objects
 */
const getAllOnChainRecords = async () => {
  try {
    if (isBlockchainAvailable()) {
      // Call getAllTransactions() — view function, no gas cost
      const records = await contract.getAllTransactions();

      // Format the response
      return records.map((record) => ({
        hash: record.hash,
        timestamp: new Date(Number(record.timestamp) * 1000).toISOString(),
      }));
    } else {
      // Fallback: return records from MongoDB
      const audits = await BlockchainAudit.find()
        .sort({ createdAt: -1 })
        .select('transactionHash createdAt');

      return audits.map((a) => ({
        hash: a.transactionHash,
        timestamp: a.createdAt.toISOString(),
      }));
    }
  } catch (error) {
    console.error('❌ Error fetching on-chain records:', error.message);
    return [];
  }
};

// ─────────────────────────────────────────────────────────
// VERIFY (compare off-chain hash to on-chain records)
// ─────────────────────────────────────────────────────────

/**
 * Verify a transaction hash exists on chain
 * Fetches all on-chain records and checks if the hash is present
 * 
 * @param {string} transactionId - MongoDB transaction ID
 * @param {string} expectedHash  - SHA-256 hash to look for
 * @returns {Object} { verified, status }
 */
const verifyOnChain = async (transactionId, expectedHash) => {
  try {
    if (isBlockchainAvailable()) {
      const allRecords = await contract.getAllTransactions();

      // Check if the expected hash exists in on-chain records
      const found = allRecords.some((record) => record.hash === expectedHash);

      await BlockchainAudit.findOneAndUpdate(
        { transactionId },
        { verificationStatus: found ? 'verified' : 'tampered' }
      );

      return {
        verified: found,
        status: found ? 'verified' : 'tampered',
      };
    } else {
      // Simulated verification
      await BlockchainAudit.findOneAndUpdate(
        { transactionId },
        { verificationStatus: 'verified' }
      );

      return { verified: true, status: 'verified', simulated: true };
    }
  } catch (error) {
    console.error('❌ Verification error:', error.message);
    return { verified: false, status: 'tampered', error: error.message };
  }
};

module.exports = {
  initBlockchain,
  isBlockchainAvailable,
  logTransactionOnChain,
  getAllOnChainRecords,
  verifyOnChain,
};
