import { createHash, randomBytes } from "node:crypto";
import {
  avatarSchema,
  type Avatar,
  type SaveInput,
  type Specialist,
  type SpecialistDetail,
} from "./model.ts";

type Statement = {
  get(...args: unknown[]): unknown;
  all(...args: unknown[]): unknown[];
  run(...args: unknown[]): unknown;
};
export type Database = {
  exec(sql: string): unknown;
  prepare(sql: string): Statement;
};
type Row = {
  id: string;
  hidden: number;
  profile: string;
  soul: string;
  memory: string;
  settings: string;
  revision: number;
};
type Profile = {
  name: string;
  role: string;
  avatar: Avatar;
  hostId: string | null;
};

export class Conflict extends Error {}
export const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export const newId = () => "bot_" + randomBytes(16).toString("hex");

export function openStore(db: Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS specialists(id TEXT PRIMARY KEY,position INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,profile TEXT NOT NULL,soul TEXT NOT NULL DEFAULT '',memory TEXT NOT NULL DEFAULT '',settings TEXT NOT NULL DEFAULT '{}',revision INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS specialist_projects(specialist_id TEXT NOT NULL,project_id TEXT NOT NULL,owner INTEGER NOT NULL DEFAULT 0,position INTEGER NOT NULL,PRIMARY KEY(specialist_id,project_id));
 CREATE UNIQUE INDEX IF NOT EXISTS specialist_project_owner ON specialist_projects(project_id) WHERE owner=1;
 CREATE TABLE IF NOT EXISTS specialist_threads(thread_id TEXT PRIMARY KEY,specialist_id TEXT);
 CREATE TABLE IF NOT EXISTS specialist_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)`);
  const q = {
    all: db.prepare("SELECT * FROM specialists ORDER BY position,id"),
    one: db.prepare("SELECT * FROM specialists WHERE id=?"),
    insert: db.prepare(
      "INSERT INTO specialists(id,position,hidden,profile,soul,memory,settings,revision) VALUES(?,?,?,?,?,?,?,?)",
    ),
    update: db.prepare(
      "UPDATE specialists SET hidden=?,profile=?,soul=?,memory=?,settings=?,revision=? WHERE id=?",
    ),
    remove: db.prepare("DELETE FROM specialists WHERE id=?"),
    last: db.prepare("SELECT COALESCE(MAX(position),-1) AS n FROM specialists"),
    place: db.prepare("UPDATE specialists SET position=? WHERE id=?"),
    links: db.prepare(
      "SELECT specialist_id,project_id,owner FROM specialist_projects ORDER BY position,project_id",
    ),
    unlink: db.prepare("DELETE FROM specialist_projects WHERE specialist_id=?"),
    unlinkOne: db.prepare(
      "DELETE FROM specialist_projects WHERE specialist_id=? AND project_id=?",
    ),
    link: db.prepare(
      "INSERT OR REPLACE INTO specialist_projects(specialist_id,project_id,owner,position) VALUES(?,?,?,?)",
    ),
    owner: db.prepare(
      "SELECT specialist_id FROM specialist_projects WHERE project_id=? AND owner=1",
    ),
    bound: db.prepare(
      "SELECT specialist_id FROM specialist_threads WHERE thread_id=?",
    ),
    bind: db.prepare(
      "INSERT OR REPLACE INTO specialist_threads(thread_id,specialist_id) VALUES(?,?)",
    ),
    bindings: db.prepare(
      "SELECT thread_id,specialist_id FROM specialist_threads",
    ),
    unbindAll: db.prepare(
      "DELETE FROM specialist_threads WHERE specialist_id=?",
    ),
    threadsOf: db.prepare(
      "SELECT thread_id FROM specialist_threads WHERE specialist_id=?",
    ),
  };
  function atomic<T>(work: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function linkMap() {
    const map = new Map<string, { linked: string[]; owned: string[] }>();
    for (const r of q.links.all() as {
      specialist_id: string;
      project_id: string;
      owner: number;
    }[]) {
      const entry = map.get(r.specialist_id) ?? { linked: [], owned: [] };
      entry.linked.push(r.project_id);
      if (r.owner) entry.owned.push(r.project_id);
      map.set(r.specialist_id, entry);
    }
    return map;
  }
  function view(row: Row, links = linkMap()): SpecialistDetail {
    const profile = JSON.parse(row.profile) as Profile;
    const entry = links.get(row.id);
    return {
      id: row.id,
      name: profile.name,
      role: profile.role,
      avatar: avatarSchema.parse(profile.avatar),
      hostId: profile.hostId ?? null,
      linkedProjectIds: entry?.linked ?? [],
      ownedProjectIds: entry?.owned ?? [],
      hidden: !!row.hidden,
      revision: row.revision,
      soul: row.soul,
      memory: row.memory,
      settings: row.settings,
    };
  }
  const brief = ({
    soul,
    memory,
    settings,
    ...rest
  }: SpecialistDetail): Specialist => rest;
  function get(id: string) {
    const row = q.one.get(id) as Row | undefined;
    return row ? view(row) : null;
  }
  function require(id: string) {
    const found = get(id);
    if (!found) throw new Error("This specialist no longer exists.");
    return found;
  }
  // Revisions only move forward, including when two writes share a millisecond.
  const next = (previous = 0) => Math.max(Date.now(), previous + 1);
  function writeLinks(id: string, linked: string[], owned: string[]) {
    q.unlink.run(id);
    const all = [...new Set([...linked, ...owned])];
    all.forEach((projectId, position) => {
      const owner = owned.includes(projectId);
      if (owner) {
        const current = q.owner.get(projectId) as
          { specialist_id: string } | undefined;
        if (current && current.specialist_id !== id)
          throw new Conflict(
            "Another specialist already owns that project. Release it there first.",
          );
      }
      q.link.run(id, projectId, owner ? 1 : 0, position);
    });
  }
  function write(
    id: string,
    expectedRevision: number | undefined,
    change: (current: SpecialistDetail) => Partial<SpecialistDetail>,
  ) {
    return atomic(() => {
      const current = require(id);
      if (
        expectedRevision !== undefined &&
        expectedRevision !== current.revision
      )
        throw new Conflict(
          "This specialist changed since it was read. Read it again and reapply the change.",
        );
      const merged = { ...current, ...change(current) };
      q.update.run(
        merged.hidden ? 1 : 0,
        JSON.stringify({
          name: merged.name,
          role: merged.role,
          avatar: merged.avatar,
          hostId: merged.hostId,
        } satisfies Profile),
        merged.soul,
        merged.memory,
        merged.settings,
        next(current.revision),
        id,
      );
      if (
        merged.linkedProjectIds !== current.linkedProjectIds ||
        merged.ownedProjectIds !== current.ownedProjectIds
      )
        writeLinks(id, merged.linkedProjectIds, merged.ownedProjectIds);
      return require(id);
    });
  }
  const self = {
    atomic,
    get,
    require,
    write,
    list: () => {
      const links = linkMap();
      return (q.all.all() as Row[]).map((r) => brief(view(r, links)));
    },
    save(input: SaveInput): SpecialistDetail {
      const { id, expectedRevision, ...fields } = input;
      if (id) return write(id, expectedRevision, () => fields);
      return atomic(() => {
        const created = newId();
        q.insert.run(
          created,
          (q.last.get() as { n: number }).n + 1,
          fields.hidden ? 1 : 0,
          JSON.stringify({
            name: fields.name,
            role: fields.role,
            avatar: fields.avatar,
            hostId: fields.hostId,
          } satisfies Profile),
          fields.soul,
          fields.memory,
          fields.settings,
          next(),
        );
        writeLinks(created, fields.linkedProjectIds, fields.ownedProjectIds);
        return require(created);
      });
    },
    remove(id: string, expectedRevision: number) {
      return atomic(() => {
        if (require(id).revision !== expectedRevision)
          throw new Conflict("This specialist changed since it was read.");
        q.unbindAll.run(id);
        q.unlink.run(id);
        q.remove.run(id);
        return true;
      });
    },
    reorder(ids: string[]) {
      return atomic(() => {
        const known = (q.all.all() as Row[]).map((r) => r.id);
        const order = [
          ...ids.filter((id) => known.includes(id)),
          ...known.filter((id) => !ids.includes(id)),
        ];
        order.forEach((id, position) => q.place.run(position, id));
        return true;
      });
    },
    projectOwner: (projectId: string) =>
      (q.owner.get(projectId) as { specialist_id: string } | undefined)
        ?.specialist_id ?? null,
    // undefined: never decided. null: explicitly no specialist.
    binding(threadId: string): string | null | undefined {
      const row = q.bound.get(threadId) as
        { specialist_id: string | null } | undefined;
      return row ? row.specialist_id : undefined;
    },
    bind: (threadId: string, id: string | null) => {
      q.bind.run(threadId, id);
    },
    bindings: () =>
      q.bindings.all() as { thread_id: string; specialist_id: string | null }[],
    threadsOf: (id: string) =>
      (q.threadsOf.all(id) as { thread_id: string }[]).map((r) => r.thread_id),
    // Add the starter specialist once, and only to an install that has none.
    // Deleting it later does not bring it back.
    seedOnce(first: SaveInput) {
      const done = db
        .prepare("SELECT 1 AS n FROM specialist_meta WHERE key='seeded'")
        .get();
      if (done) return false;
      const empty = !(q.all.all() as Row[]).length;
      if (empty) self.save(first);
      db.prepare(
        "INSERT OR REPLACE INTO specialist_meta(key,value) VALUES('seeded','1')",
      ).run();
      return empty;
    },
  };
  return self;
}
export type Store = ReturnType<typeof openStore>;
