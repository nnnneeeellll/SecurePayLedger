/**
 * ============================================
 * SecurePay Ledger - Transaction Controller
 * ============================================
 * 
 * Two-Step Payment Flow:
 * 
 *   Step 1: POST /initiate-payment
 *     → Validate input (receiver exists, no self-transfer)
 *     → Create transaction record (status: 'pending')
 *     → Generate SHA-256 hash of transaction data
 *     → Sign transaction with sender's RSA private key
 *     → Return transaction with hash + signature
 * 
 *   Step 2: POST /confirm-payment
 *     → Verify digital signature using sender's public key
 *     → Run fraud detection engine
 *     → If clean: finalize transaction (status: 'success')
 *     → If flagged: keep pending + create fraud alert
 *     → Log hash on blockchain
 * 
 * Security: validation → hashing → signing → verification → fraud check → blockchain
 */

const Transaction = require('../models/Transaction');
const User = require('../models/User');
const FraudAlert = require('../models/FraudAlert');
const { asyncHandler, ApiError, sendResponse, getPagination } = require('../utils/helpers');
const { hashTransaction, signData, verifySignature } = require('../services/cryptoService');
const { detectFraud } = require('../services/fraudDetectionService');
const { logTransactionOnChain } = require('../services/blockchainService');

// ─────────────────────────────────────────────────────────────
// STEP 1: INITIATE PAYMENT
// ─────────────────────────────────────────────────────────────

/**
 * POST /api/v1/transactions/initiate-payment
 * 
 * Validates input, creates a pending transaction, generates
 * the SHA-256 hash, and signs it with the sender's private key.
 * 
 * Request body:
 *   { receiverId: string, amount: number, privateKey: string }
 * 
 * Response:
 *   { transaction, hash, signature }
 *   → Client must send hash + signature to /confirm-payment
 */
const initiatePayment = asyncHandler(async (req, res) => {
  const { receiverId, amount } = req.body;
  const sender = req.user;

  // ── 1. VALIDATE INPUT ──────────────────────────────────

  // Find receiver by ID or email
  let receiver;
  if (receiverId.includes('@')) {
    receiver = await User.findOne({ email: receiverId });
  } else {
    receiver = await User.findById(receiverId).catch(() => null);
  }

  if (!receiver) {
    throw new ApiError('Receiver not found. Please check the ID or email.', 404);
  }

  // Prevent self-transfer
  if (sender._id.toString() === receiver._id.toString()) {
    throw new ApiError('Cannot send money to yourself', 400);
  }

  // Validate amount
  if (amount <= 0) {
    throw new ApiError('Amount must be greater than zero', 400);
  }

  // Validate sufficient funds
  const senderBalance = sender.balance !== undefined ? sender.balance : 5000;
  if (senderBalance < amount) {
    throw new ApiError(`Insufficient funds. Your current balance is $${senderBalance}`, 400);
  }

  // ── 2. CREATE TRANSACTION (pending) ────────────────────

  const transaction = await Transaction.create({
    sender: sender._id,
    receiver: receiver._id,
    amount: parseFloat(amount),
    status: 'pending',
    timestamp: new Date(),
  });

  // ── 3. GENERATE SHA-256 HASH ───────────────────────────
  // Build a deterministic payload for hashing
  const transactionPayload = {
    transactionId: transaction._id.toString(),
    sender: sender._id.toString(),
    receiver: receiver._id.toString(),
    amount: parseFloat(amount),
    timestamp: transaction.timestamp.toISOString(),
  };

  const hash = hashTransaction(transactionPayload);

  // ── 4. SIGN TRANSACTION ────────────────────────────────
  // Fetch sender's private key securely from the DB
  const fullSender = await User.findById(sender._id).select('+privateKey');
  if (!fullSender || !fullSender.privateKey) {
    throw new ApiError('Sender private key not found on server.', 500);
  }

  // Sign the payload with the sender's RSA private key
  let signature;
  try {
    signature = signData(transactionPayload, fullSender.privateKey);
  } catch (err) {
    // If signing fails, delete the pending transaction and report error
    await Transaction.findByIdAndDelete(transaction._id);
    throw new ApiError('Transaction signing failed. Server error accessing key.', 500);
  }

  // Save hash and signature to the transaction record
  transaction.hash = hash;
  transaction.signature = signature;
  await transaction.save();

  sendResponse(res, 201, 'Payment initiated. Awaiting confirmation.', {
    transaction: transaction.toClientJSON(),
    hash,
    signature,
  });
});

