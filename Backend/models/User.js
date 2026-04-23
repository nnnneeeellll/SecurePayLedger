/**
 * ============================================
 * SecurePay Ledger - User Schema
 * ============================================
 * 
 * Fields: name, email, password (hashed), role, publicKey
 * 
 * Security:
 * - Passwords are hashed with bcrypt (12 salt rounds) via pre-save hook
 * - Password field excluded from query results by default (select: false)
 * - bcrypt.compare is timing-attack resistant
 * - JWT tokens signed with user ID + role for stateless auth
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const userSchema = new mongoose.Schema(
  {
    // ── Core Fields ──────────────────────────────────────

    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        'Please enter a valid email address',
      ],
    },

    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // SECURITY: Never return password in queries by default
    },

    role: {
      type: String,
      enum: {
        values: ['customer', 'merchant', 'admin', 'system'],
        message: 'Role must be customer, merchant, admin, or system',
      },
      default: 'customer',
    },

    // RSA public key for digital signature verification
    // The corresponding private key should be stored securely
    // (in production, use an HSM or KMS — never in the DB)
    publicKey: {
      type: String,
      default: null,
    },

    // RSA private key securely locked down (Custodial Architecture)
    privateKey: {
      type: String,
      default: null,
      select: false, // SECURITY: Never return private key in queries by default
    },

    // Wallet balance (Baseline: 5000)
    balance: {
      type: Number,
      default: 5000,
    },
  },
  {
    timestamps: true, // Adds createdAt and updatedAt automatically
  }
);

// ── Indexes ──────────────────────────────────────────────


userSchema.index({ role: 1 });

// ── Pre-Save Hook: Password Hashing ─────────────────────
// SECURITY: bcrypt with 12 salt rounds
// - Resistant to rainbow table attacks
// - Salt is embedded in the hash automatically
// - Only re-hashes when the password field is modified

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();

  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// ── Instance Methods ─────────────────────────────────────

/**
 * Compare a candidate password against the stored hash
 * SECURITY: bcrypt.compare is constant-time (timing-attack safe)
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

/**
 * Generate a signed JWT for session authentication
 * Payload contains only user ID and role (minimal claims)
 */
userSchema.methods.generateAuthToken = function () {
  return jwt.sign(
    { id: this._id, role: this.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || '7d' }
  );
};

/**
 * Sanitize user object for API responses (strip sensitive fields)
 */
userSchema.methods.toClientJSON = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    balance: (this.balance !== undefined && this.balance !== null) ? this.balance : 5000,
    publicKey: this.publicKey,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
