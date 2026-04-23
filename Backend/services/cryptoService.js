/**
 * ============================================
 * SecurePay Ledger - RSA Digital Signature System
 * ============================================
 * 
 * Provides cryptographic operations using Node.js crypto module:
 * 
 *   generateKeyPair()                      → RSA-2048 key pair (PEM)
 *   signData(data, privateKey)             → RSA-SHA256 signature
 *   verifySignature(data, signature, publicKey) → boolean
 *   hashTransaction(transactionData)       → SHA-256 hex digest
 * 
 * SECURITY DESIGN:
 * ┌──────────────────────────────────────────────────────────────┐
 * │  At Registration:                                            │
 * │    generateKeyPair() → publicKey stored in DB                │
 * │                      → privateKey returned to user ONCE      │
 * │                                                              │
 * │  At Transaction:                                             │
 * │    signData(txPayload, privateKey) → signature               │
 * │    verifySignature(txPayload, signature, publicKey) → bool   │
 * │                                                              │
 * │  Properties guaranteed:                                      │
 * │    ✓ Authentication  — only key holder can sign              │
 * │    ✓ Integrity       — any data change invalidates signature │
 * │    ✓ Non-Repudiation — signer cannot deny they signed        │
 * └──────────────────────────────────────────────────────────────┘
 * 
 * Crypto primitives used:
 *   crypto.generateKeyPairSync('rsa')  — Key generation
 *   crypto.createSign('RSA-SHA256')    — Signing
 *   crypto.createVerify('RSA-SHA256')  — Verification
 *   crypto.createHash('sha256')        — Hashing
 */

const crypto = require('crypto');

// ─────────────────────────────────────────────────────────────
// 1. KEY PAIR GENERATION
// ─────────────────────────────────────────────────────────────

/**
 * Generate a 2048-bit RSA key pair for a user.
 * Called once at registration. The public key is stored in the
 * database; the private key is returned to the user and NEVER stored.
 * 
 * Algorithm: RSA-2048
 *   - Provides ~112 bits of security strength
 *   - NIST-approved for use through 2030+
 *   - For higher security, increase modulusLength to 4096
 * 
 * Encoding:
 *   - Public key:  SPKI format (X.509 SubjectPublicKeyInfo), PEM
 *   - Private key: PKCS#8 format (modern standard), PEM
 * 
 * @returns {Object} { publicKey: string, privateKey: string } — PEM-encoded
 * 
 * @example
 *   const { publicKey, privateKey } = generateKeyPair();
 *   // Store publicKey in User.publicKey field
 *   // Return privateKey to user (do NOT store in DB)
 */
const generateKeyPair = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,

    publicKeyEncoding: {
      type: 'spki',    // SubjectPublicKeyInfo — standard X.509 format
      format: 'pem',   // Base64 PEM encoding for easy storage/transport
    },

    privateKeyEncoding: {
      type: 'pkcs8',   // PKCS#8 — modern, widely supported format
      format: 'pem',   // Base64 PEM encoding
    },
  });

  return { publicKey, privateKey };
};

// ─────────────────────────────────────────────────────────────
// 2. DIGITAL SIGNATURE — SIGN
// ─────────────────────────────────────────────────────────────

/**
 * Sign data with the user's RSA private key.
 * 
 * Creates a digital signature that proves:
 *   1. Authentication  — The private key holder authorized this data
 *   2. Integrity       — The data has not been modified since signing
 *   3. Non-Repudiation — The signer cannot deny they signed it
 * 
 * Process:
 *   data → JSON.stringify (sorted keys) → SHA-256 hash → RSA encrypt with private key
 * 
 * @param {Object|string} data       — Data to sign (object will be JSON-stringified with sorted keys)
 * @param {string}        privateKey — RSA private key in PEM format
 * @returns {string}      Base64-encoded RSA-SHA256 digital signature
 * 
 * @example
 *   const payload = { sender: '...', receiver: '...', amount: 100 };
 *   const signature = signData(payload, privateKey);
 */
const signData = (data, privateKey) => {
  // Normalize data to a deterministic string
  // Sorting keys ensures the same object always produces the same string
  // regardless of property insertion order
  const dataString = typeof data === 'string'
    ? data
    : JSON.stringify(data, Object.keys(data).sort());

  // Create RSA-SHA256 signer
  // Internally: SHA-256 hashes the data, then RSA encrypts the hash with private key
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(dataString);
  signer.end();

  // Produce the signature as a Base64-encoded string
  return signer.sign(privateKey, 'base64');
};

// ─────────────────────────────────────────────────────────────
// 3. DIGITAL SIGNATURE — VERIFY
// ─────────────────────────────────────────────────────────────

/**
 * Verify a digital signature against the original data and public key.
 * 
 * Process:
 *   1. Re-hash the data with SHA-256
 *   2. RSA-decrypt the signature using the public key
 *   3. Compare: if hashes match → data is authentic and untampered
 * 
 * @param {Object|string} data      — Original data that was signed
 * @param {string}        signature — Base64-encoded signature to verify
 * @param {string}        publicKey — RSA public key in PEM format (from User.publicKey)
 * @returns {boolean}     true if signature is valid, false if data was tampered
 * 
 * @example
 *   const isValid = verifySignature(payload, signature, user.publicKey);
 *   if (!isValid) throw new Error('Transaction signature verification failed');
 */
const verifySignature = (data, signature, publicKey) => {
  try {
    // Normalize data to the same deterministic string used during signing
    const dataString = typeof data === 'string'
      ? data
      : JSON.stringify(data, Object.keys(data).sort());

    // Create RSA-SHA256 verifier
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(dataString);
    verifier.end();

    // Verify: decrypts signature with public key and compares hash
    return verifier.verify(publicKey, signature, 'base64');
  } catch (error) {
    // Any failure (malformed key, corrupted signature, etc.) = invalid
    console.error('Signature verification failed:', error.message);
    return false;
  }
};

// ─────────────────────────────────────────────────────────────
// 4. SHA-256 TRANSACTION HASHING
// ─────────────────────────────────────────────────────────────

/**
 * Create a SHA-256 hash of transaction data.
 * This hash serves as the transaction's unique fingerprint
 * and is what gets stored on the blockchain for tamper detection.
 * 
 * SHA-256 properties:
 *   - Deterministic:       same input → same output (always)
 *   - Collision-resistant: practically impossible to find two different
 *                          inputs that produce the same hash
 *   - Avalanche effect:    changing a single bit in input completely
 *                          changes the output hash
 *   - One-way:             cannot reverse the hash to recover input
 * 
 * @param {Object} transactionData — Transaction payload to hash
 * @returns {string} 64-character hex-encoded SHA-256 digest
 * 
 * @example
 *   const hash = hashTransaction({ sender: '...', amount: 100 });
 *   // hash = "a3f2b7c9d1e4..." (64 hex chars)
 */
const hashTransaction = (transactionData) => {
  // Sort keys for deterministic serialization
  const dataString = JSON.stringify(
    transactionData,
    Object.keys(transactionData).sort()
  );

  return crypto
    .createHash('sha256')
    .update(dataString)
    .digest('hex');
};

// ─────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────

module.exports = {
  generateKeyPair,
  signData,
  verifySignature,
  hashTransaction,
};
