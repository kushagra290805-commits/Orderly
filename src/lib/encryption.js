const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const LEGACY_ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 12;
const LEGACY_IV_LENGTH = 16;

function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error('ENCRYPTION_KEY must be a 32-byte hex string (64 hex characters)');
  }
  return Buffer.from(key, 'hex');
}

// Format: gcm:<iv>:<authTag>:<ciphertext>
function encrypt(text) {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error('encrypt() requires a non-empty string');
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `gcm:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

// Legacy two-part CBC payloads written before the GCM migration.
function decryptLegacyCbc(encryptedText, key) {
  const [ivHex, encrypted] = encryptedText.split(':');
  if (!ivHex || !encrypted) {
    throw new Error('Malformed encrypted value');
  }
  const iv = Buffer.from(ivHex, 'hex');
  if (iv.length !== LEGACY_IV_LENGTH) {
    throw new Error('Malformed encrypted value: bad IV length');
  }
  const decipher = crypto.createDecipheriv(LEGACY_ALGORITHM, key, iv);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function decrypt(encryptedText) {
  if (typeof encryptedText !== 'string' || !encryptedText) {
    throw new Error('decrypt() requires a non-empty string');
  }
  const key = getEncryptionKey();

  if (!encryptedText.startsWith('gcm:')) {
    return decryptLegacyCbc(encryptedText, key);
  }

  const [, ivHex, authTagHex, encrypted] = encryptedText.split(':');
  if (!ivHex || !authTagHex || !encrypted) {
    throw new Error('Malformed encrypted value');
  }

  const iv = Buffer.from(ivHex, 'hex');
  if (iv.length !== IV_LENGTH) {
    throw new Error('Malformed encrypted value: bad IV length');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function isLegacyCiphertext(encryptedText) {
  return typeof encryptedText === 'string' && !encryptedText.startsWith('gcm:');
}

module.exports = { encrypt, decrypt, isLegacyCiphertext };
