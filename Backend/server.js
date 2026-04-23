/**
 * ============================================
 * SecurePay Ledger - Server Entry Point
 * ============================================
 * Loads environment variables, connects to MongoDB,
 * and starts the Express HTTP server.
 */

// Load environment variables FIRST (before any other imports)
require('dotenv').config();

// Fix for DNS SRV lookup failures in some environments
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const app = require('./app');
const connectDB = require('./config/db');

// Mount Routes
app.use('/api/v1/auth', require('./routes/authRoutes'));
app.use('/api/v1/transactions', require('./routes/transactionRoutes'));
app.use('/api/v1/fraud-alerts', require('./routes/fraudRoutes'));
app.use('/api/v1/blockchain', require('./routes/blockchainRoutes'));
app.use('/api/v1/admin', require('./routes/adminRoutes'));

const PORT = process.env.PORT || 5000;

/**
 * Start the server
 * 1. Connect to MongoDB Atlas
 * 2. Start Express HTTP server
 * 3. Handle graceful shutdown
 */
const startServer = async () => {
  try {
    // Step 1: Connect to MongoDB
    await connectDB();

    // Step 1.1: Initialize System Bank User
    const { initBankSystemUser } = require('./utils/initSystem');
    await initBankSystemUser();

    // Step 2: Start HTTP server
    const server = app.listen(PORT, () => {
      console.log(`\n🚀 SecurePay Ledger API Server`);
      console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`   Port: ${PORT}`);
      console.log(`   URL: http://localhost:${PORT}`);
      console.log(`   Health: http://localhost:${PORT}/api/health`);
      console.log(`   Frontend: ${process.env.FRONTEND_URL || 'http://localhost:8080'}\n`);
    });

    // Step 3: Graceful shutdown handlers
    // Handle unhandled promise rejections
    process.on('unhandledRejection', (err) => {
      console.error(`❌ Unhandled Rejection: ${err.message}`);
      // Close server gracefully then exit
      server.close(() => process.exit(1));
    });

    // Handle SIGTERM (e.g., from Docker, Heroku, etc.)
    process.on('SIGTERM', () => {
      console.log('👋 SIGTERM received. Shutting down gracefully...');
      server.close(() => {
        console.log('🛑 Process terminated');
        process.exit(0);
      });
    });

    // Handle SIGINT (Ctrl+C)
    process.on('SIGINT', () => {
      console.log('\n👋 SIGINT received. Shutting down gracefully...');
      server.close(() => {
        console.log('🛑 Process terminated');
        process.exit(0);
      });
    });

  } catch (error) {
    console.error(`❌ Failed to start server: ${error.message}`);
    process.exit(1);
  }
};

// Start the server
startServer();
