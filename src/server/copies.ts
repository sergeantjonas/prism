import type { Database } from '@vyoh/server/database';
import { and, asc, eq, isNotNull, ne } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { type Fault, portfolioOf } from './faults.ts';
import type { Files, Portfolio } from './folder.ts';

export type Db = Database<typeof schema>;
type Row = typeof schema.repos.$inferSelect;
const { files, repos } = schema;

/** Each can have 4 MB, and the pictures of all of them are in memory. */
const MOST_APPS = 20;

/** The last good copy of every app, and the repos whose copy no longer passes the checks. */
export async function readCopies(
  db: Db,
  isHidden: (name: string) => boolean = () => false,
): Promise<{ portfolios: Portfolio[]; unfit: { id: number; name: string }[] }> {
  const portfolios: Portfolio[] = [];
  const unfit: { id: number; name: string }[] = [];
  const rows = await db
    .select({ id: repos.id, name: repos.name })
    .from(repos)
    .where(isNotNull(repos.entryId))
    .orderBy(asc(repos.id));
  // One by one, because Postgres gives a file as text of twice its size.
  for (const row of rows) {
    if (isHidden(row.name)) continue;
    const own = await db
      .select({ name: files.name, bytes: files.bytes })
      .from(files)
      .where(eq(files.repoId, row.id));
    // A new version of Prism can have stricter checks than the one that copied it.
    const found = portfolioOf(new Map(own.map(({ name, bytes }) => [name, bytes])));
    if (typeof found === 'string') unfit.push(row);
    else portfolios.push(found);
  }
  return { portfolios, unfit };
}

/** Writes what a look found, and leaves the copy as it is. */
export async function note(
  db: Db,
  { id, ...found }: Pick<Row, 'id' | 'name'> & Partial<Omit<Row, 'tree' | 'entryId'>>,
): Promise<void> {
  await db
    .insert(repos)
    .values({ id, ...found })
    .onConflictDoUpdate({ target: repos.id, set: found });
}

/** Replaces the whole copy, or says why there cannot be one. */
export function keep(
  db: Db,
  looked: Pick<Row, 'id' | 'name' | 'seen' | 'commit'> & { tree: string },
  { entry, files: own }: { entry: Portfolio['entry']; files: Files },
): Promise<Fault | null> {
  return db.transaction(async (tx) => {
    const others = await tx
      .select({ entryId: repos.entryId })
      .from(repos)
      .where(and(ne(repos.id, looked.id), isNotNull(repos.entryId)));
    if (others.some(({ entryId }) => entryId === entry.id)) return 'taken';
    if (others.length >= MOST_APPS) return 'full';

    const { id, ...found } = { ...looked, entryId: entry.id, fault: null, missingSince: null };
    await tx
      .insert(repos)
      .values({ id, ...found })
      .onConflictDoUpdate({ target: repos.id, set: found });
    await tx.delete(files).where(eq(files.repoId, id));
    for (const [name, bytes] of own) await tx.insert(files).values({ repoId: id, name, bytes });
    return null;
  });
}

/** Forgets a repo, with its copy. */
export async function forget(db: Db, id: number): Promise<void> {
  await db.delete(repos).where(eq(repos.id, id));
}
