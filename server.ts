import { footerReader, footerData } from "./footerData.ts";
import { sessionInfo } from "./latest.ts";
import { notes, noteKey, noteResult, noteWrite } from "./notes.ts";
import { folders } from "./folder.ts";
import { specialists } from "./specialists/service.ts";
import { specialistContract } from "./specialists/model.ts";
import {
  groupSchema,
  groupsSchema,
  noGroups,
  check,
  type Groups,
} from "./groups.ts";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
const reminder = z.object({ action: z.string(), at: z.number().int() });
export type Reminder = z.infer<typeof reminder>;
export const rpcContract = defineRpcContract({
  ...specialistContract,
  footer_status: { input: z.null(), output: footerData },
  session_info: {
    input: z.object({ ids: z.array(z.string().min(1).max(128)).max(32) }),
    output: z.record(
      z.string(),
      z.object({ sent: z.number(), model: z.string().nullable() }),
    ),
  },
  knowledge_read: { input: noteKey, output: noteResult },
  knowledge_write: { input: noteWrite, output: noteResult },
  waiting_items: { input: z.null(), output: z.record(z.string(), reminder) },
  clear_waiting: {
    input: z
      .object({ threadId: z.string().min(1).max(128), at: reminder.shape.at })
      .strict(),
    output: z.boolean(),
  },
  waiting: { input: z.null(), output: z.record(z.string(), z.string()) },
  groups_get: { input: z.null(), output: groupsSchema },
  groups_set: {
    input: z.object({ groups: z.array(groupSchema).max(6) }).strict(),
    output: groupsSchema,
  },
  folder_group_set: {
    input: z
      .object({
        sectionId: z.string().min(1).max(128),
        groupId: z.string().max(32).nullable(),
      })
      .strict(),
    output: groupsSchema,
  },
});
export default async function fireteam(bb: BbPluginApi) {
  const kv = bb.storage.kv;
  const notify = () => bb.realtime.publish("changed", {});
  const team = specialists(bb, notify);
  folders(bb, team.cli);
  const prefix = "wait/";
  const tracked = new Set<string>();
  const read = (key: string) => kv.get<Reminder>(key);
  async function items() {
    const result: Record<string, Reminder> = Object.create(null);
    for (const key of await kv.list(prefix)) {
      const item = await read(key);
      if (item) result[key.slice(prefix.length)] = item;
    }
    return result;
  }
  // BB's KV has no conditional delete. Keep reports and both clearing paths
  // in order so a replacement can't arrive between the read and delete.
  let writes = Promise.resolve();
  function write<T>(fn: () => Promise<T>) {
    const next = writes.then(fn);
    writes = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  function clear(key: string, at: number) {
    return write(async () => {
      if ((await read(key))?.at !== at) return false;
      await kv.delete(key);
      tracked.delete(key);
      notify();
      return true;
    });
  }
  async function groups(): Promise<Groups> {
    const saved = groupsSchema.safeParse(await kv.get("groups"));
    return saved.success ? saved.data : noGroups;
  }
  function saveGroups(change: (old: Groups) => Groups) {
    return write(async () => {
      const next = change(await groups());
      await kv.set("groups", next);
      notify();
      return next;
    });
  }
  bb.rpc.register(rpcContract, {
    ...team.handlers,
    groups_get: groups,
    groups_set: (input) => {
      check(input.groups);
      return saveGroups((old) => ({
        groups: input.groups,
        folders: Object.fromEntries(
          Object.entries(old.folders).filter(([, id]) =>
            input.groups.some((g) => g.id === id),
          ),
        ),
      }));
    },
    folder_group_set: ({ sectionId, groupId }) =>
      saveGroups((old) => {
        if (groupId && !old.groups.some((g) => g.id === groupId))
          throw new Error("Unknown group");
        const folders = { ...old.folders };
        if (groupId) folders[sectionId] = groupId;
        else delete folders[sectionId];
        return { ...old, folders };
      }),
    footer_status: footerReader(bb),
    session_info: async ({ ids }) => {
      // Only timestamps and model IDs leave the server. Limit concurrent local lookups.
      const result: Record<
        string,
        Awaited<ReturnType<typeof sessionInfo>>
      > = Object.create(null);
      for (let i = 0; i < ids.length; i += 4) {
        await Promise.all(
          ids.slice(i, i + 4).map(async (id) => {
            try {
              result[id] = await sessionInfo(bb, id);
            } catch {
              // Omit failed lookups so the sidebar keeps its last date and retries.
            }
          }),
        );
      }
      return result;
    },
    knowledge_read: async (input) =>
      notes(bb.storage.experimental_directory(), input),
    knowledge_write: async (input) =>
      notes(bb.storage.experimental_directory(), input, input),
    waiting_items: items,
    clear_waiting: ({ threadId, at }) => clear(prefix + threadId, at),
    // Retain the text-only response for existing clients.
    waiting: async () =>
      Object.fromEntries(
        Object.entries(await items()).map(([id, item]) => [id, item.action]),
      ),
  });
  async function reconcile(threadId: string) {
    const key = prefix + threadId;
    if (!tracked.has(key)) return;
    const block = await read(key);
    if (!block) return;
    const turns = await bb.sdk.threads.events.list({
      threadId,
      types: ["client/turn/requested"],
      order: "desc",
      limit: 12,
    });
    if (
      !turns.some(
        (turn) =>
          turn.createdAt > block.at &&
          turn.type === "client/turn/requested" &&
          turn.data.initiator === "user",
      )
    )
      return;
    await clear(key, block.at);
  }
  bb.events.on("experimental_thread.events", ({ thread }) =>
    reconcile(thread.id),
  );
  for (const key of await kv.list(prefix)) {
    tracked.add(key);
    await reconcile(key.slice(prefix.length)).catch(() =>
      bb.log.warn("Could not check an earlier blocker"),
    );
  }
  bb.agents.registerTool({
    name: "fireteam_blocked",
    experimental_alwaysListed: true,
    description:
      "Show the one action the user must take to unblock the current BB thread.",
    instructions:
      "Immediately before ending a turn where the requested goal is unfinished and you cannot proceed until the user acts, call fireteam_blocked with the required action in 3–12 words. Never include secrets. Skip optional follow-ups, completed work, review suggestions, and questions you can resolve yourself. BB handles native approval dialogs. User replies clear this signal. If still blocked, report again.",
    parameters: z.object({ action: z.string().trim().min(3).max(140) }),
    async execute({ action }, { threadId }) {
      if (!threadId) return "No active thread";
      await write(async () => {
        const key = prefix + threadId;
        const last = await read(key);
        await kv.set(key, {
          action,
          at: Math.max(Date.now(), (last?.at ?? 0) + 1),
        });
        tracked.add(key);
        notify();
      });
      return "Listed in Waiting on You";
    },
  });
}
