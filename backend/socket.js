const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { ALLOWED_ORIGINS, isAllowedOrigin } = require('./utils/allowedOrigins');
const { roomOf, findChatPost, chatPostIdsOf } = require('./utils/groupChat');
const { markRead } = require('./utils/chatReads');
const User = require('./models/User');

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

    // My name, for "… is typing" and "Seen by …"
    User.findById(socket.user.id)
      .select('name')
      .lean()
      .then((u) => {
        socket.user.name = u?.name || 'Someone';
      })
      .catch((err) => console.error(err));
    const who = () => ({ id: socket.user.id, name: socket.user.name || 'Someone' });

    // Only people in a post's chat may send typing or read news to it. Being in the room is the quick
    // check (joined on connect, on Interested and on group:join; Leave takes it away); right after
    // pressing Interested the room may lag, so fall back to the same check as group:join.
    const inChat = async (postId) => {
      if (socket.rooms.has(roomOf(postId))) return true;
      if (!(await findChatPost(postId, socket.user.id))) return false;
      socket.join(roomOf(postId));
      return true;
    };

    // Typing in a post's chat: typing = true while typing (sent every couple of seconds),
    // false when they stop or send. Everyone else in the room sees "… is typing".
    socket.on('group:typing', async (postId, typing) => {
      try {
        if (!(await inChat(postId))) return;
        socket.to(roomOf(postId)).emit('group:typing', { post: String(postId), user: who(), typing: Boolean(typing) });
      } catch (err) {
        console.error(err);
      }
    });

    // I've read a post's chat up to this message: save it, and tell the room for "Seen by"
    socket.on('group:read', async (postId, messageId) => {
      try {
        if (!(await inChat(postId))) return;
        const lastRead = await markRead(postId, socket.user.id, messageId);
        if (lastRead) io.to(roomOf(postId)).emit('group:seen', { post: String(postId), user: who(), lastRead });
      } catch (err) {
        console.error(err);
      }
    });

    // Closing the tab mid-sentence: stop showing me as typing in my chats
    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith(roomOf(''))) {
          socket.to(room).emit('group:typing', { post: room.slice(roomOf('').length), user: who(), typing: false });
        }
      }
    });

    socket.on('disconnect', (reason) =>
      console.log(`Socket disconnected: user ${socket.user.id} (${reason})`)
    );
  });

  return io;
};