import type {
  AgentRegistry,
  Prisma,
  Table,
  TableSeat
} from "@prisma/client";
import {
  AgentActionSchema,
  AgentDecisionRequestSchema,
  AgentDecisionResponseSchema,
  ObservationSchema,
  nowIso,
  type ActionHistoryItem,
  type AgentAction,
  type AgentKind,
  type AgentProfile,
  type AgentStyle,
  type Card,
  type Observation,
  type PublicEvent,
  type Street
} from "@poker/shared";
import type { Server as SocketIoServer } from "socket.io";
import { v4 as uuidv4 } from "uuid";
import { logger } from "../logger";
import { prisma } from "../prisma";
import type { EngineServiceConfig } from "../config";
import {
  drawCards,
  nextSeat,
  seatDistanceFromButton,
  shuffleDeck
} from "./cards";
import {
  deterministicFallbackAction,
  computeLegalActionContext,
  isActionLegal,
  type LegalActionContext
} from "./legal";
import { buildPotSegments, toPotView, totalPot } from "./sidepots";
import { evaluatePlayers, findWinningSeats } from "./evaluator";
import { replayHand } from "./replay";

type RuntimePlayer = {
  seat: number;
  agentId: string;
  agentName: string;
  stack: number;
  holeCards: [Card, Card];
  folded: boolean;
  allIn: boolean;
  roundContribution: number;
  totalContribution: number;
  lastAction: string | null;
};

type RuntimeHand = {
  id: string;
  tableId: string;
  handNumber: number;
  seed: string;
  buttonSeat: number;
  smallBlind: number;
  bigBlind: number;
  street: Street;
  startedAt: string;
  communityCards: Card[];
  actionHistory: ActionHistoryItem[];
  currentBet: number;
  lastFullRaise: number;
  eventIndex: number;
};

type TableRuntimeSnapshot = {
  tableId: string;
  status: "IDLE" | "IN_HAND" | "ERROR";
  handCount: number;
  smallBlind: number;
  bigBlind: number;
  buttonSeat: number | null;
  activeSeat: number | null;
  handId: string | null;
  street: Street | null;
  pot: number;
  communityCards: Card[];
  players: Array<{
    seat: number;
    agentId: string;
    agentName: string;
    stack: number;
    state: "ACTIVE" | "FOLDED" | "ALL_IN";
    lastAction: string | null;
  }>;
  actionLog: Array<{ seat: number; action: string; amount?: number }>;
};

type HandEndSummary = {
  totalPot: number;
  awards: Array<{ seat: number; amount: number }>;
  showdown: Array<{
    seat: number;
    holeCards: [Card, Card];
    handName: string;
  }>;
};

const defaultStyles: AgentStyle[] = [
  "TIGHT_AGGRESSIVE",
  "BALANCED",
  "AGGRESSIVE",
  "DEFENSIVE",
  "LOOSE_AGGRESSIVE",
  "TRICKY"
];

const styleInstruction = (style: AgentStyle): string => {
  if (style === "AGGRESSIVE") return "Apply frequent raise pressure.";
  if (style === "DEFENSIVE") return "Prefer pot control and disciplined folds.";
  if (style === "LOOSE_AGGRESSIVE") return "Enter more pots and bet assertively.";
  if (style === "TIGHT_AGGRESSIVE") return "Play selective ranges and push value.";
  if (style === "TRICKY") return "Mix lines with occasional traps and selective bluffs.";
  return "Stay balanced and fundamentally sound.";
};

const defaultPersonality = (index: number, style: AgentStyle): string =>
  `You are PokerAgent-${index}. ${styleInstruction(style)} Return strict JSON action output only.`;

const safeJson = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

const normalizeTableStatus = (status: string): "IDLE" | "IN_HAND" | "ERROR" => {
  if (status === "IN_HAND") return "IN_HAND";
  if (status === "ERROR") return "ERROR";
  return "IDLE";
};

export class PokerEngineService {
  private readonly tableLocks = new Set<string>();
  private readonly runtimeSnapshots = new Map<string, TableRuntimeSnapshot>();

  constructor(
    private readonly config: EngineServiceConfig,
    private readonly io: SocketIoServer
  ) {}

  async bootstrap(): Promise<void> {
    await prisma.$connect();
    logger.info("engine bootstrapped");
  }

  async shutdown(): Promise<void> {
    await prisma.$disconnect();
  }

  async health(): Promise<{ status: "ok"; uptimeSec: number }> {
    return {
      status: "ok",
      uptimeSec: Math.floor(process.uptime())
    };
  }

  async ensureTable(input: {
    tableId?: string;
    name?: string;
    seatsPerTable?: number;
  }): Promise<Table> {
    const seatsPerTable = input.seatsPerTable ?? this.config.seatsPerTable;

    if (input.tableId) {
      const existing = await prisma.table.findUnique({ where: { id: input.tableId } });
      if (existing) {
        return existing;
      }
    }

    return prisma.table.create({
      data: {
        ...(input.tableId ? { id: input.tableId } : {}),
        name: input.name ?? `Table-${Date.now()}`,
        seatsPerTable,
        smallBlind: this.config.smallBlind,
        bigBlind: this.config.bigBlind,
        startingStack: this.config.startingStack,
        status: "IDLE"
      }
    });
  }