// ─────────────────────────────────────────────────────────────
// STEP 2: CONFIRM PAYMENT
// ─────────────────────────────────────────────────────────────

/**
 * POST /api/v1/transactions/confirm-payment
 * 
 * Full integrated pipeline:
 *   1. Verify digital signature (RSA-SHA256)
 *   2. Run fraud detection (3 rules)
 *   3. Store transaction in DB (success or pending)
 *   4. Store hash on blockchain via Ganache (storeTransactionHash)
 *   5. Return: transaction status + fraud risk + blockchain tx ID
 * 
 * Request body: { transactionId: string }
 * 
 * Response always includes:
 *   - transactionStatus: 'success' | 'pending' | 'failed'
 *   - fraudRisk:         { riskLevel, reason }
 *   - blockchainTxId:    Ethereum tx hash (or null)
 */
const confirmPayment = asyncHandler(async (req, res) => {
  const { transactionId } = req.body;

  // ══════════════════════════════════════════════════════════
  // 1. LOAD & VALIDATE
  // ══════════════════════════════════════════════════════════

  const transaction = await Transaction.findById(transactionId);

  if (!transaction) {
    throw new ApiError('Transaction not found', 404);
  }

  if (transaction.status !== 'pending') {
    throw new ApiError(`Transaction is already ${transaction.status}`, 400);
  }

  if (!transaction.hash || !transaction.signature) {
    throw new ApiError('Transaction has not been properly initiated (missing hash or signature)', 400);
  }

  const sender = await User.findById(transaction.sender);
  if (!sender) throw new ApiError('Sender account not found', 404);

  const receiver = await User.findById(transaction.receiver);
  if (!receiver) throw new ApiError('Receiver account not found', 404);

  // Reconstruct the deterministic payload used during initiation
  const transactionPayload = {
    transactionId: transaction._id.toString(),
    sender: transaction.sender.toString(),
    receiver: transaction.receiver.toString(),
    amount: transaction.amount,
    timestamp: transaction.timestamp.toISOString(),
  };

  // ══════════════════════════════════════════════════════════
  // 2. VERIFY DIGITAL SIGNATURE (RSA-SHA256)
  // ══════════════════════════════════════════════════════════

  if (!sender.publicKey) {
    throw new ApiError('Sender does not have a public key on file. Cannot verify signature.', 400);
  }

  const isSignatureValid = verifySignature(
    transactionPayload,
    transaction.signature,
    sender.publicKey
  );

  if (!isSignatureValid) {
    // FAILED — possible tampering detected
    transaction.status = 'failed';
    await transaction.save();

    await FraudAlert.create({
      transactionId: transaction._id,
      riskLevel: 'high',
      reason: 'Digital signature verification failed — possible data tampering or unauthorized transaction',
      status: 'flagged',
      timestamp: new Date(),
    });

    // Return all 3 fields even on failure
    return sendResponse(res, 403, 'Signature verification failed. Transaction rejected.', {
      transactionStatus: 'failed',
      fraudRisk: {
        riskLevel: 'high',
        reason: 'Digital signature verification failed',
      },
      blockchainTxId: null,
    });
  }

  // ══════════════════════════════════════════════════════════
  // 3. RUN FRAUD DETECTION (3 rules)
  //    Rule 1: amount > 50,000 → high risk
  //    Rule 2: > 5 txns in 1 minute → medium risk
  //    Rule 3: same receiver repeated → medium risk
  // ══════════════════════════════════════════════════════════

  const fraudResult = await detectFraud(transactionPayload, sender);

  if (fraudResult.isFraudulent) {
    // ══════════════════════════════════════════════════════════
    // FLAGGED — immediate deduction, keep pending, await review
    // ══════════════════════════════════════════════════════════
    
    // Set flagged status
    transaction.isFlagged = true;
    transaction.status = 'pending';
    
    // Immediate Deduction: Reserve the funds from sender
    sender.balance -= transaction.amount;
    await sender.save();

    await FraudAlert.create({
      transactionId: transaction._id,
      riskLevel: fraudResult.riskLevel,
      reason: fraudResult.reason,
      status: 'flagged',
      timestamp: new Date(),
    });

    // Still log on blockchain even for flagged transactions
    let blockchainTxId = null;
    try {
      const auditRecord = await logTransactionOnChain(transaction._id, transaction.hash);
      if (auditRecord && auditRecord.blockchainTxId) {
        blockchainTxId = auditRecord.blockchainTxId;
        transaction.blockchainTxId = blockchainTxId;
      }
    } catch (err) {
      console.error('Blockchain logging failed:', err.message);
    }

    await transaction.save();

    return sendResponse(res, 200, 'Transaction flagged for review due to security checks. Funds have been reserved.', {
      transactionStatus: 'pending',
      fraudRisk: {
        riskLevel: fraudResult.riskLevel,
        reason: fraudResult.reason,
      },
      blockchainTxId,
      transaction: transaction.toClientJSON(),
    });
  }

  // ══════════════════════════════════════════════════════════
  // 4. ATOMIC BALANCE TRANSFER
  // ══════════════════════════════════════════════════════════

  // Re-verify sender balance one last time before finalization
  const senderBalance = sender.balance !== undefined ? sender.balance : 5000;
  if (senderBalance < transaction.amount) {
    transaction.status = 'failed';
    await transaction.save();
    throw new ApiError('Insufficient funds to complete this transaction', 400);
  }

  // Deduct from sender
  sender.balance -= transaction.amount;
  await sender.save();

  // Add to receiver
  receiver.balance += transaction.amount;
  await receiver.save();

  // ══════════════════════════════════════════════════════════
  // 5. STORE IN DB (mark as success)
  // ══════════════════════════════════════════════════════════

  transaction.status = 'success';

  // ══════════════════════════════════════════════════════════
  // 6. STORE HASH ON BLOCKCHAIN (Ganache)
  // ══════════════════════════════════════════════════════════

  let blockchainTxId = null;
  try {
    const auditRecord = await logTransactionOnChain(transaction._id, transaction.hash);
    if (auditRecord && auditRecord.blockchainTxId) {
      blockchainTxId = auditRecord.blockchainTxId;
      transaction.blockchainTxId = blockchainTxId;
    }
  } catch (err) {
    console.error('Blockchain logging failed (non-critical):', err.message);
  }

  await transaction.save();

  // ══════════════════════════════════════════════════════════
  // 7. RETURN RESPONSE (all 3 fields)
  // ══════════════════════════════════════════════════════════

  sendResponse(res, 200, 'Payment confirmed successfully', {
    transactionStatus: 'success',
    fraudRisk: {
      riskLevel: fraudResult.riskLevel,
      reason: fraudResult.reason,
    },
    blockchainTxId,
    transaction: transaction.toClientJSON(),
  });
});

