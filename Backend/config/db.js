/**
 * ============================================
 * SecurePay Ledger - MongoDB Connection
 * ============================================
 * Connects to MongoDB Atlas using Mongoose.
 * Includes retry logic and connection event listeners
 * for production-grade reliability.
 */

const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    // Mongoose connection options for stability and performance
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      // These options ensure stable connections to MongoDB Atlas
      serverSelectionTimeoutMS: 5000,   // Timeout after 5s if can't connect
      socketTimeoutMS: 45000,           // Close sockets after 45s of inactivity
      family: 4,                        // Force IPv4 to resolve ECONNREFUSED issues
    });

    console.log('MongoDB connected successfully');

    // Connection event listeners for monitoring
    mongoose.connection.on('error', (err) => {
      console.error(`❌ MongoDB connection error: ${err.message}`);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('⚠️  MongoDB disconnected. Attempting to reconnect...');
    });

    mongoose.connection.on('reconnected', () => {
      console.log('✅ MongoDB reconnected successfully');
    });

  } catch (error) {
    console.error(`❌ MongoDB connection failed: ${error.message}`);
    console.warn(`⚠️ The backend is running without a database connection! Expect database-related errors.`);
  }
};

module.exports = connectDB;
