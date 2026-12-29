import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrast, type Entry, entrySchema } from '../contract/entry.ts';
import { isWoff2, readJpeg, readWebp, type Size } from './media.ts';
import { type Block, readStory } from './story.ts';

/** What is wrong, in which file and where in it, and what it should be. */
export type Problem = { file: string; at?: string; wrong: string; should: string };

/** The files of a folder `portfolio/`, by their name in it. */
export type Files = ReadonlyMap<string, Uint8Array>;

export type Portfolio = { entry: Entry; story: Block[]; files: Files };

export const MOST_FILES = 30;
export const MOST_BYTES = 4_000_000;

const PICTURES: Record<string, Size> = {
  'laptop-1440.webp': { width: 1440, height: 900 },
  'laptop-960.webp': { width: 960, height: 600 },
  'phone-780.webp': { width: 780, height: 1688 },
  'phone-390.webp': { width: 390, height: 844 },
  // The picture of the phone once more, small, for the strip on the front.
  'strip-360.webp': { width: 360, height: 779 },
  'share.jpg': { width: 1200, height: 630 },
};
const FONT = ['title.woff2', 'title-licence.txt'];

/** The most bytes of a file, or null for a name that no file here can have. */
export function mostBytes(name: string): number | null {
  if (name === 'entry.json') return 8_000;
  if (name === 'story.md' || name === 'title-licence.txt') return 20_000;
  if (name === 'title.woff2') return 3_000;
  if (name === 'strip-360.webp') return 25_000;
  if (Object.hasOwn(PICTURES, name) || /^[a-z0-9]+(-[a-z0-9]+)*-(1440|780)\.webp$/.test(name))
    return 400_000;
  return null;
}

/**
 * Checks what an app says about itself. Everything in it is the text of a stranger, and
 * only what comes out as `portfolio` may reach a page.
 */
export function checkFiles(files: Files): { problems: Problem[]; portfolio?: Portfolio } {
  const problems = checkSizes(files);
  // What is too large is not read any further.
  if (problems.length > 0) return { problems };

  const { entry, problems: ofEntry } = checkEntry(files.get('entry.json'));
  problems.push(...ofEntry);
  if (entry === undefined) return { problems };

  const used = new Set(['entry.json']);
  let story: Block[] = [];
  if (entry.room) {
    const read = checkStory(files.get('story.md'));
    story = read.story;
    problems.push(...read.problems, ...checkPictures(files, story), ...checkFont(files));
    for (const name of ['story.md', ...Object.keys(PICTURES), ...FONT]) used.add(name);
    for (const { wide, narrow } of storyPictures(story)) used.add(wide).add(narrow);
  }
  for (const name of files.keys()) {
    if (used.has(name)) continue;
    problems.push({
      file: name,
      wrong: 'is not used',
      should: entry.room
        ? 'in the story, or not in this folder, because all of it becomes public'
        : 'left out, because an app without a room has only an entry.json',
    });
  }
  return problems.length > 0 ? { problems } : { problems, portfolio: { entry, story, files } };
}

function checkSizes(files: Files): Problem[] {
  const problems: Problem[] = [];
  let total = 0;
  for (const [name, { length }] of files) {
    total += length;
    const most = mostBytes(name);
    if (most === null) {
      problems.push({
        file: show(name),
        wrong: 'has a name that Prism does not know',
        should: 'a name from the list in docs/entry.md, with only a-z, 0-9 and dashes',
      });
    } else if (length > most) {
      problems.push({ file: name, wrong: `is ${kB(length)}`, should: `at most ${kB(most)}` });
    }
  }
  if (files.size > MOST_FILES) {
    problems.push({
      file: 'portfolio/',
      wrong: `has ${files.size} files`,
      should: `at most ${MOST_FILES}`,
    });
  }
  if (total > MOST_BYTES) {
    problems.push({
      file: 'portfolio/',
      wrong: `is ${kB(total)} in all`,
      should: `at most ${kB(MOST_BYTES)}`,
    });
  }
  return problems;
}

