import { io, Socket } from 'socket.io-client';
import { webEnv } from './env';

let socketInstance: Socket | null = null;

export function connectRealtimeSocket(accessToken: string): Socket {
  if (socketInstance) {
    socketInstance.disconnect();
  }

  socketInstance = io(`${webEnv.socketUrl}/realtime`, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1500,
  });

  return socketInstance;
}

export function disconnectRealtimeSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function getRealtimeSocket(): Socket | null {
  return socketInstance;
}
