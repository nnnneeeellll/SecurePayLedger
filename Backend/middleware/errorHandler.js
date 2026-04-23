/**
 * ============================================
 * SecurePay Ledger - Centralized Error Handler
 * ============================================
 * Catches all errors and returns consistent JSON responses.
 * Handles Mongoose validation errors, duplicate keys,
 * JWT errors, and custom ApiErrors.
 */

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  // Log error in development
  if (process.env.NODE_ENV === 'development') {
    console.error('❌ Error:', {
      message: err.message,
      stack: err.stack,
      name: err.name,
    });
  }

  // ==========================================
  // MONGOOSE ERRORS
  // ==========================================

  // Mongoose validation error (e.g., required field missing)
  if (err.name === 'ValidationError') {
    statusCode = 400;
    const messages = Object.values(err.errors).map((e) => e.message);
    message = `Validation Error: ${messages.join(', ')}`;
  }

  // Mongoose duplicate key error (e.g., email already exists)
  if (err.code === 11000) {
    statusCode = 400;
    const field = Object.keys(err.keyValue)[0];
    message = `Duplicate value: ${field} already exists`;
  }

  // Mongoose bad ObjectId (e.g., invalid user ID in URL)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // ==========================================
  // JWT ERRORS
  // ==========================================

  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token. Please login again.';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expired. Please login again.';
  }

  // ==========================================
  // RESPONSE
  // ==========================================

  res.status(statusCode).json({
    success: false,
    message,
    // Include stack trace only in development
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

module.exports = { errorHandler };
