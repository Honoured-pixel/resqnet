import { io, Socket } from 'socket.io-client';
import { mobileEnv } from './env';

let mobileSocket: Socket | null = null;

export function connectMobileSocket(accessToken: string): Socket {
  if (mobileSocket) {
    mobileSocket.disconnect();
  }
  mobileSocket = io(`${mobileEnv.socketUrl}/realtime`, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 2000,
  });
  return mobileSocket;
}

export function disconnectMobileSocket(): void {
  if (mobileSocket) {
    mobileSocket.disconnect();
    mobileSocket = null;
  }
}

export function getMobileSocket(): Socket | null {
  return mobileSocket;
}
