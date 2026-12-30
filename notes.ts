import { randomUUID, createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  lstatSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
export const noteKey = z.object({
  botId: z.string().regex(/^bot_[a-f0-9]{32}$/),
  page: z.enum(["Decisions", "Lessons", "Current", "References"]),
});
export const noteResult = z.object({ text: z.string(), revision: z.string() });
export const noteWrite = noteKey.extend({
  text: z.string().max(100000),
  revision: z.string(),
});
export function notes(
  root: string,
  key: z.infer<typeof noteKey>,
  change?: z.infer<typeof noteResult>,
) {
  const { botId, page } = noteKey.parse(key);
  const folder = join(root, botId);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!lstatSync(folder).isDirectory()) throw Error("Invalid notes directory");
  const path = join(folder, page + ".md");
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && !info.isFile()) throw Error("Invalid note path");
  const previous = info ? readFileSync(path, "utf8") : "";
  const state = (text: string) => ({
    text,
    revision: createHash("sha256").update(text).digest("hex"),
  });
  if (!change) return state(previous);
  if (state(previous).revision !== change.revision)
    throw Error(
      "Another session changed this page. Copy your edits before reopening it.",
    );
  const tmp = join(folder, randomUUID() + ".tmp");
  writeFileSync(tmp, change.text, { mode: 0o600, flag: "wx" });
  renameSync(tmp, path);
  return state(change.text);
}
