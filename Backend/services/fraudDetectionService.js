/**
 * ============================================
 * SecurePay Ledger - Fraud Detection Service
 * ============================================
 * 
 * Rule-based fraud detection engine that analyzes
 * transactions in real-time against three risk rules.
 * 
 * ┌─────────────────────────────────────────────────────────┐
 * │  RULE 1: High Amount                                    │
 * │    amount > 50,000 → HIGH RISK                          │
 * │                                                         │
 * │  RULE 2: Velocity Check                                 │
 * │    > 5 transactions in 1 minute → MEDIUM RISK           │
 * │                                                         │
 * │  RULE 3: Repeated Receiver                              │
 * │    Same receiver sent money > 3 times → MEDIUM RISK     │
 * └─────────────────────────────────────────────────────────┘
 * 
 * Returns: { isFraudulent, riskLevel, reason }
 * Flagged transactions are stored in the FraudAlert collection
 * by the calling controller.
 */

const Transaction = require('../models/Transaction');

// ── Thresholds ───────────────────────────────────────────
const THRESHOLDS = {
  HIGH_AMOUNT: 50000,                // Rule 1: amount > ₹50,000
  MAX_TXN_PER_MINUTE: 5,            // Rule 2: > 5 transactions
  VELOCITY_WINDOW_MS: 60 * 1000,    // Rule 2: within 1 minute
  REPEATED_RECEIVER_LIMIT: 3,       // Rule 3: same receiver > 3 times
};

/**
 * Main fraud detection function.
 * Runs all three rules against the transaction and returns
 * a composite risk assessment.
 * 
 * @param {Object} transactionData - { sender, receiver, amount, timestamp }
 * @param {Object} senderUser      - The sender's User document (from req.user)
 * @returns {Object} { isFraudulent: bool, riskLevel: string, reason: string }
 */
const detectFraud = async (transactionData, senderUser) => {
  const reasons = [];
  let highestRisk = 'low'; // Track the worst risk level triggered

  // ─────────────────────────────────────────────────────────
  // RULE 1: High Amount
  // If amount exceeds ₹50,000 → HIGH risk
  // ─────────────────────────────────────────────────────────
  if (transactionData.amount > THRESHOLDS.HIGH_AMOUNT) {
    highestRisk = 'high';
    reasons.push(
      `Amount ₹${transactionData.amount.toLocaleString()} exceeds the limit of ₹${THRESHOLDS.HIGH_AMOUNT.toLocaleString()}`
    );
  }

  // ─────────────────────────────────────────────────────────
  // RULE 2: Velocity Check
  // More than 5 transactions in 1 minute → MEDIUM risk
  // ─────────────────────────────────────────────────────────
  const oneMinuteAgo = new Date(Date.now() - THRESHOLDS.VELOCITY_WINDOW_MS);

  const recentTxnCount = await Transaction.countDocuments({
    sender: senderUser._id,
    timestamp: { $gte: oneMinuteAgo },
  });

  if (recentTxnCount > THRESHOLDS.MAX_TXN_PER_MINUTE) {
    // Escalate to at least medium risk
    if (highestRisk === 'low') highestRisk = 'medium';
    reasons.push(
      `${recentTxnCount} transactions in the last 1 minute (limit: ${THRESHOLDS.MAX_TXN_PER_MINUTE})`
    );
  }

  // ─────────────────────────────────────────────────────────
  // RULE 3: Repeated Receiver
  // Same receiver transferred to more than 3 times → MEDIUM risk
  // ─────────────────────────────────────────────────────────
  const repeatedReceiverCount = await Transaction.countDocuments({
    sender: senderUser._id,
    receiver: transactionData.receiver,
  });

  if (repeatedReceiverCount > THRESHOLDS.REPEATED_RECEIVER_LIMIT) {
    // Escalate to at least medium risk
    if (highestRisk === 'low') highestRisk = 'medium';
    reasons.push(
      `Same receiver has been paid ${repeatedReceiverCount} times (limit: ${THRESHOLDS.REPEATED_RECEIVER_LIMIT})`
    );
  }

  // ─────────────────────────────────────────────────────────
  // RESULT
  // ─────────────────────────────────────────────────────────

  // No rules triggered → clean transaction
  if (reasons.length === 0) {
    return {
      isFraudulent: false,
      riskLevel: 'low',
      reason: 'No fraud indicators detected',
    };
  }

  // At least one rule triggered → flagged
  return {
    isFraudulent: true,
    riskLevel: highestRisk,
    reason: reasons.join('; '),
  };
};

module.exports = { detectFraud, THRESHOLDS };
