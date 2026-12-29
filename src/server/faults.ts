import {
  checkFiles,
  type Files,
  MOST_BYTES,
  MOST_FILES,
  mostBytes,
  type Portfolio,
} from './folder.ts';
import type { TreeItem } from './github.ts';
import { makeSite } from './site.ts';

/**
 * What can be wrong with a folder, for the log and for pulse, which tells it on Discord. All
 * of it is written here: a word from the repo never gets there. `pnpm check-entry` says more.
 */
export const FAULTS = {
  folder: 'portfolio is not a folder',
  kinds: 'something in the folder is not a plain file',
  names: 'a file has a name that Prism does not know',
  sizes: 'a file is too large',
  count: 'the folder has too many files or is too large',
  entry: 'entry.json is wrong or missing',
  story: 'story.md is wrong or missing',
  font: 'the font of the name or its licence is wrong or missing',
  picture: 'a picture is wrong, missing or not used',
  page: 'no page can be made of it',
  taken: 'another repo has the same id',
  full: 'there are too many apps',
} as const;
export type Fault = keyof typeof FAULTS;

/** Also for a fault that another version of Prism wrote. */
export const sayFault = (fault: string): string =>
  Object.hasOwn(FAULTS, fault) ? FAULTS[fault as Fault] : 'something is wrong with it';

/** What is wrong with a folder as git lists it, so before anything of it is downloaded. */
export function faultInList(items: readonly TreeItem[]): Fault | null {
  if (items.length > MOST_FILES) return 'count';
  let total = 0;
  for (const { path, mode, size } of items) {
    // A link, a folder and a submodule each have a mode of their own.
    if ((mode !== '100644' && mode !== '100755') || size === undefined) return 'kinds';
    const most = mostBytes(path);
    if (most === null) return 'names';
    if (size > most) return 'sizes';
    total += size;
  }
  return total > MOST_BYTES ? 'count' : null;
}

/** A folder as the pages can use it, or what is wrong with it. */
export function portfolioOf(files: Files): Portfolio | Fault {
  try {
    const { problems, portfolio } = checkFiles(files);
    if (!portfolio) return kindOf(problems[0]?.file ?? '');
    // The pages have checks of their own.
    makeSite([portfolio]);
    return portfolio;
  } catch {
    // One app must never stop the page of all others.
    return 'page';
  }
}

function kindOf(file: string): Fault {
  if (file === 'entry.json') return 'entry';
  if (file === 'story.md') return 'story';
  if (file === 'title.woff2' || file === 'title-licence.txt') return 'font';
  if (file === 'portfolio/') return 'count';
  return mostBytes(file) === null ? 'names' : 'picture';
}
