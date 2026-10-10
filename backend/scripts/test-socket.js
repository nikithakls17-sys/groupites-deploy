// Checks the socket auth: a valid JWT connects, missing/bad tokens are rejected.
// Run with the server up:  npm run test:socket
require('dotenv').config();
const jwt = require('jsonwebtoken');
const { io } = require('socket.io-client');

const URL = `http://localhost:${process.env.PORT}`;

function tryConnect(label, auth) {
  return new Promise((resolve) => {
    const socket = io(URL, { auth, reconnection: false, timeout: 5000 });
    socket.on('connect', () => {
      console.log(`${label}: CONNECTED (${socket.id})`);
      socket.disconnect();
      resolve(true);
    });
    socket.on('connect_error', (err) => {
      console.log(`${label}: REJECTED - ${err.message}`);
      resolve(false);
    });
  });
}

(async () => {
  const validToken = jwt.sign({ id: 'test-user-123' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const forgedToken = jwt.sign({ id: 'hacker' }, 'wrong-secret');

  const results = [
    (await tryConnect('Valid token  ', { token: validToken })) === true,
    (await tryConnect('No token     ', {})) === false,
    (await tryConnect('Garbage token', { token: 'not-a-jwt' })) === false,
    (await tryConnect('Forged token ', { token: forgedToken })) === false,
  ];

  const passed = results.every(Boolean);
  console.log(passed ? '\nAll checks passed' : '\nSome checks FAILED');
  process.exit(passed ? 0 : 1);
})();
