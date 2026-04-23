/**
 * ============================================
 * SecurePay Ledger - Blockchain Controller
 * ============================================
 * Handles blockchain audit trail queries and
 * on-chain transaction verification.
 */

const BlockchainAudit = require('../models/BlockchainAudit');
const Transaction = require('../models/Transaction');
const { asyncHandler, ApiError, sendResponse, getPagination } = require('../utils/helpers');
const { verifyOnChain } = require('../services/blockchainService');
const { hashTransaction } = require('../services/cryptoService');

/**
 * GET /api/v1/blockchain/audits
 * List blockchain audit records with search
 */
const getAuditLogs = asyncHandler(async (req, res) => {
  const { search } = req.query;

  // Build filter
  const filter = {};
  if (search) {
    filter.$or = [
      { transactionHash: { $regex: search, $options: 'i' } },
      { blockchainTxId: { $regex: search, $options: 'i' } },
    ];
  }

  const totalCount = await BlockchainAudit.countDocuments(filter);
  const { skip, limit, pagination } = getPagination(req.query, totalCount);

  const audits = await BlockchainAudit.find(filter)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate({
      path: 'transactionId',
      populate: [
        { path: 'sender', select: 'name email' },
        { path: 'receiver', select: 'name email' },
      ],
    });

  sendResponse(res, 200, 'Blockchain audit logs retrieved', {
    audits: audits.map((a) => a.toClientJSON()),
    pagination,
  });
});

/**
 * GET /api/v1/blockchain/audits/:id
 * Get single audit record
 */
const getAuditLog = asyncHandler(async (req, res) => {
  const audit = await BlockchainAudit.findById(req.params.id)
    .populate({
      path: 'transactionId',
      populate: [
        { path: 'sender', select: 'name email' },
        { path: 'receiver', select: 'name email' },
      ],
    });

  if (!audit) {
    throw new ApiError('Audit record not found', 404);
  }

  sendResponse(res, 200, 'Audit record retrieved', {
    audit: audit.toClientJSON(),
  });
});

/**
 * POST /api/v1/blockchain/verify/:transactionId
 * Verify a transaction's integrity against the blockchain
 * Recalculates the hash from current data and compares with on-chain record
 */
const verifyTransaction = asyncHandler(async (req, res) => {
  const transaction = await Transaction.findById(req.params.transactionId);

  if (!transaction) {
    throw new ApiError('Transaction not found', 404);
  }

  // Recreate the hash from current transaction data
  const transactionPayload = {
    sender: transaction.sender.toString(),
    receiver: transaction.receiver.toString(),
    amount: transaction.amount,
    timestamp: transaction.timestamp.toISOString(),
  };

  const currentHash = hashTransaction(transactionPayload);

  // Verify against blockchain
  const result = await verifyOnChain(transaction._id, currentHash);

  sendResponse(res, 200, `Transaction verification: ${result.status}`, {
    transactionId: transaction._id,
    verified: result.verified,
    verificationStatus: result.status,
    currentHash: `0x${currentHash}`,
    storedHash: transaction.hash,
  });
});

/**
 * GET /api/v1/blockchain/stats
 * Get blockchain verification statistics
 */
const getBlockchainStats = asyncHandler(async (req, res) => {
  const [verifiedCount, tamperedCount, pendingCount, totalCount] = await Promise.all([
    BlockchainAudit.countDocuments({ verificationStatus: 'verified' }),
    BlockchainAudit.countDocuments({ verificationStatus: 'tampered' }),
    BlockchainAudit.countDocuments({ verificationStatus: 'pending' }),
    BlockchainAudit.countDocuments(),
  ]);

  sendResponse(res, 200, 'Blockchain statistics retrieved', {
    verified: verifiedCount,
    tampered: tamperedCount,
    pending: pendingCount,
    total: totalCount,
  });
});

module.exports = {
  getAuditLogs,
  getAuditLog,
  verifyTransaction,
  getBlockchainStats,
};
