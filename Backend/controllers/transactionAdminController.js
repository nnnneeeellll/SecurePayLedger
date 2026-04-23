/**
 * ============================================
 * SecurePay Ledger - Admin Transaction Controller
 * ============================================
 * 
 * Handles administrative decisions (approve/reject) for
 * flagged high-risk transactions.
 */

const Transaction = require('../models/Transaction');
const User = require('../models/User');
const FraudAlert = require('../models/FraudAlert');
const { asyncHandler, ApiError, sendResponse } = require('../utils/helpers');

/**
 * @desc    Approve a flagged transaction and credit the receiver
 * @route   POST /api/v1/admin/transaction/:id/approve
 * @access  Private/Admin
 */
const approveTransaction = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const transaction = await Transaction.findById(id);

  if (!transaction) {
    throw new ApiError('Transaction not found', 404);
  }

  // Safety check: Prevent double processing
  if (transaction.status !== 'pending') {
    throw new ApiError(`Transaction is already ${transaction.status} and cannot be modified.`, 400);
  }

  // Ensure it's actually a flagged transaction
  if (!transaction.isFlagged) {
    throw new ApiError('This transaction was not flagged for review.', 400);
  }

  // 1. CREDIT RECEIVER
  // Funds were already deducted from sender during flagging (confirmPayment)
  await User.findByIdAndUpdate(
    transaction.receiver,
    { $inc: { balance: transaction.amount } }
  );

  // 2. UPDATE TRANSACTION RECORD
  transaction.status = 'success';
  transaction.isFlagged = false;
  transaction.adminAction = 'approved';
  transaction.processedAt = new Date();
  await transaction.save();

  // 3. SYNC FRAUD ALERT
  await FraudAlert.findOneAndUpdate(
    { transactionId: transaction._id },
    { status: 'false_positive' }
  );

  sendResponse(res, 200, 'Transaction approved and receiver credited.', {
    transaction: transaction.toClientJSON()
  });
});

/**
 * @desc    Reject a flagged transaction and refund the sender
 * @route   POST /api/v1/admin/transaction/:id/reject
 * @access  Private/Admin
 */
const rejectTransaction = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const transaction = await Transaction.findById(id);

  if (!transaction) {
    throw new ApiError('Transaction not found', 404);
  }

  // Safety check: Prevent double processing
  if (transaction.status !== 'pending') {
    throw new ApiError(`Transaction is already ${transaction.status} and cannot be modified.`, 400);
  }

  // Ensure it's actually a flagged transaction
  if (!transaction.isFlagged) {
    throw new ApiError('This transaction was not flagged for review.', 400);
  }

  // 1. REFUND SENDER
  // Funds were deducted during flagging, so we return them now
  await User.findByIdAndUpdate(
    transaction.sender,
    { $inc: { balance: transaction.amount } }
  );

  // 2. UPDATE TRANSACTION RECORD
  transaction.status = 'failed';
  transaction.isFlagged = false;
  transaction.adminAction = 'rejected';
  transaction.processedAt = new Date();
  await transaction.save();

  // 3. SYNC FRAUD ALERT
  await FraudAlert.findOneAndUpdate(
    { transactionId: transaction._id },
    { status: 'resolved' }
  );

  sendResponse(res, 200, 'Transaction rejected and funds refunded to sender.', {
    transaction: transaction.toClientJSON()
  });
});

/**
 * @desc    Get system-wide analytics for the Admin Dashboard
 * @route   GET /api/v1/admin/analytics
 * @access  Private/Admin
 */
const getAdminAnalytics = asyncHandler(async (req, res) => {
  const [
    totalTransactions,
    successAmountData,
    totalUsers,
    fraudCount,
    pendingAmountData,
    allTransactionsCount
  ] = await Promise.all([
    // 1. Count successful transactions
    Transaction.countDocuments({ status: 'success' }),
    
    // 2. Sum total successful amount
    Transaction.aggregate([
      { $match: { status: 'success' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    
    // 3. Count total users
    User.countDocuments({ role: { $ne: 'system' } }), // Excluding system bank for cleaner optics
    
    // 4. Count active flagged transactions
    Transaction.countDocuments({ isFlagged: true, status: 'pending' }),
    
    // 5. Sum total pending amount (reserved funds)
    Transaction.aggregate([
      { $match: { status: 'pending', isFlagged: true } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),

    // 6. Count all transactions for success rate calculation
    Transaction.countDocuments({})
  ]);

  const totalAmount = successAmountData.length > 0 ? successAmountData[0].total : 0;
  const pendingAmount = pendingAmountData.length > 0 ? pendingAmountData[0].total : 0;
  const successRate = allTransactionsCount > 0 
    ? ((totalTransactions / allTransactionsCount) * 100).toFixed(1) 
    : 100;

  sendResponse(res, 200, 'Analytics retrieved successfully', {
    totalTransactions,
    totalAmount,
    totalUsers,
    fraudCount,
    pendingAmount,
    successRate: parseFloat(successRate)
  });
});

module.exports = {
  approveTransaction,
  rejectTransaction,
  getAdminAnalytics
};
