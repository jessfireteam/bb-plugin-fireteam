import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
// Never hand a page element to assert.equal. When that check fails, Node
// tries to print the element and everything it links to, which is the whole
// page, and memory grows until macOS kills the process (20 GB on 2026-12-29).
const none = (found) =>
  assert.ok(found == null, "expected nothing, found an element");
import React from "react";
import jsxRuntime from "react/jsx-runtime";
const dom = new JSDOM("<body></body>", { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  HTMLElement: dom.window.HTMLElement,
});
const { render, fireEvent, screen, cleanup } =
  await import("@testing-library/react");
let List, compose, update, opened, openedWith;
for (const k of [
  "Node",
  "EventTarget",
  "Element",
  "Document",
  "ShadowRoot",
  "DocumentFragment",
  "HTMLSlotElement",
  "NodeFilter",
  "MutationObserver",
  "CustomEvent",
  "HTMLInputElement",
  "HTMLFormElement",
  "HTMLSelectElement",
  "HTMLButtonElement",
  "getComputedStyle",
  "Event",
  "FormData",
])
  globalThis[k] = window[k];
let sent,
  unavailable = false;
const sample = {
  id: "bot_" + "b".repeat(31) + "1",
  revision: 123,
  name: "Researcher",
  role: "Find sources",
  avatar: {
    color: "#ff8800",
    shape: "round",
    expression: "curious",
    motion: "calm",
  },
  hostId: "mac",
  linkedProjectIds: ["fireteam"],
  ownedProjectIds: [],
  hidden: false,
};
const sampleDetail = { ...sample, soul: "Investigate", memory: "", settings: "{}\n" };
const specialistCall = async (method, input) => {
  if (method === "specialist_badges")
    return {
      specialists: [sample],
      bindings: [{ threadId: "a", specialistId: sample.id }],
      detached: ["d"],
    };
  if (method === "specialists_list") {
    if (unavailable) throw new Error("offline");
    return {
      specialists: [
        sample,
        { ...sample, id: "bot_" + "b".repeat(31) + "2", name: "Hidden", hidden: true },
      ],
    };
  }
  if (method === "specialist_get") return sampleDetail;
  if (method === "specialist_save") {
    sent = input;
    return sampleDetail;
  }
  if (method === "specialist_launch") {
    sent = input;
    return { threadId: "fake-thread" };
  }
  return undefined;
};
const sdk = {
  projects: { list: async () => [{ id: "fireteam", name: "FireTeam" }] },
  threadSections: {
    create: async ({ name }) => {
      createdFolder = name;
      return { id: "made", name };
    },
  },
  threads: {
    update: async (args) => (update = args),
    interactions: {
      list: async () => [
        {
          status: "pending",
          payload: { kind: "approval", reason: "Approve a change" },
        },
      ],
    },
  },
};
const sentDates = {};
const models = {
  a: "gpt-6.3-astra",
  b: "claude-fable-5-2",
  c: "gemini-4-neon",
};
let reads = 0;
let groupsConfig = { groups: [], folders: {} };
let folderList = [{ id: "s", name: "Website" }];
let createdFolder;
let reports = { b: { action: "Pick a folder", at: 1234 } };
let failClear = true;
const rpc = {
  call: async (method, input) => {
    const handled = await specialistCall(method, input);
    if (handled !== undefined) return handled;
    if (method === "session_info") {
      reads++;
      return Object.fromEntries(
        input.ids.map((id) => [
          id,
          { sent: sentDates[id] || 0, model: models[id] ?? null },
        ]),
      );
    }
    if (method === "clear_waiting") {
      assert.deepEqual(input, { threadId: "b", at: 1234 });
      if (failClear) throw new Error("offline");
      reports = {};
      return true;
    }
    if (method === "groups_get") return groupsConfig;
    if (method === "folder_group_set") {
      groupsConfig = {
        ...groupsConfig,
        folders: { ...groupsConfig.folders, [input.sectionId]: input.groupId },
      };
      return groupsConfig;
    }
    assert.equal(method, "waiting_items");
    return reports;
  },
};
let threads = ["a", "b", "c", "d"].map((id) => ({
  id,
  createdAt: Date.now(),
  parentThreadId: ["c", "d"].includes(id) ? "a" : null,
  displayTitle: "Session " + id,
  providerId: { a: "codex", b: "claude-code", c: "acp-antigravity", d: "pi" }[
    id
  ],
  projectId: "work",
  sectionId: id === "c" ? "s" : null,
  href: "/threads/" + id,
  hasPendingInteraction: id === "d",
}));
globalThis.__bbPluginRuntime = {
  radixPopover: await import("@radix-ui/react-popover"),
  radixTooltip: await import("@radix-ui/react-tooltip"),
  radixSelect: await import("@radix-ui/react-select"),
  reactDom: await import("react-dom"),
  clsx: await import("clsx"),
  tailwindMerge: await import("tailwind-merge"),
  classVarianceAuthority: await import("class-variance-authority"),
  radixDialog: await import("@radix-ui/react-dialog"),
  react: React,
  jsxRuntime,
  pluginSdkApp: {
    experimental_NewThreadComposer: ({ defaultProjectId, onSubmit }) =>
      React.createElement(
        "button",
        {
          onClick: () =>
            onSubmit({
              projectId: defaultProjectId,
              input: [{ type: "text", text: "test" }],
            }),
        },
        "Mock send",
      ),
    definePluginApp: (f) => f,
    experimental_useProviders: () => ({
      providers: [
        { id: "codex", displayName: "Codex" },
        { id: "claude-code", displayName: "Claude Code" },
        { id: "acp-antigravity", displayName: "Antigravity" },
        { id: "pi", displayName: "Pi" },
      ],
    }),
    experimental_ProviderIcon: ({ provider }) =>
      React.createElement("svg", { "data-provider": provider.id }),
    experimental_Icon: () => null,
    experimental_ThreadActionsContextMenu: ({ children }) => children,
    experimental_ThreadActionsMenu: ({ trigger, onOpenChange }) =>
      trigger({ onClick: () => onOpenChange(true) }),
    useSidebarThreadDraftIds: () => new Set(),
    useSdk: () => sdk,
    useRealtime: () => {},
    useRpc: () => rpc,
    useBbNavigate: () => ({
      toCompose: (a) => (compose = a),
      toThread: (id, o) => ((opened = id), (openedWith = o)),
    }),
    experimental_useSidebarThreads: () => ({
      threads,
      status: "ready",
      sections: folderList,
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
render(
  React.createElement(List, {
    activeProjectId: "work",
    activeThreadId: "a",
    onNavigate: () => {},
  }),
);
await screen.findByText("Pick a folder");
await screen.findAllByLabelText("Researcher");
assert.deepEqual(
  [...document.querySelectorAll(".db-bot-badge")]
    .map((e) => e.closest("a").dataset.sidebarThreadId)
    .filter(Boolean)
    .sort(),
  ["a", "c"],
);
await screen.findByText("Approve a change");
assert.equal(document.querySelectorAll(".db-wait a").length, 2);
// Each waiting thread also keeps a row where it lives, with no reminder text.
assert.equal(document.querySelectorAll("a").length, 7);
assert.equal(
  document.querySelectorAll("a:not([data-sidebar-thread-id])").length,
  3,
);
assert.equal(screen.getAllByText("Pick a folder").length, 1);
const badge = (id) =>
  document.querySelector('[data-sidebar-thread-id="' + id + '"] .db-model');
assert.equal(badge("a").textContent, "GPT");
assert.ok(badge("a").querySelector('[data-provider="codex"]'));
assert.ok(badge("b").querySelector('[data-provider="claude-code"]'));
assert.ok(badge("c").querySelector("svg path"));
none(badge("d").querySelector(".db-model-icon"));
assert.equal(badge("b").textContent, "Claude");
assert.equal(badge("c").textContent, "Gemini");
assert.equal(badge("d").textContent, "Pi");
assert.equal(
  badge("c").getAttribute("aria-label"),
  "Gemini · gemini-4-neon (Antigravity)",
);
assert.match(badge("a").title, /gpt-6.3-astra/);
fireEvent.click(badge("c"));
assert.equal(opened, "c");
document.title = "Session a";
fireEvent.change(screen.getByRole("searchbox"), {
  target: { value: "Website" },
});
fireEvent.click(screen.getByLabelText("Hide session titles"));
assert.equal(document.title, "BB · Titles hidden");
assert.equal(document.querySelectorAll(".db-row").length, 7);
assert.doesNotMatch(
  document.body.innerHTML,
  /Session [abcd]\b|Pick a folder|Approve a change|Website|Researcher/,
);
assert.equal(
  document.querySelectorAll(".db-clear,.db-actions,.db-why,.db-search").length,
  0,
);
const masked = badge("c").closest("a").querySelector(".db-title").textContent;
assert.match(masked, /^Session [0-9]+$/);
fireEvent.click(badge("a"));
assert.equal(opened, "a");
assert.equal(update, undefined);
document.title = "Another private title";
await Promise.resolve();
assert.equal(document.title, "BB · Titles hidden");
fireEvent.click(screen.getByLabelText("Show session titles"));
assert.equal(document.title, "Another private title");
assert.equal(screen.getByRole("searchbox").value, "");
await screen.findByText("Approve a change");
fireEvent.click(badge("c"));
console.log(
  "Privacy: search, tooltips, folder, waiting, active, navigation and tab restore passed",
);
const clear = screen.getByRole("button", {
  name: "Clear Session b from Waiting on You",
});
assert.equal(document.querySelectorAll(".db-wait .db-clear").length, 1);
fireEvent.click(clear);
await screen.findByText(/Could not clear reminder/);
assert.ok(screen.getByText("Pick a folder"));
failClear = false;
fireEvent.click(clear);
await (
  await import("@testing-library/react")
).waitFor(() =>
  assert.equal(document.querySelectorAll(".db-wait a").length, 1),
);
assert.equal(opened, "c");
assert.equal(update, undefined);
none(screen.getByText("Session b").closest(".db-wait"));
assert.ok(screen.getByText("Approve a change").closest(".db-wait"));
assert.equal(document.querySelectorAll("a").length, 6);
none(screen.queryByText(/Could not clear reminder/));
console.log(
  "Dismiss without navigation or thread update, preserve approval, error and retry passed",
);
const dots = screen.getAllByLabelText("Thread actions")[0];
fireEvent.click(dots);
fireEvent.mouseLeave(dots.closest(".db-row"));
assert.equal(dots.closest(".db-row").dataset.menuOpen, "true");
fireEvent.click(screen.getByTitle("New thread in Website"));
assert.equal(screen.getByLabelText("Project folder").value, "s");
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.placement.sectionId, "s");
assert.equal(compose.projectId, "work");
fireEvent.click(screen.getByText("Session a"));
assert.equal(opened, "a");
fireEvent.click(
  screen
    .getByText("Session a")
    .closest(".db-row")
    .querySelector('[title="Move to project"]'),
);
fireEvent.change(screen.getByRole("combobox"), { target: { value: "s" } });
assert.deepEqual(update, { threadId: "a", sectionId: "s" });
fireEvent.click(screen.getByText("Website", { selector: "span" }));
// The folder is shut, so only the row under its day is left.
assert.equal(screen.getAllByText("Session c").length, 1);
assert.equal(document.querySelectorAll(".db-inside a").length, 0);
fireEvent.change(screen.getByRole("searchbox"), {
  target: { value: "Session c" },
});
assert.equal(document.querySelectorAll("a").length, 2);
assert.equal(screen.getAllByText("Session c").length, 2);
assert.equal(document.querySelectorAll(".db-inside a").length, 1);
const launch = () =>
  fireEvent.click(screen.getByText("New thread with…", { selector: "button" }));
launch();
fireEvent.click(await screen.findByText("Researcher"));
assert.equal(screen.getByLabelText("Project folder").value, "");
assert.equal(sent, undefined);
fireEvent.click(await screen.findByText("Mock send"));
await (
  await import("@testing-library/react")
).waitFor(() => assert.equal(opened, "fake-thread"));
assert.equal(sent.specialistId, sample.id);
assert.equal(sent.request.projectId, "fireteam");
assert.equal(sent.sectionId, undefined);
const { waitFor } = await import("@testing-library/react");
for (const fromFolder of [true, false]) {
  opened = undefined;
  if (fromFolder) fireEvent.click(screen.getByTitle("New thread in Website"));
  else launch();
  fireEvent.click(await screen.findByText("Researcher"));
  const folder = screen.getByLabelText("Project folder");
  assert.equal(folder.value, fromFolder ? "s" : "");
  if (!fromFolder) fireEvent.change(folder, { target: { value: "s" } });
  fireEvent.click(screen.getByText("Mock send"));
  await waitFor(() => assert.equal(opened, "fake-thread"));
  assert.equal(sent.sectionId, "s");
  if (fromFolder) assert.equal(sent.request.projectId, "work");
}
fireEvent.click(screen.getByTitle("New thread in Website"));
fireEvent.click(screen.getByLabelText("Close"));
launch();
assert.equal(screen.getByLabelText("Project folder").value, "");
await screen.findByText("Researcher");
none(screen.queryByText("Hidden"));
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.projectId, "work");
fireEvent.click(screen.getByLabelText("Manage specialists"));
fireEvent.click(await screen.findByText("Researcher"));
const soulBox = await screen.findByLabelText("Instructions");
assert.equal(soulBox.value, "Investigate");
assert.equal(screen.getByText("Save specialist").disabled, true);
fireEvent.change(soulBox, { target: { value: "New instructions" } });
fireEvent.click(screen.getByRole("tab", { name: "Projects" }));
assert.equal(screen.getByLabelText("FireTeam").checked, true);
fireEvent.change(screen.getByLabelText("Role in FireTeam"), {
  target: { value: "owner" },
});
fireEvent.click(screen.getByLabelText("Change appearance"));
fireEvent.click(screen.getByLabelText("hexagon"));
fireEvent.click(screen.getByText("Save specialist"));
await screen.findByText("New specialist");
assert.equal(sent.soul, "New instructions");
assert.equal(sent.expectedRevision, 123);
assert.equal(sent.id, sample.id);
assert.deepEqual(sent.ownedProjectIds, ["fireteam"]);
assert.equal(sent.avatar.shape, "hexagon");
assert.equal(sent.avatar.color, "#ff8800");
fireEvent.click(screen.getByLabelText("Close"));
// Open beside: off by default, the switch is remembered, and a Shift-click
// turns it on for one launch without changing the remembered choice.
assert.equal(openedWith, undefined);
assert.equal(compose.split, undefined);
const besideBox = () => screen.getByLabelText("Open beside current thread");
launch();
assert.equal(besideBox().checked, false);
fireEvent.click(besideBox());
assert.equal(localStorage.getItem("fireteam-beside"), "1");
fireEvent.click(await screen.findByText("Researcher"));
opened = undefined;
fireEvent.click(screen.getByText("Mock send"));
await waitFor(() => assert.equal(opened, "fake-thread"));
assert.deepEqual(openedWith, { split: true });
launch();
assert.equal(besideBox().checked, true);
fireEvent.click(besideBox());
await screen.findByText("Researcher");
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.split, undefined);
fireEvent.click(screen.getByTitle("New thread in Website"), { shiftKey: true });
assert.equal(besideBox().checked, true);
assert.equal(localStorage.getItem("fireteam-beside"), "0");
await screen.findByText("Researcher");
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.split, true);
fireEvent.click(screen.getByText("New thread with…", { selector: "button" }), {
  shiftKey: true,
});
assert.equal(besideBox().checked, true);
fireEvent.click(screen.getByLabelText("Close"));
launch();
assert.equal(besideBox().checked, false);
fireEvent.click(screen.getByLabelText("Close"));
console.log("Verified open beside: switch, memory and Shift-click");
unavailable = true;
launch();
await screen.findByRole("alert");
fireEvent.click(screen.getByLabelText("Close"));
none(screen.queryByRole("dialog"));
console.log(
  "Verified bot selection, first message routing (mock send), normal launch and offline handling",
);
cleanup();
console.log(
  "Built bundle verified: native + explicit blockers, navigation, folder compose, move, collapse, search",
);

