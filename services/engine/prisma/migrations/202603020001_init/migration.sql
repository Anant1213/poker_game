-- CreateTable
CREATE TABLE "Table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seatsPerTable" INTEGER NOT NULL,
    "smallBlind" INTEGER NOT NULL,
    "bigBlind" INTEGER NOT NULL,
    "startingStack" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IDLE',
    "handCount" INTEGER NOT NULL DEFAULT 0,
    "buttonSeat" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Table_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TableSeat" (
    "id" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "agentId" TEXT NOT NULL,
    "stack" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TableSeat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AgentRegistry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "model" TEXT,
    "seed" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentRegistry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AggregateStat" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "handsPlayed" INTEGER NOT NULL DEFAULT 0,
    "handsWon" INTEGER NOT NULL DEFAULT 0,
    "bbWon" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "invalidActions" INTEGER NOT NULL DEFAULT 0,
    "timeouts" INTEGER NOT NULL DEFAULT 0,
    "foldCount" INTEGER NOT NULL DEFAULT 0,
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "checkCount" INTEGER NOT NULL DEFAULT 0,
    "raiseCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AggregateStat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Hand" (
    "id" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "handNumber" INTEGER NOT NULL,
    "seed" TEXT NOT NULL,
    "buttonSeat" INTEGER NOT NULL,
    "smallBlind" INTEGER NOT NULL,
    "bigBlind" INTEGER NOT NULL,
    "totalPot" INTEGER NOT NULL DEFAULT 0,
    "winnerSummary" JSONB,
    "finalState" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Hand_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HandEvent" (
    "id" TEXT NOT NULL,
    "handId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "eventIndex" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "seat" INTEGER,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TableSeat_tableId_seat_key" ON "TableSeat"("tableId", "seat");
CREATE INDEX "TableSeat_agentId_idx" ON "TableSeat"("agentId");
CREATE UNIQUE INDEX "AggregateStat_agentId_key" ON "AggregateStat"("agentId");
CREATE UNIQUE INDEX "Hand_tableId_handNumber_key" ON "Hand"("tableId", "handNumber");
CREATE INDEX "Hand_tableId_idx" ON "Hand"("tableId");
CREATE UNIQUE INDEX "HandEvent_handId_eventIndex_key" ON "HandEvent"("handId", "eventIndex");
CREATE INDEX "HandEvent_tableId_handId_idx" ON "HandEvent"("tableId", "handId");

ALTER TABLE "TableSeat" ADD CONSTRAINT "TableSeat_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "Table"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TableSeat" ADD CONSTRAINT "TableSeat_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentRegistry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AggregateStat" ADD CONSTRAINT "AggregateStat_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentRegistry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Hand" ADD CONSTRAINT "Hand_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "Table"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HandEvent" ADD CONSTRAINT "HandEvent_handId_fkey" FOREIGN KEY ("handId") REFERENCES "Hand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
