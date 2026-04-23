/**
 * ============================================
 * SecurePay Ledger - Authentication Middleware
 * ============================================
 * Verifies JWT tokens from the Authorization header.
 * Attaches the authenticated user to req.user.
 * 
 * SECURITY DESIGN:
 * - Extracts Bearer token from Authorization header
 * - Verifies token signature using JWT_SECRET
 * - Checks that the user still exists in the database
 * - Rejects expired or malformed tokens
 */

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  try {
    let token;

    // Check for Bearer token in Authorization header
    // Format: "Bearer <token>"
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    // No token provided
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No authentication token provided.',
      });
    }

    try {
      // Verify the token signature and decode payload
      // SECURITY: jwt.verify checks both signature validity and expiration
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Fetch the user from DB to ensure they still exist
      // SECURITY: This prevents using tokens for deleted accounts
      const user = await User.findById(decoded.id);

      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'User associated with this token no longer exists.',
        });
      }

      // Attach user to request object for use in controllers
      req.user = user;
      next();
    } catch (jwtError) {
      // Handle specific JWT errors
      if (jwtError.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          message: 'Authentication token has expired. Please login again.',
        });
      }
      if (jwtError.name === 'JsonWebTokenError') {
        return res.status(401).json({
          success: false,
          message: 'Invalid authentication token.',
        });
      }
      throw jwtError;
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Authentication error.',
    });
  }
};

/**
 * Role-based authorization middleware.
 * Restricts access to users with specific roles.
 * 
 * @param  {...string} roles - Allowed roles (e.g., 'admin', 'merchant')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role '${req.user?.role || 'unknown'}' is not authorized to access this resource.`,
      });
    }
    next();
  };
};

module.exports = { protect, authorize };
