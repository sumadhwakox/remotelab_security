// CSRF protection using a signed double-submit cookie.
// The cookie is HttpOnly; the matching token is returned once in the JSON body
// and held in frontend memory for the custom X-CSRF-Token request header.
const crypto = require('crypto');

const COOKIE_NAME = 'csrfToken';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const DEVELOPMENT_TRUSTED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174'
];

function getSecret() {
  return process.env.CSRF_SECRET || '';
}

function getTrustedOrigins() {
  const configured = (process.env.CSRF_TRUSTED_ORIGINS || process.env.CLIENT_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const defaults = process.env.NODE_ENV === 'production' ? [] : DEVELOPMENT_TRUSTED_ORIGINS;
  return new Set([...defaults, ...configured]);
}

function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createCsrfToken(secret = getSecret()) {
  if (!secret) {
    throw new Error('CSRF_SECRET must be configured.');
  }
  const nonce = crypto.randomBytes(32).toString('hex');
  const signature = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  return `${nonce}.${signature}`;
}

function isValidCsrfToken(token, secret = getSecret()) {
  if (typeof token !== 'string' || !secret) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, suppliedSignature] = parts;
  if (!/^[a-f0-9]{64}$/i.test(nonce) || !/^[a-f0-9]{64}$/i.test(suppliedSignature)) {
    return false;
  }
  const expectedSignature = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  return safeEqual(suppliedSignature, expectedSignature);
}

function issueCsrfToken(_req, res) {
  try {
    const token = createCsrfToken();
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api',
      maxAge: 2 * 60 * 60 * 1000
    });
    res.set('Cache-Control', 'no-store');
    return res.json({ csrfToken: token });
  } catch (error) {
    console.error('CSRF token configuration error:', error.message);
    return res.status(500).json({ message: 'Security token service is not configured' });
  }
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  if (origin && !getTrustedOrigins().has(origin)) {
    return res.status(403).json({
      code: 'CSRF_ORIGIN_REJECTED',
      message: 'Request origin is not trusted.'
    });
  }

  const cookieToken = req.cookies?.[COOKIE_NAME];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken) || !isValidCsrfToken(headerToken)) {
    return res.status(403).json({
      code: 'CSRF_TOKEN_INVALID',
      message: 'CSRF validation failed. Refresh the page and try again.'
    });
  }

  return next();
}

module.exports = {
  COOKIE_NAME,
  csrfProtection,
  issueCsrfToken,
  createCsrfToken,
  isValidCsrfToken
};
