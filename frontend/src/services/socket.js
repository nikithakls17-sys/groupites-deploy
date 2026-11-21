import { io } from 'socket.io-client';
import { API_URL } from '../utils/api';

// One shared Socket.io connection for the logged-in user.
// Live site: the backend's URL (VITE_API_URL). Dev: same origin; vite.config.js proxies /socket.io.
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
  socket = API_URL ? io(API_URL, { auth: { token } }) : io({ auth: { token } });
  return socket;
}

export function disconnectSocket() {
  if (socket) socket.disconnect();
  socket = null;
  socketToken = null;
}
