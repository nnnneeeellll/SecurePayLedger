/**
 * ============================================
 * SecurePay Ledger - Admin Controller
 * ============================================
 * Provides KPI data, chart data, and user management
 * for the admin dashboard.
 */

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const FraudAlert = require('../models/FraudAlert');
const { asyncHandler, sendResponse, getPagination } = require('../utils/helpers');

/**
 * GET /api/v1/admin/kpi
 * Get key performance indicators for the admin dashboard
 */
const getKPI = asyncHandler(async (req, res) => {
  const [totalTransactions, totalFraudAlerts, totalUsers] = await Promise.all([
    Transaction.countDocuments(),
    FraudAlert.countDocuments(),
    User.countDocuments(),
  ]);

  // Calculate total transaction amount
  const amountResult = await Transaction.aggregate([
    { $match: { status: 'success' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const totalAmount = amountResult.length > 0 ? amountResult[0].total : 0;

  // Calculate growth percentages (compare last 30 days vs previous 30 days)
  const now = new Date();
  const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now - 60 * 24 * 60 * 60 * 1000);

  const [currentPeriodTx, previousPeriodTx] = await Promise.all([
    Transaction.countDocuments({ timestamp: { $gte: thirtyDaysAgo } }),
    Transaction.countDocuments({ timestamp: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }),
  ]);

  const transactionsGrowth = previousPeriodTx > 0
    ? (((currentPeriodTx - previousPeriodTx) / previousPeriodTx) * 100).toFixed(1)
    : 0;

  sendResponse(res, 200, 'KPI data retrieved', {
    totalTransactions,
    totalFraudAlerts,
    totalAmount,
    totalUsers,
    transactionsGrowth: parseFloat(transactionsGrowth),
  });
});

/**
 * GET /api/v1/admin/charts/transactions
 * Get monthly transaction trends for charts
 */
const getTransactionCharts = asyncHandler(async (req, res) => {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const monthlyData = await Transaction.aggregate([
    { $match: { timestamp: { $gte: sixMonthsAgo } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$timestamp' } },
        transactions: { $sum: 1 },
        amount: { $sum: '$amount' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const formatted = monthlyData.map((d) => {
    const [, month] = d._id.split('-');
    return {
      month: months[parseInt(month) - 1],
      transactions: d.transactions,
      amount: d.amount,
    };
  });

  sendResponse(res, 200, 'Transaction chart data retrieved', {
    transactionsByMonth: formatted,
  });
});

/**
 * GET /api/v1/admin/charts/fraud
 * Get fraud distribution by risk level
 */
const getFraudCharts = asyncHandler(async (req, res) => {
  const fraudByRisk = await FraudAlert.aggregate([
    { $group: { _id: '$riskLevel', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);

  const riskColors = {
    high: '#ef4444',
    medium: '#f97316',
    low: '#22c55e',
  };

  sendResponse(res, 200, 'Fraud chart data retrieved', {
    fraudByRiskLevel: fraudByRisk.map((f) => ({
      riskLevel: f._id,
      count: f.count,
      color: riskColors[f._id] || '#6b7280',
    })),
  });
});

/**
 * GET /api/v1/admin/charts/risk
 * Get risk distribution data
 */
const getRiskCharts = asyncHandler(async (req, res) => {
  const [high, medium, low] = await Promise.all([
    FraudAlert.countDocuments({ riskLevel: 'high' }),
    FraudAlert.countDocuments({ riskLevel: 'medium' }),
    FraudAlert.countDocuments({ riskLevel: 'low' }),
  ]);

  sendResponse(res, 200, 'Risk distribution retrieved', {
    riskDistribution: [
      { name: 'High Risk', value: high, color: '#ef4444' },
      { name: 'Medium Risk', value: medium, color: '#f97316' },
      { name: 'Low Risk', value: low, color: '#22c55e' },
    ],
  });
});

/**
 * GET /api/v1/admin/users
 * List all users (admin only)
 */
const getUsers = asyncHandler(async (req, res) => {
  const { role } = req.query;

  const filter = {};
  if (role && role !== 'all') filter.role = role;

  const totalCount = await User.countDocuments(filter);
  const { skip, limit, pagination } = getPagination(req.query, totalCount);

  const users = await User.find(filter)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  sendResponse(res, 200, 'Users retrieved', {
    users: users.map((u) => u.toClientJSON()),
    pagination,
  });
});

module.exports = {
  getKPI,
  getTransactionCharts,
  getFraudCharts,
  getRiskCharts,
  getUsers,
};
