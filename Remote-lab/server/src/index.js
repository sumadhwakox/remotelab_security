require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const csrfProtection = require('./middleware/csrfProtection').csrfProtection;
const noSqlInputGuard = require('./middleware/noSqlInputGuard');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const connectDB = require('./config/db');
const User = require('./models/User');
const AuthSession = require('./models/AuthSession');
const LabSession = require('./models/LabSession');
const HelpRequest = require('./models/HelpRequest');
const Message = require('./models/Message');
const ScreenSnapshot = require('./models/ScreenSnapshot');
const { writeAuditLog } = require('./utils/auditLogger');
const { resolvePrivateFile } = require('./utils/fileSecurity');

const authRoutes = require('./routes/authRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const helpRoutes = require('./routes/helpRoutes');
const messageRoutes = require('./routes/messageRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const reportRoutes = require('./routes/reportRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const circularRoutes = require('./routes/circularRoutes');
const screenRoutes = require('./routes/screenRoutes');
const securityRoutes = require('./routes/securityRoutes');

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT || 5001);
const isProduction = process.env.NODE_ENV === 'production';

function validateSecurityEnvironment() {
  const secretNames = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'CSRF_SECRET'];
  for (const name of secretNames) {
    const value = process.env[name];
    if (!value || value.length < 32 || value.startsWith('REPLACE_WITH_')) {
      throw new Error(`${name} must be configured with a unique random value of at least 32 characters.`);
    }
  }
  if (new Set(secretNames.map((name) => process.env[name])).size !== secretNames.length) {
    throw new Error('JWT_SECRET, JWT_REFRESH_SECRET and CSRF_SECRET must all be different values.');
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI must be configured.');
}

const developmentOrigins = [
  'http://localhost:5173', 'http://127.0.0.1:5173',
  'http://localhost:5174', 'http://127.0.0.1:5174'
];
const configuredOrigins = (process.env.CLIENT_ORIGINS || '')
  .split(',').map((value) => value.trim()).filter(Boolean);
const defaultOrigins = isProduction ? [] : developmentOrigins;
const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins]);

const screensDir = path.resolve(__dirname, '../screens');
fs.mkdirSync(screensDir, { recursive: true });

app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use((req, res, next) => {
  // In production, terminate TLS at the trusted reverse proxy and set TRUST_PROXY=true.
  // Reject plaintext rather than redirecting using an untrusted Host header.
  if (isProduction && !req.secure) {
    return res.status(426).json({ message: 'HTTPS is required.' });
  }
  next();
});
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
  contentSecurityPolicy: isProduction ? undefined : false
}));
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('CORS origin not allowed'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(morgan('combined', { skip: (req) => req.url.includes('/auth/csrf') }));
app.use(noSqlInputGuard);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Request limit reached. Please try again later.' }
});
app.use('/api', apiLimiter);
app.use('/api', csrfProtection);

// Private files are served only through authenticated, ownership-checked API routes.
app.use('/api/auth', authRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/help-requests', helpRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/circulars', circularRoutes);
app.use('/api/screens', screenRoutes);
app.use('/api/security', securityRoutes);

app.get('/', (_req, res) => res.send('Remote Lab Backend Running'));
app.use((error, req, res, _next) => {
  if (error?.message === 'CORS origin not allowed') return res.status(403).json({ message: 'Request origin is not allowed.' });
  if (error?.code === 'LIMIT_FILE_SIZE' || error?.name === 'MulterError' || error?.message?.includes('Unsupported file extension')) {
    writeAuditLog(req, { action: 'assignment_upload_rejected', severity: 'medium', targetType: 'file_upload', targetId: req.params?.sessionId || '', details: { reason: String(error.message || error.code || 'Invalid upload').slice(0, 240) } });
  }
  if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Upload exceeds the 10 MB limit.' });
  if (error?.name === 'MulterError') return res.status(400).json({ message: 'Invalid upload request.' });
  if (error?.message?.includes('Unsupported file extension')) return res.status(400).json({ message: error.message });
  console.error('Unhandled request error:', error.message);
  return res.status(500).json({ message: 'Internal server error.' });
});

