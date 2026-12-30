import { useEffect, useRef, useState } from "react";
import {
  useRpc,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";

// BB advances lastReadAt on direct sends, including steers, and also on reads.
// Treat it only as a reason to recheck. Never use it as a session's date.
export function useSessionInfo(threads: readonly Thread[]) {
  const rpc = useRpc<typeof rpcContract>();
  const checked = useRef(new Map<string, string>());
  const [info, setInfo] = useState<{
    sent: Record<string, number>;
    models: Record<string, string | null>;
  }>({ sent: {}, models: {} });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    const pending = threads
      .filter((t) => !t.isHidden && !t.isArchived)
      .map((t) => ({
        id: t.id,
        version: [
          t.providerId,
          t.lastReadAt,
          t.experimental_statusChangedAt,
          t.updatedAt,
        ].join("/"),
      }))
      .filter((t) => checked.current.get(t.id) !== t.version);
    if (!pending.length) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      let failed = false;
      for (let i = 0; live && i < pending.length; i += 32) {
        const batch = pending.slice(i, i + 32);
        try {
          const result = await rpc.call("session_info", {
            ids: batch.map((t) => t.id),
          });
          if (!live) return;
          for (const t of batch) {
            if (Object.hasOwn(result, t.id))
              checked.current.set(t.id, t.version);
            else failed = true;
          }
          setInfo((old) => {
            const sent = { ...old.sent },
              models = { ...old.models };
            for (const [id, value] of Object.entries(result)) {
              sent[id] = value.sent;
              models[id] = value.model;
            }
            return { sent, models };
          });
        } catch {
          failed = true;
          break;
        }
      }
      if (live && failed)
        timer = setTimeout(() => setRetry((n) => n + 1), 15000);
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [threads, rpc, retry]);
  return info;
}
