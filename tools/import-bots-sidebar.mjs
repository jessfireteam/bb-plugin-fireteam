// One-time import of specialists from a Bots Sidebar database into Fireteam.
// Reads the old database without changing it. Run while Fireteam is disabled:
//   node tools/import-bots-sidebar.mjs --from <bots data.db> --to <fireteam data.db>
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { openStore } from "../specialists/store.ts";

const { values } = parseArgs({
  options: { from: { type: "string" }, to: { type: "string" } },
});
if (!values.from || !values.to) {
  console.error("Usage: --from <bots data.db> --to <fireteam data.db>");
  process.exit(2);
}
const source = new DatabaseSync(values.from, { readOnly: true });
const target = new DatabaseSync(values.to);
openStore(target);
if (target.prepare("SELECT COUNT(*) AS n FROM specialists").get().n) {
  console.error("Fireteam already has specialists. Nothing imported.");
  process.exit(1);
}
const bots = source
  .prepare("SELECT id,data FROM bots")
  .all()
  .map((row) => ({ id: row.id, ...JSON.parse(row.data) }))
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const owners = source
  .prepare("SELECT project_id,bot_id FROM bot_project_owners")
  .all();
const insert = target.prepare(
  "INSERT INTO specialists(id,position,hidden,profile,soul,memory,settings,revision) VALUES(?,?,?,?,?,?,?,?)",
);
const link = target.prepare(
  "INSERT INTO specialist_projects(specialist_id,project_id,owner,position) VALUES(?,?,?,?)",
);
const bind = target.prepare(
  "INSERT OR REPLACE INTO specialist_threads(thread_id,specialist_id) VALUES(?,?)",
);
target.exec("BEGIN IMMEDIATE");
try {
  bots.forEach((bot, position) => {
    insert.run(
      bot.id,
      position,
      bot.hiddenUntilActivity ? 1 : 0,
      JSON.stringify({
        name: bot.name,
        role: bot.role ?? "",
        avatar: bot.avatar,
        hostId: bot.hostId ?? null,
      }),
      bot.soul ?? "",
      bot.memory ?? "",
      JSON.stringify(bot.settings ?? {}, null, 2) + "\n",
      bot.updatedAt ?? Date.now(),
    );
    const owned = owners
      .filter((o) => o.bot_id === bot.id)
      .map((o) => o.project_id);
    [...new Set([...(bot.linkedProjectIds ?? []), ...owned])].forEach(
      (projectId, at) =>
        link.run(bot.id, projectId, owned.includes(projectId) ? 1 : 0, at),
    );
  });
  const known = new Set(bots.map((b) => b.id));
  let threads = 0;
  for (const row of source
    .prepare("SELECT thread_id,bot_id FROM bot_threads")
    .all())
    if (known.has(row.bot_id)) {
      bind.run(row.thread_id, row.bot_id);
      threads++;
    }
  // A thread the user took out of every bot stays out.
  let detached = 0;
  for (const row of source
    .prepare("SELECT thread_id FROM thread_detached")
    .all()) {
    bind.run(row.thread_id, null);
    detached++;
  }
  target.exec("COMMIT");
  console.log(
    JSON.stringify({
      specialists: bots.length,
      threads,
      detached,
      owners: owners.length,
    }),
  );
} catch (error) {
  target.exec("ROLLBACK");
  throw error;
}
