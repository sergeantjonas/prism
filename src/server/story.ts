import { ADDRESS, HIDDEN, isAddress, isLine } from '../contract/entry.ts';

/**
 * A story as Prism reads it: a small part of Markdown, as data and never as HTML. What is
 * HTML in the file is text here, and `html` makes it safe like any other text.
 */
export type Block =
  | { kind: 'heading' | 'paragraph'; parts: Part[] }
  | { kind: 'list'; items: Part[][] }
  /** `file` is the wide one, `<name>-1440.webp`. The narrow one is `<name>-780.webp`. */
  | { kind: 'picture'; file: string; shows: string };
export type Part =
  | { kind: 'text' | 'bold' | 'italic' | 'code'; text: string }
  | { kind: 'link'; text: string; address: string };

export type StoryProblem = { line: number; wrong: string; should: string };

// Each part has a limit and cannot hold its own first sign, so no text takes long to read.
// Biome writes *italic* as _italic_, so both are read. Inside a word, _ is a sign like any other.
const PARTS =
  /`([^`]{1,300})`|\*\*([^*]{1,300})\*\*|\*([^*\s][^*]{0,300})\*|(?<![\p{L}\p{N}_])_([^_\s][^_]{0,300})_(?![\p{L}\p{N}_])|\[([^[\]]{1,300})\]\(([^()\s]{0,400})\)/gu;
const PICTURE = /^!\[([^[\]]*)\]\(([^()\s]*)\)$/;
// What GitHub shows in another way than Prism would.
const OTHER =
  /^\s*(#{1,6}(\s|$)|>|```|~~~|[*+]\s|\d{1,2}[.)]\s|\||(-+|=+)\s*$|([*_])(\s*\4){2,}\s*$)|^\s+-\s|^-$/;

const KNOWN = 'text with ## headings, lists with -, **bold**, _italic_, `code`, links and pictures';

export function readStory(text: string): { blocks: Block[]; problems: StoryProblem[] } {
  const blocks: Block[] = [];
  const problems: StoryProblem[] = [];
  // The lines of the paragraph, or of each item of the list, that is being read.
  let open: { list: boolean; line: number; texts: string[] } | null = null;

  const parts = (written: string, line: number): Part[] => {
    const { parts, wrong } = readParts(written);
    problems.push(...wrong.map((problem) => ({ line, ...problem })));
    return parts;
  };
  const close = () => {
    if (open?.list) {
      const { line, texts } = open;
      blocks.push({ kind: 'list', items: texts.map((item) => parts(item, line)) });
    } else if (open) {
      blocks.push({ kind: 'paragraph', parts: parts(open.texts.join(' '), open.line) });
    }
    open = null;
  };

  for (const [index, written] of text.split(/\r?\n/).entries()) {
    const line = index + 1;
    const content = written.trim();
    const picture = PICTURE.exec(content);
    const hidden = HIDDEN.exec(written)?.[0].codePointAt(0)?.toString(16);
    if (hidden) {
      const wrong = `has a tab or a sign that nobody can see, \\u{${hidden}}`;
      problems.push({ line, wrong, should: 'plain text' });
    }
    if (content === '') {
      close();
    } else if (/^## +\S/.test(written)) {
      close();
      blocks.push({ kind: 'heading', parts: parts(content.replace(/^## +/, ''), line) });
    } else if (picture) {
      close();
      const [, shows = '', file = ''] = picture;
      if (!isLine(shows, 200)) {
        problems.push({
          line,
          wrong: 'has a picture without a good text between [ and ]',
          should: 'what the picture shows, in at most 200 characters',
        });
      }
      if (!/^[a-z0-9]+(-[a-z0-9]+)*-1440\.webp$/.test(file)) {
        problems.push({
          line,
          wrong: 'has a picture that is not in this folder',
          should: 'the name of a file here, with a-z, 0-9 and dashes, that ends in -1440.webp',
        });
      }
      blocks.push({ kind: 'picture', file, shows });
    } else if (/^- +\S/.test(written)) {
      const item = content.replace(/^- +/, '');
      if (open?.list) {
        open.texts.push(item);
      } else {
        close();
        open = { list: true, line, texts: [item] };
      }
    } else if (OTHER.test(written)) {
      problems.push({ line, wrong: 'has Markdown that Prism does not read', should: KNOWN });
    } else if (open?.list) {
      // The rest of an item that goes on over more lines.
      open.texts.push(`${open.texts.pop()} ${content}`);
    } else if (open) {
      open.texts.push(content);
    } else {
      open = { list: false, line, texts: [content] };
    }
  }
  close();
  if (blocks.length === 0) problems.push({ line: 1, wrong: 'is empty', should: 'a story' });
  return { blocks, problems };
}

function readParts(written: string) {
  const parts: Part[] = [];
  const wrong: Omit<StoryProblem, 'line'>[] = [];
  const plain = (text: string) => {
    if (text === '') return;
    if (text.includes('](')) {
      wrong.push({
        wrong: 'has a link that Prism cannot read',
        should: '[text](https://…), with ( and ) in the address as %28 and %29',
      });
    }
    parts.push({ kind: 'text', text });
  };

  let end = 0;
  for (const found of written.matchAll(PARTS)) {
    const [all, code, bold, stars, lines, text, address = ''] = found;
    const italic = stars ?? lines;
    const before = written.slice(end, found.index);
    end = found.index + all.length;
    plain(before);
    if (code !== undefined) parts.push({ kind: 'code', text: code });
    else if (bold !== undefined) parts.push({ kind: 'bold', text: bold });
    else if (italic !== undefined) parts.push({ kind: 'italic', text: italic });
    else if (text !== undefined) {
      if (before.endsWith('!')) {
        wrong.push({ wrong: 'has a picture inside a text', should: 'a picture on its own line' });
      } else if (!/[\p{L}\p{N}]/u.test(text)) {
        wrong.push({
          wrong: 'has a link without words',
          should: 'letters or numbers between [ and ], for who hears only the links',
        });
      } else if (!isAddress(address)) {
        wrong.push({
          wrong: 'has a link that does not lead to another site',
          should: ADDRESS,
        });
      }
      parts.push({ kind: 'link', text, address });
    }
  }
  plain(written.slice(end));
  return { parts, wrong };
}
