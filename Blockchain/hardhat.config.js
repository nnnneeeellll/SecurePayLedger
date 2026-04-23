/**
 * ============================================
 * SecurePay Ledger - Hardhat Configuration
 * ============================================
 * Configures Hardhat for smart contract development.
 * Supports both Ganache (local testnet) and Hardhat's built-in network.
 */

require('@nomicfoundation/hardhat-toolbox');

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.19',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    // Ganache local testnet (default RPC: http://127.0.0.1:7545)
    // Start Ganache GUI or CLI before deploying
    ganache: {
      url: 'http://127.0.0.1:7545',
      // Ganache provides 10 accounts with 100 ETH each
      // No need to specify accounts — Hardhat will use the first one
    },
    // Hardhat's built-in network (for testing)
    hardhat: {
      chainId: 31337,
    },
  },
  paths: {
    sources: './contracts',
    tests: './test',
    cache: './cache',
    artifacts: './artifacts',
  },
};
