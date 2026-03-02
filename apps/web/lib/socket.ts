import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export const getSocket = (): Socket => {
  if (socket) return socket;
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:4000";
  socket = io(wsUrl, {
    path: "/api/ws",
    transports: ["websocket"]
  });
  return socket;
};
