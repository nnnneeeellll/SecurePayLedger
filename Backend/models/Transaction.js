/**
 * ============================================
 * SecurePay Ledger - Transaction Schema
 * ============================================
 * 
 * Fields: sender, receiver, amount, status, hash, signature, blockchainTxId, timestamp
 * 
 * Security:
 * - `hash` stores the SHA-256 digest of the transaction payload
 *   for tamper detection and blockchain audit logging
 * - `signature` stores the RSA-SHA256 digital signature proving
 *   the sender authorized this transaction (non-repudiation)
 * - `blockchainTxId` links to the immutable on-chain audit record
 */

const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    // ── Participants ─────────────────────────────────────

    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender is required'],
    },

    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Receiver is required'],
    },

    // ── Transaction Details ──────────────────────────────

    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0.01, 'Amount must be at least 0.01'],
    },

    status: {
      type: String,
      enum: {
        values: ['pending', 'success', 'failed'],
        message: 'Status must be pending, success, or failed',
      },
      default: 'pending',
    },

    // ── Transaction Meta ──────────────────────────────────

    type: {
      type: String,
      enum: {
        values: ['transfer', 'deposit'],
        message: 'Type must be transfer or deposit',
      },
      default: 'transfer',
    },

    source: {
      type: String,
      default: 'user', // 'user' for transfers, 'bank' for deposits
    },

    // ── Cryptographic Fields ─────────────────────────────

    // SHA-256 hash of the transaction payload
    // Used for integrity verification and stored on the blockchain
    hash: {
      type: String,
      default: null,
    },

    // RSA-SHA256 digital signature of the transaction
    // Proves the sender authorized this transaction
    // and the data hasn't been tampered with since signing
    signature: {
      type: String,
      default: null,
    },

    // Ethereum transaction ID linking to the on-chain audit log
    blockchainTxId: {
      type: String,
      default: null,
    },

    // ── Admin Decision Fields ────────────────────────────

    // Whether this transaction was flagged as high-risk by the fraud engine
    isFlagged: {
      type: Boolean,
      default: false,
    },

    // The final decision made by an administrator
    adminAction: {
      type: String,
      enum: {
        values: ['approved', 'rejected'],
        message: 'Admin action must be approved or rejected',
      },
      default: null,
    },

    // When the administrator resolved the flagged transaction
    processedAt: {
      type: Date,
      default: null,
    },

    // ── Timestamp ────────────────────────────────────────

    // Explicit timestamp field (also auto-managed by timestamps option)
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true, // Adds createdAt and updatedAt automatically
  }
);

// ── Indexes ──────────────────────────────────────────────

transactionSchema.index({ sender: 1, timestamp: -1 });
transactionSchema.index({ receiver: 1, timestamp: -1 });
transactionSchema.index({ status: 1 });
transactionSchema.index({ timestamp: -1 });

// ── Instance Methods ─────────────────────────────────────

/**
 * Format transaction for API response
 */
transactionSchema.methods.toClientJSON = function () {
  return {
    id: this._id,
    sender: this.sender,
    receiver: this.receiver,
    amount: this.amount,
    status: this.status,
    type: this.type,
    source: this.source,
    isFlagged: this.isFlagged,
    adminAction: this.adminAction,
    processedAt: this.processedAt,
    hash: this.hash,
    signature: this.signature,
    blockchainTxId: this.blockchainTxId,
    timestamp: this.timestamp,
  };
};

module.exports = mongoose.model('Transaction', transactionSchema);
