import type { BbPluginApi } from "@get-bb/plugin-sdk";

// Requested turns include messages sent while a response is in progress.
// Normally one event suffices. Step past any agent or system turns.
export async function sessionInfo(bb: BbPluginApi, threadId: string) {
  let beforeSeq: number | undefined;
  let limit = 1;
  // The latest request determines the model, even if it was automated.
  // Only a direct user message may move a session to a different day.
  let model: string | null = null;
  for (;;) {
    const events = await bb.sdk.threads.events.list({
      threadId,
      types: ["client/turn/requested"],
      order: "desc",
      beforeSeq,
      limit,
    });
    const newest = events[0];
    if (beforeSeq === undefined && newest?.type === "client/turn/requested")
      model = newest.data.execution?.model?.trim() || null;
    for (const event of events) {
      if (
        event.type === "client/turn/requested" &&
        event.data.initiator === "user" &&
        !event.data.senderThreadId &&
        event.data.originPluginId !== "automations"
      )
        return { sent: event.createdAt, model };
    }
    const next = events.at(-1)?.seq;
    if (
      events.length < limit ||
      !next ||
      (beforeSeq !== undefined && next >= beforeSeq)
    )
      return { sent: 0, model };
    beforeSeq = next;
    limit = 8;
  }
}
