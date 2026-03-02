import path from "node:path";
import dotenv from "dotenv";
import { createEngineServer } from "./server";
import { logger } from "./logger";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

const run = async () => {
  const { start, close } = await createEngineServer();
  await start();

  const shutdown = async () => {
    logger.info("engine shutdown requested");
    await close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
};

run().catch((error) => {
  logger.error({ err: error }, "engine failed to boot");
  process.exit(1);
});