// ─────────────────────────────────────────────────────────────
// READ ENDPOINTS
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/v1/transactions
 * List transactions for the authenticated user
 * Supports filtering by status and date range
 */
const getTransactions = asyncHandler(async (req, res) => {
  const { status, startDate, endDate } = req.query;

  const filter = {};

  // Non-admin users see only their own transactions
  if (req.user.role !== 'admin') {
    filter.$or = [
      { sender: req.user._id },
      { receiver: req.user._id },
    ];
  }

  if (status && status !== 'all') filter.status = status;
  if (startDate || endDate) {
    filter.timestamp = {};
    if (startDate) filter.timestamp.$gte = new Date(startDate);
    if (endDate) filter.timestamp.$lte = new Date(endDate);
  }

  const totalCount = await Transaction.countDocuments(filter);
  const { skip, limit, pagination } = getPagination(req.query, totalCount);

  const transactions = await Transaction.find(filter)
    .populate('sender', 'name email')
    .populate('receiver', 'name email')
    .sort({ timestamp: -1 })
    .skip(skip)
    .limit(limit);

  sendResponse(res, 200, 'Transactions retrieved', {
    transactions: transactions.map((t) => t.toClientJSON()),
    pagination,
  });
});

/**
 * GET /api/v1/transactions/:id
 * Get a single transaction by ID
 */
