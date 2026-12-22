const crypto = require('crypto');

/**
 * Generates a cryptographically secure, URL-safe unique QR token (192 bits entropy).
 */
function generateSecureQrToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Hashes a QR token for non-reversible audit logging.
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

/**
 * Builds a zero-padded registration ID, e.g., TECH-001, TECH-130.
 */
function formatRegistrationId(prefix, sequenceNumber) {
  const num = String(sequenceNumber).padStart(3, '0');
  return `${prefix}-${num}`;
}

/**
 * Extracts a raw QR token from either a full scan URL (`https://.../scan?t=TOKEN`)
 * or a raw token string.
 */
function extractTokenFromScanPayload(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return '';

  // Try parsing as URL first (handles native phone QR scans pointing to /scan?t=TOKEN)
  if (/^https?:\/\//i.test(raw) || raw.includes('?t=') || raw.includes('&t=')) {
    try {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://placeholder.local${raw.startsWith('/') ? '' : '/'}${raw}`;
      const url = new URL(normalized);
      const t = url.searchParams.get('t') || url.searchParams.get('token');
      if (t) return t.trim();
    } catch {
      // Fall through to regex extraction
    }
    const match = raw.match(/[?&](?:t|token)=([A-Za-z0-9_-]{10,128})/);
    if (match) return match[1];
  }

  return raw;
}

/**
 * Resolves the public base URL used inside generated QR codes so they work on Render
 * and locally without hardcoding localhost into production QR codes.
 */
function resolvePublicBaseUrl(req, configuredPublicUrl) {
  if (configuredPublicUrl) {
    return configuredPublicUrl.replace(/\/+$/, '');
  }
  if (!req) return 'http://localhost:5000';
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = protoHeader ? String(protoHeader).split(',')[0].trim() : req.protocol;
  const hostHeader = req.headers['x-forwarded-host'];
  const host = hostHeader ? String(hostHeader).split(',')[0].trim() : req.get('host');
  return `${proto}://${host}`.replace(/\/+$/, '');
}

/**
 * Creates a safe filename slug from a technician name.
 */
function safeFilename(value, fallback = 'technician') {
  const cleaned = String(value || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return cleaned || fallback;
}

module.exports = {
  generateSecureQrToken,
  hashToken,
  formatRegistrationId,
  extractTokenFromScanPayload,
  resolvePublicBaseUrl,
  safeFilename,
};
