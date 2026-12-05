import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createStore } from "./db.ts";

const config = readConfig();
const db = await createStore({
  dataDir: `${config.dataDir}/openkitty.db`,
  databaseUrl: config.databaseUrl,
});
await db.recoverInterruptedActions();
const { app, agent, injectWebSocket } = await createApp(db, config);
if (config.taskWorkerEnabled) agent.start();
if (config.accessKeyFile)
  console.log(
    `[OpenKitty] Access key (sign in with this): ${config.accessKey}\n` +
      `[OpenKitty] It is saved in ${config.accessKeyFile}; set OPENKITTY_ACCESS_KEY to choose your own.`,
  );
const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, () =>
  console.log(`OpenKitty ${config.mode} API ready at ${config.publicUrl}`),
);
injectWebSocket(server);
const shutdown = () => {
  server.close(() => {
    void agent
      .stop()
      .then(() => db.close())
      .then(() => process.exit(0));
  });
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
