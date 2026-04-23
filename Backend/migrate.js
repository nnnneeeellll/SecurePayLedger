const mongoose = require('mongoose');
require('dotenv').config({ path: './.env' });

async function migrate() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected.');

    const User = require('./models/User');
    
    // Update all users missing balance to 5000
    const result = await User.updateMany(
      { balance: { $exists: false } },
      { $set: { balance: 5000 } }
    );
    
    console.log(`Migration complete. Updated ${result.modifiedCount} users.`);
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
