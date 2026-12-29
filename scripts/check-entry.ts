import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  checkFiles,
  type Files,
  type Problem,
  readFolder,
  say,
  show,
} from '../src/server/folder.ts';

// `pnpm check-entry <folder of an app>`: says whether Prism would take over its portfolio/.
// It runs before a merge, because afterwards everything in that folder is public.

/** Words that may not be there. This repo becomes public, so it only knows where they are. */
const LIST = '.claude/personal/prism-words.txt';

const [app, ...more] = process.argv.slice(2);
if (app === undefined || more.length > 0) {
  stop('Name the folder of one app, such as: pnpm check-entry ../artifacts');
}
const folder = join(resolve(app), 'portfolio');
if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory())
  stop(`There is no folder ${folder}.`);

const words = readWords();
const { files, problems } = readFolder(folder);
problems.push(...checkFiles(files).problems, ...findWords(files, words));

if (problems.length > 0) {
  const count = problems.length === 1 ? '1 thing is' : `${problems.length} things are`;
  stop(
    `${count} wrong in ${folder}:\n${problems.map((problem) => `- ${say(problem)}`).join('\n')}`,
  );
}
console.log(`${folder} is good: ${files.size} files, and none of the ${words.length} words.`);
console.log('Nobody looked at the pictures. Jonas does that, and says yes before the merge.');

function readWords(): string[] {
  const path = join(homedir(), LIST);
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n') : [];
  const words = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  // Without the list this would pass in silence on another machine.
  if (words.length === 0) stop(`~/${LIST} has no words that may not be in an entry.`);
  // Such a line would never be found, and pass in silence too.
  const odd = words.find((word) => word.includes('#') || !/[\p{L}\p{N}]/u.test(word));
  if (odd) stop(`~/${LIST} has "${odd}". It should be a word, and a comment has its own line.`);
  return words;
}

function findWords(files: Files, words: string[]): Problem[] {
  return [...files].flatMap(([name, bytes]) => {
    const isText = /\.(json|md|txt)$/.test(name);
    const text = isText ? plain(name, new TextDecoder().decode(bytes)) : '';
    return words.flatMap((word): Problem[] => {
      // Also inside a longer word, and with other signs between its parts: a hit too many
      // is better than one too few.
      const parts = word.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
      const found = new RegExp(parts.join('[^\\p{L}\\p{N}]*'), 'iu');
      const wrong = `has "${word}", a word from ~/${LIST}`;
      const at = found.exec(text)?.index;
      const line = at === undefined ? 0 : text.slice(0, at).split('\n').length;
      return [
        ...(found.test(name) ? [{ file: show(name), wrong, should: 'a name without it' }] : []),
        ...(line > 0
          ? [{ file: name, at: `line ${line}`, wrong, should: 'a text without it' }]
          : []),
      ];
    });
  });
}

/** The text as people read it. In JSON a letter can also be written as a number. */
function plain(name: string, text: string): string {
  if (!name.endsWith('.json')) return text.normalize('NFKC');
  return text
    .replace(/\\u([0-9a-f]{4})/gi, (_all, code) => String.fromCharCode(Number.parseInt(code, 16)))
    .normalize('NFKC');
}

function stop(reason: string): never {
  console.error(reason);
  process.exit(1);
}
