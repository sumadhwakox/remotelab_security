const crypto = require('crypto');

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function getDeviceDetails(req) {
  const userAgent = String(req.get('user-agent') || '').slice(0, 500);
  let browser = 'Unknown browser';
  if (/edg\//i.test(userAgent)) browser = 'Microsoft Edge';
  else if (/chrome\//i.test(userAgent) && !/edg\//i.test(userAgent)) browser = 'Google Chrome';
  else if (/firefox\//i.test(userAgent)) browser = 'Mozilla Firefox';
  else if (/safari\//i.test(userAgent) && !/chrome\//i.test(userAgent)) browser = 'Safari';

  let deviceName = 'Desktop device';
  if (/android/i.test(userAgent)) deviceName = 'Android device';
  else if (/iphone|ipad|ipod/i.test(userAgent)) deviceName = 'Apple mobile device';
  else if (/windows/i.test(userAgent)) deviceName = 'Windows device';
  else if (/macintosh|mac os/i.test(userAgent)) deviceName = 'Mac device';
  else if (/linux/i.test(userAgent)) deviceName = 'Linux device';

  return {
    browser,
    deviceName,
    userAgent,
    ipAddress: req.ip || req.socket?.remoteAddress || 'unknown'
  };
}

module.exports = { hashToken, getDeviceDetails };
