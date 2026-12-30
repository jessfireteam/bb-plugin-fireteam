import { z } from "zod";

// Shared by the server and the app. A specialist is a named identity with
// instructions and memory that follows the threads started under it.
export const SOUL_MAX = 12000;
export const MEMORY_MAX = 16000;
export const SETTINGS_MAX = 16384;

export const shapes = [
  "round",
  "squircle",
  "hexagon",
  "capsule",
  "droplet",
  "cloud",
  "blob",
  "triangle",
] as const;
export const expressions = [
  "happy",
  "neutral",
  "curious",
  "focused",
  "excited",
  "suspicious",
  "sleepy",
  "surprised",
  "wink",
  "calm",
  "grumpy",
  "proud",
] as const;
export const motions = ["calm", "bouncy", "still"] as const;
export const palette = [
  "#EA7839",
  "#f2683c",
  "#e44f67",
  "#e152b0",
  "#8b5cf6",
  "#5b6cf0",
  "#3b93f0",
  "#22a7c9",
  "#2fbfa0",
  "#6aa84f",
  "#9bb536",
  "#f0b429",
  "#ac7758",
  "#a9b4c8",
] as const;

const id = z.string().min(1).max(128);
export const specialistId = z.string().regex(/^bot_[a-f0-9]{32}$/);
// Shape, expression and motion stay open strings so a record written by a
// newer or older version still loads; the face falls back to a default.
export const avatarSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  shape: z.string().max(24),
  expression: z.string().max(24),
  motion: z.string().max(24),
});
export type Avatar = z.infer<typeof avatarSchema>;

export const specialistSchema = z.object({
  id: specialistId,
  name: z.string(),
  role: z.string(),
  avatar: avatarSchema,
  hostId: z.string().nullable(),
  linkedProjectIds: z.array(z.string()),
  ownedProjectIds: z.array(z.string()),
  hidden: z.boolean(),
  revision: z.number(),
});
export type Specialist = z.infer<typeof specialistSchema>;

export const detailSchema = specialistSchema.extend({
  soul: z.string(),
  memory: z.string(),
  settings: z.string(),
});
export type SpecialistDetail = z.infer<typeof detailSchema>;

export const saveSchema = z
  .object({
    id: specialistId.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    name: z.string().trim().min(1).max(120),
    role: z.string().trim().max(80),
    avatar: avatarSchema,
    hostId: z.string().max(128).nullable(),
    linkedProjectIds: z.array(id).max(100),
    ownedProjectIds: z.array(id).max(100),
    hidden: z.boolean(),
    soul: z.string().max(SOUL_MAX),
    memory: z.string().max(MEMORY_MAX),
    settings: z.string().max(SETTINGS_MAX),
  })
  .strict();
export type SaveInput = z.infer<typeof saveSchema>;

const face = z.object({
  id: specialistId,
  name: z.string(),
  avatar: avatarSchema,
});
export const specialistContract = {
  specialists_list: {
    input: z.null(),
    output: z.object({ specialists: z.array(specialistSchema) }),
  },
  specialist_get: {
    input: z.object({ id: specialistId }).strict(),
    output: detailSchema,
  },
  specialist_save: { input: saveSchema, output: detailSchema },
  specialist_delete: {
    input: z
      .object({ id: specialistId, expectedRevision: z.number().int() })
      .strict(),
    output: z.boolean(),
  },
  specialists_reorder: {
    input: z.object({ ids: z.array(specialistId).max(500) }).strict(),
    output: z.boolean(),
  },
  // `request` is the composer's NewThreadRequest, forwarded untouched.
  specialist_launch: {
    input: z
      .object({
        specialistId,
        request: z.record(z.string(), z.unknown()),
        sectionId: id.optional(),
      })
      .strict(),
    output: z.object({ threadId: z.string().min(1) }),
  },
  specialist_badges: {
    input: z.null(),
    output: z.object({
      specialists: z.array(face),
      bindings: z.array(z.object({ threadId: z.string(), specialistId })),
      detached: z.array(z.string()),
    }),
  },
  thread_specialist: {
    input: z.object({ threadId: id }).strict(),
    output: z.object({
      specialistId: specialistId.nullable(),
      prompt: z.string().nullable(),
    }),
  },
  thread_specialist_set: {
    input: z
      .object({ threadId: id, specialistId: specialistId.nullable() })
      .strict(),
    output: z.boolean(),
  },
};

export const stateTarget = z.enum([
  "identity",
  "memory",
  "settings",
  "project",
]);
export const stateAction = z.enum([
  "set",
  "overwrite",
  "append",
  "forget",
  "unset",
  "join",
  "leave",
  "own",
  "release",
]);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
// One flat object because function-calling providers need an object root.
// Unused fields may be omitted or null; `change()` in state.ts checks the
// combination for each target and action.
export const updateParameters = z
  .object({
    target: stateTarget,
    action: stateAction,
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .nullish()
      .describe("Required for identity/set. Otherwise omit or null."),
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .nullish()
      .describe("Identity/set only. Otherwise omit or null."),
    role: z
      .string()
      .trim()
      .max(80)
      .nullish()
      .describe("Identity/set only. Otherwise omit or null."),
    soul: z
      .string()
      .max(SOUL_MAX)
      .nullish()
      .describe("Identity/set only. Otherwise omit or null."),
    content: z
      .string()
      .max(MEMORY_MAX)
      .nullish()
      .describe(
        "Complete replacement memory for memory/overwrite; max 16000 characters. Otherwise omit or null.",
      ),
    expectedSha256: sha
      .nullish()
      .describe(
        "Required for memory/overwrite; use sha256 from a fresh memory read. Otherwise omit or null.",
      ),
    fact: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .nullish()
      .describe("Required for memory append/forget. Otherwise omit or null."),
    values: z
      .record(z.string().min(1).max(120), z.unknown())
      .nullish()
      .describe("Required for settings/set. Otherwise omit or null."),
    keys: z
      .array(z.string().min(1).max(120))
      .min(1)
      .max(100)
      .nullish()
      .describe("Required for settings/unset. Otherwise omit or null."),
    projectId: z
      .string()
      .min(1)
      .nullish()
      .describe(
        "Required for project join/leave/own/release. Otherwise omit or null.",
      ),
  })
  .strict();
export type StateUpdate = z.infer<typeof updateParameters>;