const io = new Server(server, {
  cors: {
    origin: Array.from(allowedOrigins),
    credentials: true,
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 4 * 1024 * 1024,
  allowEIO3: false,
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, !origin || allowedOrigins.has(origin));
  }
});
app.set('io', io);

async function socketAudit(socket, action, severity = 'medium', details = {}) {
  try {
    const SecurityAuditLog = require('./models/SecurityAuditLog');
    await SecurityAuditLog.create({
      actorId: socket.user?.id || null,
      actorRole: socket.user?.role || 'anonymous',
      action,
      severity,
      targetType: 'socket_event',
      targetId: socket.id,
      ipAddress: socket.handshake.address || 'unknown',
      userAgent: String(socket.handshake.headers['user-agent'] || '').slice(0, 500),
      details
    });
  } catch (error) {
    console.error('Socket audit failed:', error.message);
  }
}

async function canAccessLabSession(user, sessionId) {
  if (!/^[a-f\d]{24}$/i.test(String(sessionId || ''))) return false;
  const session = await LabSession.findById(sessionId).select('instructor students');
  if (!session) return false;
  if (user.role === 'admin') return session;
  if (user.role === 'instructor' && session.instructor.toString() === user.id) return session;
  if (user.role === 'student' && session.students.some((studentId) => studentId.toString() === user.id)) return session;
  return false;
}

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'], issuer: 'remote-lab', audience: 'remote-lab-api'
    });
    if (!decoded.sid || !decoded.id) return next(new Error('Invalid session token'));

    const [session, user] = await Promise.all([
      AuthSession.findOne({ _id: decoded.sid, userId: decoded.id, revokedAt: null, expiresAt: { $gt: new Date() } }),
      User.findById(decoded.id).select('_id name role isActive')
    ]);
    if (!session || !user || !user.isActive) return next(new Error('Session expired or revoked'));
    socket.user = { id: user._id.toString(), role: user.role, name: user.name, sid: session._id.toString(), tokenExp: decoded.exp };
    next();
  } catch (_error) {
    next(new Error('Invalid or expired authentication token'));
  }
});

const sessionPresence = new Map();
const userSockets = new Map();
const MAX_CHAT_LENGTH = 2000;

function allowSocketEvent(socket, ack) {
  const now = Date.now();
  const timestamps = (socket.data.eventTimestamps || []).filter((time) => now - time < 10_000);
  if (timestamps.length >= 40) {
    socket.data.eventTimestamps = timestamps;
    if (typeof ack === 'function') ack({ ok: false, message: 'Too many real-time events. Slow down.' });
    socket.emit('security:warning', { message: 'Real-time event rate limit reached.' });
    return false;
  }
  timestamps.push(now);
  socket.data.eventTimestamps = timestamps;
  return true;
}

function isSocketMember(socket, sessionId) {
  return Boolean(sessionId && socket.data.sessions?.has(String(sessionId)));
}

