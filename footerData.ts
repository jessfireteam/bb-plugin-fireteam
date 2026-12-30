import { z } from "zod";
import type { BbPluginApi } from "@get-bb/plugin-sdk";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const block = z.object({
  start: time,
  end: time,
  title: z.string(),
  priority: z.string().optional(),
});
const plan = z.object({
  plan_day: z.string(),
  lastRun: z.string(),
  today: z.object({ blocks: z.array(block) }),
  failures: z.array(z.unknown()).default([]),
});
const board = z.object({ snapshot: plan, issue: z.unknown() });
const job = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  lastRunStatus: z
    .enum(["running", "failed", "succeeded", "skipped"])
    .nullable(),
  lastRunAt: z.number().nullable(),
  lastRunThreadId: z.string().nullable(),
  nextRunAt: z.number().nullable(),
});
const overview = z.object({
  automations: z.array(z.object({ automation: job })),
});
export const footerData = z.object({
  plan: plan.omit({ failures: true }).nullable(),
  jobs: z.array(job).nullable(),
  // False when no Planner plugin answered, so the footer leaves its line out.
  planner: z.boolean(),
});
export type FooterData = z.infer<typeof footerData>;
export function footerReader(bb: BbPluginApi) {
  // Keep Planner history, artwork, agent prompts and script bodies off the wire.
  let saved: Promise<FooterData["plan"]> | undefined,
    expires = 0,
    planner = true;
  async function schedule() {
    const { snapshot, issue } = await bb.sdk.plugins.callRpc({
      pluginId: "planner",
      method: "board",
      input: null,
      outputSchema: board,
    });
    if (
      issue ||
      snapshot.failures.some((f) => /calendar/i.test(JSON.stringify(f)))
    )
      return null;
    const { plan_day, lastRun, today } = snapshot;
    return { plan_day, lastRun, today };
  }
  async function jobs() {
    const { automations } = await bb.sdk.plugins.callRpc({
      pluginId: "automations",
      method: "automations_overview",
      input: null,
      outputSchema: overview,
    });
    return automations.map((a) => a.automation).filter((a) => a.enabled);
  }
  return async () => {
    if (!saved || Date.now() >= expires) {
      expires = Date.now() + 55000;
      saved = schedule().then(
        (plan) => {
          planner = true;
          return plan;
        },
        () => {
          planner = false;
          return null;
        },
      );
    }
    const [plan, current] = await Promise.all([
      saved,
      jobs().catch(() => null),
    ]);
    return { plan, jobs: current, planner };
  };
}
