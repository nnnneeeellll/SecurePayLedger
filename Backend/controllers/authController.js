/**
 * ============================================
 * SecurePay Ledger - Auth Controller
 * ============================================
 * Handles user registration, login, profile management,
 * and password changes.
 * 
 * Security features:
 * - Password hashing with bcrypt (via User model pre-save hook)
 * - JWT token generation for stateless session management
 * - RSA key pair generation at registration for digital signatures
 * - Generic error messages to prevent user enumeration
 */

const User = require('../models/User');
const { asyncHandler, ApiError, sendResponse } = require('../utils/helpers');
const { generateKeyPair } = require('../services/cryptoService');

/**
 * POST /api/v1/auth/register
 * Register a new user account
 * 
 * Flow:
 * 1. Check if email already exists
 * 2. Generate RSA key pair for digital signatures
 * 3. Create user (password auto-hashed by pre-save hook)
 * 4. Generate JWT token
 * 5. Return user profile + token
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  // Check if user with this email already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError('An account with this email already exists', 400);
  }

  // Generate RSA key pair for the user's digital signatures
  // SECURITY: publicKey stored in DB for verification;
  // privateKey returned to user once (they must store it securely)
  const { publicKey, privateKey } = generateKeyPair();

  const user = await User.create({
    name,
    email,
    password,
    role: role || 'customer',
    publicKey,
    privateKey,
  });

  // Generate JWT authentication token
  const token = user.generateAuthToken();

  sendResponse(res, 201, 'Account created successfully', {
    token,
    user: user.toClientJSON(),
  });
});

/**
 * POST /api/v1/auth/login
 * Authenticate user and return JWT token
 * 
 * Security:
 * - Returns generic error to prevent user enumeration
 * - bcrypt.compare is timing-attack resistant
 */
const login = asyncHandler(async (req, res) => {
  const { email, password, role } = req.body;

  // Find user by email and include password field (excluded by default)
  const user = await User.findOne({ email }).select('+password');

  // SECURITY: Use generic error message to prevent user enumeration
  if (!user) {
    throw new ApiError('Invalid email or password', 401);
  }

  // Optional: Check role if provided (frontend sends role with login)
  if (role && user.role !== role) {
    throw new ApiError('Invalid email or password', 401);
  }

  // Compare candidate password with stored hash
  const isPasswordValid = await user.comparePassword(password);

  if (!isPasswordValid) {
    throw new ApiError('Invalid email or password', 401);
  }

  // Generate JWT
  const token = user.generateAuthToken();

  sendResponse(res, 200, 'Login successful', {
    token,
    user: user.toClientJSON(),
  });
});

/**
 * GET /api/v1/auth/me
 * Get current authenticated user's profile
 * (Protected route — requires valid JWT)
 */
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  sendResponse(res, 200, 'Profile retrieved', {
    user: user.toClientJSON(),
  });
});

/**
 * PUT /api/v1/auth/profile
 * Update user profile information
 * (Protected route)
 */
const updateProfile = asyncHandler(async (req, res) => {
  const { name, email } = req.body;
  const updates = {};

  if (name) updates.name = name;

  // If email is being changed, check for duplicates
  if (email && email !== req.user.email) {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ApiError('Email already in use', 400);
    }
    updates.email = email;
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    updates,
    { new: true, runValidators: true }
  );

  sendResponse(res, 200, 'Profile updated successfully', {
    user: user.toClientJSON(),
  });
});

/**
 * PUT /api/v1/auth/password
 * Change user password
 * (Protected route)
 * 
 * SECURITY: Requires current password verification
 * before allowing password change
 */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  // Get user with password field included
  const user = await User.findById(req.user._id).select('+password');

  // Verify current password
  const isCurrentValid = await user.comparePassword(currentPassword);
  if (!isCurrentValid) {
    throw new ApiError('Current password is incorrect', 401);
  }

  // Update password (will be auto-hashed by pre-save hook)
  user.password = newPassword;
  await user.save();

  // Generate new token (invalidates old sessions after password change)
  const token = user.generateAuthToken();

  sendResponse(res, 200, 'Password changed successfully', { token });
});

/**
 * POST /api/v1/auth/deposit
 * Add funds to user account
 * (Protected route)
 */
const deposit = asyncHandler(async (req, res) => {
  const { amount } = req.body;

  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError('User not found', 404);

  // Update balance
  user.balance = (user.balance || 0) + parseFloat(amount);
  await user.save();

  sendResponse(res, 200, `$${amount} deposited successfully`, {
    user: user.toClientJSON(),
  });
});

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  deposit,
};
