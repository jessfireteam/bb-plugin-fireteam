import type { Reminder } from "./server";
import type { PluginSidebarThread as T } from "@get-bb/plugin-sdk/app";
export function state(t: T, draft: boolean, reason?: string) {
  if (reason || t.hasPendingInteraction || t.indicator === "waiting-for-input")
    return "Needs input";
  if (
    t.status === "error" ||
    t.indicator === "unread-error" ||
    t.queuedWork === "failed"
  )
    return "Failed";
  if (
    ["starting", "active", "stopping"].includes(t.status) ||
    ["runtime", "working-draft"].includes(t.indicator)
  )
    return "Working";
  if (t.queuedWork === "waiting" || t.indicator === "queued-waiting")
    return "Queued";
  if (
    [
      "background-agent",
      "background-command",
      "workflow",
      "plan-mode",
    ].includes(t.indicator)
  )
    return "Background";
  if (draft || t.indicator === "draft") return "Draft";
  return t.isUnread ? "Unread" : "Idle";
}
export function midnight(ms: number) {
  let d = new Date(ms);
  return d.setHours(0, 0, 0, 0);
}
export function dayName(ms: number, now: number) {
  const d = new Date(now);
  if (ms === midnight(now)) return "Today";
  if (ms === midnight(d.setDate(d.getDate() - 1))) return "Yesterday";
  return new Date(ms).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year:
      new Date(ms).getFullYear() === new Date(now).getFullYear()
        ? undefined
        : "numeric",
  });
}
export function sessionDate(t: T, sent: Record<string, number>) {
  return sent[t.id] || t.createdAt;
}
export function group(
  threads: readonly T[],
  sections: readonly { id: string; name: string }[],
  waiting: Record<string, Reminder>,
  now: number,
  sent: Record<string, number> = {},
) {
  const projects = new Map(sections.map((s) => [s.id, [] as T[]]));
  const days = new Map<number, T[]>(),
    blocked: T[] = [],
    pins: T[] = [];
  for (const t of threads) {
    if (t.isHidden || t.isArchived) continue;
    if (state(t, false, waiting[t.id]?.action) === "Needs input")
      blocked.push(t);
    // Every thread is listed under its day. A waiting, foldered or pinned
    // thread is listed in that place as well.
    if (t.sectionId && projects.has(t.sectionId))
      projects.get(t.sectionId)!.push(t);
    else if (t.isPinned) pins.push(t);
    const key = midnight(sessionDate(t, sent));
    if (!days.has(key)) days.set(key, []);
    days.get(key)!.push(t);
  }
  for (const list of projects.values())
    list.sort(
      (a, b) =>
        Number(b.isPinned) - Number(a.isPinned) || b.updatedAt - a.updatedAt,
    );
  pins.sort((a, b) => (a.pinSortKey ?? "~").localeCompare(b.pinSortKey ?? "~"));
  return {
    blocked,
    pins,
    projects,
    days: [...days]
      .sort(([a], [b]) => b - a)
      .map(([ms, rows]) => ({
        ms,
        label: dayName(ms, now),
        rows: rows.sort((a, b) => sessionDate(b, sent) - sessionDate(a, sent)),
      })),
  };
}