// A Friday session read on Monday stays put until a user actually sends.
const clock = new Date();
clock.setHours(9, 0, 0, 0);
const today = clock.getTime(),
  previous = new Date(today);
previous.setDate(previous.getDate() - 3);
threads = [
  {
    ...threads[0],
    createdAt: previous.getTime(),
    updatedAt: previous.getTime(),
  },
  { ...threads[0], id: "e", displayTitle: "Session e", createdAt: today },
];
const draw = () =>
  React.createElement(List, {
    activeProjectId: "work",
    activeThreadId: "a",
    onNavigate: () => {},
  });
const { rerender } = render(draw());
const day = () =>
  screen
    .getByText("Session a")
    .closest("section")
    .querySelector(".db-toggle .truncate").textContent;
const order = () =>
  Array.from(
    document.querySelectorAll(".db-row a"),
    (a) => a.dataset.sidebarThreadId,
  );
const change = async (patch) => {
  const before = reads;
  threads = [{ ...threads[0], ...patch }, threads[1]];
  rerender(draw());
  await waitFor(() => assert.ok(reads > before));
};
await screen.findByText("Session a");
assert.notEqual(day(), "Today");
await change({ lastReadAt: today, updatedAt: today });
assert.notEqual(day(), "Today");
sentDates.a = today + 1000;
await change({
  lastReadAt: sentDates.a,
  status: "active",
  experimental_statusChangedAt: sentDates.a,
});
await waitFor(() => assert.equal(day(), "Today"));
assert.deepEqual(order(), ["a", "e"]);
sentDates.e = today + 2000;
threads = [threads[0], { ...threads[1], lastReadAt: sentDates.e }];
rerender(draw());
await waitFor(() => assert.deepEqual(order(), ["e", "a"]));
models.a = "gpt-6-mini";
sentDates.a = today + 3000;
await change({ lastReadAt: sentDates.a });
await waitFor(() => assert.deepEqual(order(), ["a", "e"]));
await waitFor(() => assert.match(badge("a").title, /gpt-6-mini/));
await change({ status: "idle", experimental_statusChangedAt: today + 4000 });
assert.deepEqual(order(), ["a", "e"]);
cleanup();
console.log(
  "Built bundle: read stays put, active reply moves to Today, steer reorders without duplicate rows.",
);

