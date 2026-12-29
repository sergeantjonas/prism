import { createHash } from 'node:crypto';
import { asc, isNotNull } from 'drizzle-orm';
import { type Db, forget, keep, note } from './copies.ts';
import { repos } from './db/schema.ts';
import { type Fault, faultInList, portfolioOf, sayFault } from './faults.ts';
import {
  type GitHub,
  Limit,
  type ListedRepo,
  NoAnswer,
  openGitHub,
  type TreeItem,
} from './github.ts';
import { isIn } from './hidden.ts';

type Row = typeof repos.$inferSelect;

export type Collecting = {
  db: Db;
  github: GitHub;
  /** Names of repos that may not be shown. */
  hidden: readonly string[];
  /** Repos to read again although nothing changed there. Each is taken out once it is read. */
  retry: Set<number>;
  /** How long GitHub can repeat an answer. Within that time a second one says nothing new. */
  cacheMs?: number;
  /** Called for each copy that is new or gone. The pages have to be made again then. */
  onChange: () => void;
  stop: AbortSignal;
};

export type Found = {
  /** Something is gone, and GitHub has to say so a second time. */
  lookAgain: boolean;
  /** What had no clear answer, in words of our own. Nothing changed there. */
  unanswered: string[];
  /** Every folder that is wrong, also one from an earlier look. Null without a list of repos. */
  faults: { repo: string; fault: string }[] | null;
};

/** For a while GitHub can still answer from before a push, so what is that new gets another look. */
const SETTLED_MS = 10 * 60_000;

