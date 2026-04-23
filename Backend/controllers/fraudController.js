/**
 * ============================================
 * SecurePay Ledger - Fraud Controller
 * ============================================
 * Manages fraud alerts: listing, filtering,
 * status updates, and aggregated statistics.
 * Admin-only access for most operations.
 */

const FraudAlert = require('../models/FraudAlert');
const { asyncHandler, ApiError, sendResponse, getPagination } = require('../utils/helpers');

/**
 * GET /api/v1/fraud-alerts
 * List all fraud alerts with filtering
 * (Admin only)
 */
const getFraudAlerts = asyncHandler(async (req, res) => {
  const { riskLevel, status } = req.query;

  // Build filter
  const filter = {};
  if (riskLevel && riskLevel !== 'all') filter.riskLevel = riskLevel;
  if (status && status !== 'all') filter.status = status;

  // Pagination
  const totalCount = await FraudAlert.countDocuments(filter);
  const { skip, limit, pagination } = getPagination(req.query, totalCount);

  // Fetch alerts sorted by newest first, populate transaction details
  const alerts = await FraudAlert.find(filter)
    .populate({
      path: 'transactionId',
      populate: [
        { path: 'sender', select: 'name email' },
        { path: 'receiver', select: 'name email' },
      ],
    })
    .sort({ timestamp: -1 })
    .skip(skip)
    .limit(limit);

  sendResponse(res, 200, 'Fraud alerts retrieved', {
    fraudAlerts: alerts.map((a) => a.toClientJSON()),
    pagination,
  });
});

/**
 * GET /api/v1/fraud-alerts/stats
 * Get aggregated fraud alert statistics
 * (Admin only)
 */
const getFraudStats = asyncHandler(async (req, res) => {
  // Count by risk level
  const [highCount, mediumCount, lowCount] = await Promise.all([
    FraudAlert.countDocuments({ riskLevel: 'high' }),
    FraudAlert.countDocuments({ riskLevel: 'medium' }),
    FraudAlert.countDocuments({ riskLevel: 'low' }),
  ]);

  // Count by status
  const [flaggedCount, investigatingCount, resolvedCount, falsePositiveCount] = await Promise.all([
    FraudAlert.countDocuments({ status: 'flagged' }),
    FraudAlert.countDocuments({ status: 'investigating' }),
    FraudAlert.countDocuments({ status: 'resolved' }),
    FraudAlert.countDocuments({ status: 'false_positive' }),
  ]);

  sendResponse(res, 200, 'Fraud statistics retrieved', {
    byRiskLevel: { high: highCount, medium: mediumCount, low: lowCount },
    byStatus: {
      flagged: flaggedCount,
      investigating: investigatingCount,
      resolved: resolvedCount,
      false_positive: falsePositiveCount,
    },
    riskDistribution: [
      { name: 'High Risk', value: highCount, color: '#ef4444' },
      { name: 'Medium Risk', value: mediumCount, color: '#f97316' },
      { name: 'Low Risk', value: lowCount, color: '#22c55e' },
    ],
  });
});

/**
 * PUT /api/v1/fraud-alerts/:id
 * Update fraud alert status (e.g., investigating, resolved, false_positive)
 * (Admin only)
 */
const updateFraudAlert = asyncHandler(async (req, res) => {
  const { status } = req.body;

  const alert = await FraudAlert.findById(req.params.id);
  if (!alert) {
    throw new ApiError('Fraud alert not found', 404);
  }

  alert.status = status;
  await alert.save();

  sendResponse(res, 200, `Fraud alert status updated to ${status}`, {
    fraudAlert: alert.toClientJSON(),
  });
});

module.exports = {
  getFraudAlerts,
  getFraudStats,
  updateFraudAlert,
};
