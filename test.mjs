import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { group, state } from "./model.ts";
import fireteam from "./server.ts";
const now = new Date(2026, 2, 9, 0, 30).getTime();
const t = {
  id: "demo",
  createdAt: new Date(2026, 2, 8, 0, 30).getTime(),
  updatedAt: now,
  status: "idle",
};
const rows = [
  t,
  { ...t, id: "new", createdAt: now },
  { ...t, id: "hidden", isHidden: true },
  { ...t, id: "old", isArchived: true },
  { ...t, id: "project", sectionId: "s", isPinned: true },
  { ...t, id: "p", isPinned: true },
];
const data = group(rows, [{ id: "s" }], {}, now);
assert.deepEqual(
  data.days.map((d) => d.label),
  ["Today", "Yesterday"],
);
assert.deepEqual(
  data.days.flatMap((d) => d.rows.map((t) => t.id)),
  ["new", "demo", "project", "p"],
);
// A read/rename can change updatedAt. Only a user send changes the day.
const recent = group(rows, [{ id: "s" }], {}, now, {
  demo: now,
  new: now - 1000,
  p: now,
  project: now,
});
assert.deepEqual(
  recent.days.map((d) => d.label),
  ["Today"],
);
assert.deepEqual(
  recent.days[0].rows.map((t) => t.id),
  ["demo", "project", "p", "new"],
);
assert.equal(recent.projects.get("s")[0].id, "project");
assert.equal(recent.pins[0].id, "p");
assert.equal(
  group([t], [], { demo: { action: "Choose", at: 1 } }, now, { demo: now })
    .blocked[0].id,
  "demo",
);
assert.equal(data.pins.length, 1);
assert.equal(data.projects.get("s").length, 1);
assert.equal(
  group([{ ...t, hasPendingInteraction: true }], [], {}, now).blocked.length,
  1,
);
for (const [indicator, expected] of Object.entries({
  runtime: "Working",
  "background-command": "Background",
  "queued-waiting": "Queued",
  "unread-error": "Failed",
  draft: "Draft",
  "waiting-for-input": "Needs input",
  none: "Idle",
}))
  assert.equal(state({ ...t, indicator }, false), expected);
assert.equal(state({ ...t, isUnread: true }, false), "Unread");
const { sessionInfo } = await import("./latest.ts");
const history = Array.from({ length: 14 }, (_, i) => ({
  seq: 14 - i,
  createdAt: now - i,
  type: "client/turn/requested",
  data:
    i === 0
      ? {
          initiator: "user",
          originPluginId: "automations",
          execution: { model: "gemini-4-neon" },
        }
      : i === 1
        ? { initiator: "user", senderThreadId: "other" }
        : { initiator: i === 12 ? "user" : "system" },
}));
const list = async ({ beforeSeq = Infinity, limit, types, order }) => {
  assert.equal(order, "desc");
  assert.deepEqual(types, ["client/turn/requested"]);
  return history.filter((e) => e.seq < beforeSeq).slice(0, limit);
};
assert.deepEqual(
  await sessionInfo({ sdk: { threads: { events: { list } } } }, "demo"),
  { sent: now - 12, model: "gemini-4-neon" },
);
let tool, dispatch, rpc;
const store = new Map();
let initiator = "system",
  timestamp = Date.now() + 10000;
const db = new DatabaseSync(":memory:");
let hook, instructions, noteTool;
const src = { id: "a", projectId: "p", sectionId: "s" };
await fireteam({
  experimental_hooks: { on: (_, f) => (hook = f) },
  cli: { register() {} },
  sdk: {
    threads: {
      get: async () => src,
      events: {
        list: async () => [
          {
            createdAt: timestamp,
            type: "client/turn/requested",
            data: { initiator },
          },
        ],
      },
    },
  },
  storage: {
    database: () => db,
    kv: {
      get: (k) => store.get(k),
      set: (k, v) => store.set(k, v),
      list: () => [...store.keys()],
      delete: (k) => store.delete(k),
    },
  },
  rpc: { register: (_, f) => (rpc = f) },
  realtime: { publish() {} },
  events: {
    on: (name, f) => (name === "thread.created" ? null : (dispatch = f)),
  },
  agents: {
    configure() {},
    contributeInstructions: (f) => (instructions = f),
    registerTool: (f) =>
      f.name === "fireteam_note"
        ? (noteTool = f)
        : f.name === "fireteam_blocked"
          ? (tool = f)
          : null,
  },
});
assert.equal((await rpc.session_info({ ids: ["demo"] })).demo.sent, 0);
initiator = "agent";
assert.equal((await rpc.session_info({ ids: ["demo"] })).demo.sent, 0);
initiator = "user";
assert.equal((await rpc.session_info({ ids: ["demo"] })).demo.sent, timestamp);
initiator = "system";
await tool.execute({ action: "Choose a folder" }, { threadId: "demo" });
await dispatch({ thread: { id: "demo" } });
assert.equal(
  group([t], [], await rpc.waiting_items(), now).blocked[0].id,
  "demo",
);
initiator = "user";
timestamp = Date.now() - 10000;
await dispatch({ thread: { id: "demo" } });
assert.equal((await rpc.waiting()).demo, "Choose a folder");
timestamp = Date.now() + 10000;
await dispatch({ thread: { id: "demo" } });
assert.deepEqual(await rpc.waiting(), {});
console.log(
  "Passed grouping, DST, visibility, pins, status, blocker and reply tests",
);

