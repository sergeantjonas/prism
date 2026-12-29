import {
  bigint,
  customType,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { Fact } from '../pulse.ts';

// Every table has to be exported from this file: `pnpm verify` reads them here.

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
});

/** What the last look at each public repo found, and which copy there is of its folder. */
export const repos = pgTable('repos', {
  /** The number that GitHub gives it, which stays when it gets another name. */
  id: bigint({ mode: 'number' }).primaryKey(),
  name: text().notNull(),
  /** A hash of what the list said when it was looked at. Null when it needs another look. */
  seen: text(),
  /** The commit that was looked at last. */
  commit: text(),
  /** When GitHub first said that the repo or its folder is not there. The next time the copy goes. */
  missingSince: timestamp('missing_since', { withTimezone: true }),
  /** One of `FAULTS` in `faults.ts`, and never a word from the repo. */
  fault: text(),
  /** The folder in git that the copy is of. Null without a copy. */
  tree: text(),
  /** The `id` in the entry of the copy. */
  entryId: text('entry_id').unique(),
});

/** The last good copy of each folder. */
export const files = pgTable(
  'files',
  {
    repoId: bigint('repo_id', { mode: 'number' })
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** Up to 400 kB. */
    bytes: bytea().notNull(),
  },
  ({ repoId, name }) => [primaryKey({ columns: [repoId, name] })],
);

/** What pulse did not take yet. Only the newest of each type counts. */
export const waitingFacts = pgTable('waiting_facts', {
  type: text().primaryKey(),
  id: text().notNull(),
  fact: jsonb().$type<Fact>().notNull(),
});
