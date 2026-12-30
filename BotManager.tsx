import { Knowledge } from "./Knowledge";
import { useState, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { experimental_Icon as Icon, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { SpecialistEditor } from "./specialists/Editor";
import { Face } from "./specialists/Face";
import type { Specialist } from "./specialists/model";
import { home, projectGroup, groupProject, type Groups } from "./groups";

export function BotManager({ groups }: { groups: Groups }) {
  const multi = groups.groups.length > 1;
  // A specialist is listed under the group of its first linked project.
  const groupOf = (b: { linkedProjectIds: string[] }) =>
    b.linkedProjectIds.length
      ? projectGroup(groups, b.linkedProjectIds[0])
      : home(groups);
  const rpc = useRpc<typeof rpcContract>();
  const [book, readBook] = useState<{ id: string; name: string }>();
  const [open, show] = useState(false);
  const [data, setData] = useState<Specialist[]>();
  const [target, edit] = useState<{ id?: string; projectId?: string }>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  async function load() {
    const token = ++sequence.current;
    setBusy(true);
    fail("");
    try {
      const { specialists } = await rpc.call("specialists_list", null);
      if (token === sequence.current) setData(specialists);
    } catch (e) {
      if (token === sequence.current)
        fail(e instanceof Error ? e.message : String(e));
    } finally {
      if (token === sequence.current) setBusy(false);
    }
  }
  function toggle(next: boolean) {
    sequence.current++;
    show(next);
    setData(undefined);
    edit(undefined);
    fail("");
    if (next) void load();
  }
  const row = (b: Specialist) => (
    <div className="db-manage-row" key={b.id}>
      <button
        className="db-choice"
        disabled={busy}
        onClick={() => edit({ id: b.id })}
      >
        <Face avatar={b.avatar} size={28} />
        <span>
          {b.name}
          <small>{b.role}</small>
        </span>
        <Icon name="Pencil" className="size-3 shrink-0 ml-auto" />
      </button>
      <button
        className="db-visibility"
        disabled={busy}
        title={"Long-term notes for " + b.name}
        onClick={() => readBook(b)}
      >
        Notes
      </button>
      <button
        className="db-visibility"
        disabled={busy}
        title={
          b.hidden
            ? "Show in the New thread picker"
            : "Hide from the New thread picker"
        }
        onClick={async () => {
          setBusy(true);
          try {
            const { id, revision, ...rest } = await rpc.call("specialist_get", {
              id: b.id,
            });
            await rpc.call("specialist_save", {
              ...rest,
              id,
              expectedRevision: revision,
              hidden: !rest.hidden,
            });
            await load();
          } catch (e) {
            fail(e instanceof Error ? e.message : String(e));
            setBusy(false);
          }
        }}
      >
        {b.hidden ? "Show" : "Hide"}
      </button>
    </div>
  );
  return (
    <>
      {book && <Knowledge bot={book} close={() => readBook(undefined)} />}
      <Dialog.Root open={open && !target && !book} onOpenChange={toggle}>
        <Dialog.Trigger
          title="Manage specialists"
          aria-label="Manage specialists"
          className="db-manage"
        >
          <Icon name="Settings" className="size-4" />
        </Dialog.Trigger>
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
            className="db-dialog"
            aria-describedby={undefined}
          >
            <div className="db-dialog-title">
              <Dialog.Title>Manage specialists</Dialog.Title>
              <Dialog.Close aria-label="Close">
                <Icon name="X" className="size-4" />
              </Dialog.Close>
            </div>
            {(multi ? groups.groups : [null]).map((g) => {
              const list = data?.filter((b) => !g || groupOf(b) === g.id) ?? [];
              return (
                <div key={g?.id ?? "all"}>
                  {g && data && (
                    <h3 className="db-manage-group">
                      {g.name} specialists
                      {!list.length && <small>None yet</small>}
                    </h3>
                  )}
                  {list.map(row)}
                  {g && data && (
                    <button
                      className="db-choice ft-add"
                      disabled={busy}
                      onClick={() =>
                        edit({ projectId: groupProject(groups, g.id, []) })
                      }
                    >
                      <Icon name="Plus" className="size-4" />
                      New {g.name} specialist
                    </button>
                  )}
                </div>
              );
            })}
            {data && !multi && (
              <button
                className="db-choice"
                disabled={busy}
                onClick={() => edit({})}
              >
                <Icon name="Plus" className="size-4" />
                New specialist
              </button>
            )}
            {busy && <p role="status">Loading…</p>}
            {error && (
              <p role="alert">
                {error} <button onClick={() => void load()}>Retry</button>
              </p>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {target && (
        <SpecialistEditor
          id={target.id}
          defaultProjectId={target.projectId}
          onClose={() => {
            edit(undefined);
            void load();
          }}
        />
      )}
    </>
  );
}
