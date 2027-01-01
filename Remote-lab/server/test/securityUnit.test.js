const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validateAssignmentFile, resolvePrivateFile, MAX_UPLOAD_BYTES } = require('../src/utils/fileSecurity');
const noSqlInputGuard = require('../src/middleware/noSqlInputGuard');

function fakeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('accepts a PDF whose file signature matches its extension and MIME type', () => {
  const file = {
    originalname: 'assignment.pdf',
    mimetype: 'application/pdf',
    size: 9,
    buffer: Buffer.from('%PDF-1.7')
  };
  assert.deepEqual(validateAssignmentFile(file), { extension: '.pdf', mimeType: 'application/pdf' });
});

test('rejects a mismatched file signature even when the extension is allowed', () => {
  const file = {
    originalname: 'image.png',
    mimetype: 'image/png',
    size: 6,
    buffer: Buffer.from('notpng')
  };
  assert.throws(() => validateAssignmentFile(file), /does not match/);
});

test('rejects oversized assignment uploads', () => {
  const file = { originalname: 'work.txt', mimetype: 'text/plain', size: MAX_UPLOAD_BYTES + 1, buffer: Buffer.from('x') };
  assert.throws(() => validateAssignmentFile(file), /10 MB/);
});

test('private storage resolver rejects path traversal', () => {
  const directory = path.resolve('private-uploads-test');
  assert.equal(resolvePrivateFile(directory, '../secret.txt'), null);
  assert.equal(resolvePrivateFile(directory, 'safe-file.pdf'), path.join(directory, 'safe-file.pdf'));
});

test('NoSQL request guard rejects MongoDB operator keys', () => {
  const req = { body: { email: { $ne: null } } };
  const res = fakeResponse();
  let calledNext = false;
  noSqlInputGuard(req, res, () => { calledNext = true; });
  assert.equal(calledNext, false);
  assert.equal(res.statusCode, 400);
});

test('NoSQL request guard allows ordinary application data', () => {
  const req = { body: { email: 'student@example.com', message: 'Please help me with the lab.' } };
  const res = fakeResponse();
  let calledNext = false;
  noSqlInputGuard(req, res, () => { calledNext = true; });
  assert.equal(calledNext, true);
});