// Dismiss just the displayed report, including reports saved before upgrade.
store.set("wait/demo", { action: "Choose a folder", at: 100 });
await tool.execute({ action: "Another choice" }, { threadId: "other" });
const shown = (await rpc.waiting_items()).demo;
assert.equal(await rpc.clear_waiting({ threadId: "demo", at: shown.at }), true);
assert.deepEqual(await rpc.waiting(), { other: "Another choice" });
assert.equal(
  await rpc.clear_waiting({ threadId: "demo", at: shown.at }),
  false,
);
assert.equal(
  group(rows, [{ id: "s" }], await rpc.waiting_items(), now).days[1].rows[0].id,
  "demo",
);
await tool.execute({ action: shown.action }, { threadId: "demo" });
assert.equal(
  await rpc.clear_waiting({ threadId: "demo", at: shown.at }),
  false,
);
assert.equal((await rpc.waiting()).demo, shown.action);
const again = (await rpc.waiting_items()).demo;
await Promise.all([
  rpc.clear_waiting({ threadId: "demo", at: again.at }),
  tool.execute({ action: "New request" }, { threadId: "demo" }),
]);
assert.equal((await rpc.waiting()).demo, "New request");
await dispatch({ thread: { id: "demo" } });
assert.deepEqual(await rpc.waiting(), { other: "Another choice" });
console.log(
  "Passed individual clear, stale click, concurrent replacement and subsequent reply",
);

const context = (sectionId, projectId = "p") => {
  const thread = { id: "next", sectionId, projectId };
  assert.equal(hook({ thread }).action, "proceed");
  return instructions({ threadId: thread.id, projectId });
};
assert.equal(context(null), null);
await noteTool.execute(
  { folder: "s", note: "Pilot run completed" },
  { threadId: "a" },
);
assert.match(context("s"), /Pilot run completed/);
assert.doesNotMatch(context("other"), /Pilot run completed/);
assert.doesNotMatch(context("s", "other"), /Pilot run completed/);
assert.equal(context(null), null);
await noteTool.execute(
  { folder: "s", note: "Replaced first entry" },
  { threadId: "a" },
);
assert.doesNotMatch(context("s"), /Pilot run completed/);
src.sectionId = "other";
assert.match(
  await noteTool.execute(
    { folder: "s", note: "Wrong folder" },
    { threadId: "a" },
  ),
  /Nothing saved/,
);
assert.doesNotMatch(context("other"), /Wrong folder/);
console.log("Passed folder inheritance, isolation, replacement and move tests");

const { notes } = await import("./notes.ts");
const { mkdtempSync } = await import("node:fs");
const base = mkdtempSync("/private/tmp/fireteam-note-");
const key = { botId: "bot_" + "b".repeat(32), page: "Decisions" };
const initial = notes(base, key);
const changed = notes(base, key, { ...initial, text: "Example" });
assert.deepEqual(notes(base, key), changed);
assert.throws(() => notes(base, key, { ...initial, text: "stale" }));
assert.equal(notes(base, { ...key, botId: "bot_" + "c".repeat(32) }).text, "");
assert.throws(() => notes(base, { ...key, page: "../invalid" }));
console.log("Notes isolation, path safety and stale writes verified");

const G = await import("./groups.ts");
const cfg = await rpc.groups_set({
  groups: [
    { id: "fireteam", name: "FireTeam", projectIds: [], defaultProjectId: "ft" },
    { id: "personal", name: "Personal", projectIds: ["home", "garden"] },
  ],
});
assert.deepEqual(await rpc.groups_get(), cfg);
await rpc.folder_group_set({ sectionId: "h", groupId: "personal" });
await assert.rejects(
  rpc.folder_group_set({ sectionId: "h", groupId: "nope" }),
);
const g = await rpc.groups_get();
assert.equal(G.home(g), "fireteam");
assert.equal(G.projectGroup(g, "home"), "personal");
assert.equal(G.projectGroup(g, "anything"), "fireteam");
assert.equal(G.folderGroup(g, "h"), "personal");
assert.equal(G.folderGroup(g, "s"), "fireteam");
const has = (id) => ["h", "s"].includes(id);
assert.equal(G.threadGroup(g, { projectId: "ft", sectionId: "h" }, has), "personal");
assert.equal(G.threadGroup(g, { projectId: "home", sectionId: "gone" }, has), "personal");
assert.equal(G.threadGroup(g, { projectId: "ft", sectionId: null }, has), "fireteam");
assert.equal(G.botInGroup(g, ["ft"], "personal"), false);
assert.equal(G.botInGroup(g, ["ft", "garden"], "personal"), true);
assert.equal(G.groupProject(g, "personal", [undefined, "ft"]), "home");
assert.equal(G.groupProject(g, "personal", ["garden", "ft"]), "garden");
assert.equal(G.groupProject(g, "fireteam", ["home"]), "ft");
assert.throws(() =>
  rpc.groups_set({
    groups: [
      { id: "a", name: "A", projectIds: ["x"] },
      { id: "b", name: "B", projectIds: ["x"] },
    ],
  }),
);
// Removing a group drops its folder assignments. Those folders fall back home.
await rpc.groups_set({ groups: [cfg.groups[0]] });
assert.deepEqual((await rpc.groups_get()).folders, {});
assert.equal((await rpc.waiting()).other, "Another choice");
console.log("Groups: settings, folder filing, routing and validation verified");