// Two top-level groups: FireTeam takes unlisted projects, Personal owns "home".
groupsConfig = {
  groups: [
    {
      id: "fireteam",
      name: "FireTeam",
      projectIds: [],
      defaultProjectId: "work",
    },
    { id: "personal", name: "Personal", projectIds: ["home"] },
  ],
  folders: { h: "personal" },
};
folderList = [
  { id: "s", name: "Website" },
  { id: "h", name: "House" },
];
reports = { tax: { action: "Confirm the filing date", at: 5 } };
const base = {
  ...threads[1],
  hasPendingInteraction: false,
  parentThreadId: null,
};
threads = [
  {
    ...base,
    id: "w1",
    displayTitle: "Client deck",
    projectId: "work",
    sectionId: null,
  },
  {
    ...base,
    id: "w2",
    displayTitle: "Brief fix",
    projectId: "work",
    sectionId: "s",
  },
  {
    ...base,
    id: "tax",
    displayTitle: "Tax notes",
    projectId: "home",
    sectionId: null,
  },
  {
    ...base,
    id: "roof",
    displayTitle: "Roof quotes",
    projectId: "home",
    sectionId: "h",
  },
  {
    ...base,
    id: "trip",
    displayTitle: "Trip plan",
    projectId: "home",
    sectionId: null,
  },
];
unavailable = false;
localStorage.removeItem("fireteam-fold");
render(
  React.createElement(List, {
    activeProjectId: "work",
    activeThreadId: "w1",
    onNavigate: () => {},
  }),
);
await screen.findByText("Personal");
const top = (name) =>
  screen
    .getByText(name, { selector: ".db-group .truncate" })
    .closest(".db-top");
