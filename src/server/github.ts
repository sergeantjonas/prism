import { createHash } from 'node:crypto';
import * as z from 'zod/mini';

/** Where GitHub answers. A test has a stand-in, and nothing from a repo ever changes this. */
export type GitHub = { api: string; raw: string };
export const GITHUB: GitHub = {
  api: 'https://api.github.com',
  raw: 'https://raw.githubusercontent.com',
};

const OWNER = 'sergeantjonas';
const ANSWER_MS = 10_000;
const PER_PAGE = 100;
const MOST_PAGES = 3;
const MOST_LIST = 2_000_000;
const JSON_ANSWER = 'application/vnd.github+json';

/** GitHub said nothing that we can use, so nothing may change. Its text is always ours. */
export class NoAnswer extends Error {}
/** We asked too much. Whatever we ask next gets the same answer. */
export class Limit extends NoAnswer {}

const sha = z.string().check(z.regex(/^[0-9a-f]{40}$/));
const reposSchema = z.array(
  z.object({
    id: z.int().check(z.positive()),
    // It becomes a part of an address.
    name: z.string().check(z.regex(/^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/)),
    fork: z.boolean(),
    private: z.boolean(),
    pushed_at: z.nullable(z.string()),
    default_branch: z.string(),
  }),
);
const treeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(z.object({ path: z.string(), mode: z.string(), sha, size: z.optional(z.int()) })),
});

export type ListedRepo = z.infer<typeof reposSchema>[number];
export type Tree = z.infer<typeof treeSchema>;
export type TreeItem = Tree['tree'][number];

/** The questions of one round. Every address is made of these parts and checked names only. */
export function openGitHub({ api, raw }: GitHub, stop: AbortSignal) {
  const addressOf = (name: string) => `${api}/repos/${OWNER}/${name}`;
  const ask = (address: string, most: number, accept?: string) =>
    askFor(address, most, stop, accept);
  const askJson = async <T>(schema: z.ZodMiniType<T>, address: string): Promise<T> => {
    const { status, bytes } = await ask(address, MOST_LIST, JSON_ANSWER);
    if (status !== 200) throw new NoAnswer(`GitHub answered ${status}`);
    return read(schema, bytes);
  };

  return {
    /** All public repos that are no fork. */
    async list(): Promise<ListedRepo[]> {
      const all: ListedRepo[] = [];
      for (let page = 1; page <= MOST_PAGES; page += 1) {
        const query = `type=owner&sort=full_name&per_page=${PER_PAGE}&page=${page}`;
        const found = await askJson(reposSchema, `${api}/users/${OWNER}/repos?${query}`);
        all.push(...found);
        if (found.length < PER_PAGE) return all.filter((repo) => !repo.fork && !repo.private);
      }
      throw new NoAnswer('there are more repos than Prism reads');
    },

    /** Asks for the repo itself, because a list can also leave one out by mistake. */
    async isGone({ id, name }: { id: number; name: string }): Promise<boolean> {
      const { status, bytes } = await ask(addressOf(name), MOST_LIST, JSON_ANSWER);
      // 301 is one that moved to another account. With only a new name it is still in the list.
      if (status === 404 || status === 301) return true;
      if (status !== 200) throw new NoAnswer(`GitHub answered ${status}`);
      return read(z.object({ id: z.int() }), bytes).id !== id;
    },

    /** The newest commit of the default branch, or null in a repo that is still empty. */
    async newestCommit(name: string): Promise<string | null> {
      const address = `${addressOf(name)}/commits/HEAD`;
      const { status, bytes } = await ask(address, 1_000, 'application/vnd.github.sha');
      if (status === 409) return null;
      if (status !== 200) throw new NoAnswer(`GitHub answered ${status}`);
      const found = sha.safeParse(bytes.toString('utf8'));
      if (!found.success) throw new NoAnswer('GitHub answered with something else than a commit');
      return found.data;
    },

    /** What is in a folder, and not deeper. `at` is a commit or the folder itself. */
    tree: (name: string, at: string): Promise<Tree> =>
      askJson(treeSchema, `${addressOf(name)}/git/trees/${at}`),

    /** One file of `portfolio/`, exactly as git lists it. */
    async file(name: string, commit: string, { path, sha, size = 0 }: TreeItem): Promise<Buffer> {
      const address = `${raw}/${OWNER}/${name}/${commit}/portfolio/${path}`;
      const { status, bytes } = await ask(address, size);
      if (status !== 200) throw new NoAnswer(`GitHub answered ${status} to a file`);
      const hash = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      if (hash !== sha) throw new NoAnswer('GitHub sent another file than it listed');
      return bytes;
    },
  };
}

/** Asks one thing, and reads at most so many bytes of the answer. */
async function askFor(address: string, most: number, stop: AbortSignal, accept = '*/*') {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]);
  try {
    const { status, headers, body } = await fetch(address, {
      headers: { accept, 'user-agent': 'portfolio-collector' },
      // It could lead to another site.
      redirect: 'manual',
      signal,
    });
    if (status !== 200) {
      await body?.cancel();
      const saysWhen = headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after');
      if (status === 429 || (status === 403 && saysWhen))
        throw new Limit('GitHub wants fewer questions');
      return { status, bytes: Buffer.alloc(0) };
    }
    const parts: Uint8Array[] = [];
    let length = 0;
    // What is counted here is unpacked already, so a small answer cannot become a large one.
    for await (const part of body ?? []) {
      length += part.length;
      if (length > most) throw new NoAnswer('GitHub sent more than it may');
      parts.push(part);
    }
    return { status, bytes: Buffer.concat(parts) };
  } catch (error) {
    if (error instanceof NoAnswer) throw error;
    if (stop.aborted) throw new NoAnswer('there was no time left');
    // The error itself can name what was asked, and with that a word from a repo.
    throw new NoAnswer(signal.aborted ? 'GitHub took too long' : 'GitHub cannot be reached');
  }
}

function read<T>(schema: z.ZodMiniType<T>, bytes: Buffer): T {
  let json: unknown;
  try {
    json = JSON.parse(bytes.toString('utf8'));
  } catch {
    // Its own error has a piece of the text.
    throw new NoAnswer('GitHub answered with something else than JSON');
  }
  const found = schema.safeParse(json);
  if (!found.success) throw new NoAnswer('GitHub answered in a form that Prism does not know');
  return found.data;
}