const getTransaction = asyncHandler(async (req, res) => {
  const transaction = await Transaction.findById(req.params.id)
    .populate('sender', 'name email')
    .populate('receiver', 'name email');

  if (!transaction) {
    throw new ApiError('Transaction not found', 404);
  }

  // Ensure user can only view their own transactions (unless admin)
  if (req.user.role !== 'admin') {
    const userId = req.user._id.toString();
    if (transaction.sender._id.toString() !== userId && transaction.receiver._id.toString() !== userId) {
      throw new ApiError('Not authorized to view this transaction', 403);
    }
  }

  sendResponse(res, 200, 'Transaction retrieved', {
    transaction: transaction.toClientJSON(),
  });
});

// ─────────────────────────────────────────────────────────────
// SYSTEM: DEPOSIT MONEY (Wallet Top-Up)
// ─────────────────────────────────────────────────────────────

/**
 * POST /api/v1/transactions/deposit
 * 
 * High-integrity wallet top-up flow:
 *   1. Fetches the fixed "BANK" system user
 *   2. Validates amount against DEPOSIT_LIMIT from .env
 *   3. Generates SHA-256 hash
 *   4. Signs with BANK_PRIVATE_KEY from .env
 *   5. Performs atomic balance increment ($inc)
 *   6. Logs on blockchain
 * 
 * Response: { newBalance, transaction, blockchainTxId }
 */
const depositMoney = asyncHandler(async (req, res) => {
  const { amount } = req.body;
  const receiver = req.user;

  // 1. VALIDATE AMOUNT
  const depositAmount = parseFloat(amount);
  if (isNaN(depositAmount) || depositAmount <= 0) {
    throw new ApiError('Please enter a valid positive deposit amount.', 400);
  }

  const depositLimit = parseFloat(process.env.DEPOSIT_LIMIT) || 50000;
  if (depositAmount > depositLimit) {
    throw new ApiError(`Deposit exceeds the limit of $${depositLimit.toLocaleString()}.`, 400);
  }

  // 2. FETCH SYSTEM BANK USER
  const bankUser = await User.findOne({ email: 'bank@system.com' });
  if (!bankUser) {
    throw new ApiError('System Bank service is currently unavailable. Please contact administrator.', 500);
  }

  // 3. CREATE TRANSACTION RECORD
  const transaction = await Transaction.create({
    sender: bankUser._id,
    receiver: receiver._id,
    amount: depositAmount,
    status: 'success',
    type: 'deposit',
    source: 'bank',
    timestamp: new Date(),
  });

  // 4. GENERATE SHA-256 HASH
  const transactionPayload = {
    transactionId: transaction._id.toString(),
    sender: bankUser._id.toString(),
    receiver: receiver._id.toString(),
    amount: depositAmount,
    timestamp: transaction.timestamp.toISOString(),
  };

  const hash = hashTransaction(transactionPayload);

  // 5. SIGN WITH SYSTEM KEY (BANK_PRIVATE_KEY)
  let bankPrivateKey = process.env.BANK_PRIVATE_KEY;
  if (!bankPrivateKey) {
    // Cleanup if key is missing
    await Transaction.findByIdAndDelete(transaction._id);
    throw new ApiError('System Bank signing key not configured.', 500);
  }

  // Robust parsing: convert literal \n strings back into real newlines if they exist
  bankPrivateKey = bankPrivateKey.replace(/\\n/g, '\n');

  let signature;
  try {
    signature = signData(transactionPayload, bankPrivateKey);
  } catch (err) {
    console.error('RSA Signing Error:', err.message);
    await Transaction.findByIdAndDelete(transaction._id);
    throw new ApiError(`RSA secure signing failed for deposit: ${err.message}`, 500);
  }

  // Store hash and signature
  transaction.hash = hash;
  transaction.signature = signature;
  
  // 6. BLOCKCHAIN LOGGING
  let blockchainTxId = null;
  try {
    const auditRecord = await logTransactionOnChain(transaction._id, hash);
    if (auditRecord && auditRecord.blockchainTxId) {
      blockchainTxId = auditRecord.blockchainTxId;
      transaction.blockchainTxId = blockchainTxId;
    }
  } catch (err) {
    console.error('Blockchain audit failed (non-critical for UX):', err.message);
  }

  await transaction.save();

  // 7. ATOMIC BALANCE UPDATE ($inc)
  // SECURITY: Using findByIdAndUpdate with $inc prevents race conditions
  const updatedUser = await User.findByIdAndUpdate(
    receiver._id,
    { $inc: { balance: depositAmount } },
    { new: true }
  );

  // 8. RETURN RESPONSE
  sendResponse(res, 200, 'Money deposited successfully', {
    newBalance: updatedUser.balance,
    transaction: transaction.toClientJSON(),
    blockchainTxId,
  });
});

