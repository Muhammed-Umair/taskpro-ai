import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';

let socket = null;

export const initSocket = (userId, role) => {
  const token = localStorage.getItem('tp_token');
  if (!token) return null;

  if (!socket) {
    socket = io(API_BASE_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1200
    });

    socket.on('connect', () => {
      if (userId) {
        socket.emit('join:user', { userId, role });
      }
    });
  } else {
    socket.auth = { token };
    if (!socket.connected) {
      socket.connect();
    } else if (userId) {
      socket.emit('join:user', { userId, role });
    }
  }
  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = (userId) => {
  if (socket) {
    if (userId) socket.emit('leave:user', userId);
    socket.disconnect();
    socket = null;
  }
};
