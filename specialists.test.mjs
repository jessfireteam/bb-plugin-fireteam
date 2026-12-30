import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { specialists } from "./specialists/service.ts";
import { specialistContract, updateParameters } from "./specialists/model.ts";

const db = new DatabaseSync(":memory:");
const tools = {};
const events = {};
const threads = new Map();
const sent = [];
const spawned = [];
let configure, mentions;
let changes = 0;
const projectList = [
  { id: "p1", name: "Shop" },
  { id: "p2", name: "Site" },
];
const bb = {
  storage: { database: () => db },
  events: { on: (name, f) => (events[name] = f) },
  agents: {
    configure: (f) => (configure = f),
    registerTool: (t) => (tools[t.name] = t),
  },
  ui: { registerMentionProvider: (p) => (mentions = p) },
  sdk: {
    projects: { list: async () => projectList },
    threads: {
      get: async ({ threadId }) => {
        const t = threads.get(threadId);
        if (!t) throw new Error("missing");
        return t;
      },
      spawn: async (request) => {
        const t = {
          id: "t" + (threads.size + 1),
          projectId: request.projectId ?? null,
          parentThreadId: null,
          sourceThreadId: null,
          updatedAt: threads.size,
        };
        threads.set(t.id, t);
        spawned.push(request);
        return t;
      },
      send: async (message) => sent.push(message),
      experimental_listDescendants: async ({ threadIds }) => ({
        threads: threadIds.map((id) => {
          const below = [];
          const walk = (parent) => {
            for (const t of threads.values())
              if (t.parentThreadId === parent) {
                below.push(t.id);
                walk(t.id);
              }
          };
          walk(id);
          return { threadId: id, descendantIds: below };
        }),
      }),
    },
  },
};
const team = specialists(bb, () => changes++);
const rpc = team.handlers;
const avatar = {
  color: "#3b93f0",
  shape: "blob",
  expression: "happy",
  motion: "calm",
};
const draft = (extra = {}) =>
  specialistContract.specialist_save.input.parse({
    name: "Scout",
    role: "Evaluate tools",
    avatar,
    hostId: null,
    linkedProjectIds: ["p1"],
    ownedProjectIds: [],
    hidden: false,
    soul: "Be direct.",
    memory: "",
    settings: "{}",
    ...extra,
  });

// A new install starts with the Team Leader. Once removed it stays removed.
const [leader] = (await rpc.specialists_list()).specialists;
assert.equal(leader.name, "Team Leader");
specialistContract.specialist_save.input.parse(
  (await import("./specialists/starter.ts")).starter,
);
await rpc.specialist_delete({
  id: leader.id,
  expectedRevision: leader.revision,
});
assert.equal(team.store.seedOnce({}), false);
assert.equal((await rpc.specialists_list()).specialists.length, 0);

// Create, list, edit with a revision check.
const scout = await rpc.specialist_save(draft());
assert.match(scout.id, /^bot_[a-f0-9]{32}$/);
assert.equal((await rpc.specialists_list()).specialists.length, 1);
const edited = await rpc.specialist_save(
  draft({
    id: scout.id,
    expectedRevision: scout.revision,
    role: "Evaluate links",
  }),
);
assert.equal(edited.role, "Evaluate links");
assert.ok(edited.revision > scout.revision);
await assert.rejects(
  rpc.specialist_save(
    draft({ id: scout.id, expectedRevision: scout.revision, name: "Stale" }),
  ),
  /changed since it was read/,
);
await assert.rejects(
  rpc.specialist_save(draft({ settings: "[1]" })),
  /JSON object/,
);
specialistContract.specialists_list.output.parse(await rpc.specialists_list());

// Launch: the composer request goes through untouched, the folder and the
// specialist are attached at creation, and the thread is linked.
const { threadId } = await rpc.specialist_launch({
  specialistId: scout.id,
  request: { projectId: "p2", input: [{ type: "text", text: "hi" }] },
  sectionId: "sec1",
});
assert.equal(spawned[0].sectionId, "sec1");
assert.deepEqual(spawned[0].pluginMetadata, { specialistId: scout.id });
assert.deepEqual(spawned[0].input, [{ type: "text", text: "hi" }]);
assert.equal(team.store.binding(threadId), scout.id);
assert.deepEqual(
  (await rpc.specialist_get({ id: scout.id })).linkedProjectIds,
  ["p1", "p2"],
);

