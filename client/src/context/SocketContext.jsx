import { useEffect, useState } from 'react';
import { getStoredToken } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useAuth } from '../hooks/useAuth';
import { SocketContext } from './socketContextValue';

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) {
      disconnectSocket();
      return undefined;
    }

    const activeSocket = connectSocket(token);

    function handleConnect() {
      setSocket(activeSocket);
      setConnected(true);
    }

    function handleDisconnect() {
      setConnected(false);
    }

    activeSocket.on('connect', handleConnect);
    activeSocket.on('disconnect', handleDisconnect);

    if (activeSocket.connected) {
      Promise.resolve().then(handleConnect);
    } else {
      Promise.resolve().then(() => setSocket(activeSocket));
    }

    return () => {
      activeSocket.off('connect', handleConnect);
      activeSocket.off('disconnect', handleDisconnect);
      setConnected(false);
      setSocket(null);
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket, connected }}>
      {children}
    </SocketContext.Provider>
  );
}
