/**
 * ============================================
 * SecurePay Ledger - Blockchain Audit Model
 * ============================================
 * Mongoose schema for blockchain audit logs.
 * Records every transaction hash stored on the
 * Ethereum blockchain for immutable verification.
 */

const mongoose = require('mongoose');

const blockchainAuditSchema = new mongoose.Schema({
  // Reference to the original transaction
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Transaction',
    required: [true, 'Transaction ID is required'],
  },
  // SHA-256 hash of the transaction data
  // This is what gets stored on the blockchain
  transactionHash: {
    type: String,
    required: [true, 'Transaction hash is required'],
  },
  // Ethereum blockchain transaction ID (tx receipt hash)
  blockchainTxId: {
    type: String,
    default: null,
  },
  // Verification status after comparing on-chain vs off-chain hash
  // verified: hashes match, tampered: mismatch detected, pending: not yet checked
  verificationStatus: {
    type: String,
    enum: ['verified', 'tampered', 'pending'],
    default: 'pending',
  },
  // Ethereum block number where this was included
  blockNumber: {
    type: Number,
    default: 0,
  },
  // Gas used for the blockchain transaction
  gasUsed: {
    type: Number,
    default: 0,
  },
  // Network the transaction was logged on
  network: {
    type: String,
    default: 'localhost',
  },
}, {
  timestamps: true,
});

// ==========================================
// INDEXES
// ==========================================
blockchainAuditSchema.index({ transactionId: 1 });
blockchainAuditSchema.index({ verificationStatus: 1 });
blockchainAuditSchema.index({ createdAt: -1 });

/**
 * Return audit record formatted for frontend
 */
blockchainAuditSchema.methods.toClientJSON = function () {
  return {
    id: this._id,
    transactionId: this.transactionId,
    transactionHash: this.transactionHash,
    blockchainTxId: this.blockchainTxId,
    timestamp: this.createdAt,
    verificationStatus: this.verificationStatus,
    blockNumber: this.blockNumber,
    gasUsed: this.gasUsed,
  };
};

module.exports = mongoose.model('BlockchainAudit', blockchainAuditSchema);
