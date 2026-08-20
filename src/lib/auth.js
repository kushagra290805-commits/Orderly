const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function comparePassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Keep the cookie lifetime in sync with the token ("7d" → 7 * 24 * 60 * 60 seconds)
function getCookieMaxAge() {
  const match = JWT_EXPIRES_IN.match(/^(\d+)d$/);
  return match ? parseInt(match[1], 10) * 24 * 60 * 60 : 7 * 24 * 60 * 60;
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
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
