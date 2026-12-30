import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  experimental_Icon as Icon,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { Face } from "./Face";
import {
  MEMORY_MAX,
  SETTINGS_MAX,
  SOUL_MAX,
  expressions,
  palette,
  shapes,
  type Avatar,
  type SpecialistDetail,
} from "./model";

type Draft = Omit<SpecialistDetail, "id" | "revision">;
type Project = { id: string; name: string };
const tabs = ["Instructions", "Memory", "Settings", "Projects"] as const;
const pick = <T,>(list: readonly T[]) =>
  list[Math.floor(Math.random() * list.length)];
export const randomAvatar = (): Avatar => ({
  color: pick(palette),
  shape: pick(shapes),
  expression: pick(expressions),
  motion: "calm",
});
const blank = (projectId?: string): Draft => ({
  name: "",
  role: "",
  avatar: randomAvatar(),
  hostId: null,
  linkedProjectIds: projectId ? [projectId] : [],
  ownedProjectIds: [],
  hidden: false,
  soul: "",
  memory: "",
  settings: "{}\n",
});

// Create or edit one specialist. Nothing is written until Save, and a save
// that lost a race with another change is refused instead of overwriting it.
export function SpecialistEditor({
  id,
  defaultProjectId,
  onClose,
}: {
  id?: string;
  defaultProjectId?: string;
  onClose: (changed: boolean) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const sdk = useSdk();
  const [saved, load] = useState<SpecialistDetail>();
  const [draft, edit] = useState<Draft | undefined>(
    id ? undefined : () => blank(defaultProjectId),
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [tab, show] = useState<(typeof tabs)[number]>("Instructions");
  const [look, toggleLook] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [confirming, confirm] = useState(false);
  useEffect(() => {
    let live = true;
    void sdk.projects.list().then(
      (list) =>
        live &&
        setProjects(
          (list as unknown as Project[]).map((p) => ({
            id: p.id,
            name: p.name,
          })),
        ),
      () => {},
    );
    if (id)
      rpc.call("specialist_get", { id }).then(
        (found) => {
          if (!live) return;
          load(found);
          const { id: _, revision: __, ...rest } = found;
          edit(rest);
        },
        (e) => live && fail(String(e instanceof Error ? e.message : e)),
      );
    return () => {
      live = false;
    };
  }, [id, rpc, sdk]);
  const set = (change: Partial<Draft>) =>
    edit((d) => (d ? { ...d, ...change } : d));
  const look_ = (change: Partial<Avatar>) =>
    edit((d) => (d ? { ...d, avatar: { ...d.avatar, ...change } } : d));
  const dirty =
    !!draft &&
    (!saved ||
      JSON.stringify(draft) !==
        JSON.stringify((({ id: _, revision: __, ...rest }) => rest)(saved)));
  function leave() {
    if (!dirty || confirm_("Discard the changes to this specialist?"))
      onClose(false);
  }
  async function save() {
    if (!draft) return;
    wait(true);
    fail("");
    try {
      await rpc.call("specialist_save", {
        ...draft,
        name: draft.name.trim(),
        role: draft.role.trim(),
        ...(saved ? { id: saved.id, expectedRevision: saved.revision } : {}),
      });
      onClose(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
      wait(false);
    }
  }
  const counter = (text: string, max: number) => (
    <small className={text.length > max ? "ft-over" : undefined}>
      {text.length.toLocaleString()} / {max.toLocaleString()}
    </small>
  );
  const linked = draft?.linkedProjectIds ?? [];
  const listed = [
    ...projects,
    ...linked
      .filter((p) => !projects.some((known) => known.id === p))
      .map((p) => ({ id: p, name: p })),
  ];
  const tooLong =
    !!draft &&
    (draft.soul.length > SOUL_MAX ||
      draft.memory.length > MEMORY_MAX ||
      draft.settings.length > SETTINGS_MAX);
  return (
    <Dialog.Root open onOpenChange={(next) => !next && leave()}>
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
          className="db-dialog db-compose ft-editor"
          aria-describedby={undefined}
        >
          <div className="db-dialog-title">
            <Dialog.Title>
              {id ? "Edit specialist" : "New specialist"}
            </Dialog.Title>
            <Dialog.Close aria-label="Close">
              <Icon name="X" className="size-4" />
            </Dialog.Close>
          </div>
          {!draft && !error && <p role="status">Loading…</p>}
          {draft && (
            <>
              <div className="ft-head">
                <button
                  type="button"
                  className="ft-avatar"
                  aria-expanded={look}
                  aria-label="Change appearance"
                  title="Change appearance"
                  onClick={() => toggleLook(!look)}
                >
                  <Face avatar={draft.avatar} size={52} />
                </button>
                <div className="ft-fields">
                  <label>
                    <span>Name</span>
                    <input
                      value={draft.name}
                      maxLength={120}
                      placeholder="Research Director"
                      onChange={(e) => set({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Role</span>
                    <input
                      value={draft.role}
                      maxLength={80}
                      placeholder="One line on what this specialist does"
                      onChange={(e) => set({ role: e.target.value })}
                    />
                  </label>
                </div>
              </div>
              {look && (
                <div className="ft-look">
                  <div className="ft-swatches" role="group" aria-label="Colour">
                    {palette.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={color}
                        aria-pressed={
                          draft.avatar.color.toLowerCase() ===
                          color.toLowerCase()
                        }
                        style={{ background: color }}
                        onClick={() => look_({ color })}
                      />
                    ))}
                  </div>
                  <div className="ft-options" role="group" aria-label="Shape">
                    {shapes.map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        title={shape}
                        aria-label={shape}
                        aria-pressed={draft.avatar.shape === shape}
                        onClick={() => look_({ shape })}
                      >
                        <Face avatar={{ ...draft.avatar, shape }} size={26} />
                      </button>
                    ))}
                  </div>
                  <div
                    className="ft-options"
                    role="group"
                    aria-label="Expression"
                  >
                    {expressions.map((expression) => (
                      <button
                        key={expression}
                        type="button"
                        title={expression}
                        aria-label={expression}
                        aria-pressed={draft.avatar.expression === expression}
                        onClick={() => look_({ expression })}
                      >
                        <Face
                          avatar={{ ...draft.avatar, expression }}
                          size={26}
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="db-visibility"
                    onClick={() => set({ avatar: randomAvatar() })}
                  >
                    Randomize
                  </button>
                </div>
              )}
              <div className="db-pages" role="tablist">
                {tabs.map((name) => (
                  <button
                    key={name}
                    type="button"
                    role="tab"
                    aria-selected={name === tab}
                    aria-pressed={name === tab}
                    onClick={() => show(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {tab === "Instructions" && (
                <label className="ft-doc">
                  <span>
                    Who this specialist is and how it works. Loaded into every
                    thread it starts. {counter(draft.soul, SOUL_MAX)}
                  </span>
                  <textarea
                    className="db-knowledge"
                    aria-label="Instructions"
                    value={draft.soul}
                    onChange={(e) => set({ soul: e.target.value })}
                  />
                </label>
              )}
              {tab === "Memory" && (
                <label className="ft-doc">
                  <span>
                    Durable facts the specialist keeps between threads. It can
                    add to this itself. {counter(draft.memory, MEMORY_MAX)}
                  </span>
                  <textarea
                    className="db-knowledge"
                    aria-label="Memory"
                    value={draft.memory}
                    onChange={(e) => set({ memory: e.target.value })}
                  />
                </label>
              )}
              {tab === "Settings" && (
                <label className="ft-doc">
                  <span>
                    Structured preferences as one JSON object.{" "}
                    {counter(draft.settings, SETTINGS_MAX)}
                  </span>
                  <textarea
                    className="db-knowledge ft-code"
                    aria-label="Settings"
                    spellCheck={false}
                    value={draft.settings}
                    onChange={(e) => set({ settings: e.target.value })}
                  />
                </label>
              )}
              {tab === "Projects" && (
                <div className="ft-projects">
                  <p>
                    A member can be started in the project. The owner also gets
                    the project’s new threads by default. One owner per project.
                  </p>
                  {!listed.length && <p>No projects yet.</p>}
                  {listed.map((p) => {
                    const on = linked.includes(p.id);
                    const owns = draft.ownedProjectIds.includes(p.id);
                    return (
                      <div className="ft-project" key={p.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() =>
                              set({
                                linkedProjectIds: on
                                  ? linked.filter((x) => x !== p.id)
                                  : [...linked, p.id],
                                ownedProjectIds: draft.ownedProjectIds.filter(
                                  (x) => x !== p.id,
                                ),
                              })
                            }
                          />
                          <span>{p.name}</span>
                        </label>
                        {on && (
                          <select
                            aria-label={"Role in " + p.name}
                            value={owns ? "owner" : "member"}
                            onChange={(e) =>
                              set({
                                ownedProjectIds:
                                  e.target.value === "owner"
                                    ? [...draft.ownedProjectIds, p.id]
                                    : draft.ownedProjectIds.filter(
                                        (x) => x !== p.id,
                                      ),
                              })
                            }
                          >
                            <option value="member">Member</option>
                            <option value="owner">Owner</option>
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <label className="ft-check">
                <input
                  type="checkbox"
                  checked={draft.hidden}
                  onChange={(e) => set({ hidden: e.target.checked })}
                />
                <span>Hide from the New thread picker</span>
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {draft && (
            <div className="ft-actions">
              {saved &&
                (confirming ? (
                  <button
                    type="button"
                    className="ft-danger"
                    disabled={busy}
                    onClick={async () => {
                      wait(true);
                      try {
                        await rpc.call("specialist_delete", {
                          id: saved.id,
                          expectedRevision: saved.revision,
                        });
                        onClose(true);
                      } catch (e) {
                        fail(e instanceof Error ? e.message : String(e));
                        wait(false);
                      }
                    }}
                  >
                    Delete {saved.name} and its memory
                  </button>
                ) : (
                  <button
                    type="button"
                    className="db-visibility"
                    disabled={busy}
                    onClick={() => confirm(true)}
                  >
                    Delete…
                  </button>
                ))}
              <span />
              <button type="button" className="db-visibility" onClick={leave}>
                Cancel
              </button>
              <button
                type="button"
                className="ft-primary"
                disabled={busy || !dirty || !draft.name.trim() || tooLong}
                onClick={() => void save()}
              >
                {busy
                  ? "Saving…"
                  : saved
                    ? "Save specialist"
                    : "Create specialist"}
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
const confirm_ = (message: string) =>
  typeof window === "undefined" || window.confirm(message);
