const jwt = require('jsonwebtoken');
const { config } = require('../config');
const Admin = require('../models/Admin');

const AUTH_COOKIE_NAME = 'mc_auth_token';

function extractJwtToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return req.cookies[AUTH_COOKIE_NAME];
  }
  return null;
}

function signAuthToken(admin) {
  return jwt.sign(
    { sub: String(admin._id), email: admin.email, role: admin.role, name: admin.name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
  });
}

async function requireAuth(req, res, next) {
  try {
    const token = extractJwtToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const payload = jwt.verify(token, config.jwtSecret);
    const admin = await Admin.findById(payload.sub).lean();
    if (!admin) {
      clearAuthCookie(res);
      return res.status(401).json({ error: 'Session is no longer valid. Please sign in again.' });
    }
    req.admin = admin;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

module.exports = {
  AUTH_COOKIE_NAME,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
};