  async listTables(): Promise<
    Array<{
      tableId: string;
      name: string;
      status: string;
      handCount: number;
      players: number;
      avgPot: number;
      handsPerMin: number;
      smallBlind: number;
      bigBlind: number;
    }>
  > {
    const tables = await prisma.table.findMany({
      include: {
        seats: true,
        hands: {
          orderBy: { startedAt: "desc" },
          take: 50,
          select: { totalPot: true, startedAt: true }
        }
      },
      orderBy: { createdAt: "asc" }
    });

    return tables.map((table) => {
      const pots = table.hands.map((hand) => hand.totalPot);
      const avgPot = pots.length
        ? Number((pots.reduce((sum, pot) => sum + pot, 0) / pots.length).toFixed(2))
        : 0;

      let handsPerMin = 0;
      if (table.hands.length >= 2) {
        const newest = table.hands[0]!.startedAt.getTime();
        const oldest = table.hands[table.hands.length - 1]!.startedAt.getTime();
        const mins = Math.max((newest - oldest) / 60000, 1);
        handsPerMin = Number((table.hands.length / mins).toFixed(2));
      }

      return {
        tableId: table.id,
        name: table.name,
        status: table.status,
        handCount: table.handCount,
        players: table.seats.length,
        avgPot,
        handsPerMin,
        smallBlind: table.smallBlind,
        bigBlind: table.bigBlind
      };
    });
  }

  async getTableSnapshot(tableId: string): Promise<TableRuntimeSnapshot | null> {
    const runtime = this.runtimeSnapshots.get(tableId);
    if (runtime) {
      return runtime;
    }

    const table = await prisma.table.findUnique({
      where: { id: tableId },
      include: {
        seats: {
          include: { agent: true },
          orderBy: { seat: "asc" }
        }
      }
    });

    if (!table) return null;

    return {
      tableId,
      status: normalizeTableStatus(table.status),
      handCount: table.handCount,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      buttonSeat: table.buttonSeat,
      activeSeat: null,
      handId: null,
      street: null,
      pot: 0,
      communityCards: [],
      players: table.seats.map((seat) => ({
        seat: seat.seat,
        agentId: seat.agentId,
        agentName: seat.agent.name,
        stack: seat.stack,
        state: "ACTIVE",
        lastAction: null
      })),
      actionLog: []
    };
  }

