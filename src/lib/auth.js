const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const BCRYPT_ROUNDS = 12;
const MIN_SECRET_LENGTH = 32;

// Resolved lazily so importing this module during build never throws, but any
// request that actually signs or verifies a token fails loudly on misconfig.
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!secret) {
    if (isProduction) {
      throw new Error(
        'JWT_SECRET is not set. Refusing to fall back to a public development secret.'
      );
    }
    return 'dev-secret-key';
  }

  if (isProduction && secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production.`
    );
  }

  return secret;
}

// Async so hashing never blocks the event loop for other in-flight requests.
function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signToken(payload) {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

// Keep the cookie lifetime in sync with the token ("7d" → 7 * 24 * 60 * 60 seconds)
function getCookieMaxAge() {
  const match = JWT_EXPIRES_IN.match(/^(\d+)d$/);
  return match ? parseInt(match[1], 10) * 24 * 60 * 60 : 7 * 24 * 60 * 60;
}

function verifyToken(token) {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
}

function getTokenFromHeaders(headers) {
  // Check cookie first, then Authorization header
  const cookieHeader = headers.cookie || '';
  const cookieMatch = cookieHeader.match(/token=([^;]+)/);
  if (cookieMatch) return cookieMatch[1];

  const authHeader = headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) return authHeader.slice(7);

  return null;
}

module.exports = {
  hashPassword,
  comparePassword,
  signToken,
  verifyToken,
  getTokenFromHeaders,
  getCookieMaxAge,
};
