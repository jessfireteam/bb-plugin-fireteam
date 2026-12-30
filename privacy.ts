import { useSyncExternalStore } from "react";

const key = "fireteam-hide-titles";
function read() {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
let hidden = read();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useHiddenTitles() {
  return useSyncExternalStore(subscribe, () => hidden);
}
function update(next: boolean) {
  if (hidden === next) return;
  hidden = next;
  if (!hidden) {
    sessions.clear();
    folders.clear();
  }
  listeners.forEach((fn) => fn());
}
export function toggleTitles() {
  const next = !hidden;
  try {
    localStorage.setItem(key, next ? "1" : "0");
  } catch {
    /* Still mask this window when browser storage is unavailable. */
  }
  update(next);
}

// Keep numbers stable through sorting, filtering, and new arrivals.
// Neither original names nor the mapping are saved.
const sessions = new Map<string, number>(),
  folders = new Map<string, number>();
function number(ids: Map<string, number>, id: string) {
  if (!ids.has(id)) ids.set(id, ids.size + 1);
  return String(ids.get(id)).padStart(2, "0");
}
export const sessionLabel = (id: string) => "Session " + number(sessions, id);
export const folderLabel = (id: string) => "Folder " + number(folders, id);

// BB 0.52's title replacement slot disables double-click rename even when
// masking is off, and leaves the browser title untouched. Decorate only
// while enabled. This stays mounted when the sidebar closes.
function maskHeader() {
  const style = document.createElement("style");
  style.textContent = `
    .bb-thread-title { display:none !important }
    :has(> .bb-thread-title)::before { content:"Session"; pointer-events:none }
    :has(> .bb-thread-title) { pointer-events:none !important; user-select:none }
  `;
  document.head.append(style);
  const placeholder = "BB · Titles hidden";
  let original = document.title;
  function maskTab() {
    if (document.title === placeholder) return;
    original = document.title;
    document.title = placeholder;
  }
  maskTab();
  const observer = new MutationObserver(maskTab);
  observer.observe(document.head, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  return () => {
    observer.disconnect();
    style.remove();
    if (document.title === placeholder) document.title = original;
  };
}
export function mountPrivacy() {
  const sync = (e: StorageEvent) => {
    if (e.key === key || e.key === null) update(read());
  };
  window.addEventListener("storage", sync);
  let restore = hidden ? maskHeader() : undefined;
  const unsubscribe = subscribe(() => {
    restore?.();
    restore = hidden ? maskHeader() : undefined;
  });
  return () => {
    unsubscribe();
    window.removeEventListener("storage", sync);
    restore?.();
  };
}
