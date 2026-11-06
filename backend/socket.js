const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { ALLOWED_ORIGINS, isAllowedOrigin } = require('./utils/allowedOrigins');
const { roomOf, findChatPost, chatPostIdsOf } = require('./utils/groupChat');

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

    // Join the group chat of every post I wrote or pressed Interested on
    chatPostIdsOf(socket.user.id)
      .then((ids) => ids.forEach((id) => socket.join(roomOf(id))))
      .catch((err) => console.error(err));

    // Open a group chat: ask to be in a post's room (checked every time)
    socket.on('group:join', async (postId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!(await findChatPost(postId, socket.user.id))) {
          return reply({ ok: false, message: 'You are not in this group chat' });
        }
        socket.join(roomOf(postId));
        reply({ ok: true });
      } catch (err) {
        console.error(err);
        reply({ ok: false, message: 'Could not join the chat' });
      }
    });

    socket.on('disconnect', (reason) =>
      console.log(`Socket disconnected: user ${socket.user.id} (${reason})`)
    );
  });

  return io;
};