function checkEntry(bytes: Uint8Array | undefined): { entry?: Entry; problems: Problem[] } {
  const file = 'entry.json';
  const text = readText(file, bytes);
  if (typeof text !== 'string') return { problems: [text] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    const reason = show(error instanceof Error ? error.message : '');
    return { problems: [{ file, wrong: `cannot be read: ${reason}`, should: 'JSON' }] };
  }

  const read = entrySchema.safeParse(json);
  if (!read.success) {
    const problems = read.error.issues.flatMap((issue): Problem[] => {
      const at = issue.path.join('.');
      if (issue.code === 'unrecognized_keys') {
        return issue.keys.map((key) => ({
          file,
          at: show(at === '' ? key : `${at}.${key}`),
          wrong: 'is not a field of this form',
          should: 'left out',
        }));
      }
      const found = issue.path.reduce<unknown>(
        (value, key) => (value as Record<PropertyKey, unknown> | undefined)?.[key],
        json,
      );
      return [{ file, ...(at && { at }), wrong: describe(found), should: issue.message }];
    });
    return { problems };
  }

  const entry = read.data;
  if (entry.room) {
    const found = contrast(entry.room.ground, entry.room.text);
    if (found < 4.5) {
      // Rounded down, so 4.49 does not read as enough.
      const shown = Math.floor(found * 10) / 10;
      const problem = {
        file,
        at: 'room.text',
        wrong: `has a contrast of ${shown} to 1 with room.ground`,
        should: 'a colour with at least 4.5 to 1',
      };
      return { problems: [problem] };
    }
  }
  return { entry, problems: [] };
}

function checkStory(bytes: Uint8Array | undefined): { story: Block[]; problems: Problem[] } {
  const file = 'story.md';
  const text = readText(file, bytes);
  if (typeof text !== 'string') return { story: [], problems: [text] };
  const { blocks, problems } = readStory(text);
  return {
    story: blocks,
    problems: problems.map(({ line, ...problem }) => ({ file, at: `line ${line}`, ...problem })),
  };
}

function checkPictures(files: Files, story: Block[]): Problem[] {
  const problems: Problem[] = [];
  for (const [name, size] of Object.entries(PICTURES)) {
    const found = sizeOf(files, name);
    if ('wrong' in found) problems.push(found);
    else if (found.width !== size.width || found.height !== size.height) {
      problems.push({ file: name, wrong: `is ${pixels(found)}`, should: pixels(size) });
    }
  }
  for (const { wide, narrow } of storyPictures(story)) {
    // The story already says what is wrong with such a name.
    if (mostBytes(wide) === null) continue;
    if (Object.hasOwn(PICTURES, wide) || Object.hasOwn(PICTURES, narrow)) {
      problems.push({
        file: 'story.md',
        wrong: `has the picture ${wide}, which is a name for the room`,
        should: 'a picture with a name of its own',
      });
      continue;
    }
    const large = sizeOf(files, wide);
    const small = sizeOf(files, narrow);
    for (const found of [large, small]) if ('wrong' in found) problems.push(found);
    if ('wrong' in large || 'wrong' in small) continue;
    if (large.width !== 1440 || large.height > 2880 || large.height < 1) {
      problems.push({
        file: wide,
        wrong: `is ${pixels(large)}`,
        should: '1440 pixels wide and at most 2880 high',
      });
      continue;
    }
    const height = (large.height * 780) / 1440;
    if (small.width !== 780 || Math.abs(small.height - height) > 1) {
      problems.push({
        file: narrow,
        wrong: `is ${pixels(small)}`,
        should: `${pixels({ width: 780, height: Math.round(height) })}, as ${wide} but smaller`,
      });
    }
  }
  return problems;
}

