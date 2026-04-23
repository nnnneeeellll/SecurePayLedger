// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * ============================================
 * SecurePay Ledger - TransactionAudit Contract
 * ============================================
 * 
 * Stores transaction hashes on the Ethereum blockchain
 * for immutable audit logging.
 * 
 * Functions:
 *   storeTransactionHash(string memory hash) → stores hash with timestamp
 *   getAllTransactions()                      → returns all stored records
 * 
 * Storage:
 *   Each record is a struct { hash, timestamp } stored in an array.
 *   Once stored, records cannot be modified or deleted (immutable).
 */

contract TransactionAudit {

    // ==========================================
    // DATA STRUCTURES
    // ==========================================

    /// @notice Represents a single transaction audit record
    struct TransactionRecord {
        string hash;         // SHA-256 hash of the transaction data
        uint256 timestamp;   // Block timestamp when the hash was stored
    }

    // ==========================================
    // STATE VARIABLES
    // ==========================================

    /// @notice Array storing all transaction records (immutable append-only log)
    TransactionRecord[] public transactions;

    /// @notice Contract owner (deployer) — only they can store hashes
    address public owner;

    // ==========================================
    // EVENTS
    // ==========================================

    /// @notice Emitted when a new transaction hash is stored
    event TransactionStored(
        string hash,
        uint256 timestamp,
        uint256 index
    );

    // ==========================================
    // MODIFIERS
    // ==========================================

    /// @notice Restricts function access to the contract owner
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }

    // ==========================================
    // CONSTRUCTOR
    // ==========================================

    /// @notice Sets the deployer as the contract owner
    constructor() {
        owner = msg.sender;
    }

    // ==========================================
    // WRITE FUNCTIONS
    // ==========================================

    /**
     * @notice Store a transaction hash on the blockchain
     * @param hash The SHA-256 hash string of the transaction data
     * 
     * - Only the contract owner (backend server) can call this
     * - The hash is stored along with the current block timestamp
     * - Once stored, the record is immutable (cannot be changed)
     * - Emits a TransactionStored event for off-chain listeners
     */
    function storeTransactionHash(string memory hash) public onlyOwner {
        // Validate that the hash is not empty
        require(bytes(hash).length > 0, "Hash cannot be empty");

        // Create and store the record with current block timestamp
        transactions.push(TransactionRecord({
            hash: hash,
            timestamp: block.timestamp
        }));

        // Emit event with the stored data and its array index
        emit TransactionStored(hash, block.timestamp, transactions.length - 1);
    }

    // ==========================================
    // READ FUNCTIONS (View — no gas cost)
    // ==========================================

    /**
     * @notice Get all stored transaction records
     * @return TransactionRecord[] Array of all { hash, timestamp } records
     * 
     * - This is a view function (no gas cost when called externally)
     * - Returns the complete immutable audit trail
     */
    function getAllTransactions() public view returns (TransactionRecord[] memory) {
        return transactions;
    }

    /**
     * @notice Get the total number of stored transactions
     * @return uint256 Total count of records in the array
     */
    function getTransactionCount() public view returns (uint256) {
        return transactions.length;
    }
}
