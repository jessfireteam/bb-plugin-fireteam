import { footerReader } from "./footerData.ts";
import assert from "node:assert/strict";
const j = {
  name: "Demo",
  enabled: true,
  id: "demo",
  lastRunThreadId: null,
  lastRunStatus: "succeeded",
  lastRunAt: null,
  nextRunAt: null,
};
const snap = {
  plan_day: "2026-12-22",
  lastRun: "2026-12-22T18:00:00Z",
  today: {
    blocks: [
      {
        start: "14:00",
        end: "15:00",
        priority: "meeting",
        title: "Team review",
      },
    ],
  },
  art: "omitted",
};
function reader(offline) {
  return footerReader({
    sdk: {
      plugins: {
        callRpc: async ({ method, outputSchema }) => {
          if (method === offline) throw Error("offline");
          return outputSchema.parse(
            method === "board"
              ? { snapshot: snap, issue: null, history: ["private"] }
              : {
                  automations: [
                    { automation: { ...j, execution: "private" } },
                    { automation: { ...j, enabled: false } },
                  ],
                },
          );
        },
      },
    },
  });
}
const d = await reader()();
assert.deepEqual(d.jobs, [j]);
assert(!("art" in d.plan));
const offline = await reader("board")();
assert.equal(offline.plan, null);
assert.equal(offline.planner, false);
assert.equal(d.planner, true);
assert.equal((await reader("automations_overview")()).jobs, null);
console.log(
  "Pass: separate offline sources, minimized response and paused job exclusion",
);
