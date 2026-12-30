import { useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import * as Dialog from "@radix-ui/react-dialog";
const pages = ["Decisions", "Lessons", "Current", "References"] as const;
export function Knowledge({
  bot,
  close,
}: {
  bot: { id: string; name: string };
  close: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [page, choose] = useState<(typeof pages)[number]>("Decisions");
  const [saved, set] = useState<{ revision: string; text: string }>();
  const [text, write] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const dirty = saved && saved.text !== text;
  const leave = () =>
    !busy && (!dirty || window.confirm("Discard unsaved notes?"));
  useEffect(() => {
    let active = true;
    set(undefined);
    write("");
    fail("");
    rpc.call("knowledge_read", { botId: bot.id, page }).then(
      (r) => {
        if (active) {
          set(r);
          write(r.text);
        }
      },
      (e) => {
        if (active) fail(String(e));
      },
    );
    return () => {
      active = false;
    };
  }, [bot.id, page, rpc]);
  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next && leave()) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          data-bb-plugin-root=""
          data-bb-plugin="fireteam"
          className="db-shade"
        />
        <Dialog.Content
          data-bb-plugin-root=""
          data-bb-plugin="fireteam"
          data-bb-portaled-overlay=""
          className="db-dialog db-compose"
        >
          <div className="db-dialog-title">
            <Dialog.Title>{bot.name} · Long-term notes</Dialog.Title>
            <Dialog.Close>Close</Dialog.Close>
          </div>
          <Dialog.Description>
            Open a page to review or change what this specialist can look up.
            Context holds the instructions and memory loaded into each new
            session.
          </Dialog.Description>
          <div className="db-pages">
            {pages.map((p) => (
              <button
                key={p}
                aria-pressed={p === page}
                onClick={() => {
                  if (page !== p && leave()) choose(p);
                }}
              >
                {p}
              </button>
            ))}
          </div>
          <textarea
            aria-label={page}
            disabled={!saved || busy}
            className="db-knowledge"
            maxLength={100000}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <div className="db-pages">
            <button
              disabled={!dirty || busy}
              aria-pressed={!!dirty}
              onClick={async () => {
                if (!saved) return;
                wait(true);
                fail("");
                try {
                  set(
                    await rpc.call("knowledge_write", {
                      botId: bot.id,
                      page,
                      revision: saved.revision,
                      text,
                    }),
                  );
                } catch (e) {
                  fail(String(e));
                } finally {
                  wait(false);
                }
              }}
            >
              {busy
                ? "Saving…"
                : dirty
                  ? "Save changes"
                  : saved
                    ? "Saved"
                    : "Loading…"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
