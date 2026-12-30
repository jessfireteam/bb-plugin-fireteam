import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import jsxRuntime from "react/jsx-runtime";
const dom = new JSDOM(
  '<body><div data-testid="app-sidebar-body"><div id="list"></div></div><div data-sidebar="footer"></div></body>',
  {
    url: "http://localhost",
    pretendToBeVisual: true,
  },
);
const { window } = dom;
for (const k of [
  "document",
  "window",
  "localStorage",
  "Event",
  "Element",
  "HTMLElement",
  "MutationObserver",
  "Node",
  "getComputedStyle",
  "CustomEvent",
  "ShadowRoot",
  "Document",
  "DocumentFragment",
  "HTMLSlotElement",
  "NodeFilter",
  "EventTarget",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLSelectElement",
])
  globalThis[k] = window[k];
const { render, fireEvent, screen, cleanup } =
  await import("@testing-library/react");
let List, opened;
const fixed = Date.parse("2026-12-22T17:37:00Z");
Date.now = () => fixed;
const plan = {
  plan_day: "2026-12-22",
  lastRun: "2026-12-22T17:00:00Z",
  today: {
    blocks: [
      { title: "Lunch", priority: "break", start: "12:30", end: "12:50" },
      { title: "Review notes", priority: "P1", start: "12:50", end: "13:00" },
      {
        title: "Creative review with the production team",
        priority: "meeting",
        start: "13:00",
        end: "13:30",
      },
    ],
  },
};
const jobs = [
  {
    id: "1",
    name: "Follow-ups",
    lastRunStatus: "failed",
    lastRunThreadId: "failed-job",
    lastRunAt: fixed,
  },
  { id: "2", name: "Friday check", lastRunStatus: null },
  {
    id: "3",
    name: "Morning planner",
    lastRunStatus: "succeeded",
    lastRunAt: fixed,
  },
];
const rpc = {
  call: async (m) =>
    m === "footer_status"
      ? { plan, jobs, planner: true }
      : m === "waiting_items"
        ? { b: { action: "Choose a direction" } }
        : m === "specialist_badges"
          ? { specialists: [], bindings: [], detached: [] }
          : {},
};
const threads = ["a", "b", "c", "d", "e", "f", "g"].map((id, i) => ({
  id,
  displayTitle: "Session " + id,
  createdAt: fixed,
  status: "active",
  isHidden: id === "g",
  hasPendingInteraction: id === "c",
  providerId: "codex",
  projectId: "work",
}));
const sdk = {
  plugins: { callRpc: async () => ({ bots: [], bindings: [], detached: [] }) },
  threads: { interactions: { list: async () => [] } },
};
globalThis.__bbPluginRuntime = {
  react: React,
  jsxRuntime,
  reactDom: await import("react-dom"),
  ...Object.fromEntries(
    await Promise.all(
      Object.entries({
        radixPopover: "@radix-ui/react-popover",
        radixTooltip: "@radix-ui/react-tooltip",
        radixSelect: "@radix-ui/react-select",
        radixDialog: "@radix-ui/react-dialog",
        clsx: "clsx",
        tailwindMerge: "tailwind-merge",
        classVarianceAuthority: "class-variance-authority",
      }).map(async ([k, m]) => [k, await import(m)]),
    ),
  ),
  pluginSdkApp: {
    definePluginApp: (f) => f,
    experimental_useSidebarNavigation: () => ({
      actions: { activate: (id) => (opened = id) },
    }),
    experimental_Icon: ({ name }) =>
      React.createElement("span", {}, name === "Calendar" ? "▣" : "⚠"),
    experimental_useProviders: () => ({ providers: [] }),
    experimental_ThreadActionsContextMenu: ({ children }) => children,
    experimental_ThreadActionsMenu: () => null,
    useSidebarThreadDraftIds: () => new Set(),
    useSdk: () => sdk,
    useRealtime: () => {},
    useRpc: () => rpc,
    useBbNavigate: () => ({ toThread: (id) => (opened = id) }),
    experimental_useSidebarThreads: () => ({
      threads,
      status: "ready",
      sections: [],
    }),
  },
};
const mod = await import("./dist/app.js");
let dispose;
mod.default({
  contentScripts: {
    register: ({ mount }) => {
      dispose = mount();
    },
  },
  slots: { experimental_threadList: ({ component }) => (List = component) },
});
const capture = (name) => {
  if (process.env.SAVE_FOOTER)
    writeFileSync(
      "../" + name + ".html",
      document.querySelector("[data-db-footer]").outerHTML,
    );
};
render(
  React.createElement(List, {
    activeProjectId: "work",
    activeThreadId: "a",
    onNavigate: () => {},
  }),
  { container: document.querySelector("#list") },
);
const usageStyle = document.querySelector("style[data-fireteam-usage]");
assert.match(usageStyle.textContent, /plugin:bb--provider-usage\/usage/);
if (process.env.SAVE_USAGE)
  writeFileSync("../usage.css", usageStyle.textContent);
const click = (selector) => fireEvent.click(document.querySelector(selector));
await screen.findByLabelText("4 working · 2 waiting");
assert.match(
  document.querySelector(".dbf-schedule").textContent,
  /Creative.*in 23m/,
);
capture("bar");
click(".db-privacy");
for (const target of [".dbf-agents", ".dbf-schedule", ".dbf-jobs"]) {
  click(target);
  const footer = document.querySelector("[data-db-footer]").innerHTML;
  assert.doesNotMatch(
    footer,
    /Session [a-g]\b|Choose a direction|Lunch|Review notes|Creative review|Follow-ups|Friday check|Morning planner/,
  );
  if (target === ".dbf-agents") {
    const row = document.querySelector(
      '[data-sidebar-thread-id="b"] .db-title',
    );
    assert.equal(
      document.querySelector(".dbf-pane button").textContent,
      row.textContent,
    );
  }
}
click(".dbf-jobs");
click(".db-privacy");
click(".dbf-agents");
assert.equal(document.querySelectorAll(".dbf-pane button").length, 6);
capture("active");
click(".dbf-pane button");
assert.equal(opened, "b");
click(".dbf-jobs");
assert.match(
  document.querySelector(".dbf-pane").textContent,
  /Awaiting first run/,
);
capture("jobs");
click(".dbf-pane button");
assert.equal(opened, "failed-job");
click(".dbf-jobs");
click(".dbf-pane button:last-child");
assert.equal(opened, "__bb__/automations");
click(".dbf-schedule");
capture("plan");
click(".dbf-pane button");
assert.equal(opened, "planner/planner");
click(".dbf-agents");
fireEvent.keyDown(document, { key: "Escape" });
assert(!document.querySelector(".dbf-pane"));
cleanup();
assert(!document.querySelector("style[data-fireteam-usage]"));
assert(!document.querySelector("[data-db-footer]"));
console.log(
  "Pass: 4 working, 2 waiting, 1 hidden, ET meeting countdown, navigation, pending, failed run, Escape, portal cleanup",
);

dispose();
