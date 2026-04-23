/**
 * ============================================
 * SecurePay Ledger - Express App Configuration
 * ============================================
 * Sets up Express with security middleware, CORS,
 * request parsing, rate limiting, and route mounting.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();

// ==========================================
// SECURITY MIDDLEWARE
// ==========================================

// Helmet: Sets various HTTP security headers
// Protects against XSS, clickjacking, MIME sniffing, etc.
app.use(helmet());

// CORS: Allow frontend to communicate with backend
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:8080',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate Limiting: Prevent brute force and DDoS attacks
// Limits each IP to 100 requests per 15-minute window
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes',
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Stricter rate limit for auth endpoints (prevent credential stuffing)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20, // Only 20 auth attempts per 15 minutes
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later',
  },
});
app.use('/api/v1/auth/', authLimiter);

// ==========================================
// REQUEST PARSING
// ==========================================

// Parse JSON request bodies (limit size to prevent abuse)
app.use(express.json({ limit: '10mb' }));

// Parse URL-encoded request bodies
app.use(express.urlencoded({ extended: true }));

// ==========================================
// LOGGING
// ==========================================

// Morgan: HTTP request logging (use 'dev' format in development)
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// ==========================================
// ROUTES
// ==========================================

// Import route modules
const authRoutes = require('./routes/authRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const fraudRoutes = require('./routes/fraudRoutes');
const blockchainRoutes = require('./routes/blockchainRoutes');
const adminRoutes = require('./routes/adminRoutes');

// Mount routes under /api/v1 namespace
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/transactions', transactionRoutes);
app.use('/api/v1/fraud-alerts', fraudRoutes);
app.use('/api/v1/blockchain', blockchainRoutes);
app.use('/api/v1/admin', adminRoutes);

// Test endpoint
app.get('/api/test', (req, res) => {
  res.status(200).send('API is working');
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// ==========================================
// ERROR HANDLING
// ==========================================

// Handle 404 - Route not found
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
});

// Centralized error handler (must be last middleware)
app.use(errorHandler);

module.exports = app;