function checkFont(files: Files): Problem[] {
  const [font = '', licence = ''] = FONT;
  const bytes = files.get(font);
  if (bytes === undefined && !files.has(licence)) return [];
  if (bytes === undefined) return [missing(font, `beside ${licence}, or neither of them`)];
  const problems: Problem[] = [];
  if (!isWoff2(bytes)) {
    problems.push({ file: font, wrong: 'is not a whole WOFF2 file', should: 'a font as WOFF2' });
  }
  const text = readText(licence, files.get(licence));
  if (typeof text !== 'string') problems.push(text);
  else if (text.trim() === '') {
    problems.push({ file: licence, wrong: 'is empty', should: 'the licence of the font' });
  }
  return problems;
}

/** The pictures that a story names, each in its two sizes. */
export function storyPictures(story: Block[]): { wide: string; narrow: string }[] {
  const names = story.flatMap((block) => (block.kind === 'picture' ? [block.file] : []));
  return [...new Set(names)].map((wide) => ({
    wide,
    narrow: wide.replace(/-1440\.webp$/, '-780.webp'),
  }));
}

function sizeOf(files: Files, name: string): Size | Problem {
  const bytes = files.get(name);
  if (bytes === undefined) return missing(name, 'in this folder');
  const read = name.endsWith('.jpg') ? readJpeg(bytes) : readWebp(bytes);
  return 'wrong' in read ? { file: name, ...read } : read;
}

function readText(file: string, bytes: Uint8Array | undefined): string | Problem {
  if (bytes === undefined) return missing(file, 'in this folder');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { file, wrong: 'cannot be read as text', should: 'text in UTF-8' };
  }
}

const missing = (file: string, should: string): Problem => ({ file, wrong: 'is missing', should });
const pixels = ({ width, height }: Size) => `${width} × ${height} pixels`;
const kB = (bytes: number) => `${Math.ceil(bytes / 100) / 10} kB`;

function describe(found: unknown): string {
  if (found === undefined) return 'is missing';
  if (typeof found !== 'string') return `is ${show(JSON.stringify(found))}`;
  return `is ${show(JSON.stringify(found))}, ${[...found].length} characters`;
}

/** A text of a stranger, short, and with signs that a terminal could obey written out. */
export function show(text: string): string {
  const signs = [...text];
  const short = signs.length > 60 ? `${signs.slice(0, 60).join('')}…` : text;
  return short.replace(
    /[\p{C}\p{Zl}\p{Zp}]/gu,
    (sign) => `\\u{${sign.codePointAt(0)?.toString(16)}}`,
  );
}

/** The files of a folder on this machine. Only files of the folder itself, never a link. */
export function readFolder(path: string): { files: Files; problems: Problem[] } {
  const files = new Map<string, Uint8Array>();
  const problems: Problem[] = [];
  for (const item of readdirSync(path, { withFileTypes: true })) {
    // Finder writes it when someone looks at the pictures, and git leaves it out.
    if (item.name === '.DS_Store') continue;
    if (item.isFile()) {
      files.set(item.name, readFileSync(join(path, item.name)));
    } else {
      problems.push({
        file: show(item.name),
        wrong: item.isDirectory() ? 'is a folder' : 'is a link to somewhere else',
        should: 'a file in this folder itself',
      });
    }
  }
  return { files, problems };
}

/** What a folder of ours says, for the pages. One that is wrong stops the server. */
export function loadPortfolio(path: string): Portfolio {
  const { files, problems: ofFolder } = readFolder(path);
  const { problems, portfolio } = checkFiles(files);
  const [first] = [...ofFolder, ...problems];
  if (first || !portfolio) throw new Error(`${path}: ${first ? say(first) : 'is wrong'}`);
  return portfolio;
}

/** A problem as one sentence for a person. */
export const say = ({ file, at, wrong, should }: Problem): string =>
  `${at ? `${file}, ${at}` : file} ${wrong}. It should be ${should}.`;
