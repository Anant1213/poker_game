import http from "node:http";
import path from "node:path";
import cors from "cors";
import express, { type Request } from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { Server as SocketIoServer } from "socket.io";
import { io as socketIoClient } from "socket.io-client";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "api" }
});

const port = Number.parseInt(process.env.API_PORT ?? "4000", 10);
const host = process.env.API_HOST ?? "0.0.0.0";
const engineUrl = process.env.ENGINE_URL ?? "http://localhost:4100";

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(
  pinoHttp({
    logger,
    autoLogging: true
  })
);

const proxyRequest = async (req: Request, path: string) => {
  const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  try {
    const response = await fetch(`${engineUrl}${path}${query}`, {
      method: req.method,
      headers: {
        "Content-Type": "application/json"
      },
      body:
        req.method === "GET" || req.method === "HEAD"
          ? undefined
          : JSON.stringify(req.body ?? {})
    });

    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { raw: text };
      }
    }

    return {
      status: response.status,
      body
    };
  } catch (error) {
    return {
      status: 502,
      body: {
        error: "upstream_unreachable",
        upstream: engineUrl,
        path: `${path}${query}`,
        detail: error instanceof Error ? error.message : "fetch_failed"
      }
    };
  }
};

app.get("/health", (_req, res) => {
  res.json({ status: "ok", uptimeSec: Math.floor(process.uptime()) });
});

app.get("/api/tables", async (req, res) => {
  const result = await proxyRequest(req, "/tables");
  res.status(result.status).json(result.body);
});

app.get("/api/tables/:tableId", async (req, res) => {
  const result = await proxyRequest(req, `/tables/${req.params.tableId}`);
  res.status(result.status).json(result.body);
});

app.post("/api/tables/:tableId/start-hand", async (req, res) => {
  const result = await proxyRequest(req, `/tables/${req.params.tableId}/start-hand`);
  res.status(result.status).json(result.body);
});

app.get("/api/tables/:tableId/hands", async (req, res) => {
  const result = await proxyRequest(req, `/tables/${req.params.tableId}/hands`);
  res.status(result.status).json(result.body);
});

app.get("/api/hands/:handId", async (req, res) => {
  const result = await proxyRequest(req, `/hands/${req.params.handId}`);
  res.status(result.status).json(result.body);
});

app.get("/api/hands/:handId/replay", async (req, res) => {
  const result = await proxyRequest(req, `/hands/${req.params.handId}/replay`);
  res.status(result.status).json(result.body);
});

app.get("/api/leaderboard", async (req, res) => {
  const result = await proxyRequest(req, "/leaderboard");
  res.status(result.status).json(result.body);
});

const io = new SocketIoServer(server, {
  path: "/api/ws",
  cors: {
    origin: "*"
  }
});

const engineSocket = socketIoClient(engineUrl, {
  path: "/ws",
  transports: ["websocket"],
  reconnection: true
});

const roomCounts = new Map<string, number>();

engineSocket.on("connect", () => {
  logger.info("connected to engine websocket");
  for (const room of roomCounts.keys()) {
    const tableId = room.replace("tables:", "");
    engineSocket.emit("subscribe_table", tableId);
  }
});

engineSocket.on("table_event", (event: unknown) => {
  const tableId = (event as { tableId?: string })?.tableId;
  if (!tableId) return;
  io.to(`tables:${tableId}`).emit("table_event", event);
});

engineSocket.on("table_snapshot", (snapshot: unknown) => {
  const tableId = (snapshot as { tableId?: string })?.tableId;
  if (!tableId) return;
  io.to(`tables:${tableId}`).emit("table_snapshot", snapshot);
});

io.on("connection", (socket) => {
  socket.on("subscribe_table", (tableId: string) => {
    if (!tableId) return;

    const room = `tables:${tableId}`;
    socket.join(room);

    const prev = roomCounts.get(room) ?? 0;
    roomCounts.set(room, prev + 1);
    if (prev === 0) {
      engineSocket.emit("subscribe_table", tableId);
    }
  });

  socket.on("unsubscribe_table", (tableId: string) => {
    if (!tableId) return;

    const room = `tables:${tableId}`;
    socket.leave(room);

    const prev = roomCounts.get(room) ?? 0;
    const next = Math.max(prev - 1, 0);
    if (next === 0) {
      roomCounts.delete(room);
      engineSocket.emit("unsubscribe_table", tableId);
    } else {
      roomCounts.set(room, next);
    }
  });

  socket.on("disconnect", () => {
    for (const room of socket.rooms) {
      if (!room.startsWith("tables:")) continue;
      const prev = roomCounts.get(room) ?? 0;
      const next = Math.max(prev - 1, 0);
      if (next === 0) {
        roomCounts.delete(room);
        engineSocket.emit("unsubscribe_table", room.replace("tables:", ""));
      } else {
        roomCounts.set(room, next);
      }
    }
  });
});

server.listen(port, host, () => {
  logger.info({ host, port, engineUrl }, "api gateway listening");
});
