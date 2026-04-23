/**
 * ============================================
 * SecurePay Ledger - Role-Based Access Control
 * ============================================
 * Factory function that creates middleware to restrict
 * route access based on user roles.
 * 
 * SECURITY DESIGN:
 * - Must be used AFTER authMiddleware (requires req.user)
 * - Accepts a list of allowed roles
 * - Returns 403 Forbidden if user's role is not in the list
 * 
 * Usage:
 *   router.get('/admin-only', protect, authorize('admin'), controller);
 *   router.get('/merchant-admin', protect, authorize('merchant', 'admin'), controller);
 */

/**
 * Create role authorization middleware
 * @param  {...string} roles - Allowed roles (e.g., 'admin', 'merchant', 'customer')
 * @returns {Function} Express middleware function
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    // Ensure auth middleware has run first
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required before authorization check.',
      });
    }

    // Check if user's role is in the allowed roles list
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Role '${req.user.role}' is not authorized to access this resource. Required roles: ${roles.join(', ')}.`,
      });
    }

    next();
  };
};

module.exports = { authorize };
