import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../services/urls';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const [socket, setSocket] = useState(null);
  const { user } = useAuth();

  useEffect(() => {
    const token = sessionStorage.getItem('accessToken');
    if (!token || !user) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return;
    }

    const socketUrl = getSocketUrl();
    console.log('Connexion Socket.io vers :', socketUrl);

    const newSocket = io(socketUrl, {
      auth: { token },
      // On laisse le client démarrer en polling puis basculer en websocket (plus stable derrière Nginx)
      transports: ['polling', 'websocket'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    newSocket.on('connect', () => {
      console.log('✅ Socket connecté avec ID:', newSocket.id);
    });

    newSocket.on('connect_error', (err) => {
      console.error('❌ Erreur de connexion Socket.io:', err.message);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [user?.id]);

  return (
    <SocketContext.Provider value={{ socket }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
