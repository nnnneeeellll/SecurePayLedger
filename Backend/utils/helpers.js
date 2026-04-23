/**
 * ============================================
 * SecurePay Ledger - Utility Helpers
 * ============================================
 * General-purpose utility functions used across
 * the application: error classes, response formatting,
 * and pagination.
 */

/**
 * Custom API Error class
 * Extends the native Error with an HTTP status code
 * for use with the centralized error handler.
 */
class ApiError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'ApiError';
    // Maintain proper stack trace
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Send a standardized success response
 * @param {Object} res - Express response object
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Success message
 * @param {Object} data - Response data payload
 */
const sendResponse = (res, statusCode, message, data = null) => {
  const response = {
    success: true,
    message,
  };

  if (data !== null) {
    response.data = data;
  }

  return res.status(statusCode).json(response);
};

/**
 * Build pagination info from query parameters
 * @param {Object} query - Express req.query object
 * @param {number} totalCount - Total number of documents
 * @returns {Object} Pagination metadata and skip/limit values
 */
const getPagination = (query, totalCount) => {
  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 10;
  const skip = (page - 1) * limit;
  const totalPages = Math.ceil(totalCount / limit);

  return {
    skip,
    limit,
    pagination: {
      currentPage: page,
      totalPages,
      totalCount,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

/**
 * Async handler wrapper to catch errors in async route handlers
 * Eliminates the need for try/catch in every controller
 * @param {Function} fn - Async route handler function
 * @returns {Function} Wrapped handler that catches errors
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = {
  ApiError,
  sendResponse,
  getPagination,
  asyncHandler,
};
