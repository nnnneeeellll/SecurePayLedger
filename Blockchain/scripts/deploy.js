/**
 * ============================================
 * SecurePay Ledger - Contract Deployment Script
 * ============================================
 * Deploys the TransactionAudit smart contract to Ganache.
 * 
 * Prerequisites:
 *   1. Open Ganache (GUI or CLI) — it runs on http://127.0.0.1:7545
 *   2. Copy Account #0 private key from Ganache
 * 
 * Usage:
 *   cd Blockchain
 *   npm install
 *   npx hardhat compile
 *   npx hardhat run scripts/deploy.js --network ganache
 * 
 * After deployment:
 *   Copy the contract address → paste into Backend/.env → CONTRACT_ADDRESS
 */

const { ethers } = require('hardhat');

async function main() {
  console.log('🚀 Deploying TransactionAudit to Ganache...\n');

  // Get the deployer account (Ganache Account #0)
  const [deployer] = await ethers.getSigners();
  console.log(`   Deployer: ${deployer.address}`);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`   Balance:  ${ethers.formatEther(balance)} ETH\n`);

  // Deploy the contract
  const TransactionAudit = await ethers.getContractFactory('TransactionAudit');
  const contract = await TransactionAudit.deploy();
  await contract.waitForDeployment();

  const contractAddress = await contract.getAddress();

  console.log('✅ TransactionAudit deployed successfully!\n');
  console.log(`   Contract Address: ${contractAddress}`);
  console.log(`   Network: Ganache (localhost:7545)\n`);
  console.log('┌──────────────────────────────────────────────────┐');
  console.log('│  NEXT STEPS:                                     │');
  console.log('│                                                   │');
  console.log(`│  1. Open Backend/.env                             │`);
  console.log(`│  2. Set CONTRACT_ADDRESS=${contractAddress}       │`);
  console.log('│  3. Restart the backend: npm run dev              │');
  console.log('└──────────────────────────────────────────────────┘\n');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Deployment failed:', error);
    process.exit(1);
  });
