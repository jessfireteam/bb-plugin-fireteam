import { useState, useEffect, useMemo } from "react";
import { useRpc, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { z } from "zod";
import type { rpcContract } from "./server";
import type { specialistContract } from "./specialists/model";

type Snapshot = z.infer<typeof specialistContract.specialist_badges.output>;

export function useBadges(
  threads: readonly PluginSidebarThread[],
  active: string | null,
) {
  const rpc = useRpc<typeof rpcContract>();
  const [snapshot, update] = useState<Snapshot>();
  const count = threads.length;
  useEffect(() => {
    let live = true,
      pending = false;
    const load = async () => {
      if (pending || (document.hidden && document.visibilityState === "hidden"))
        return;
      pending = true;
      try {
        const data = await rpc.call("specialist_badges", null);
        if (live)
          update((old) =>
            JSON.stringify(old) === JSON.stringify(data) ? old : data,
          );
      } catch {
        /* A failed refresh should never interrupt the thread list. */
      } finally {
        pending = false;
      }
    };
    void load();
    const timer = setInterval(load, 10000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [rpc, active, count]);
  return useMemo(() => {
    const byBot = new Map(snapshot?.specialists.map((b) => [b.id, b]));
    const direct = new Map(
      snapshot?.bindings.map((b) => [b.threadId, b.specialistId]),
    );
    const detached = new Set(snapshot?.detached);
    const parents = new Map(threads.map((t) => [t.id, t.parentThreadId]));
    const result = new Map<string, Snapshot["specialists"][number]>();
    for (const t of threads) {
      let id: string | null | undefined = t.id;
      const seen = new Set<string>();
      while (id && !seen.has(id)) {
        const owner = direct.get(id);
        if (owner) {
          const bot = byBot.get(owner);
          if (bot) result.set(t.id, bot);
          break;
        }
        if (detached.has(id)) break;
        seen.add(id);
        id = parents.get(id);
      }
    }
    return result;
  }, [threads, snapshot]);
}
