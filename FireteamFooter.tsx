import { sessionLabel } from "./privacy";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  useRpc,
  useBbNavigate,
  experimental_useSidebarNavigation as useNavigation,
  experimental_Icon as Icon,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract, Reminder } from "./server";
import type { FooterData } from "./footerData";
import { state } from "./model";
import "./footer.css";

const tz = "America/New_York";
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: tz,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const hhmm = new Intl.DateTimeFormat("en-GB", {
  timeZone: tz,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const shortTime = new Intl.DateTimeFormat("en-US", {
  timeZone: tz,
  hour: "numeric",
  minute: "2-digit",
});
const stamp = new Intl.DateTimeFormat("en-US", {
  timeZone: tz,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
function mins(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
function clock(t: string) {
  const h = Number(t.slice(0, 2));
  return (h % 12 || 12) + t.slice(2) + (h < 12 ? " AM" : " PM");
}
function interval(n: number) {
  return n < 60
    ? n + "m"
    : Math.floor(n / 60) + "h" + (n % 60 ? " " + (n % 60) + "m" : "");
}
type Tab = "agents" | "schedule" | "jobs";
type Props = {
  hidden: boolean;
  threads: readonly Thread[];
  wait: Record<string, Reminder>;
  status: string;
  onNavigate: () => void;
};

// Mount within this sidebar only. BB owns the menu and its overflow calculation.
export function FireteamFooter(props: Props) {
  const marker = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement>();
  useEffect(() => {
    const parent = marker.current?.closest('[data-testid="app-sidebar-body"]');
    if (!parent) return;
    const node = document.createElement("div");
    node.setAttribute("data-bb-plugin", "fireteam");
    node.setAttribute("data-bb-plugin-root", "");
    node.setAttribute("data-bb-portaled-overlay", "");
    node.setAttribute("data-db-footer", "");
    // The native footer has a fixed height. Stay in the resizable body above it.
    node.style.cssText =
      "flex:none;min-width:0;padding:0 8px 4px;border-top:1px solid var(--sidebar-border)";
    const end = parent.querySelector(
      ':scope > [data-sidebar="footer"], :scope > [data-testid="app-sidebar-resize-handle"]',
    );
    parent.insertBefore(node, end);
    setHost(node);
    return () => {
      node.remove();
    };
  }, []);
  return (
    <>
      <span ref={marker} hidden />
      {/* Quota Bar 1.1.1 collapses BB's chart and its list item. Restore only
          the native action when BB places it in the visible footer. */}
      <style data-fireteam-usage="">
        {`
          [data-sidebar="footer"] li[data-footer-item="plugin:bb--provider-usage/usage"]:has(> button[data-bb-qb-replaced="true"]),
          [data-sidebar="footer"] li[data-footer-item="plugin:bb--provider-usage/usage"] > button[data-bb-qb-replaced="true"] {
            position: relative !important;
            width: var(--bb-title-bar-control-size, 28px) !important;
            height: var(--bb-title-bar-control-size, 28px) !important;
            overflow: visible !important;
            opacity: 1 !important;
            pointer-events: auto !important;
          }
        `}
      </style>
      {host && createPortal(<Controls {...props} />, host)}
    </>
  );
}
function Controls({ hidden, threads, wait, status, onNavigate }: Props) {
  const nav = useBbNavigate(),
    side = useNavigation(),
    rpc = useRpc<typeof rpcContract>();
  const [data, set] = useState<FooterData>(),
    [now, tick] = useState(Date.now);
  const [tab, select] = useState<Tab | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true,
      busy = false;
    async function load() {
      tick(Date.now());
      if (document.visibilityState === "hidden" || busy) return;
      busy = true;
      try {
        const next = await rpc.call("footer_status");
        if (live) set(next);
      } catch {
        if (live) set({ jobs: null, plan: null, planner: true });
      } finally {
        busy = false;
      }
    }
    void load();
    const poll = setInterval(load, 30000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(poll);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [rpc]);
  useEffect(() => {
    if (!tab) return;
    const dismiss = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) select(null);
    };
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        root.current
          ?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')
          ?.focus();
        select(null);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [tab]);
  const working: Thread[] = [],
    waiting: Thread[] = [];
  for (const t of threads) {
    if (t.isHidden || t.isArchived) continue;
    const s = state(t, false, wait[t.id]?.action);
    if (s === "Working") working.push(t);
    if (s === "Needs input") waiting.push(t);
  }
  const ready = status === "ready";
  const counts = ready
    ? working.length + " working · " + waiting.length + " waiting"
    : status === "error"
      ? "Threads unavailable"
      : "Loading threads…";
  const plan = data?.plan,
    today = plan?.plan_day === day.format(now);
  const blocks = today
    ? [...plan!.today.blocks].sort((a, b) => a.start.localeCompare(b.start))
    : [];
  const time = hhmm.format(now);
  const next = blocks.find(
    (b) => b.priority?.toLowerCase() === "meeting" && b.start > time,
  );
  const meeting = !data
    ? "Checking Planner…"
    : !plan
      ? "Calendar unavailable"
      : !today
        ? "Awaiting today’s plan"
        : next
          ? hidden
            ? "Meeting"
            : next.title
          : "No more meetings today";
  const countdown = next ? interval(mins(next.start) - mins(time)) : "";
  const jobs = data?.jobs;
  const problem = (j: NonNullable<typeof jobs>[number]) =>
    j.lastRunStatus === "failed" ||
    j.lastRunStatus === "skipped" ||
    (j.nextRunAt !== null &&
      j.nextRunAt < now - 300000 &&
      j.lastRunStatus !== "running");
  const bad = jobs?.filter(problem) ?? [];
  const runs = jobs?.filter((j) => j.lastRunStatus === "running").length;
  const good = jobs?.filter((j) => j.lastRunStatus === "succeeded").length;
  const health = !data
    ? "Checking automations"
    : !jobs
      ? "Automations unavailable"
      : !jobs.length
        ? "No enabled automations"
        : bad.length
          ? bad.length + " to check"
          : runs
            ? runs + " running"
            : good
              ? good + " passed"
              : "Awaiting first run";
  function toggle(id: Tab, label: string, children: ReactNode) {
    return (
      <button
        type="button"
        className={"dbf-" + id}
        aria-label={label}
        title={label}
        aria-expanded={tab === id}
        onClick={() => select(tab === id ? null : id)}
      >
        {children}
      </button>
    );
  }
  function openThread(id: string) {
    select(null);
    nav.toThread(id);
    onNavigate();
  }
  function visit(id: string) {
    select(null);
    side.actions.activate(id, { target: "current" });
    onNavigate();
  }
  const rows = (list: Thread[], label: string) =>
    list.length > 0 && (
      <>
        <strong>{label}</strong>
        {list.map((t) => (
          <button key={t.id} onClick={() => openThread(t.id)}>
            {hidden ? sessionLabel(t.id) : t.displayTitle}
            {!hidden && wait[t.id] && <small>{wait[t.id].action}</small>}
          </button>
        ))}
      </>
    );
  return (
    <div ref={root} className="dbf">
      <div className="dbf-bar">
        {toggle(
          "agents",
          counts,
          ready ? (
            <>
              <span className="dbf-dot" />
              {working.length} working
              <span className={waiting.length ? "dbf-alert" : ""}>
                {waiting.length} waiting
              </span>
            </>
          ) : (
            counts
          ),
        )}
        {toggle(
          "jobs",
          "Automation health · " + health,
          <>
            <span
              className={
                bad.length ? "dbf-alert" : good && !runs ? "dbf-ok" : ""
              }
            >
              <Icon
                name={
                  bad.length
                    ? "TriangleAlert"
                    : good && !runs
                      ? "CircleCheck"
                      : "Clock"
                }
                className="size-4"
              />
            </span>
            <span className={bad.length ? "" : "dbf-detail"}>
              {bad.length ? bad.length : health}
            </span>
          </>,
        )}
        {data?.planner !== false &&
          toggle(
            "schedule",
            next
              ? meeting + " · " + clock(next.start) + " ET · in " + countdown
              : meeting,
            <>
              <Icon name="Calendar" className="size-3.5" />
              <span>{meeting}</span>
              {next && <b>in {countdown}</b>}
            </>,
          )}
      </div>
      {tab && (
        <div className="dbf-pane">
          {tab === "agents" && (
            <>
              {rows(waiting, "Waiting on you")}
              {rows(working, "Working")}
              {!waiting.length && !working.length && (
                <p>{ready ? "No active or waiting threads" : counts}</p>
              )}
            </>
          )}
          {tab === "jobs" && (
            <>
              <strong>BB automations</strong>
              {!jobs?.length && <p>{health}</p>}
              {jobs &&
                [...bad, ...jobs.filter((j) => !problem(j))].map((j) => {
                  const label =
                    j.lastRunStatus === null
                      ? "Awaiting first run"
                      : j.lastRunStatus;
                  const detail = (
                    <>
                      {hidden ? "Automation" : j.name}
                      <small className={problem(j) ? "dbf-alert" : ""}>
                        {label}
                        {j.lastRunAt ? " · " + stamp.format(j.lastRunAt) : ""}
                        {j.nextRunAt && j.nextRunAt < now - 300000
                          ? " · Overdue"
                          : ""}
                      </small>
                    </>
                  );
                  return j.lastRunThreadId ? (
                    <button
                      key={j.id}
                      onClick={() => openThread(j.lastRunThreadId!)}
                    >
                      {detail}
                    </button>
                  ) : (
                    <p key={j.id}>{detail}</p>
                  );
                })}
              <button onClick={() => visit("__bb__/automations")}>
                Open Automations →
              </button>
            </>
          )}
          {tab === "schedule" && (
            <>
              <strong>Today in Planner · ET</strong>
              {plan && today && Number.isFinite(Date.parse(plan.lastRun)) && (
                <small>
                  Planner updated {shortTime.format(Date.parse(plan.lastRun))}
                </small>
              )}
              {blocks.map((b, i) => (
                <p
                  key={i}
                  className="dbf-block"
                  data-next={b === next}
                  data-past={b.end <= time}
                >
                  <time>{clock(b.start)}</time>
                  <span>
                    {hidden
                      ? b.priority?.toLowerCase() === "meeting"
                        ? "Meeting"
                        : "Scheduled block"
                      : b.title}
                  </span>
                </p>
              ))}
              {!blocks.length && <p>{today ? "No blocks today" : meeting}</p>}
              <button onClick={() => visit("planner/planner")}>
                Open Planner →
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
