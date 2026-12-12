import { buildApp } from "./app";
import { closeCache } from "./cache";
import { config } from "./config";
import { pool } from "./db";
import { migrate } from "./migrate";

const app = await buildApp({ logger: true });
await migrate();
await app.listen({ port: config.port, host: "0.0.0.0" });
console.log(`${config.brand.name} API listening on ${config.publicBaseUrl}`);

async function shutdown() {
  await app.close();
  await closeCache();
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
