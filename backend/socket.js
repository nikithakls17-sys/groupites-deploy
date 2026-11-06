const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { ALLOWED_ORIGINS, isAllowedOrigin } = require('./utils/allowedOrigins');

// Real-time server. Clients connect with: io(URL, { auth: { token } })
module.exports = function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: ALLOWED_ORIGINS },
    // WebSockets skip CORS, so check the Origin here too
    allowRequest: (req, done) => done(null, isAllowedOrigin(req.headers.origin)),
  });

  // Same check as middleware/auth.js: reject anyone without a valid JWT
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token provided'));

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = { id: decoded.id };
      next();
    } catch (err) {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: user ${socket.user.id} (${socket.id})`);
    // Personal room so we can send events to a specific user (e.g. "message:new")
    socket.join(`user:${socket.user.id}`);

    socket.on('disconnect', (reason) =>
      console.log(`Socket disconnected: user ${socket.user.id} (${reason})`)
    );
  });

  return io;
};