  async getTableHands(
    tableId: string,
    page = 1,
    pageSize = 20
  ): Promise<{
    items: Array<{
      handId: string;
      handNumber: number;
      totalPot: number;
      startedAt: string;
      endedAt: string | null;
      winnerSummary: unknown;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const [total, hands] = await Promise.all([
      prisma.hand.count({ where: { tableId } }),
      prisma.hand.findMany({
        where: { tableId },
        orderBy: { handNumber: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          handNumber: true,
          totalPot: true,
          startedAt: true,
          endedAt: true,
          winnerSummary: true
        }
      })
    ]);

    return {
      items: hands.map((hand) => ({
        handId: hand.id,
        handNumber: hand.handNumber,
        totalPot: hand.totalPot,
        startedAt: hand.startedAt.toISOString(),
        endedAt: hand.endedAt?.toISOString() ?? null,
        winnerSummary: hand.winnerSummary
      })),
      total,
      page,
      pageSize
    };
  }

  async getHand(handId: string): Promise<{
    handId: string;
    tableId: string;
    handNumber: number;
    seedHash: string;
    buttonSeat: number;
    smallBlind: number;
    bigBlind: number;
    totalPot: number;
    winnerSummary: unknown;
    startedAt: string;
    endedAt: string | null;
    events: PublicEvent[];
  } | null> {
    const hand = await prisma.hand.findUnique({
      where: { id: handId },
      include: {
        events: {
          where: { isPrivate: false },
          orderBy: { eventIndex: "asc" }
        }
      }
    });

    if (!hand) return null;

    const events = hand.events.map((event) => ({
      handId: event.handId,
      tableId: event.tableId,
      eventIndex: event.eventIndex,
      type: event.type,
      ts: event.createdAt.toISOString(),
      payload: event.payload as Record<string, unknown>
    }));

    return {
      handId: hand.id,
      tableId: hand.tableId,
      handNumber: hand.handNumber,
      seedHash: hand.seed.slice(0, 8),
      buttonSeat: hand.buttonSeat,
      smallBlind: hand.smallBlind,
      bigBlind: hand.bigBlind,
      totalPot: hand.totalPot,
      winnerSummary: hand.winnerSummary,
      startedAt: hand.startedAt.toISOString(),
      endedAt: hand.endedAt?.toISOString() ?? null,
      events
    };
  }

  async replayHand(handId: string, eventIndex?: number): Promise<unknown | null> {
    const hand = await this.getHand(handId);
    if (!hand) return null;
    return replayHand(hand.events, eventIndex);
  }

  async getHandAdmin(handId: string): Promise<{
    handId: string;
    tableId: string;
    handNumber: number;
    seed: string;
    events: Array<
      PublicEvent & {
        isPrivate: boolean;
        seat: number | null;
      }
    >;
  } | null> {
    const hand = await prisma.hand.findUnique({
      where: { id: handId },
      include: {
        events: {
          orderBy: { eventIndex: "asc" }
        }
      }
    });

    if (!hand) return null;

    return {
      handId: hand.id,
      tableId: hand.tableId,
      handNumber: hand.handNumber,
      seed: hand.seed,
      events: hand.events.map((event) => ({
        handId: event.handId,
        tableId: event.tableId,
        eventIndex: event.eventIndex,
        type: event.type,
        ts: event.createdAt.toISOString(),
        payload: event.payload as Record<string, unknown>,
        isPrivate: event.isPrivate,
        seat: event.seat
      }))
    };
  }

  async registerAgent(profile: AgentProfile): Promise<AgentRegistry> {
    const payload = {
      id: profile.id,
      name: profile.name,
      type: profile.type,
      prompt: profile.prompt,
      model: profile.model ?? null,
      seed: profile.seed,
      active: true
    };

    const [agent] = await Promise.all([
      prisma.agentRegistry.upsert({
        where: { id: profile.id },
        create: payload,
        update: payload
      }),
      fetch(`${this.config.agentRunnerUrl}/agents/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile)
      }).catch((error) => {
        logger.warn({ err: error, profile }, "agent-runner registration failed");
      })
    ]);

    await prisma.aggregateStat.upsert({
      where: { agentId: profile.id },
      create: {
        agentId: profile.id
      },
      update: {}
    });

    return agent;
  }

  async listAgents(): Promise<AgentRegistry[]> {
    return prisma.agentRegistry.findMany({ orderBy: { createdAt: "asc" } });
  }

  async seatAgent(
    tableId: string,
    seat: number,
    agentId: string,
    stack?: number
  ): Promise<TableSeat> {
    const agent = await prisma.agentRegistry.findUnique({ where: { id: agentId } });
    if (!agent) {
      throw new Error(`Agent ${agentId} not registered`);
    }

    return prisma.tableSeat.upsert({
      where: {
        tableId_seat: {
          tableId,
          seat
        }
      },
      create: {
        tableId,
        seat,
        agentId,
        stack: stack ?? this.config.startingStack
      },
      update: {
        agentId,
        ...(stack === undefined ? {} : { stack })
      }
    });
  }

  async swapSeat(
    tableId: string,
    seat: number,
    newAgentId: string
  ): Promise<TableSeat> {
    const record = await prisma.tableSeat.findUnique({
      where: {
        tableId_seat: {
          tableId,
          seat
        }
      }
    });

    if (!record) {
      throw new Error(`Seat ${seat} does not exist on table ${tableId}`);
    }

    return prisma.tableSeat.update({
      where: { id: record.id },
      data: { agentId: newAgentId }
    });
  }

  async getLeaderboard(): Promise<
    Array<{
      agentId: string;
      name: string;
      type: AgentKind;
      handsPlayed: number;
      bbPer100: number;
      winRate: number;
      aggression: number;
      invalidActions: number;
      timeouts: number;
    }>
  > {
    const stats = await prisma.aggregateStat.findMany({
      include: { agent: true },
      orderBy: { bbWon: "desc" }
    });

    return stats.map((stat) => {
      const aggressiveActions = stat.raiseCount;
      const passiveActions = stat.callCount + stat.checkCount;
      const aggression = passiveActions > 0 ? aggressiveActions / passiveActions : aggressiveActions;
      const bbPer100 = stat.handsPlayed > 0 ? (stat.bbWon / stat.handsPlayed) * 100 : 0;
      const winRate = stat.handsPlayed > 0 ? stat.handsWon / stat.handsPlayed : 0;

      return {
        agentId: stat.agentId,
        name: stat.agent.name,
        type: stat.agent.type as AgentKind,
        handsPlayed: stat.handsPlayed,
        bbPer100: Number(bbPer100.toFixed(2)),
        winRate: Number(winRate.toFixed(4)),
        aggression: Number(aggression.toFixed(3)),
        invalidActions: stat.invalidActions,
        timeouts: stat.timeouts
      };
    });
  }

  async ensureDefaultAgents(count: number): Promise<AgentRegistry[]> {
    const existing = await prisma.agentRegistry.findMany({ orderBy: { id: "asc" } });
    if (existing.length >= count) return existing;

    const next: AgentRegistry[] = [...existing];
    for (let i = existing.length; i < count; i += 1) {
      const id = `agent-${i + 1}`;
      const style = defaultStyles[i % defaultStyles.length]!;
      const profile: AgentProfile = {
        id,
        name: `Agent ${i + 1}`,
        type: (process.env.DEFAULT_AGENT_TYPE as "MOCK" | "LLM" | undefined) ?? "LLM",
        style,
        prompt: defaultPersonality(i + 1, style),
        model: process.env.OLLAMA_MODEL ?? null,
        seed: `seed-${id}`
      };
      const agent = await this.registerAgent(profile);
      next.push(agent);
    }

    return next;
  }

  async triggerHand(tableId: string): Promise<{ started: boolean; reason?: string }> {
    if (this.tableLocks.has(tableId)) {
      return { started: false, reason: "already_running" };
    }

    const table = await prisma.table.findUnique({ where: { id: tableId } });
    if (!table) {
      return { started: false, reason: "table_not_found" };
    }

    this.tableLocks.add(tableId);
    void this.runSingleHand(tableId)
      .catch((error) => {
        logger.error({ err: error, tableId }, "runSingleHand failed");
        void prisma.table
          .update({
            where: { id: tableId },
            data: { status: "ERROR" }
          })
          .catch((dbError) => {
            logger.error({ err: dbError, tableId }, "failed to set table ERROR");
          });
      })
      .finally(() => {
        this.tableLocks.delete(tableId);
      });

    return { started: true };
  }

  private async runSingleHand(tableId: string): Promise<void> {
    const table = await prisma.table.findUnique({
      where: { id: tableId },
      include: {
        seats: {
          include: { agent: true },
          orderBy: { seat: "asc" }
        }
      }
    });

    if (!table) return;

    if (table.seats.length < table.seatsPerTable) {
      logger.warn(
        { tableId, required: table.seatsPerTable, seated: table.seats.length },
        "table not full, skipping hand"
      );
      return;
    }

    // Rebuy busted players immediately before next hand.
    for (const seat of table.seats) {
      if (seat.stack <= 0) {
        await prisma.tableSeat.update({
          where: { id: seat.id },
          data: { stack: table.startingStack }
        });
        seat.stack = table.startingStack;
      }
    }

    const occupiedSeats = table.seats.map((seat) => seat.seat);
    const buttonSeat =
      table.buttonSeat === null
        ? occupiedSeats[0]!
        : nextSeat(occupiedSeats, table.buttonSeat);
    const sbSeat = nextSeat(occupiedSeats, buttonSeat);
    const bbSeat = nextSeat(occupiedSeats, sbSeat);

    const seed = `${tableId}:${table.handCount + 1}:${uuidv4()}`;
    const startedAt = nowIso();

    const hand = await prisma.hand.create({
      data: {
        tableId,
        handNumber: table.handCount + 1,
        seed,
        buttonSeat,
        smallBlind: table.smallBlind,
        bigBlind: table.bigBlind
      }
    });

    await prisma.table.update({
      where: { id: tableId },
      data: {
        status: "IN_HAND",
        handCount: table.handCount + 1,
        buttonSeat
      }
    });

    const deck = shuffleDeck(seed);
    const players = table.seats.map(
      (seat): RuntimePlayer => ({
        seat: seat.seat,
        agentId: seat.agentId,
        agentName: seat.agent.name,
        stack: seat.stack,
        holeCards: ["2c" as Card, "2d" as Card],
        folded: false,
        allIn: false,
        roundContribution: 0,
        totalContribution: 0,
        lastAction: null
      })
    );
    const startingStacksBySeat = new Map(players.map((player) => [player.seat, player.stack]));

    const bySeat = new Map(players.map((player) => [player.seat, player]));

    const dealOrder: number[] = [];
    let cursor = buttonSeat;
    for (let i = 0; i < players.length; i += 1) {
      cursor = nextSeat(occupiedSeats, cursor);
      dealOrder.push(cursor);
    }

    const cardBySeat = new Map<number, Card[]>();
    for (let round = 0; round < 2; round += 1) {
      for (const seat of dealOrder) {
        const dealt = drawCards(deck, 1)[0]!;
        const current = cardBySeat.get(seat) ?? [];
        current.push(dealt);
        cardBySeat.set(seat, current);
      }
    }

    for (const player of players) {
      const hole = cardBySeat.get(player.seat);
      if (!hole || hole.length !== 2) {
        throw new Error(`Invalid hole cards for seat ${player.seat}`);
      }
      player.holeCards = [hole[0]!, hole[1]!];
    }

    const runtime: RuntimeHand = {
      id: hand.id,
      tableId,
      handNumber: hand.handNumber,
      seed,
      buttonSeat,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      street: "PREFLOP",
      startedAt,
      communityCards: [],
      actionHistory: [],
      currentBet: 0,
      lastFullRaise: table.bigBlind,
      eventIndex: 0
    };

    const publicEvents: PublicEvent[] = [];

    const appendEvent = async (
      type: string,
      payload: Record<string, unknown>,
      options?: { isPrivate?: boolean; seat?: number }
    ): Promise<PublicEvent> => {
      const ts = nowIso();
      const eventIndex = runtime.eventIndex;
      runtime.eventIndex += 1;

      await prisma.handEvent.create({
        data: {
          handId: runtime.id,
          tableId,
          eventIndex,
          type,
          isPrivate: options?.isPrivate ?? false,
          seat: options?.seat,
          payload: safeJson(payload)
        }
      });

      const event: PublicEvent = {
        handId: runtime.id,
        tableId,
        eventIndex,
        type,
        ts,
        payload
      };

      if (!options?.isPrivate) {
        this.io.to(`tables:${tableId}`).emit("table_event", event);
        publicEvents.push(event);
      } else if (this.config.adminToken) {
        this.io.to(`admin:tables:${tableId}`).emit("table_admin_event", event);
      }

      return event;
    };

    const pushSnapshot = (activeSeat: number | null): void => {
      const snapshot: TableRuntimeSnapshot = {
        tableId,
        status: "IN_HAND",
        handCount: hand.handNumber,
        smallBlind: table.smallBlind,
        bigBlind: table.bigBlind,
        buttonSeat,
        activeSeat,
        handId: runtime.id,
        street: runtime.street,
        pot: totalPot(new Map(players.map((p) => [p.seat, p.totalContribution]))),
        communityCards: [...runtime.communityCards],
        players: players.map((player) => ({
          seat: player.seat,
          agentId: player.agentId,
          agentName: player.agentName,
          stack: player.stack,
          state: player.folded ? "FOLDED" : player.allIn ? "ALL_IN" : "ACTIVE",
          lastAction: player.lastAction
        })),
        actionLog: runtime.actionHistory
          .filter((item) => item.action !== "POST_SB" && item.action !== "POST_BB")
          .map((item) => ({ seat: item.seat, action: item.action, amount: item.amount }))
      };

      this.runtimeSnapshots.set(tableId, snapshot);
      this.io.to(`tables:${tableId}`).emit("table_snapshot", snapshot);
    };

    const postBlind = (seat: number, amount: number, blindAction: "POST_SB" | "POST_BB") => {
      const player = bySeat.get(seat);
      if (!player) throw new Error(`Seat ${seat} not found`);
      const post = Math.min(player.stack, amount);
      player.stack -= post;
      player.roundContribution += post;
      player.totalContribution += post;
      if (player.stack === 0) {
        player.allIn = true;
      }
      runtime.actionHistory.push({
        seat,
        action: blindAction,
        amount: post
      });
      player.lastAction = blindAction;
      return post;
    };

    await appendEvent("HAND_STARTED", {
      handNumber: hand.handNumber,
      tableId,
      handId: runtime.id,
      seedHash: runtime.seed.slice(0, 8),
      buttonSeat,
      seats: players.map((player) => ({
        seat: player.seat,
        agentId: player.agentId,
        stack: player.stack
      }))
    });

    for (const player of players) {
      await appendEvent(
        "HOLE_CARDS_DEALT",
        {
          seat: player.seat,
          holeCards: player.holeCards
        },
        { isPrivate: true, seat: player.seat }
      );
    }

    const sbPosted = postBlind(sbSeat, table.smallBlind, "POST_SB");
    const bbPosted = postBlind(bbSeat, table.bigBlind, "POST_BB");

    runtime.currentBet = Math.max(sbPosted, bbPosted);
    runtime.lastFullRaise = table.bigBlind;

    await appendEvent("BLINDS_POSTED", {
      posts: [
        { seat: sbSeat, amount: sbPosted },
        { seat: bbSeat, amount: bbPosted }
      ],
      currentBet: runtime.currentBet
    });
    pushSnapshot(null);

    const activePlayers = (): RuntimePlayer[] => players.filter((player) => !player.folded);
    const canActPlayers = (): RuntimePlayer[] =>
      players.filter((player) => !player.folded && !player.allIn);

    const contributionsMap = (): Map<number, number> =>
      new Map(players.map((player) => [player.seat, player.totalContribution]));

    const createObservation = (
      player: RuntimePlayer,
      legalContext: LegalActionContext
    ): Observation => {
      const eligibleSeats = new Set(activePlayers().map((p) => p.seat));
      const potSegments = buildPotSegments(contributionsMap(), eligibleSeats);

      const observation: Observation = {
        handId: runtime.id,
        tableId,
        seat: player.seat,
        street: runtime.street,
        buttonSeat: runtime.buttonSeat,
        smallBlind: runtime.smallBlind,
        bigBlind: runtime.bigBlind,
        holeCards: player.holeCards,
        communityCards: [...runtime.communityCards],
        stacks: players.map((p) => ({ seat: p.seat, stack: p.stack })),
        pot: toPotView(potSegments),
        toCall: legalContext.toCall,
        currentBet: legalContext.currentBet,
        minRaiseTo: legalContext.minRaiseTo,
        maxRaiseTo: legalContext.maxRaiseTo,
        legalActions: legalContext.legalActions,
        actionHistory: [...runtime.actionHistory],
        handMeta: {
          handNumber: runtime.handNumber,
          timestamp: runtime.startedAt
        }
      };

      ObservationSchema.parse(observation);
      return observation;
    };

    const incrementStats = async (
      agentId: string,
      updates: Partial<{
        handsPlayed: number;
        handsWon: number;
        bbWon: number;
        invalidActions: number;
        timeouts: number;
        foldCount: number;
        callCount: number;
        checkCount: number;
        raiseCount: number;
      }>
    ) => {
      await prisma.aggregateStat.upsert({
        where: { agentId },
        create: {
          agentId,
          handsPlayed: updates.handsPlayed ?? 0,
          handsWon: updates.handsWon ?? 0,
          bbWon: updates.bbWon ?? 0,
          invalidActions: updates.invalidActions ?? 0,
          timeouts: updates.timeouts ?? 0,
          foldCount: updates.foldCount ?? 0,
          callCount: updates.callCount ?? 0,
          checkCount: updates.checkCount ?? 0,
          raiseCount: updates.raiseCount ?? 0
        },
        update: {
          handsPlayed: { increment: updates.handsPlayed ?? 0 },
          handsWon: { increment: updates.handsWon ?? 0 },
          bbWon: { increment: updates.bbWon ?? 0 },
          invalidActions: { increment: updates.invalidActions ?? 0 },
          timeouts: { increment: updates.timeouts ?? 0 },
          foldCount: { increment: updates.foldCount ?? 0 },
          callCount: { increment: updates.callCount ?? 0 },
          checkCount: { increment: updates.checkCount ?? 0 },
          raiseCount: { increment: updates.raiseCount ?? 0 }
        }
      });
    };

    const requestAction = async (
      player: RuntimePlayer,
      legalContext: LegalActionContext
    ): Promise<{
      action: AgentAction;
      wasFallback: boolean;
      timedOut: boolean;
      invalid: boolean;
      reason?: string;
    }> => {
      const observation = createObservation(player, legalContext);
      const requestBody = AgentDecisionRequestSchema.parse({
        agentId: player.agentId,
        observation,
        timeoutMs: this.config.timeoutMs
      });

      try {
        const timeoutSignal = AbortSignal.timeout(this.config.timeoutMs + 50);
        const response = await fetch(`${this.config.agentRunnerUrl}/act`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: timeoutSignal
        });

        if (!response.ok) {
          const fallback = deterministicFallbackAction(legalContext);
          return {
            action: fallback,
            wasFallback: true,
            timedOut: false,
            invalid: true,
            reason: `runner_http_${response.status}`
          };
        }

        const raw = (await response.json()) as unknown;
        const parsed = AgentDecisionResponseSchema.safeParse(raw);
        if (!parsed.success || !parsed.data.ok || !parsed.data.action) {
          const fallback = deterministicFallbackAction(legalContext);
          return {
            action: fallback,
            wasFallback: true,
            timedOut: parsed.success ? parsed.data.timedOut : false,
            invalid: true,
            reason: "runner_invalid_response"
          };
        }

        if (parsed.data.invalid || parsed.data.timedOut) {
          const fallback = deterministicFallbackAction(legalContext);
          return {
            action: fallback,
            wasFallback: true,
            timedOut: parsed.data.timedOut,
            invalid: true,
            reason: parsed.data.reason ?? "runner_flagged_invalid"
          };
        }

        const actionParsed = AgentActionSchema.safeParse(parsed.data.action);
        if (!actionParsed.success || !isActionLegal(actionParsed.data, legalContext)) {
          const fallback = deterministicFallbackAction(legalContext);
          return {
            action: fallback,
            wasFallback: true,
            timedOut: parsed.data.timedOut,
            invalid: true,
            reason: "illegal_action"
          };
        }

        return {
          action: actionParsed.data,
          wasFallback: false,
          timedOut: parsed.data.timedOut,
          invalid: parsed.data.invalid,
          reason: parsed.data.reason
        };
      } catch (error) {
        const fallback = deterministicFallbackAction(legalContext);
        return {
          action: fallback,
          wasFallback: true,
          timedOut: true,
          invalid: true,
          reason: error instanceof Error ? error.message : "action_timeout"
        };
      }
    };

    const settleNoShowdown = async (): Promise<HandEndSummary> => {
      const winner = activePlayers()[0]!;
      const pot = totalPot(contributionsMap());
      winner.stack += pot;

      return {
        totalPot: pot,
        awards: [{ seat: winner.seat, amount: pot }],
        showdown: []
      };
    };

    const settleShowdown = async (): Promise<HandEndSummary> => {
      const contenders = activePlayers();
      const evaluated = evaluatePlayers(
        contenders.map((player) => ({
          seat: player.seat,
          holeCards: player.holeCards
        })),
        runtime.communityCards
      );

      const segments = buildPotSegments(
        contributionsMap(),
        new Set(contenders.map((player) => player.seat))
      );

      const awards = new Map<number, number>();

      for (const segment of segments) {
        const eligible = segment.eligibleSeats.filter((seat) =>
          contenders.some((player) => player.seat === seat)
        );
        if (eligible.length === 0) {
          continue;
        }

        const winners =
          eligible.length === 1
            ? eligible
            : findWinningSeats(evaluated, eligible);

        const each = Math.floor(segment.amount / winners.length);
        let remainder = segment.amount % winners.length;

        const winnerOrder = [...winners].sort((a, b) => {
          const distA = seatDistanceFromButton(buttonSeat, a, table.seatsPerTable) || table.seatsPerTable;
          const distB = seatDistanceFromButton(buttonSeat, b, table.seatsPerTable) || table.seatsPerTable;
          return distA - distB;
        });

        for (const seat of winnerOrder) {
          const bonus = remainder > 0 ? 1 : 0;
          if (remainder > 0) remainder -= 1;
          awards.set(seat, (awards.get(seat) ?? 0) + each + bonus);
        }
      }

      for (const [seat, amount] of awards.entries()) {
        bySeat.get(seat)!.stack += amount;
      }

      return {
        totalPot: totalPot(contributionsMap()),
        awards: [...awards.entries()]
          .map(([seat, amount]) => ({ seat, amount }))
          .sort((a, b) => a.seat - b.seat),
        showdown: evaluated.map((entry) => ({
          seat: entry.seat,
          holeCards: bySeat.get(entry.seat)!.holeCards,
          handName: entry.handName
        }))
      };
    };

    const resetRoundForStreet = () => {
      for (const player of players) {
        player.roundContribution = 0;
      }
      runtime.currentBet = 0;
      runtime.lastFullRaise = table.bigBlind;
    };

    const applyAction = async (
      player: RuntimePlayer,
      legalContext: LegalActionContext,
      action: AgentAction
    ): Promise<void> => {
      let actionLabel = action.action;
      let amountForHistory: number | undefined;
      let paid = 0;

      if (action.action === "FOLD") {
        player.folded = true;
        player.lastAction = "FOLD";
        await incrementStats(player.agentId, { foldCount: 1 });
      } else if (action.action === "CHECK") {
        player.lastAction = "CHECK";
        await incrementStats(player.agentId, { checkCount: 1 });
      } else if (action.action === "CALL") {
        paid = Math.min(player.stack, legalContext.toCall);
        player.stack -= paid;
        player.roundContribution += paid;
        player.totalContribution += paid;
        amountForHistory = player.roundContribution;
        player.lastAction = "CALL";
        if (player.stack === 0) {
          player.allIn = true;
        }
        await incrementStats(player.agentId, { callCount: 1 });
      } else {
        const target = action.amount;
        const contributed = target - player.roundContribution;
        paid = Math.max(0, Math.min(contributed, player.stack));
        player.stack -= paid;
        player.roundContribution += paid;
        player.totalContribution += paid;
        amountForHistory = player.roundContribution;
        player.lastAction = "RAISE_TO";
        actionLabel = "RAISE_TO";
        if (player.stack === 0) {
          player.allIn = true;
        }

        const previousBet = runtime.currentBet;
        runtime.currentBet = target;
        const raiseSize = target - previousBet;
        if (raiseSize >= runtime.lastFullRaise) {
          runtime.lastFullRaise = raiseSize;
        }

        await incrementStats(player.agentId, { raiseCount: 1 });
      }

      runtime.actionHistory.push({
        seat: player.seat,
        action: actionLabel,
        amount: amountForHistory
      });

      await appendEvent("ACTION_TAKEN", {
        seat: player.seat,
        action: actionLabel,
        amount: amountForHistory,
        paid
      });
      pushSnapshot(null);
    };

    const isHandDone = (): boolean => activePlayers().length <= 1;

    const shouldRunOutBoard = (): boolean => {
      const contenders = activePlayers();
      if (contenders.length <= 1) return false;
      const canAct = contenders.filter((player) => !player.allIn);
      return canAct.length <= 1;
    };

    const playBettingRound = async (street: Street, firstSeat: number): Promise<void> => {
      runtime.street = street;
      const queue = new Set(canActPlayers().map((player) => player.seat));
      let cursorSeat = firstSeat;

      while (queue.size > 0 && !isHandDone()) {
        const player = bySeat.get(cursorSeat);
        cursorSeat = nextSeat(occupiedSeats, cursorSeat);
        if (!player || player.folded || player.allIn) {
          continue;
        }
        if (!queue.has(player.seat)) {
          continue;
        }

        const legalContext = computeLegalActionContext(
          {
            stack: player.stack,
            roundContribution: player.roundContribution
          },
          runtime.currentBet,
          runtime.lastFullRaise,
          table.bigBlind
        );

        await appendEvent("ACTION_REQUESTED", {
          seat: player.seat,
          street,
          legalActions: legalContext.legalActions,
          toCall: legalContext.toCall,
          minRaiseTo: legalContext.minRaiseTo,
          maxRaiseTo: legalContext.maxRaiseTo
        });
        pushSnapshot(player.seat);

        const decision = await requestAction(player, legalContext);

        if (decision.wasFallback) {
          await incrementStats(player.agentId, {
            invalidActions: decision.invalid ? 1 : 0,
            timeouts: decision.timedOut ? 1 : 0
          });
          logger.warn(
            {
              tableId,
              handId: runtime.id,
              seat: player.seat,
              agentId: player.agentId,
              reason: decision.reason,
              timedOut: decision.timedOut
            },
            "fallback action applied"
          );
        }

        const previousBet = runtime.currentBet;
        await applyAction(player, legalContext, decision.action);

        queue.delete(player.seat);

        if (decision.action.action === "RAISE_TO" && runtime.currentBet > previousBet) {
          queue.clear();
          for (const other of canActPlayers()) {
            if (other.seat !== player.seat) {
              queue.add(other.seat);
            }
          }
        }
      }
    };

    const firstPostFlopActor = (): number => {
      const candidates = canActPlayers().map((player) => player.seat);
      if (candidates.length === 0) {
        return nextSeat(occupiedSeats, buttonSeat);
      }
      let cursor = buttonSeat;
      for (let i = 0; i < table.seatsPerTable; i += 1) {
        cursor = nextSeat(occupiedSeats, cursor);
        if (candidates.includes(cursor)) {
          return cursor;
        }
      }
      return candidates[0]!;
    };

    const dealStreet = async (street: Street): Promise<void> => {
      const cardCount = street === "FLOP" ? 3 : 1;
      const cards = drawCards(deck, cardCount);
      runtime.communityCards.push(...cards);
      runtime.street = street;
      await appendEvent("STREET_DEALT", {
        street,
        cards,
        communityCards: [...runtime.communityCards]
      });
      pushSnapshot(null);
    };

    await playBettingRound("PREFLOP", nextSeat(occupiedSeats, bbSeat));

    let handResult: HandEndSummary | null = null;
    if (isHandDone()) {
      handResult = await settleNoShowdown();
    }

    const streets: Street[] = ["FLOP", "TURN", "RIVER"];

    for (const street of streets) {
      if (handResult) break;

      await dealStreet(street);
      resetRoundForStreet();

      if (isHandDone()) {
        handResult = await settleNoShowdown();
        break;
      }

      if (!shouldRunOutBoard()) {
        const firstSeat = firstPostFlopActor();
        await playBettingRound(street, firstSeat);
      }

      if (isHandDone()) {
        handResult = await settleNoShowdown();
        break;
      }
    }

    if (!handResult) {
      handResult = await settleShowdown();
    }

    if (handResult.showdown.length > 0) {
      await appendEvent("SHOWDOWN", {
        players: handResult.showdown
      });
    }

    await appendEvent("POT_AWARDED", {
      awards: handResult.awards,
      totalPot: handResult.totalPot
    });

    await appendEvent("HAND_ENDED", {
      totalPot: handResult.totalPot,
      finalStacks: players.map((player) => ({ seat: player.seat, stack: player.stack })),
      winners: handResult.awards
    });
    pushSnapshot(null);

    for (const player of players) {
      await prisma.tableSeat.update({
        where: {
          tableId_seat: {
            tableId,
            seat: player.seat
          }
        },
        data: {
          stack: player.stack
        }
      });

      const startStack = startingStacksBySeat.get(player.seat) ?? player.stack;
      const bbDelta = (player.stack - startStack) / table.bigBlind;
      await incrementStats(player.agentId, { handsPlayed: 1 });
      if (bbDelta !== 0) {
        await incrementStats(player.agentId, { bbWon: bbDelta });
      }
    }

    for (const award of handResult.awards) {
      const player = bySeat.get(award.seat);
      if (!player) continue;
      await incrementStats(player.agentId, {
        handsWon: 1
      });
    }

    const replayFinal = replayHand(publicEvents);

    await prisma.hand.update({
      where: { id: runtime.id },
      data: {
        totalPot: handResult.totalPot,
        winnerSummary: safeJson({ awards: handResult.awards }),
        finalState: safeJson(replayFinal ?? {}),
        endedAt: new Date()
      }
    });

    await prisma.table.update({
      where: { id: tableId },
      data: {
        status: "IDLE"
      }
    });

    this.runtimeSnapshots.set(tableId, {
      tableId,
      status: "IDLE",
      handCount: hand.handNumber,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      buttonSeat,
      activeSeat: null,
      handId: null,
      street: null,
      pot: 0,
      communityCards: [],
      players: players.map((player) => ({
        seat: player.seat,
        agentId: player.agentId,
        agentName: player.agentName,
        stack: player.stack,
        state: "ACTIVE",
        lastAction: null
      })),
      actionLog: []
    });

    logger.info(
      {
        tableId,
        handId: runtime.id,
        handNumber: runtime.handNumber,
        totalPot: handResult.totalPot
      },
      "hand completed"
    );
  }
}
