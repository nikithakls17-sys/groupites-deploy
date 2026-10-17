import { io } from 'socket.io-client';

// One shared Socket.io connection for the logged-in user.
// Same origin in dev; vite.config.js proxies /socket.io to the backend.
let socket = null;
let socketToken = null;

// Returns the connected socket, or null when logged out.
// Reconnects with the new token if the user logged in as someone else.
export function getSocket() {
  const token = window.localStorage.getItem('groupites-token');
  if (!token) {
    disconnectSocket();
    return null;
  }
  if (socket && socketToken === token) return socket;

  disconnectSocket();
  socketToken = token;
  socket = io({ auth: { token } });
  return socket;
}

export function disconnectSocket() {
  if (socket) socket.disconnect();
  socket = null;
  socketToken = null;
}