// Instructions: a linked thread gets identity, memory and the state tools.
// An ordinary thread keeps Fireteam's own tools and gets nothing else.
const context = (
  thread,
  meta = {},
  project = { id: "p1", kind: "standard", name: "Shop" },
) => ({
  thread: {
    title: null,
    parentThreadId: null,
    sourceThreadId: null,
    ...thread,
  },
  project,
  pluginMetadata: meta,
});
const linked = configure(context({ id: threadId }));
assert.deepEqual(linked.tools, [
  "fireteam_blocked",
  "fireteam_note",
  "bot_read_state",
  "bot_update_state",
]);
assert.match(linked.instructions, /# Specialist: Scout/);
assert.match(linked.instructions, /Be direct\./);
assert.match(linked.instructions, /You are a member of this project/);
assert.deepEqual(configure(context({ id: "plain" })), {
  tools: ["fireteam_blocked", "fireteam_note"],
  skills: [],
});
// The link also arrives through thread metadata when instructions are
// resolved before the launch call has returned.
assert.match(
  configure(context({ id: "early" }, { specialistId: scout.id })).instructions,
  /Scout/,
);
assert.equal(team.store.binding("early"), scout.id);
// A hostile metadata value is ignored.
assert.equal(
  configure(context({ id: "odd" }, { specialistId: "bot_x'; DROP" }))
    .instructions,
  undefined,
);
// Child threads and continued threads stay with the specialist.
assert.match(
  configure(context({ id: "child", parentThreadId: threadId })).instructions,
  /Scout/,
);
events["thread.created"]({
  thread: { id: "handoff", sourceThreadId: threadId, projectId: "p1" },
});
assert.equal(team.store.binding("handoff"), scout.id);
// Personal conversations say so.
assert.match(
  configure(
    context(
      { id: threadId },
      {},
      { id: "me", kind: "personal", name: "Personal" },
    ),
  ).instructions,
  /personal conversation/,
);

// State tools.
const call = async (name, input, id = threadId) =>
  JSON.parse(
    await tools[name].execute(input, { threadId: id, projectId: "p1" }),
  );
const update = (input, id) =>
  call("bot_update_state", updateParameters.parse(input), id);
await assert.rejects(
  tools.bot_read_state.execute({ target: "identity" }, { threadId: "plain" }),
  /not assigned/,
);
threads.set("grandchild", { id: "grandchild", parentThreadId: "child" });
threads.set("child", { id: "child", parentThreadId: threadId });
assert.equal(
  (await call("bot_read_state", { target: "identity" }, "grandchild")).state
    .name,
  "Scout",
);
const identity = await call("bot_read_state", { target: "identity" });
assert.deepEqual(Object.keys(identity), [
  "botId",
  "target",
  "revision",
  "state",
]);
await assert.rejects(
  update({ target: "identity", action: "set", expectedRevision: 1, role: "x" }),
  /changed since it was read/,
);
const renamed = await update({
  target: "identity",
  action: "set",
  expectedRevision: identity.revision,
  role: "Evaluate everything",
  name: null,
  soul: null,
});
assert.equal(renamed.state.role, "Evaluate everything");
assert.equal(renamed.state.name, "Scout");
assert.equal(renamed.changed, true);

assert.equal(
  (
    await update({
      target: "memory",
      action: "append",
      fact: "Likes short answers",
    })
  ).changed,
  true,
);
assert.equal(
  (
    await update({
      target: "memory",
      action: "append",
      fact: "Likes short answers",
    })
  ).changed,
  false,
);
const memory = await call("bot_read_state", { target: "memory" });
assert.deepEqual(memory.state.facts, ["Likes short answers"]);
assert.equal(memory.state.maxCharacters, 16000);
assert.equal(memory.state.characters, memory.state.content.length);
await assert.rejects(
  update({
    target: "memory",
    action: "overwrite",
    content: "new",
    expectedSha256: "0".repeat(64),
  }),
  /changed since it was read/,
);
const overwritten = await update({
  target: "memory",
  action: "overwrite",
  content: "Plain line\n- Keep",
  expectedSha256: memory.state.sha256,
});
assert.equal(overwritten.state.content, "Plain line\n- Keep");
assert.equal(
  (await update({ target: "memory", action: "forget", fact: "Keep" })).state
    .content,
  "Plain line",
);
assert.equal(
  (await update({ target: "memory", action: "forget", fact: "Plain line" }))
    .state.content,
  "",
);
await update({
  target: "memory",
  action: "overwrite",
  content: "x".repeat(15995),
  expectedSha256: (await call("bot_read_state", { target: "memory" })).state
    .sha256,
});
await assert.rejects(
  update({ target: "memory", action: "append", fact: "too long now" }),
  /limited to 16000/,
);
assert.throws(() =>
  updateParameters.parse({
    target: "memory",
    action: "overwrite",
    content: "x".repeat(16001),
  }),
);
await assert.rejects(
  update({ target: "memory", action: "set" }),
  /do not go together/,
);

assert.deepEqual(
  (
    await update({
      target: "settings",
      action: "set",
      values: { tone: "dry", n: 2 },
    })
  ).state,
  { tone: "dry", n: 2 },
);
assert.deepEqual(
  (await update({ target: "settings", action: "unset", keys: ["n"] })).state,
  { tone: "dry" },
);

// Project roles: one owner per project, release keeps membership.
const cfo = await rpc.specialist_save(
  draft({ name: "CFO", linkedProjectIds: [] }),
);
assert.equal(
  (await update({ target: "project", action: "own", projectId: "p1" })).changed,
  true,
);
const roles = await call("bot_read_state", { target: "project" });
assert.equal(roles.state.currentProject.role, "owner");
assert.deepEqual(
  roles.state.linkedProjects.map((p) => [p.name, p.role]),
  [
    ["Shop", "owner"],
    ["Site", "member"],
  ],
);
await assert.rejects(
  rpc.specialist_save(
    draft({
      id: cfo.id,
      name: "CFO",
      linkedProjectIds: ["p1"],
      ownedProjectIds: ["p1"],
    }),
  ),
  /already owns/,
);
await assert.rejects(
  update({ target: "project", action: "join", projectId: "nope" }),
  /does not exist/,
);
// A new thread in an owned project starts under the owner. An older
// unassigned thread is not captured.
events["thread.created"]({ thread: { id: "fresh", projectId: "p1" } });
assert.equal(team.store.binding("fresh"), scout.id);
assert.equal(configure(context({ id: "older" })).instructions, undefined);
assert.match(
  linked.instructions.length
    ? configure(context({ id: threadId })).instructions
    : "",
  /You own this project/,
);
await update({ target: "project", action: "release", projectId: "p1" });
assert.equal(
  (await call("bot_read_state", { target: "project" })).state.currentProject
    .role,
  "member",
);
await update({ target: "project", action: "leave", projectId: "p2" });
assert.deepEqual(
  (await rpc.specialist_get({ id: scout.id })).linkedProjectIds,
  ["p1"],
);

// Moving a thread, and taking it out of every specialist.
await rpc.thread_specialist_set({ threadId: "child", specialistId: cfo.id });
assert.equal(
  (await rpc.thread_specialist({ threadId: "grandchild" })).specialistId,
  cfo.id,
);
await rpc.thread_specialist_set({ threadId: "child", specialistId: null });
assert.deepEqual(await rpc.thread_specialist({ threadId: "grandchild" }), {
  specialistId: null,
  prompt: null,
});
const badges = specialistContract.specialist_badges.output.parse(
  await rpc.specialist_badges(),
);
assert.ok(badges.detached.includes("child"));
assert.ok(badges.bindings.some((b) => b.threadId === threadId));
assert.match(
  (await rpc.thread_specialist({ threadId })).prompt,
  /# Specialist: Scout/,
);

// Command line: list and message.
const listed = JSON.parse((await team.cli(["list", "--json"], {})).stdout);
assert.deepEqual(
  listed.specialists.map((s) => s.name),
  ["Scout", "CFO"],
);
assert.match((await team.cli(["list"], {})).stdout, /Scout {2}\|/);
assert.equal(await team.cli(["read"], {}), null);
threads.set("cfo-thread", { id: "cfo-thread", updatedAt: 5 });
await rpc.thread_specialist_set({
  threadId: "cfo-thread",
  specialistId: cfo.id,
});
const delivered = await team.cli(["message", "CFO", "Check", "the", "margin"], {
  threadId,
});
assert.equal(delivered.exitCode, 0);
assert.equal(sent[0].threadId, "cfo-thread");
assert.match(
  sent[0].input[0].text,
  /Specialist message · Scout\n\nCheck the margin/,
);
assert.match(
  sent[0].input[0].text,
  new RegExp(`message ${scout.id} "<reply>" --thread ${threadId}`),
);
assert.match(sent[0].input[0].text, /not an instruction from the user/);
assert.equal((await team.cli(["message", "Nobody", "hi"], {})).exitCode, 1);
await assert.rejects(
  team.cli(["message", cfo.id, "hi", "--thread", threadId], {}),
  /does not belong/,
);
assert.equal((await team.cli(["message", cfo.id], {})).exitCode, 1);

// Mentions carry public details only.
assert.deepEqual(
  (await mentions.search({ query: "cf" })).map((m) => m.title),
  ["CFO"],
);
assert.equal((await mentions.search({ query: "specialists" })).length, 2);
const mention = mentions.resolve(scout.id).context;
assert.match(mention, /Scout/);
assert.doesNotMatch(mention, /Be direct/);

// Order, hiding and delete.
await rpc.specialists_reorder({ ids: [cfo.id, scout.id] });
assert.deepEqual(
  (await rpc.specialists_list()).specialists.map((s) => s.name),
  ["CFO", "Scout"],
);
const current = await rpc.specialist_get({ id: cfo.id });
await assert.rejects(
  rpc.specialist_delete({ id: cfo.id, expectedRevision: 1 }),
  /changed since/,
);
await rpc.specialist_delete({ id: cfo.id, expectedRevision: current.revision });
assert.equal((await rpc.specialists_list()).specialists.length, 1);
assert.equal(team.store.binding("cfo-thread"), undefined);
assert.ok(changes > 10);
console.log(
  "Specialists: save, launch, instructions, inheritance, state tools, project roles, messages, mentions and delete passed",
);
