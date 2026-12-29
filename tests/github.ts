import { createHash } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type Files, readFolder } from '../src/server/folder.ts';

type Item = { path: string; mode: string; sha: string; size?: number };
type Repo = {
  id: number;
  name: string;
  /** What is in `portfolio/`, or null without that folder. */
  files: Files | null;
  pushedAt: string;
  /** Changes what git lists, for a list that no good repo has. */
  list?: (items: Item[]) => Item[];
};
type Answer = (response: ServerResponse) => void;

const hash = (kind: string, bytes: Uint8Array | string) =>
  createHash('sha1')
    .update(`${kind} ${Buffer.byteLength(bytes)}\0`)
    .update(bytes)
    .digest('hex');

/** The files of a made-up app, which a test can change. */
export const filesOf = (id: string): Map<string, Uint8Array> =>
  new Map(readFolder(join(import.meta.dirname, `../src/server/made-up/${id}/portfolio`)).files);

/** With another text in its entry. */
export function withEntry(files: Files, change: Record<string, unknown>): Files {
  const entry = JSON.parse(Buffer.from(files.get('entry.json') ?? '').toString());
  return new Map(files).set('entry.json', Buffer.from(JSON.stringify({ ...entry, ...change })));
}

/** A stand-in for GitHub: the answers that Prism asks for, in the form of the real ones. */
export async function startGitHub() {
  const repos = new Map<number, Repo>();
  /** What to answer in the place of the real one, by a part of the address. */
  const instead = new Map<string, Answer>();
  const asked: string[] = [];
  let pushes = 0;

  const server = createServer((request, response) => {
    const address = request.url ?? '';
    asked.push(address);
    const json = (value: unknown) => response.end(JSON.stringify(value));
    const nothing = () => response.writeHead(404).end('{"message":"Not Found"}');
    for (const [part, answer] of instead) if (address.includes(part)) return answer(response);

    if (address.startsWith('/users/sergeantjonas/repos?')) {
      return json(
        [...repos.values()].map(({ id, name, pushedAt }) => ({
          id,
          name,
          fork: false,
          private: false,
          pushed_at: pushedAt,
          default_branch: 'main',
        })),
      );
    }
    const [, kind, owner, name, ...rest] = address.split('/');
    const repo = [...repos.values()].find((one) => one.name === name);
    if (!repo || owner !== 'sergeantjonas') return nothing();
    if (kind === 'raw') {
      const [commit, folder, path = ''] = rest;
      const file = repo.files?.get(path);
      if (commit !== commitOf(repo) || folder !== 'portfolio' || !file) return nothing();
      return response.end(file);
    }
    const what = rest.join('/');
    if (what === '') return json({ id: repo.id });
    if (what === 'commits/HEAD') return response.end(commitOf(repo));
    if (what === `git/trees/${commitOf(repo)}`) {
      const readme = { path: 'README.md', mode: '100644', sha: hash('blob', ''), size: 0 };
      const folder = { path: 'portfolio', mode: '040000', sha: treeOf(repo) };
      return json({ truncated: false, tree: repo.files ? [readme, folder] : [readme] });
    }
    if (what === `git/trees/${treeOf(repo)}`)
      return json({ truncated: false, tree: itemsOf(repo) });
    return nothing();
  });
  await new Promise<void>((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    github: { api: address, raw: `${address}/raw` },
    asked,
    instead,
    /** Another commit with these files, pushed long enough ago to count at once. */
    push(id: number, name: string, files: Files | null, list?: Repo['list']): void {
      pushes += 1;
      const pushedAt = new Date(Date.UTC(2026, 0, 1, 0, 0, pushes)).toISOString();
      repos.set(id, { id, name, files, pushedAt, ...(list && { list }) });
    },
    remove: (id: number) => repos.delete(id),
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  };
}

const itemsOf = ({ files, list = (items) => items }: Repo): Item[] =>
  list(
    [...(files ?? [])].map(([path, bytes]) => ({
      path,
      mode: '100644',
      sha: hash('blob', bytes),
      size: bytes.length,
    })),
  );
const treeOf = (repo: Repo) => hash('tree', JSON.stringify(itemsOf(repo)));
const commitOf = (repo: Repo) => hash('commit', repo.pushedAt + treeOf(repo));

/** Waits until something is so, and says what was found last when it never is. */
export async function until<T>(look: () => Promise<T> | T, isGood: (found: T) => boolean) {
  for (let tries = 0; ; tries += 1) {
    const found = await look();
    if (isGood(found)) return found;
    if (tries === 250) throw new Error(`It never came. The last was: ${JSON.stringify(found)}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}