/**
 * GET /api/v1/transactions/export
 * Export transactions as CSV or TXT
 */
const exportTransactions = asyncHandler(async (req, res) => {
  const { status, type, startDate, endDate, format = 'csv' } = req.query;

  const filter = {};

  // 1. Role-Based Access Control
  if (req.user.role !== 'admin') {
    filter.$or = [
      { sender: req.user._id },
      { receiver: req.user._id },
    ];
  }

  // 2. Query Parameter Filtering
  if (status && status !== 'all') filter.status = status;
  if (type && type !== 'all') {
    if (['transfer', 'deposit'].includes(type)) {
      filter.type = type;
    }
  }

  if (startDate || endDate) {
    filter.timestamp = {};
    if (startDate) filter.timestamp.$gte = new Date(startDate);
    if (endDate) filter.timestamp.$lte = new Date(endDate);
  }

  // 3. Fetch Full Dataset
  const MAX_EXPORT_LIMIT = 5000;
  const transactions = await Transaction.find(filter)
    .populate('sender', 'name email')
    .populate('receiver', 'name email')
    .sort({ timestamp: -1 })
    .limit(MAX_EXPORT_LIMIT);

  // 4. Transformation
  let content = '';
  const dateStr = new Date().toISOString().split('T')[0];
  const BOM = '\uFEFF'; // Byte Order Mark for Excel/TextEditor compatibility

  if (format === 'txt') {
    // Plain Text Formatting (Fixed Width / Tabular)
    const headers = 'ID'.padEnd(26) + ' | ' + 'TYPE'.padEnd(10) + ' | ' + 'FROM'.padEnd(25) + ' | ' + 'TO'.padEnd(25) + ' | ' + 'AMOUNT'.padEnd(12) + ' | ' + 'STATUS'.padEnd(10) + ' | ' + 'DATE';
    const separator = '-'.repeat(headers.length);
    
    const rows = transactions.map(t => {
      return (
        String(t._id).padEnd(26) + ' | ' + 
        t.type.padEnd(10) + ' | ' + 
        (t.sender?.name || 'Bank').slice(0, 24).padEnd(25) + ' | ' + 
        (t.receiver?.name || 'User').slice(0, 24).padEnd(25) + ' | ' + 
        t.amount.toFixed(2).padEnd(12) + ' | ' + 
        t.status.padEnd(10) + ' | ' + 
        t.timestamp.toISOString().split('T')[0]
      );
    });

    content = BOM + [
      `SECUREPAY TRANSACTION REPORT - ${dateStr}`,
      `Total Records: ${transactions.length}`,
      separator,
      headers,
      separator,
      ...rows,
      separator,
      'END OF REPORT'
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="transactions_${dateStr}.txt"`);
  } else {
    // CSV Formatting
    const headers = ['Transaction ID', 'Type', 'From', 'To', 'Amount', 'Status', 'Admin Action', 'Blockchain Tx ID', 'Date'];
    
    const rows = transactions.map((t) => {
      return [
        t._id,
        t.type,
        t.sender?.name || 'System Bank',
        t.receiver?.name || 'Platform User',
        t.amount.toFixed(2),
        t.status,
        t.adminAction || 'None',
        t.blockchainTxId || 'Not Logged',
        t.timestamp.toISOString()
      ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(',');
    });

    content = BOM + [headers.join(','), ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="transactions_${dateStr}.csv"`);
  }

  res.status(200).send(content);
});

module.exports = {
  initiatePayment,
  confirmPayment,
  getTransactions,
  getTransaction,
  depositMoney,
  exportTransactions,
};