const inTop = (name) =>
  Array.from(
    top(name).querySelectorAll(".db-row a[data-sidebar-thread-id]"),
    (a) => a.dataset.sidebarThreadId,
  ).sort();
await waitFor(() => assert.deepEqual(inTop("FireTeam"), ["w1", "w2"]));
assert.deepEqual(inTop("Personal"), ["roof", "tax", "trip"]);
// Each group has its own Waiting on you, folders and days.
assert.equal(top("Personal").querySelectorAll(".db-wait a").length, 1);
assert.equal(top("FireTeam").querySelectorAll(".db-wait a").length, 0);
assert.ok(top("Personal").textContent.includes("House"));
assert.ok(!top("Personal").textContent.includes("Website"));
assert.ok(!top("FireTeam").textContent.includes("House"));
// Moving a thread only offers its own group's folders.
fireEvent.click(
  screen
    .getByText("Trip plan")
    .closest(".db-row")
    .querySelector('[title="Move to project"]'),
);
assert.deepEqual(
  Array.from(screen.getByLabelText("Move to project").options, (o) => o.text),
  ["Daily sessions", "House"],
);
// The picker in Personal hides FireTeam specialists and starts in the home project.
fireEvent.click(screen.getByTitle("New thread in Personal"));
await screen.findByText(/No specialists in Personal yet/);
none(screen.queryByText("Researcher"));
assert.deepEqual(
  Array.from(screen.getByLabelText("Project folder").options, (o) => o.text),
  ["No folder", "House"],
);
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.projectId, "home");
fireEvent.click(screen.getByTitle("New thread in House"));
await screen.findByText(/No specialists in Personal yet/);
assert.equal(screen.getByLabelText("Project folder").value, "h");
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.projectId, "home");
assert.equal(compose.placement.sectionId, "h");
// FireTeam keeps its specialists. Switching group inside the dialog filters again.
fireEvent.click(screen.getByTitle("New thread in FireTeam"));
await screen.findByText("Researcher");
assert.deepEqual(
  Array.from(screen.getByLabelText("Project folder").options, (o) => o.text),
  ["No folder", "Website"],
);
fireEvent.click(
  screen.getByRole("button", { name: "Personal", pressed: false }),
);
await screen.findByText(/No specialists in Personal yet/);
fireEvent.click(
  screen.getByRole("button", { name: "FireTeam", pressed: false }),
);
fireEvent.click(await screen.findByText("Researcher"));
fireEvent.click(await screen.findByText("Mock send"));
await waitFor(() => assert.equal(sent.request.projectId, "fireteam"));
// From a personal thread, the main launcher opens on Personal.
cleanup();
render(
  React.createElement(List, {
    activeProjectId: "home",
    activeThreadId: "tax",
    onNavigate: () => {},
  }),
);
await screen.findByText("Tax notes");
launch();
await screen.findByText(/No specialists in Personal yet/);
fireEvent.click(screen.getByText("Regular thread"));
assert.equal(compose.projectId, "home");
// A folder made inside Personal is filed under Personal.
fireEvent.click(
  top("Personal").querySelector('[title="Create project folder"]'),
);
fireEvent.change(screen.getByPlaceholderText("Project name"), {
  target: { value: "Garden" },
});
fireEvent.click(screen.getByText("Save"));
await waitFor(() => assert.equal(groupsConfig.folders.made, "personal"));
assert.equal(createdFolder, "Garden");
// Closing Personal removes every personal title, including from search and reloads.
fireEvent.click(
  screen.getByText("Personal", { selector: ".db-group .truncate" }),
);
const personal =
  /Tax notes|Roof quotes|Trip plan|House|Confirm the filing date/;
assert.doesNotMatch(document.body.textContent, personal);
assert.ok(screen.getByText("Client deck"));
fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Tax" } });
assert.doesNotMatch(document.body.textContent, personal);
assert.ok(screen.getByText("No matching sessions"));
fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
cleanup();
render(
  React.createElement(List, {
    activeProjectId: "work",
    activeThreadId: "w1",
    onNavigate: () => {},
  }),
);
assert.doesNotMatch(document.body.textContent, personal);
await screen.findByText("Client deck");
assert.doesNotMatch(document.body.textContent, personal);
assert.equal(top("Personal").querySelector(".db-group-wait").textContent, "1");
cleanup();
console.log(
  "Groups: separate lists, waiting, folders, move, picker, project routing, folder filing and closed-group privacy passed",
);

dispose();
