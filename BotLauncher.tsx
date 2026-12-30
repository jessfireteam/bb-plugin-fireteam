import { useState, useRef, useImperativeHandle, type Ref } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BotManager } from "./BotManager";
import { Face } from "./specialists/Face";
import type { Specialist } from "./specialists/model";
import type { rpcContract } from "./server";
import {
  home,
  folderGroup,
  projectGroup,
  botInGroup,
  groupProject,
  type Groups,
} from "./groups";
import {
  experimental_Icon as Icon,
  experimental_NewThreadComposer as Composer,
  useRpc,
  useBbNavigate,
} from "@get-bb/plugin-sdk/app";

type Bot = Specialist;
// Whether a new thread opens in a pane beside the current one. The launcher
// remembers the last choice; a Shift-click turns it on for one launch.
const besideKey = "fireteam-beside";
function savedBeside() {
  try {
    return localStorage.getItem(besideKey) === "1";
  } catch {
    return false;
  }
}

export function BotLauncher({
  active,
  folders: allFolders,
  groups,
  launchIn,
  onNavigate,
}: {
  active?: string | null;
  folders: { id: string; name: string; projectId?: string }[];
  groups: Groups;
  launchIn: Ref<(id: string, groupId?: string, beside?: boolean) => void>;
  onNavigate: (folder?: string) => void;
}) {
  const rpc = useRpc<typeof rpcContract>(),
    nav = useBbNavigate();
  const [bots, list] = useState<Bot[] | null>(null);
  const [error, fail] = useState("");
  const [open, show] = useState(false);
  const [target, select] = useState<{ bot: Bot; projectId?: string }>();
  const requestId = useRef(0),
    sending = useRef(false);
  const [pending, busy] = useState(false);
  const [folder, setFolder] = useState("");
  const [beside, setBeside] = useState(savedBeside);
  const shift = useRef(false);
  // Each top-level group has its own folders, specialists and BB project.
  const multi = groups.groups.length > 1;
  const [chosen, setGroup] = useState("");
  const groupId = groups.groups.some((g) => g.id === chosen)
    ? chosen
    : home(groups);
  const groupName = groups.groups.find((g) => g.id === groupId)?.name ?? "";
  const folders = multi
    ? allFolders.filter((f) => folderGroup(groups, f.id) === groupId)
    : allFolders;
  const selected = folders.find((f) => f.id === folder);
  const missing = !!folder && !selected;
  const project = multi
    ? groupProject(groups, groupId, [selected?.projectId, active])
    : (selected?.projectId ?? active ?? undefined);
  useImperativeHandle(
    launchIn,
    () => (id, group, besideNow) => toggle(true, id, group, besideNow),
  );
  function toggle(
    next: boolean,
    folderId = "",
    group?: string,
    besideNow = shift.current,
  ) {
    shift.current = false;
    if (sending.current) return;
    if (next) setBeside(besideNow || savedBeside());
    const id = ++requestId.current;
    setFolder(folderId);
    setGroup(
      group ??
        (folderId
          ? folderGroup(groups, folderId)
          : projectGroup(groups, active)),
    );
    show(next);
    fail("");
    select(undefined);
    list(null);
    if (next)
      rpc.call("specialists_list", null).then(
        (data) => {
          if (id === requestId.current)
            list(data.specialists.filter((b) => !b.hidden));
        },
        () => {
          if (id === requestId.current) fail("Could not load specialists.");
        },
      );
  }
  const shown = multi
    ? bots?.filter((b) => botInGroup(groups, b.linkedProjectIds, groupId))
    : bots;
  return (
    <div className="db-launchers">
      {/* Not modal: a modal Radix dialog switches off pointer events on the
          page body, and BB's phone-size model sheet is not a Radix layer, so
          its buttons went dead and every tap fell through to its backdrop. */}
      <Dialog.Root open={open} onOpenChange={toggle} modal={false}>
        <Dialog.Trigger
          className="db-launch"
          title="Shift-click to open beside the current thread"
          onClick={(e) => (shift.current = e.shiftKey)}
        >
          <Icon name="Bot" className="size-4" />
          New thread with…
        </Dialog.Trigger>
        <Dialog.Portal>
          <div
            data-bb-plugin-root=""
            data-bb-plugin="fireteam"
            className="db-shade db-launch-layer"
            onClick={() => toggle(false)}
          />
          <Dialog.Content
            data-bb-plugin-root=""
            data-bb-plugin="fireteam"
            data-bb-portaled-overlay=""
            className={
              "db-dialog db-launch-layer" + (target ? " db-compose" : "")
            }
            aria-describedby={undefined}
            // Only the shade, the X and Escape close the dialog. BB mounts the
            // composer's menus and sheets outside it, and using one of those
            // must not count as clicking away.
            onInteractOutside={(e) => e.preventDefault()}
          >
            <div className="db-dialog-title">
              <Dialog.Title>
                {target
                  ? "New thread with " + target.bot.name
                  : "New thread with…"}
              </Dialog.Title>
              <Dialog.Close disabled={pending} aria-label="Close">
                <Icon name="X" className="size-4" />
              </Dialog.Close>
            </div>
            {multi && !target && (
              <div className="db-group-pick" role="group" aria-label="Group">
                {groups.groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={g.id === groupId}
                    onClick={() => {
                      setGroup(g.id);
                      if (folder && folderGroup(groups, folder) !== g.id)
                        setFolder("");
                    }}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}
            {(folders.length > 0 || folder) && (
              <label className="db-folder-picker">
                <Icon name="Folder" className="size-4" />
                Project folder
                <select
                  value={folder}
                  disabled={pending}
                  onChange={(e) => {
                    setFolder(e.target.value);
                    if (target) fail("");
                  }}
                >
                  <option value="">No folder</option>
                  {missing && (
                    <option value={folder} disabled>
                      Folder removed
                    </option>
                  )}
                  {folders.map((f) => (
                    <option value={f.id} key={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {missing && (
              <p role="alert">
                This folder was removed. Choose another folder or No folder.
              </p>
            )}
            <label className="db-folder-picker db-beside">
              <Icon name="Columns2" className="size-4" />
              Open beside current thread
              <input
                type="checkbox"
                checked={beside}
                disabled={pending}
                onChange={(e) => {
                  setBeside(e.target.checked);
                  try {
                    localStorage.setItem(
                      besideKey,
                      e.target.checked ? "1" : "0",
                    );
                  } catch {}
                }}
              />
            </label>
            {!target ? (
              <>
                <button
                  className="db-choice"
                  disabled={missing}
                  onClick={() => {
                    toggle(false);
                    nav.toCompose({
                      projectId: project,
                      ...(folder
                        ? { placement: { sectionId: folder, pinned: false } }
                        : {}),
                      focusPrompt: true,
                      ...(beside ? { split: true } : {}),
                    });
                    onNavigate(folder || undefined);
                  }}
                >
                  <Icon name="MessageCircle" className="size-4" />
                  Regular thread
                </button>
                {shown?.map((bot) => (
                  <button
                    className="db-choice"
                    disabled={missing}
                    key={bot.id}
                    onClick={() => {
                      const linked = multi
                        ? bot.linkedProjectIds.filter(
                            (id) => projectGroup(groups, id) === groupId,
                          )
                        : bot.linkedProjectIds;
                      const projectId =
                        project && (folder || linked.includes(project))
                          ? project
                          : (linked[0] ??
                            (multi ? project : (active ?? undefined)));
                      select({ bot, projectId });
                    }}
                  >
                    <Face avatar={bot.avatar} size={24} />
                    <span>
                      {bot.name}
                      <small>{bot.role}</small>
                    </span>
                  </button>
                ))}
                {!error && !bots && <p role="status">Loading specialists…</p>}
                {shown?.length === 0 &&
                  (multi && bots?.length ? (
                    <p>
                      No specialists in {groupName} yet. Create one from the
                      gear and link it to a {groupName} project.
                    </p>
                  ) : (
                    <p>No specialists yet. Create one from the gear.</p>
                  ))}
              </>
            ) : (
              <Composer
                defaultProjectId={target.projectId}
                defaultEnvironment={
                  target.projectId && target.bot.hostId
                    ? {
                        type: "host",
                        hostId: target.bot.hostId,
                        workspace: { type: "unmanaged", path: null },
                      }
                    : undefined
                }
                layout="document"
                focusRequest={1}
                draftKey={
                  "fireteam:" +
                  target.bot.id +
                  ":" +
                  (target.projectId ?? "default")
                }
                onSubmit={async (request) => {
                  if (missing)
                    throw new Error("Choose an available project folder.");
                  if (sending.current)
                    throw new Error("Already creating a thread.");
                  sending.current = true;
                  busy(true);
                  fail("");
                  let created;
                  try {
                    created = await rpc.call(
                      "specialist_launch",
                      JSON.parse(
                        JSON.stringify({
                          specialistId: target.bot.id,
                          request,
                          sectionId: folder || undefined,
                        }),
                      ),
                    );
                  } catch (e) {
                    fail(e instanceof Error ? e.message : String(e));
                    throw e;
                  } finally {
                    sending.current = false;
                    busy(false);
                  }
                  toggle(false);
                  nav.toThread(
                    created.threadId,
                    beside ? { split: true } : undefined,
                  );
                  onNavigate(folder || undefined);
                }}
              />
            )}
            {pending && <p role="status">Creating thread…</p>}
            {error && <p role="alert">{error}</p>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <BotManager groups={groups} />
    </div>
  );
}
