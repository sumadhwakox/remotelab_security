const test = require('node:test');
const assert = require('node:assert/strict');

process.env.CSRF_SECRET = 'test-only-csrf-secret-for-unit-tests';
const {
  createCsrfToken,
  isValidCsrfToken,
  csrfProtection
} = require('../src/middleware/csrfProtection');

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function runMiddleware({ method = 'POST', origin = 'http://localhost:5173', cookieToken, headerToken }) {
  const req = {
    method,
    cookies: cookieToken ? { csrfToken: cookieToken } : {},
    headers: { origin, 'x-csrf-token': headerToken },
    get(name) { return this.headers[name.toLowerCase()]; }
  };
  const res = makeResponse();
  let calledNext = false;
  csrfProtection(req, res, () => { calledNext = true; });
  return { res, calledNext };
}

test('creates a cryptographically signed CSRF token', () => {
  const token = createCsrfToken();
  assert.equal(isValidCsrfToken(token), true);
  assert.equal(isValidCsrfToken(`${token}tampered`), false);
});

test('allows safe methods without a CSRF token', () => {
  const result = runMiddleware({ method: 'GET' });
  assert.equal(result.calledNext, true);
  assert.equal(result.res.statusCode, 200);
});

test('rejects state-changing requests without a CSRF token', () => {
  const result = runMiddleware({ cookieToken: undefined, headerToken: undefined });
  assert.equal(result.calledNext, false);
  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.code, 'CSRF_TOKEN_INVALID');
});

test('accepts matching signed cookie and header from a trusted origin', () => {
  const token = createCsrfToken();
  const result = runMiddleware({ cookieToken: token, headerToken: token });
  assert.equal(result.calledNext, true);
});

test('rejects a request from an untrusted origin', () => {
  const token = createCsrfToken();
  const result = runMiddleware({
    origin: 'https://attacker.example',
    cookieToken: token,
    headerToken: token
  });
  assert.equal(result.calledNext, false);
  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.code, 'CSRF_ORIGIN_REJECTED');
});