/** Looks once at every repo that changed. What it cannot read clearly stays as it was. */
export async function collect(options: Collecting): Promise<Found> {
  const { db, github, hidden, retry, cacheMs = 60_000, onChange, stop } = options;
  const found: Found = { lookAgain: false, unanswered: [], faults: null };
  const ask = openGitHub(github, stop);
  const isHidden = ({ name }: { name: string }) => isIn(hidden, name);

  const rows = new Map((await db.select().from(repos)).map((row) => [row.id, row]));
  // Before anything is asked, so it also works while GitHub is silent.
  for (const row of [...rows.values()].filter(isHidden)) {
    await forget(db, row.id);
    rows.delete(row.id);
    if (row.tree !== null) onChange();
  }

  /** One repo that fails must not keep the others from being read. False ends the round. */
  const attempt = async (name: string, look: () => Promise<void>): Promise<boolean> => {
    try {
      await look();
      return true;
    } catch (error) {
      // Not the text of another error: that of a query has the values it wanted to write.
      const why = error instanceof NoAnswer ? error.message : `it failed with ${codeOf(error)}`;
      found.unanswered.push(`${name}: ${why}`);
      return !(error instanceof Limit) && !stop.aborted;
    }
  };

  let listed: ListedRepo[] | undefined;
  await attempt('the list of repos', async () => {
    listed = (await ask.list()).filter((repo) => !isHidden(repo));
  });
  if (!listed) return found;

  await lookAtAll(listed);
  const wrong = await db
    .select({ repo: repos.name, fault: repos.fault })
    .from(repos)
    .where(isNotNull(repos.fault))
    .orderBy(asc(repos.name));
  found.faults = wrong.map(({ repo, fault }) => ({ repo, fault: sayFault(fault ?? '') }));
  return found;

  async function lookAtAll(listed: ListedRepo[]): Promise<void> {
    const ids = new Set(listed.map(({ id }) => id));
    for (const row of rows.values()) {
      if (!ids.has(row.id) && !(await attempt(row.name, () => lookForGone(row)))) return;
    }
    // The oldest first, so it never depends on the order of the list who gets an id.
    for (const repo of listed.sort((a, b) => a.id - b.id)) {
      if (!(await attempt(repo.name, () => lookAt(repo)))) return;
    }
  }

  async function lookForGone(row: Row): Promise<void> {
    if (row.tree !== null) {
      if (!(await ask.isGone(row))) {
        await isThere(row);
        throw new NoAnswer('it is there, and not in the list');
      }
      if (!isSecondTime(row)) return missOnce(row);
    }
    await forget(db, row.id);
    if (row.tree !== null) onChange();
  }

  async function missOnce(row: Row): Promise<void> {
    if (row.missingSince === null)
      await note(db, { id: row.id, name: row.name, missingSince: new Date() });
    found.lookAgain = true;
  }
  /** It counts from the start again, also when the rest of the look fails. */
  async function isThere({ id, name, missingSince }: Row): Promise<void> {
    if (missingSince !== null) await note(db, { id, name, missingSince: null });
  }
  function isSecondTime({ missingSince }: Row): boolean {
    return missingSince !== null && Date.now() - missingSince.getTime() >= cacheMs;
  }

  async function lookAt(repo: ListedRepo): Promise<void> {
    const { id, name } = repo;
    const row = rows.get(id);
    const seen = hashOf(repo);
    const mustRead = !row || row.missingSince !== null || row.commit === null || retry.has(id);
    if (!mustRead && row.seen === seen && row.name === name) return;

    const isNew = Date.now() - Date.parse(repo.pushed_at ?? '') < SETTLED_MS;
    const looked = { id, name, seen: isNew ? null : seen };
    const commit = await ask.newestCommit(name);
    if (!mustRead && commit === row.commit) return note(db, looked);

    const root = commit === null ? null : await ask.tree(name, commit);
    const folder = root?.tree.find(({ path }) => path === 'portfolio');
    if (commit !== null && folder) {
      if (row) await isThere(row);
      const isSame = folder.sha === row?.tree && !retry.has(id);
      const fault = isSame ? null : await copy({ ...looked, commit }, folder);
      // These two depend on other repos, so they can end without a push to this one.
      const at = fault === 'taken' || fault === 'full' ? { commit: null, seen: null } : { commit };
      if (isSame || fault) await note(db, { ...looked, ...at, missingSince: null, fault });
    } else if (root?.truncated) {
      throw new NoAnswer('GitHub did not list all of it');
    } else if (row && row.tree !== null && !isSecondTime(row)) {
      await missOnce(row);
    } else {
      if (row?.tree) {
        await forget(db, id);
        onChange();
      }
      await note(db, { ...looked, commit, missingSince: null, fault: null });
    }
    retry.delete(id);
  }

  /** Takes over the whole folder of one commit, or says why not. */
  async function copy(
    looked: { id: number; name: string; seen: string | null; commit: string },
    { mode, sha: tree }: TreeItem,
  ): Promise<Fault | null> {
    if (mode !== '040000') return 'folder';
    const { tree: items, truncated } = await ask.tree(looked.name, tree);
    const inList = truncated ? 'count' : faultInList(items);
    if (inList) return inList;
    const files = new Map<string, Uint8Array>();
    for (const item of items) {
      files.set(item.path, await ask.file(looked.name, looked.commit, item));
    }
    const portfolio = portfolioOf(files);
    if (typeof portfolio === 'string') return portfolio;
    const refused = await keep(db, { ...looked, tree }, portfolio);
    if (!refused) onChange();
    return refused;
  }
}

/** Another one after every push, and after a change of the default branch. */
const hashOf = ({ pushed_at, default_branch }: ListedRepo): string =>
  createHash('sha256')
    .update(JSON.stringify([pushed_at, default_branch]))
    .digest('hex');

/** The code of Postgres or Node, such as 23505. It says enough, without a word from a repo. */
export function codeOf(error: unknown): string {
  for (let at = error; at instanceof Error; at = at.cause) {
    if ('code' in at && typeof at.code === 'string' && /^\w+$/.test(at.code)) return at.code;
  }
  return error instanceof Error ? error.name : 'something unknown';
}
