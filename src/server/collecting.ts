import { setTimeout as sleep } from 'node:timers/promises';
import type { Server } from '@vyoh/server';
import { repeat } from '@vyoh/server/jobs';
import { isNotNull } from 'drizzle-orm';
import { collect, type Found } from './collect.ts';
import { type Db, readCopies } from './copies.ts';
import { repos } from './db/schema.ts';
import type { Portfolio } from './folder.ts';
import { GITHUB, type GitHub } from './github.ts';
import { HIDDEN, isIn } from './hidden.ts';
import type { Pages } from './pages.ts';
import { sayHowItWent, type Tell, tellWaiting, toPulse } from './pulse.ts';
import { readMadeUp } from './rooms.ts';

const HOUR_MS = 60 * 60_000;
/** GitHub keeps an answer for a minute, so before that the second one could be the first. */
const AGAIN_MS = 70_000;
const TELL_MS = 60_000;
/** So a slow GitHub cannot make the next fact late. */
const ROUND_MS = 10 * 60_000;
const MOST_TRIES = 5;
/** Once can happen. After the second hour pulse hears it, just before it calls the fact late. */
const NO_ANSWER = {
  repo: 'GitHub or Prism',
  fault: 'no clear answer for the second hour in a row',
};

/** For the tests, which have stand-ins and no time. */
export type CollectingOptions = {
  github?: GitHub;
  tell?: Tell;
  hidden?: readonly string[];
  pauseMs?: number;
  againMs?: number;
  cacheMs?: number;
  tellMs?: number;
};

/**
 * Whether the site shows the real apps, and looks for them. On a laptop only when someone asks
 * for it with EXAMPLE_SECRETS=false. Everywhere else, also in `verify`, it has the made-up ones.
 */
export const isReal = ({ deployment }: Server): boolean =>
  deployment.deployNumber === null
    ? process.env.EXAMPLE_SECRETS === 'false'
    : !deployment.hasExampleSecrets;

/** Reads the apps for the pages, and asks GitHub every hour whether they changed. */
export function apps(app: Server, db: Db, options: CollectingOptions) {
  // What is read again in the next round, although nothing changed in its repo.
  const retry = new Set<number>();
  const { github = GITHUB, hidden = HIDDEN } = options;

  const read = async (): Promise<readonly Portfolio[]> => {
    if (!isReal(app)) return readMadeUp();
    const { portfolios, unfit } = await readCopies(db, (name) => isIn(hidden, name));
    for (const { id, name } of unfit) {
      retry.add(id);
      app.log.warn({ repo: name }, 'a copy no longer passes the checks, and is not shown');
    }
    return portfolios;
  };

  const collecting =
    (site: Pages) =>
    async (scope: Server): Promise<void> => {
      if (!isReal(scope)) return;
      const tell = options.tell ?? tellFrom(scope);
      const { againMs = AGAIN_MS, cacheMs } = options;
      let isFirst = true;
      // Until the pages are made again, also when that has to wait for the next round.
      let isOld = false;
      let wasUnclear = false;

      const round = async (stop: AbortSignal): Promise<Found> => {
        const signal = AbortSignal.any([stop, AbortSignal.timeout(ROUND_MS)]);
        const onChange = () => {
          isOld = true;
        };
        let found: Found;
        try {
          found = await collect({
            ...{ db, github, hidden, retry, onChange, stop: signal },
            ...(cacheMs !== undefined && { cacheMs }),
          });
        } finally {
          if (isOld) {
            await site.reload();
            isOld = false;
          }
        }
        if (!stop.aborted) await sayWhatIsKnown(found);
        return found;
      };

      /** Without an answer it is not known whether all is well, so pulse never hears that it is. */
      const sayWhatIsKnown = async ({ faults, unanswered }: Found) => {
        for (const { repo, fault } of faults ?? [])
          scope.log.warn({ repo, fault }, 'a wrong folder');
        if (faults && (faults.length > 0 || unanswered.length === 0))
          await sayHowItWent(db, faults);
      };

      const collectOnce = async (stop: AbortSignal): Promise<Found> => {
        if (isFirst) {
          // It also says which copies no longer pass.
          await site.current();
          // A new version of Prism can take what an older one refused.
          const wrong = await db.select({ id: repos.id }).from(repos).where(isNotNull(repos.fault));
          for (const { id } of wrong) retry.add(id);
          isFirst = false;
        }
        const found = await round(stop);
        if (!found.lookAgain) return found;
        await sleep(againMs, undefined, { signal: stop });
        return round(stop);
      };

      scope.register(
        repeat({
          name: 'collecting',
          pause: options.pauseMs ?? HOUR_MS,
          needsSecrets: true,
          do: async (stop) => {
            for (let tries = 1; ; tries += 1) {
              let found: Found;
              try {
                found = await collectOnce(stop);
              } catch (error) {
                // The database was away, and that seldom takes an hour.
                if (stop.aborted || tries === MOST_TRIES) throw error;
                await sleep(againMs, undefined, { signal: stop });
                continue;
              }
              const isUnclear = found.unanswered.length > 0;
              if (isUnclear && wasUnclear && !stop.aborted)
                await sayHowItWent(db, [...(found.faults ?? []), NO_ANSWER]);
              wasUnclear = isUnclear;
              if (!isUnclear) return;
              throw new Error(`no clear answer about ${found.unanswered.join('; ')}`);
            }
          },
        }),
      );
      scope.register(
        repeat({
          name: 'telling pulse',
          pause: options.tellMs ?? TELL_MS,
          needsSecrets: true,
          do: (stop) => tellWaiting(db, tell, stop),
        }),
      );
    };

  return { read, collecting };
}

/** Pulse hears only of what is live. A laptop writes in its log what it would say. */
export function tellFrom({ deployment, log }: Pick<Server, 'deployment' | 'log'>): Tell {
  if (deployment.deployNumber === null) {
    return async (fact) => {
      log.info({ fact }, 'pulse would hear this');
      return true;
    };
  }
  const key = process.env.PULSE_KEY;
  if (!key) throw new Error('There is no PULSE_KEY.');
  return toPulse('https://pulse.vyoh.gg', key);
}
