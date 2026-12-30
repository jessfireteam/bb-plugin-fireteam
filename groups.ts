import { z } from "zod";
// Top-level groups (FireTeam, Personal). A group owns BB projects and folders.
// A group that lists no projects takes every project no other group claims.
export const groupSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,32}$/),
    name: z.string().trim().min(1).max(32),
    projectIds: z.array(z.string().min(1).max(128)).max(64),
    defaultProjectId: z.string().min(1).max(128).optional(),
  })
  .strict();
export const groupsSchema = z.object({
  groups: z.array(groupSchema).max(6),
  folders: z.record(z.string().max(128), z.string().max(32)),
});
export type Group = z.infer<typeof groupSchema>;
export type Groups = z.infer<typeof groupsSchema>;
export const noGroups: Groups = { groups: [], folders: {} };
export function check(groups: readonly Group[]) {
  const ids = new Set<string>(),
    projects = new Set<string>();
  for (const g of groups) {
    if (ids.has(g.id)) throw new Error("Duplicate group " + g.id);
    ids.add(g.id);
    for (const p of g.projectIds) {
      if (projects.has(p)) throw new Error("Project in two groups: " + p);
      projects.add(p);
    }
  }
  if (groups.filter((g) => !g.projectIds.length).length > 1)
    throw new Error("Only one group can take unlisted projects");
}
export function home(g: Groups) {
  return (g.groups.find((x) => !x.projectIds.length) ?? g.groups[0])?.id ?? "";
}
export function projectGroup(g: Groups, projectId?: string | null) {
  return (
    g.groups.find((x) => !!projectId && x.projectIds.includes(projectId))?.id ??
    home(g)
  );
}
export function folderGroup(g: Groups, sectionId: string) {
  const id = g.folders[sectionId];
  return id && g.groups.some((x) => x.id === id) ? id : home(g);
}
// A filed thread follows its folder. An unfiled thread follows its BB project.
export function threadGroup(
  g: Groups,
  t: { projectId: string; sectionId?: string | null },
  known: (sectionId: string) => boolean,
) {
  return t.sectionId && known(t.sectionId)
    ? folderGroup(g, t.sectionId)
    : projectGroup(g, t.projectId);
}
export function botInGroup(
  g: Groups,
  linked: readonly string[],
  groupId: string,
) {
  return !linked.length || linked.some((p) => projectGroup(g, p) === groupId);
}
// The BB project a new thread in this group starts in.
export function groupProject(
  g: Groups,
  groupId: string,
  candidates: readonly (string | null | undefined)[],
) {
  const hit = candidates.find((p) => !!p && projectGroup(g, p) === groupId);
  if (hit) return hit;
  const group = g.groups.find((x) => x.id === groupId);
  return group?.defaultProjectId ?? group?.projectIds[0];
}
