import { eq } from 'drizzle-orm';
import type { Db } from './copies.ts';
import { waitingFacts } from './db/schema.ts';

/** What pulse calls this. Its list of senders and `contract.json` have to know both. */
const SOURCE = 'prism';
const TYPE = 'gg.vyoh.collecting';
/** One round without a clear answer is no news, so the one after it has to be in time. */
const NEXT_MS = 2.5 * 60 * 60_000;
const ANSWER_MS = 10_000;
/** What pulse takes at most. */
const MOST_TEXT = 500;

export type Fact = {
  specversion: '1.0';
  id: string;
  source: string;
  type: string;
  subject: string;
  time: string;
  data: { outcome: 'ok' | 'failed'; nextBefore: string; text?: string };
};
/** Tells one fact. False when pulse will never take it, and an error when it may later. */
export type Tell = (fact: Fact, stop: AbortSignal) => Promise<boolean>;

/** Keeps how a round went until pulse has it. It takes the place of the one before. */
export async function sayHowItWent(
  db: Db,
  faults: { repo: string; fault: string }[],
  now = new Date(),
): Promise<void> {
  const time = now.toISOString();
  const text = faults.map(({ repo, fault }) => `${repo}: ${fault}.`).join(' ');
  const fact: Fact = {
    specversion: '1.0',
    id: `${SOURCE}/${time}`,
    source: SOURCE,
    type: TYPE,
    subject: SOURCE,
    time,
    data: {
      outcome: faults.length > 0 ? 'failed' : 'ok',
      // When no round comes to an end any more, pulse says so by itself.
      nextBefore: new Date(now.getTime() + NEXT_MS).toISOString(),
      ...(text && { text: text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT - 1)}…` : text }),
    },
  };
  const values = { type: TYPE, id: fact.id, fact };
  await db
    .insert(waitingFacts)
    .values(values)
    .onConflictDoUpdate({ target: waitingFacts.type, set: values });
}

/** Tells pulse what it did not hear yet. */
export async function tellWaiting(db: Db, tell: Tell, stop: AbortSignal): Promise<void> {
  for (const { id, fact } of await db.select().from(waitingFacts)) {
    const isTaken = await tell(fact, stop);
    // By its id, because a newer one can have taken its place meanwhile.
    await db.delete(waitingFacts).where(eq(waitingFacts.id, id));
    if (!isTaken) throw new Error('pulse refused a fact, so its form is wrong');
  }
}

export const toPulse =
  (address: string, key: string): Tell =>
  async (fact, stop) => {
    let status: number;
    let answer: unknown;
    try {
      const response = await fetch(`${address}/api/facts`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/cloudevents+json' },
        body: JSON.stringify(fact),
        // Another address must not get the key.
        redirect: 'error',
        signal: AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]),
      });
      status = response.status;
      answer = await response.json().catch(() => null);
    } catch {
      // The error itself can have the key in it.
      throw new Error('pulse gave no answer');
    }
    const says = (name: string) =>
      (answer as Record<string, unknown> | null | undefined)?.[name] ?? null;
    if (status === 200 && typeof says('duplicate') === 'boolean') return true;
    // Something before pulse can say 400 too, and that knows nothing about the fact.
    if (status === 400 && typeof says('message') === 'string') return false;
    throw new Error(`pulse does not take a fact, and answered ${status}`);
  };
