/**
 * ============================================
 * SecurePay Ledger - Fraud Alert Schema
 * ============================================
 * 
 * Fields: transactionId, riskLevel, reason, timestamp, status
 * 
 * The fraud detection engine creates an alert when a transaction
 * triggers one or more risk rules. Each alert is linked to the
 * flagged transaction and tracks its investigation lifecycle:
 * 
 *   flagged → investigating → resolved / false_positive
 */

const mongoose = require('mongoose');

const fraudAlertSchema = new mongoose.Schema(
  {
    // ── Reference ────────────────────────────────────────

    // Link to the flagged transaction
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: [true, 'Transaction ID is required'],
    },

    // ── Risk Assessment ──────────────────────────────────

    // Severity level assigned by the fraud detection engine
    // high: immediate block, medium: review needed, low: informational
    riskLevel: {
      type: String,
      enum: {
        values: ['high', 'medium', 'low'],
        message: 'Risk level must be high, medium, or low',
      },
      required: [true, 'Risk level is required'],
    },

    // Human-readable explanation of why this was flagged
    // e.g., "Amount $12,000 exceeds threshold of $5,000"
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true,
    },

    // ── Lifecycle ────────────────────────────────────────

    // Investigation status
    status: {
      type: String,
      enum: {
        values: ['flagged', 'investigating', 'resolved', 'false_positive'],
        message: 'Status must be flagged, investigating, resolved, or false_positive',
      },
      default: 'flagged',
    },

    // When the alert was raised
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

fraudAlertSchema.index({ transactionId: 1 });
fraudAlertSchema.index({ riskLevel: 1 });
fraudAlertSchema.index({ status: 1 });
fraudAlertSchema.index({ timestamp: -1 });

// ── Instance Methods ─────────────────────────────────────

/**
 * Format fraud alert for API response
 */
fraudAlertSchema.methods.toClientJSON = function () {
  return {
    id: this._id,
    transactionId: this.transactionId,
    riskLevel: this.riskLevel,
    reason: this.reason,
    timestamp: this.timestamp,
    status: this.status,
  };
};

module.exports = mongoose.model('FraudAlert', fraudAlertSchema);
