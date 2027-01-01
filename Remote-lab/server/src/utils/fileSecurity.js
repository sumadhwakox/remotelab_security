const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MIME_BY_EXT = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'],
  '.zip': ['application/zip', 'application/x-zip-compressed'],
  '.txt': ['text/plain'],
  '.csv': ['text/csv', 'application/vnd.ms-excel', 'text/plain'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg']
};

function detectFileType(buffer, extension) {
  if (extension === '.pdf' && buffer.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (['.docx', '.zip'].includes(extension) && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) return 'application/zip';
  if (extension === '.png' && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (['.jpg', '.jpeg'].includes(extension) && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (['.txt', '.csv'].includes(extension) && buffer.length && !buffer.includes(0)) return extension === '.csv' ? 'text/csv' : 'text/plain';
  return null;
}

function validateAssignmentFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) throw new Error('No file uploaded.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('File exceeds the 10 MB upload limit.');
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(MIME_BY_EXT, extension)) {
    throw new Error('Unsupported file type. Allowed: PDF, DOCX, ZIP, TXT, CSV, PNG, JPG.');
  }
  const detectedMime = detectFileType(file.buffer, extension);
  if (!detectedMime) throw new Error('File content does not match its extension or is not a supported format.');
  const declaredMime = String(file.mimetype || '').toLowerCase();
  const allowedMimes = MIME_BY_EXT[extension];
  if (declaredMime && declaredMime !== 'application/octet-stream' && !allowedMimes.includes(declaredMime)) {
    throw new Error('Declared MIME type does not match the allowed file type.');
  }
  return { extension, mimeType: detectedMime };
}

async function scanWithClamAV(buffer) {
  if (process.env.CLAMAV_SCAN_ENABLED !== 'true') {
    if (process.env.REQUIRE_CLAMAV === 'true') throw new Error('ClamAV is required but scanning is not enabled.');
    return { status: 'not_enabled' };
  }
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'remote-lab-scan-'));
  const tempPath = path.join(tempDir, crypto.randomUUID());
  try {
    await fsp.writeFile(tempPath, buffer, { mode: 0o600, flag: 'wx' });
    const command = process.env.CLAMAV_COMMAND || 'clamscan';
    try {
      await execFileAsync(command, ['--no-summary', tempPath], { timeout: 30_000, windowsHide: true });
      return { status: 'clean' };
    } catch (error) {
      if (error.code === 1) return { status: 'infected' };
      if (error.code === 'ENOENT') {
        if (process.env.REQUIRE_CLAMAV === 'true') throw new Error('ClamAV is required but the scanner command is not installed.');
        return { status: 'scanner_unavailable' };
      }
      throw new Error('ClamAV scan could not be completed.');
    }
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

async function savePrivateFile(directory, buffer, extension) {
  await fsp.mkdir(directory, { recursive: true });
  const storageKey = `${crypto.randomUUID()}${extension}`;
  const absolutePath = path.resolve(directory, storageKey);
  if (!absolutePath.startsWith(path.resolve(directory) + path.sep)) throw new Error('Invalid storage path.');
  await fsp.writeFile(absolutePath, buffer, { mode: 0o600, flag: 'wx' });
  return { storageKey, absolutePath, sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
}

function resolvePrivateFile(directory, storageKey) {
  if (!storageKey || path.basename(storageKey) !== storageKey) return null;
  const resolvedDir = path.resolve(directory);
  const candidate = path.resolve(resolvedDir, storageKey);
  return candidate.startsWith(resolvedDir + path.sep) ? candidate : null;
}

module.exports = { MAX_UPLOAD_BYTES, validateAssignmentFile, scanWithClamAV, savePrivateFile, resolvePrivateFile };