io.on('connection', (socket) => {
  const user = socket.user;
  socket.data.sessions = new Set();
  socket.data.eventTimestamps = [];
  socket.use(async (packet, next) => {
    try {
      if (!socket.user.tokenExp || socket.user.tokenExp * 1000 <= Date.now()) {
        socket.disconnect(true);
        return next(new Error('Access token expired. Reconnect after refreshing authentication.'));
      }
      const stillActive = await AuthSession.exists({ _id: user.sid, userId: user.id, revokedAt: null, expiresAt: { $gt: new Date() } });
      if (!stillActive) {
        socket.disconnect(true);
        return next(new Error('Authentication session was revoked.'));
      }
      const [eventName, payload] = packet;
      const sessionScopedEvents = new Set(['help:new', 'student:visibility', 'chat:message', 'chat:typing', 'screen:snapshot', 'attendance:updated']);
      if (sessionScopedEvents.has(eventName)) {
        const permitted = await canAccessLabSession(user, payload?.sessionId);
        if (!permitted) {
          await socketAudit(socket, 'socket_session_membership_denied', 'high', { eventName, sessionId: payload?.sessionId || null });
          return next(new Error('You are not authorized for this lab session.'));
        }
      }
      next();
    } catch (_error) {
      next(new Error('Could not verify socket session or membership.'));
    }
  });
  if (!userSockets.has(user.id)) userSockets.set(user.id, new Set());
  userSockets.get(user.id).add(socket.id);

  socket.on('session:join', async (payload = {}, ack) => {
    if (!allowSocketEvent(socket, ack)) return;
    const sessionId = String(payload.sessionId || '');
    try {
      const session = await canAccessLabSession(user, sessionId);
      if (!session) {
        await socketAudit(socket, 'socket_session_join_denied', 'high', { sessionId });
        if (typeof ack === 'function') ack({ ok: false, message: 'You are not allowed to join this lab session.' });
        return;
      }
      socket.join(`session:${sessionId}`);
      socket.data.sessions.add(sessionId);
      if (user.role === 'student') {
        if (!sessionPresence.has(sessionId)) sessionPresence.set(sessionId, new Set());
        sessionPresence.get(sessionId).add(user.id);
        io.to(`session:${sessionId}`).emit('presence:update', {
          sessionId, onlineStudentIds: Array.from(sessionPresence.get(sessionId))
        });
      }
      if (typeof ack === 'function') ack({ ok: true });
    } catch (error) {
      console.error('session:join error:', error.message);
      if (typeof ack === 'function') ack({ ok: false, message: 'Could not join session.' });
    }
  });

  socket.on('session:leave', (payload = {}) => {
    const sessionId = String(payload.sessionId || '');
    if (!isSocketMember(socket, sessionId)) return;
    socket.leave(`session:${sessionId}`);
    socket.data.sessions.delete(sessionId);
    const presence = sessionPresence.get(sessionId);
    if (user.role === 'student' && presence) {
      presence.delete(user.id);
      io.to(`session:${sessionId}`).emit('presence:update', { sessionId, onlineStudentIds: Array.from(presence) });
      if (!presence.size) sessionPresence.delete(sessionId);
    }
  });

  socket.on('help:new', async (payload = {}, ack) => {
    if (!allowSocketEvent(socket, ack)) return;
    const { sessionId } = payload;
    const message = typeof payload.message === 'string' ? payload.message.trim().slice(0, 2000) : '';
    if (user.role !== 'student' || !isSocketMember(socket, sessionId) || !message) {
      if (typeof ack === 'function') ack({ ok: false, message: 'Not allowed or invalid help request.' });
      return;
    }
    try {
      const help = await HelpRequest.create({ session: sessionId, student: user.id, message, priority: payload.priority === 'urgent' ? 'urgent' : 'normal' });
      const populated = await help.populate('student', 'name email').then((doc) => doc.populate('session', 'title'));
      io.to(`session:${sessionId}`).emit('help:new', populated);
      if (typeof ack === 'function') ack({ ok: true });
    } catch (error) {
      console.error('help:new error:', error.message);
      if (typeof ack === 'function') ack({ ok: false, message: 'Could not submit help request.' });
    }
  });

  socket.on('student:visibility', async (payload = {}, ack) => {
    if (!allowSocketEvent(socket, ack)) return;
    const { sessionId, studentId, hidden } = payload;
    if (user.role !== 'student' || user.id !== String(studentId) || typeof hidden !== 'boolean' || !isSocketMember(socket, sessionId)) {
      await socketAudit(socket, 'socket_visibility_event_denied', 'high', { sessionId });
      if (typeof ack === 'function') ack({ ok: false, message: 'Not allowed.' });
      return;
    }
    io.to(`session:${sessionId}`).emit('student:visibility', {
      sessionId, studentId: user.id, hidden, at: new Date().toISOString()
    });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('chat:message', async (payload = {}, ack) => {
    if (!allowSocketEvent(socket, ack)) return;
    const { sessionId } = payload;
    const content = typeof payload.content === 'string' ? payload.content.trim() : '';
    const toUserId = payload.toUserId ? String(payload.toUserId) : null;
    if (!isSocketMember(socket, sessionId) || !content || content.length > MAX_CHAT_LENGTH) {
      if (typeof ack === 'function') ack({ ok: false, message: 'Not authorized or message is invalid.' });
      return;
    }
    try {
      const session = await LabSession.findById(sessionId).select('instructor students');
      if (!session) return;
      const participants = new Set([session.instructor.toString(), ...session.students.map((id) => id.toString())]);
      if (toUserId && (!participants.has(toUserId) || !/^[a-f\d]{24}$/i.test(toUserId))) {
        await socketAudit(socket, 'socket_direct_message_denied', 'high', { sessionId, toUserId });
        if (typeof ack === 'function') ack({ ok: false, message: 'Recipient is not part of this session.' });
        return;
      }
      const message = await Message.create({ session: sessionId, from: user.id, to: toUserId, content });
      const populated = await Message.findById(message._id).populate('from', 'name role').populate('to', 'name role');
      if (toUserId) {
        const socketIds = new Set([...(userSockets.get(user.id) || []), ...(userSockets.get(toUserId) || [])]);
        socketIds.forEach((socketId) => {
          const targetSocket = io.sockets.sockets.get(socketId);
          if (targetSocket?.data.sessions?.has(String(sessionId))) {
            io.to(socketId).emit('chat:new', populated);
          }
        });
      } else {
        io.to(`session:${sessionId}`).emit('chat:new', populated);
      }
      if (typeof ack === 'function') ack({ ok: true });
    } catch (error) {
      console.error('chat:message error:', error.message);
      if (typeof ack === 'function') ack({ ok: false, message: 'Could not send message.' });
    }
  });

  socket.on('chat:typing', async (payload = {}) => {
    if (!allowSocketEvent(socket)) return;
    const { sessionId } = payload;
    const toUserId = payload.toUserId ? String(payload.toUserId) : null;
    if (!isSocketMember(socket, sessionId)) return;
    if (toUserId) {
      const session = await LabSession.findById(sessionId).select('instructor students').catch(() => null);
      if (!session) return;
      const participants = [session.instructor.toString(), ...session.students.map((id) => id.toString())];
      if (!participants.includes(toUserId)) return;
      (userSockets.get(toUserId) || new Set()).forEach((socketId) => {
        const targetSocket = io.sockets.sockets.get(socketId);
        if (targetSocket?.data.sessions?.has(String(sessionId))) {
          io.to(socketId).emit('chat:typing', { sessionId, fromUserId: user.id, toUserId });
        }
      });
    } else {
      socket.to(`session:${sessionId}`).emit('chat:typing', { sessionId, fromUserId: user.id });
    }
  });

  socket.on('screen:snapshot', async (payload = {}, ack) => {
    if (!allowSocketEvent(socket, ack)) return;
    const { sessionId, imageData } = payload;
    if (user.role !== 'student' || !isSocketMember(socket, sessionId) || typeof imageData !== 'string' || imageData.length > 2_800_000) {
      await socketAudit(socket, 'screen_snapshot_rejected', 'medium', { sessionId: sessionId || null, reason: 'role, membership or size validation failed' });
      if (typeof ack === 'function') ack({ ok: false, message: 'Not authorized or snapshot is too large.' });
      return;
    }
    const match = imageData.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      await socketAudit(socket, 'screen_snapshot_rejected', 'medium', { sessionId, reason: 'unsupported image data format' });
      if (typeof ack === 'function') ack({ ok: false, message: 'Only JPEG and PNG snapshots are supported.' });
      return;
    }
    try {
      const mimeType = match[1] === 'png' ? 'image/png' : 'image/jpeg';
      const buffer = Buffer.from(match[2], 'base64');
      const validPng = mimeType === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const validJpeg = mimeType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      if (!validPng && !validJpeg) {
        await socketAudit(socket, 'screen_snapshot_rejected', 'medium', { sessionId, reason: 'image signature mismatch' });
        if (typeof ack === 'function') ack({ ok: false, message: 'Snapshot content does not match its image type.' });
        return;
      }
      const session = await canAccessLabSession(user, sessionId);
      if (!session) {
        await socketAudit(socket, 'screen_snapshot_upload_denied', 'high', { sessionId });
        if (typeof ack === 'function') ack({ ok: false, message: 'Not allowed.' });
        return;
      }
      const extension = mimeType === 'image/png' ? '.png' : '.jpg';
      const storageKey = `${crypto.randomUUID()}${extension}`;
      const target = path.resolve(screensDir, storageKey);
      await fs.promises.writeFile(target, buffer, { flag: 'wx', mode: 0o600 });
      const snapshot = await ScreenSnapshot.create({
        student: user.id, session: sessionId, imageUrl: '', storageKey, mimeType, takenAt: new Date()
      });
      snapshot.imageUrl = `/screens/${snapshot._id}`;
      await snapshot.save();
      io.to(`session:${sessionId}`).emit('screen:update', {
        _id: snapshot._id, studentId: user.id, sessionId,
        imageUrl: snapshot.imageUrl, takenAt: snapshot.takenAt
      });
      await socketAudit(socket, 'screen_snapshot_uploaded', 'info', { sessionId, snapshotId: snapshot._id });
      if (typeof ack === 'function') ack({ ok: true });
    } catch (error) {
      console.error('screen:snapshot error:', error.message);
      if (typeof ack === 'function') ack({ ok: false, message: 'Could not save screen snapshot.' });
    }
  });

  socket.on('attendance:updated', async (payload = {}) => {
    if (!allowSocketEvent(socket)) return;
    const { sessionId } = payload;
    if (!isSocketMember(socket, sessionId) || !['instructor', 'admin'].includes(user.role)) return;
    const session = await LabSession.findById(sessionId).select('instructor').catch(() => null);
    if (!session || (user.role === 'instructor' && session.instructor.toString() !== user.id)) return;
    io.to(`session:${sessionId}`).emit('attendance:updated', { sessionId });
  });

  socket.on('disconnect', () => {
    const userSet = userSockets.get(user.id);
    if (userSet) {
      userSet.delete(socket.id);
      if (userSet.size === 0) userSockets.delete(user.id);
    }
    if (user.role === 'student') {
      for (const sessionId of socket.data.sessions || []) {
        const presence = sessionPresence.get(sessionId);
        if (!presence) continue;
        const anotherSocketInSameRoom = Array.from(userSockets.get(user.id) || []).some((id) => {
          const activeSocket = io.sockets.sockets.get(id);
          return activeSocket?.data.sessions?.has(sessionId);
        });
        if (!anotherSocketInSameRoom) presence.delete(user.id);
        io.to(`session:${sessionId}`).emit('presence:update', { sessionId, onlineStudentIds: Array.from(presence) });
        if (!presence.size) sessionPresence.delete(sessionId);
      }
    }
  });
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Stop the existing backend or change PORT.`);
  else console.error('Server error:', error.message);
  process.exit(1);
});

try {
  validateSecurityEnvironment();
} catch (error) {
  console.error('Security configuration error:', error.message);
  process.exit(1);
}

connectDB().then(() => {
  server.listen(PORT, () => console.log(`Remote Lab API and Socket.IO listening on port ${PORT}`));
}).catch((error) => {
  console.error('Could not start Remote Lab server:', error.message);
  process.exit(1);
});
