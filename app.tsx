import "./carryover";
import {
  useHiddenTitles,
  toggleTitles,
  sessionLabel,
  folderLabel,
  mountPrivacy,
} from "./privacy";
import { FireteamFooter } from "./FireteamFooter";
import { useSessionInfo } from "./useLastSent";
import { useBadges } from "./badges";
import { Face } from "./specialists/Face";
import { BotLauncher } from "./BotLauncher";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import {
  definePluginApp,
  useRpc,
  useRealtime,
  useSdk,
  useBbNavigate,
  experimental_useProviders as useProviders,
  experimental_ProviderIcon as ProviderIcon,
  experimental_useSidebarThreads as useThreads,
  experimental_ThreadActionsContextMenu as Context,
  experimental_ThreadActionsMenu as Menu,
  experimental_Icon as Icon,
  useSidebarThreadDraftIds,
  type PluginSidebarThread as T,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract, Reminder } from "./server";
import { group, state, midnight, sessionDate } from "./model";
import {
  groupsSchema,
  noGroups,
  home,
  folderGroup,
  threadGroup,
  type Groups,
} from "./groups";
import "./style.css";
type Status = ReturnType<typeof state>;
// Match BB model IDs, never titles, specialist names or project defaults.
function modelLabel(model: string | null | undefined, provider: string) {
  const id = model?.toLowerCase().split("/").pop() || "";
  for (const family of ["GPT", "Claude", "Gemini", "Grok"]) {
    const key = family.toLowerCase();
    if (id === key || id.startsWith(key + "-")) return family;
  }
  if (!id || id === "default" || id === "auto")
    return provider === "Claude Code" ? "Claude" : provider;
  return model || provider;
}
function Glyph({ kind }: { kind: Status }) {
  const dot = kind === "Needs input" || kind === "Failed";
  return (
    <span className="db-glyph" title={kind} aria-label={kind} data-kind={kind}>
      {dot ? (
        kind === "Failed" ? (
          "×"
        ) : (
          "?"
        )
      ) : kind === "Draft" ? (
        <Icon name="Pencil" className="size-3" />
      ) : kind === "Queued" ? (
        <Icon name="Clock" className="size-3" />
      ) : null}
    </span>
  );
}
function Reason({ t, action }: { t: T; action?: string }) {
  const sdk = useSdk();
  const [text, set] = useState("");
  useEffect(() => {
    let live = true;
    if (t.hasPendingInteraction)
      sdk.threads.interactions
        .list({ threadId: t.id })
        .then((items) => {
          const p = items.find((i) => i.status === "pending")?.payload;
          if (!live || !p) return;
          set(
            p.kind === "approval"
              ? p.reason || "Review approval request"
              : p.kind === "user_question"
                ? p.questions[0]?.prompt || "Answer question"
                : p.title,
          );
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [t.id, t.updatedAt, t.hasPendingInteraction, sdk]);
  const label =
    (t.hasPendingInteraction && text) || action || "Review pending request";
  return (
    <span className="db-why" title={label}>
      {label}
    </span>
  );
}
function Fireteam({
  activeThreadId,
  activeProjectId,
  onNavigate,
  isCompactViewport,
}: PluginThreadListProps) {
  const hidden = useHiddenTitles();
  const { threads, sections: originals, status } = useThreads();
  const sections = hidden
    ? originals.map((s) => ({ ...s, name: folderLabel(s.id) }))
    : originals;
  const title = (t: T) => (hidden ? sessionLabel(t.id) : t.displayTitle);
  const launchIn = useRef<
    ((id: string, groupId?: string, beside?: boolean) => void) | null
  >(null);
  // Start from the last known groups so a reload never flashes a closed group.
  const [groups, setGroups] = useState<Groups>(() => {
    try {
      const saved = groupsSchema.safeParse(
        JSON.parse(localStorage.getItem("fireteam-groups") || "null"),
      );
      return saved.success ? saved.data : noGroups;
    } catch {
      return noGroups;
    }
  });
  const keepGroups = useCallback((data: unknown) => {
    const parsed = groupsSchema.safeParse(data);
    if (!parsed.success) return;
    const next = parsed.data;
    setGroups(next);
    try {
      localStorage.setItem("fireteam-groups", JSON.stringify(next));
    } catch {}
  }, []);
  const { sent, models } = useSessionInfo(threads);
  const { providers } = useProviders();
  const badges = useBadges(threads, activeThreadId);
  const drafts = useSidebarThreadDraftIds();
  const sdk = useSdk(),
    nav = useBbNavigate(),
    rpc = useRpc<typeof rpcContract>();
  const [wait, setWait] = useState<Record<string, Reminder>>({});
  const [, setNow] = useState(Date.now);
  const now = Date.now();
  const [error, report] = useState("");
  const [filter, search] = useState("");
  const [openMenu, setOpenMenu] = useState("");
  const [move, setMove] = useState("");
  const [edit, setEdit] = useState("");
  const [fold, setFold] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem("fireteam-fold") || "{}") || {};
    } catch {
      return {};
    }
  });
  const version = useRef(0);
  const refresh = useCallback(() => {
    const v = ++version.current;
    rpc.call("waiting_items").then(
      (data) => {
        if (v === version.current) setWait(data);
      },
      () => report("Could not refresh waiting threads"),
    );
    rpc.call("groups_get").then(
      (data) => {
        if (v === version.current) keepGroups(data);
      },
      () => {},
    );
  }, [rpc, keepGroups]);
  useRealtime("changed", refresh);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => setNow(Date.now()), 30000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  useEffect(() => {
    try {
      localStorage.setItem("fireteam-fold", JSON.stringify(fold));
    } catch {}
  }, [fold]);
  useEffect(() => {
    if (hidden) {
      search("");
      setEdit("");
      setMove("");
      setOpenMenu("");
      report("");
    }
  }, [hidden]);
  const q = hidden ? "" : filter.trim().toLowerCase();
  const names = new Map(sections.map((s) => [s.id, s.name]));
  const visible = q
    ? threads.filter((t) =>
        (
          t.displayTitle +
          " " +
          (names.get(t.sectionId || "") || "") +
          " " +
          (wait[t.id]?.action || "")
        )
          .toLowerCase()
          .includes(q),
      )
    : threads;
  const multi = groups.groups.length > 1;
  const homeId = home(groups);
  const known = new Set(sections.map((s) => s.id));
  const where = (t: T) => threadGroup(groups, t, (id) => known.has(id));
  const pre = (groupId: string) =>
    !multi || groupId === homeId ? "" : groupId + ":";
  const topShut = (groupId: string) => multi && !!fold["group:" + groupId];
  const openFolder = (sectionId: string) =>
    setFold((f) => ({
      ...f,
      [pre(folderGroup(groups, sectionId)) + "projects"]: false,
      [sectionId]: false,
    }));
  // A filtered list can hide the thread that gives a folder its project.
  const folderProjects = new Map<string, string>();
  for (const t of threads) {
    if (
      !t.isHidden &&
      !t.isArchived &&
      t.sectionId &&
      !folderProjects.has(t.sectionId)
    )
      folderProjects.set(t.sectionId, t.projectId);
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  function run(fn: () => Promise<unknown>) {
    report("");
    void fn().catch((e) => report(e.message || "Try again"));
  }
  function toggle(key: string, closed: boolean) {
    setFold((old) => ({ ...old, [key]: !closed }));
  }
  function header(
    key: string,
    label: string,
    count: number,
    closed: boolean,
    extra?: ReactNode,
    folder = false,
  ) {
    return (
      <div className={"db-head" + (folder ? " db-folder" : "")}>
        <button
          className="db-toggle"
          aria-expanded={!closed}
          disabled={!!q}
          onClick={() => toggle(key, closed)}
        >
          <Icon
            name={closed ? "ChevronRight" : "ChevronDown"}
            className="size-3 shrink-0"
          />
          {folder && <Icon name="Folder" className="size-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
          <small>{count}</small>
        </button>
        {extra}
      </div>
    );
  }
  function editor(id: string, value = "", groupId = "") {
    return (
      <form
        className="db-edit"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const name = String(form.get("name")).trim();
          const chosen = String(form.get("group") ?? groupId);
          if (!name) return;
          run(async () => {
            let sectionId = id;
            if (id === "new")
              sectionId = (await sdk.threadSections.create({ name })).id;
            else if (name !== value)
              await sdk.threadSections.update({ id, name });
            if (multi && (id === "new" || chosen !== groupId))
              keepGroups(
                await rpc.call("folder_group_set", {
                  sectionId,
                  groupId: chosen === homeId ? null : chosen,
                }),
              );
            setEdit("");
            setFold((x) => ({ ...x, [pre(chosen) + "projects"]: false }));
          });
        }}
      >
        <input
          autoFocus
          name="name"
          placeholder="Project name"
          defaultValue={value}
          maxLength={70}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEdit("");
          }}
        />
        {multi && id !== "new" && (
          <select name="group" aria-label="Group" defaultValue={groupId}>
            {groups.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        <button>Save</button>
        <button type="button" onClick={() => setEdit("")}>
          ×
        </button>
      </form>
    );
  }
  // A thread can show up to three times: in Waiting on you, in its folder or
  // pins, and under its day. The first of those is the main row. The others
  // are twins (slot names which one), with no reminder text or clear button.
  function row(t: T, slot = "") {
    const twin = !!slot;
    const key = twin ? t.id + ":" + slot : t.id;
    const display = title(t);
    const bot = badges.get(t.id);
    const entry = providers.find((p) => p.id === t.providerId);
    const provider = entry?.displayName || t.providerId;
    const model = models[t.id];
    const label = modelLabel(model, provider);
    const icon =
      label === "Gemini" ? (
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d="M8 0Q9 7 16 8Q9 9 8 16Q7 9 0 8Q7 7 8 0Z"
          />
        </svg>
      ) : entry &&
        ((label === "GPT" && entry.id === "codex") ||
          (label === "Claude" && entry.id === "claude-code") ||
          (label === "Grok" && entry.id === "acp-grok")) ? (
        <ProviderIcon
          providerKind="agent"
          provider={entry}
          className="size-3.5"
          aria-hidden
        />
      ) : null;
    const detail = model
      ? label + " · " + model + " (" + provider + ")"
      : "Provider · " + provider;
    const item = wait[t.id];
    const kind = state(t, drafts.has(t.id), item?.action);
    const auto = t.originPluginId === "automations",
      agent =
        !auto && ((t.parentThreadId && !t.originKind) || t.originPluginId);
    const active = t.id === activeThreadId;
    const target = {
      ...t,
      environment: t.environment?.id
        ? { id: t.environment.id, path: t.environment.path }
        : null,
    };
    const content = (
      <div
        className="db-row"
        data-menu-open={openMenu === key}
        data-model-icon={!!icon}
        data-current={active}
        data-strong={t.isUnread || kind === "Needs input"}
        data-compact={isCompactViewport}
      >
        <a
          href={t.href}
          {...(twin
            ? {}
            : {
                "data-sidebar-thread-shortcut-target": "",
                "data-sidebar-thread-id": t.id,
              })}
          aria-current={active ? "page" : undefined}
          title={
            display +
            " · " +
            detail +
            " · " +
            kind +
            " · " +
            new Date(sessionDate(t, sent)).toLocaleString()
          }
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.button) return;
            e.preventDefault();
            nav.toThread(t.id, { split: e.shiftKey });
            onNavigate();
          }}
        >
          <Glyph kind={kind} />
          {bot && (
            <span
              className="db-bot-badge"
              title={hidden ? "Specialist" : bot.name}
            >
              <Face
                avatar={bot.avatar}
                label={hidden ? "Specialist" : bot.name}
                size={17}
              />
            </span>
          )}
          <span className="db-title">
            <span className="block truncate">{display}</span>
            {!hidden && !twin && kind === "Needs input" && (
              <Reason t={t} action={item?.action} />
            )}
          </span>
          {t.isPinned && (
            <Icon name="Pin" className="size-3 shrink-0 opacity-60" />
          )}
          {auto || (agent && !bot && !["fireteam", "daybook-bots"].includes(t.originPluginId ?? "")) ? (
            <span
              title={auto ? "Automation" : "Agent"}
              style={{ color: auto ? "#d98a43" : "#599dda" }}
            >
              <Icon name={auto ? "Repeat" : "Bot"} className="size-3.5" />
            </span>
          ) : null}
          <span
            className="db-model"
            data-family={label}
            title={detail}
            role="img"
            aria-label={detail}
          >
            <span className="db-model-text">{label}</span>
            {icon && <span className="db-model-icon">{icon}</span>}
          </span>
        </a>
        {!hidden &&
          !twin &&
          item &&
          !t.hasPendingInteraction &&
          t.indicator !== "waiting-for-input" && (
            <button
              type="button"
              className="db-clear"
              title="Clear from Waiting on You"
              aria-label={`Clear ${display} from Waiting on You`}
              onClick={() =>
                run(async () => {
                  try {
                    await rpc.call("clear_waiting", {
                      threadId: t.id,
                      at: item.at,
                    });
                  } catch {
                    throw new Error("Could not clear reminder");
                  }
                  refresh();
                })
              }
            >
              <Icon name="X" className="size-3.5" />
            </button>
          )}
        {!hidden && (
          <div className="db-actions">
            <button
              title="Move to project"
              onClick={() => setMove(move === key ? "" : key)}
            >
              <Icon name="Folder" className="size-3.5" />
            </button>
            <Menu
              onOpenChange={(open) =>
                setOpenMenu((id) => (open ? key : id === key ? "" : id))
              }
              thread={target}
              trigger={(props) => (
                <button {...props} aria-label="Thread actions">
                  •••
                </button>
              )}
            />
          </div>
        )}
      </div>
    );
    return (
      <div key={key}>
        {hidden ? content : <Context thread={target}>{content}</Context>}
        {!hidden && move === key && (
          <div className="db-edit">
            <select
              autoFocus
              aria-label="Move to project"
              value={t.sectionId || ""}
              onChange={(e) => {
                const sectionId = e.target.value || null;
                run(async () => {
                  await sdk.threads.update({ threadId: t.id, sectionId });
                  setMove("");
                  if (sectionId) openFolder(sectionId);
                });
              }}
            >
              <option value="">
                {t.isPinned ? "Pinned" : "Daily sessions"}
              </option>
              {sections
                .filter(
                  (s) =>
                    !multi ||
                    s.id === t.sectionId ||
                    folderGroup(groups, s.id) === where(t),
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            <button onClick={() => setMove("")}>×</button>
          </div>
        )}
      </div>
    );
  }
  const closed = (key: string, def = false) => !q && (fold[key] ?? def);
  function body(groupId: string, list: readonly T[]) {
    const p = pre(groupId);
    const mine = multi
      ? sections.filter((s) => folderGroup(groups, s.id) === groupId)
      : sections;
    const { blocked, pins, projects, days } = group(
      list,
      mine,
      wait,
      now,
      sent,
    );
    const up = new Set(blocked.map((t) => t.id));
    const filed = new Set(pins.map((t) => t.id));
    for (const l of projects.values()) for (const t of l) filed.add(t.id);
    const home = (t: T) => row(t, up.has(t.id) ? "home" : "");
    const day = (t: T) =>
      row(t, up.has(t.id) || filed.has(t.id) ? "day" : "");
    return (
      <>
        {blocked.length > 0 && (
          <section className="db-wait">
            {header(
              p + "wait",
              "Waiting on you",
              blocked.length,
              closed(p + "wait"),
            )}
            {!closed(p + "wait") && blocked.map((t) => row(t))}
          </section>
        )}
        {pins.length > 0 && (
          <section>
            {header(p + "pin", "Pinned", pins.length, closed(p + "pin"))}
            {!closed(p + "pin") && pins.map(home)}
          </section>
        )}
        <section>
          {header(
            p + "projects",
            "Projects",
            mine.length,
            closed(p + "projects"),
            !hidden && (
              <button
                title="Create project folder"
                onClick={() => setEdit("new:" + groupId)}
              >
                <Icon name="Plus" className="size-4" />
              </button>
            ),
          )}
          {!hidden && edit === "new:" + groupId && editor("new", "", groupId)}
          {!closed(p + "projects") &&
            mine.map((s) => {
              const list = projects.get(s.id) || [];
              if (q && !list.length) return null;
              const shut = closed(s.id);
              return (
                <div key={s.id}>
                  {header(
                    s.id,
                    s.name,
                    list.length,
                    shut,
                    <>
                      {!hidden && (
                        <button
                          title="Rename folder"
                          onClick={() => setEdit(s.id)}
                        >
                          <Icon name="Pencil" className="size-3" />
                        </button>
                      )}
                      <button
                        title={"New thread in " + s.name}
                        onClick={(e) =>
                          launchIn.current?.(s.id, undefined, e.shiftKey)
                        }
                      >
                        <Icon name="Plus" className="size-3.5" />
                      </button>
                    </>,
                    true,
                  )}
                  {!hidden && edit === s.id && editor(s.id, s.name, groupId)}
                  {!shut && (
                    <div className="db-inside">
                      {list.map(home)}
                      {!list.length && (
                        <small>Use + or move a thread here</small>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </section>
        {days.map(({ ms, label, rows }) => {
          const key = p + String(ms),
            shut = closed(
              key,
              ms < midnight(yesterday.getTime()) &&
                !rows.some((t) => t.id === activeThreadId),
            );
          return (
            <section key={key}>
              {header(key, label, rows.length, shut)}
              {!shut && rows.map(day)}
            </section>
          );
        })}
      </>
    );
  }
  return (
    <div className="fireteam">
      <FireteamFooter
        hidden={hidden}
        threads={multi ? threads.filter((t) => !topShut(where(t))) : threads}
        wait={wait}
        status={status}
        onNavigate={onNavigate}
      />
      <BotLauncher
        active={activeProjectId}
        launchIn={launchIn}
        groups={groups}
        folders={sections.map(({ id, name }) => ({
          id,
          name,
          projectId: folderProjects.get(id),
        }))}
        onNavigate={(folder) => {
          if (folder) openFolder(folder);
          onNavigate();
        }}
      />
      <div className="db-toolbar">
        {hidden ? (
          <span className="db-private">Titles hidden</span>
        ) : (
          <div className="db-search">
            <Icon name="Search" className="size-3.5" />
            <input
              type="search"
              placeholder="Find a session"
              aria-label="Find a session"
              value={filter}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") search("");
              }}
            />
          </div>
        )}
        <button
          type="button"
          className="db-privacy"
          aria-pressed={hidden}
          aria-label={hidden ? "Show session titles" : "Hide session titles"}
          title={
            hidden
              ? "Show session titles"
              : "Hide session titles for screen sharing"
          }
          onClick={toggleTitles}
        >
          <Icon name={hidden ? "EyeOff" : "Eye"} className="size-4" />
        </button>
      </div>
      {!hidden && error && (
        <button
          className="text-destructive"
          onClick={() => {
            report("");
            refresh();
          }}
        >
          {error} ↻
        </button>
      )}
      {status === "error" && "Unable to load threads"}
      {!multi && body("", visible)}
      {multi &&
        groups.groups.map((g) => {
          const list = visible.filter(
            (t) => !t.isHidden && !t.isArchived && where(t) === g.id,
          );
          const shut = topShut(g.id);
          const waiting = list.filter(
            (t) => state(t, false, wait[t.id]?.action) === "Needs input",
          ).length;
          return (
            <div className="db-top" key={g.id} data-open={!shut}>
              <div className="db-anchor" />
              <div className="db-head db-group">
                <button
                  className="db-toggle"
                  aria-expanded={!shut}
                  onClick={(e) => {
                    // A header pinned to the bottom edge jumps to its group.
                    const head = e.currentTarget.parentElement;
                    const anchor = head?.previousElementSibling;
                    if (
                      head &&
                      anchor &&
                      head.getBoundingClientRect().top <
                        anchor.getBoundingClientRect().top - 2
                    ) {
                      anchor.scrollIntoView({
                        block: "start",
                        behavior: "smooth",
                      });
                      if (!shut) return;
                    }
                    toggle("group:" + g.id, shut);
                  }}
                >
                  <Icon
                    name={shut ? "ChevronRight" : "ChevronDown"}
                    className="size-3 shrink-0"
                  />
                  <span className="truncate">{g.name}</span>
                  {waiting > 0 && (
                    <span
                      className="db-group-wait"
                      title={waiting + " waiting on you"}
                      aria-label={waiting + " waiting on you"}
                    >
                      {waiting}
                    </span>
                  )}
                  <small>{list.length}</small>
                </button>
                <button
                  title={"New thread in " + g.name}
                  onClick={(e) => launchIn.current?.("", g.id, e.shiftKey)}
                >
                  <Icon name="Plus" className="size-4" />
                </button>
              </div>
              {!shut && body(g.id, list)}
            </div>
          );
        })}
      {q &&
        !visible.some(
          (t) => !t.isHidden && !t.isArchived && !topShut(where(t)),
        ) && <small>No matching sessions</small>}
    </div>
  );
}
export default definePluginApp((app) => {
  app.contentScripts.register({ id: "title-privacy", mount: mountPrivacy });
  app.slots.experimental_threadList({
    id: "list",
    title: "Fireteam",
    description: "Waiting on you, project folders and daily sessions",
    component: Fireteam,
  });
});
