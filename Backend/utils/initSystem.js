/**
 * ============================================
 * SecurePay Ledger - System Initialization
 * ============================================
 * 
 * Ensures the platform's core system participants exist
 * in the database on startup.
 */

const User = require('../models/User');
const { generateKeyPair } = require('../services/cryptoService');

/**
 * Initialize the system bank user if it doesn't already exist.
 * This user serves as the 'sender' for all deposit transactions.
 */
const initBankSystemUser = async () => {
  try {
    const bankEmail = 'bank@system.com';
    
    // 1. Check if the bank user already exists
    let bankUser = await User.findOne({ email: bankEmail });
    
    if (!bankUser) {
      console.log('🏛️  Initializing System Bank User...');
      
      // 2. Generate system key pair for the database record
      // NOTE: The actual private key used for signing deposits is stored in .env
      const { publicKey } = generateKeyPair();

      // 3. Create the system user
      bankUser = await User.create({
        name: 'SecurePay System Bank',
        email: bankEmail,
        password: process.env.SYSTEM_BANK_PASSWORD || 'SystemBankSecurePass123!', // Random or from env
        role: 'system',
        publicKey: publicKey,
        balance: 1000000000, // Large initial balance for the system bank
      });

      console.log(`✅ System Bank User created: ${bankUser._id}`);
    } else {
      console.log('🏛️  System Bank User verified.');
    }
    
    return bankUser._id;
  } catch (error) {
    console.error(`❌ Failed to initialize system bank: ${error.message}`);
    // We don't exit the process here to allow the server to still serve read requests
    // but the deposit function will fail if this initialization fails.
  }
};

module.exports = { initBankSystemUser };
