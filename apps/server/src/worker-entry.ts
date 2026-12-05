import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createStore } from "./db.ts";

const config = readConfig();
// SQLite (WAL) is shared with the API when both run on the same machine and DATA_DIR.
const db = await createStore({
  dataDir: `${config.dataDir}/openkitty.db`,
  databaseUrl: config.databaseUrl,
});
const { agent } = await createApp(db, config);
agent.start();
console.log("OpenKitty task worker running");
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await agent.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", () => {
  void stop().catch(() => process.exit(1));
});
process.on("SIGTERM", () => {
  void stop().catch(() => process.exit(1));
});
