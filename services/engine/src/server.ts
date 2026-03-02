import http from "node:http";
import cors from "cors";
import express from "express";
import pinoHttp from "pino-http";
import { z } from "zod";
import { Server as SocketIoServer } from "socket.io";
import { AGENT_STYLES } from "@poker/shared";
import { loadConfig } from "./config";
import { logger } from "./logger";
import { PokerEngineService } from "./poker/engine-service";

const EnsureTableSchema = z
  .object({
    tableId: z.string().optional(),
    name: z.string().optional(),
    seatsPerTable: z.number().int().min(2).max(9).optional()
  })
  .strict();

const RegisterAgentSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(["MOCK", "LLM"]),
    style: z.enum(AGENT_STYLES).nullable().optional(),
    prompt: z.string().min(1),
    model: z.string().nullable().optional(),
    seed: z.string().min(1)
  })
  .strict();

const SeatAgentSchema = z
  .object({
    seat: z.number().int().min(0),
    agentId: z.string().min(1),
    stack: z.number().int().min(0).optional()
  })
  .strict();

const TriggerHandSchema = z.object({}).strict();

const SwapSeatSchema = z
  .object({
    seat: z.number().int().min(0),
    newAgentId: z.string().min(1)
  })
  .strict();

export const createEngineServer = async () => {
  const config = loadConfig();
  const app = express();
  const server = http.createServer(app);

  const io = new SocketIoServer(server, {
    path: "/ws",
    cors: {
      origin: "*"
    }
  });

  const engine = new PokerEngineService(config, io);
  await engine.bootstrap();

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: true
    })
  );

  io.on("connection", (socket) => {
    socket.on("subscribe_table", (tableId: string) => {
      if (typeof tableId !== "string" || !tableId) return;
      socket.join(`tables:${tableId}`);
    });

    socket.on("unsubscribe_table", (tableId: string) => {
      if (typeof tableId !== "string" || !tableId) return;
      socket.leave(`tables:${tableId}`);
    });

    socket.on("subscribe_admin", (payload: { tableId: string; token: string }) => {
      if (!config.adminToken) return;
      if (!payload || payload.token !== config.adminToken) return;
      socket.join(`admin:tables:${payload.tableId}`);
    });
  });

  app.get("/health", async (_req, res) => {
    res.json(await engine.health());
  });

  app.get("/tables", async (_req, res) => {
    res.json(await engine.listTables());
  });

  app.post("/tables", async (req, res) => {
    const parsed = EnsureTableSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const table = await engine.ensureTable(parsed.data);
    res.json(table);
  });

  app.get("/tables/:tableId", async (req, res) => {
    const snapshot = await engine.getTableSnapshot(req.params.tableId);
    if (!snapshot) {
      res.status(404).json({ error: "table_not_found" });
      return;
    }
    res.json(snapshot);
  });

  app.post("/tables/:tableId/seat", async (req, res) => {
    const parsed = SeatAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    try {
      const seat = await engine.seatAgent(
        req.params.tableId,
        parsed.data.seat,
        parsed.data.agentId,
        parsed.data.stack
      );
      res.json(seat);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "seat_failed" });
    }
  });

  app.post("/tables/:tableId/start-hand", async (req, res) => {
    const parsed = TriggerHandSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    res.json(await engine.triggerHand(req.params.tableId));
  });

  app.post("/tables/:tableId/swap-seat", async (req, res) => {
    const parsed = SwapSeatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    try {
      res.json(
        await engine.swapSeat(req.params.tableId, parsed.data.seat, parsed.data.newAgentId)
      );
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "swap_failed"
      });
    }
  });

  app.get("/tables/:tableId/hands", async (req, res) => {
    const page = Number.parseInt(String(req.query.page ?? "1"), 10);
    const pageSize = Number.parseInt(String(req.query.pageSize ?? "20"), 10);
    res.json(await engine.getTableHands(req.params.tableId, page, pageSize));
  });

  app.get("/hands/:handId", async (req, res) => {
    const hand = await engine.getHand(req.params.handId);
    if (!hand) {
      res.status(404).json({ error: "hand_not_found" });
      return;
    }
    res.json(hand);
  });

  app.get("/hands/:handId/replay", async (req, res) => {
    const index = req.query.eventIndex
      ? Number.parseInt(String(req.query.eventIndex), 10)
      : undefined;
    const replay = await engine.replayHand(req.params.handId, index);
    if (!replay) {
      res.status(404).json({ error: "hand_not_found" });
      return;
    }
    res.json(replay);
  });

  app.get("/hands/:handId/admin", async (req, res) => {
    if (!config.adminToken || req.query.token !== config.adminToken) {
      res.status(403).json({ error: "forbidden" });
      return;
    }

    const hand = await engine.getHandAdmin(req.params.handId);
    if (!hand) {
      res.status(404).json({ error: "hand_not_found" });
      return;
    }
    res.json(hand);
  });

  app.post("/agents/register", async (req, res) => {
    const parsed = RegisterAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    res.json(await engine.registerAgent(parsed.data));
  });

  app.get("/agents", async (_req, res) => {
    res.json(await engine.listAgents());
  });

  app.get("/leaderboard", async (_req, res) => {
    res.json(await engine.getLeaderboard());
  });

  const start = (): Promise<void> =>
    new Promise((resolve) => {
      server.listen(config.port, config.host, () => {
        logger.info(
          { host: config.host, port: config.port, path: "/ws" },
          "engine listening"
        );
        resolve();
      });
    });

  const close = async (): Promise<void> => {
    io.removeAllListeners();
    await engine.shutdown();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  };

  return {
    app,
    server,
    start,
    close,
    engine
  } as {
    app: express.Express;
    server: http.Server;
    start: () => Promise<void>;
    close: () => Promise<void>;
    engine: PokerEngineService;
  };
};
