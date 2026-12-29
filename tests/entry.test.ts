import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { checkFiles, readFolder, say } from '../src/server/folder.ts';
import { readWebp } from '../src/server/media.ts';
import { readStory } from '../src/server/story.ts';

const root = join(import.meta.dirname, '..');
const lantern = join(root, 'src/server/made-up/lantern');
const good = readFolder(join(lantern, 'portfolio')).files;

type Folder = Map<string, Uint8Array>;
const bytes = (text: string) => new TextEncoder().encode(text);
const text = (folder: Folder, name: string) => new TextDecoder().decode(folder.get(name));

/** A copy of the good folder with one thing changed, and all that is wrong with it. */
function wrongWith(change: (folder: Folder) => void): string[] {
  const folder = new Map(good);
  change(folder);
  const { problems, portfolio } = checkFiles(folder);
  // Never both: what has a problem gives nothing for a page.
  expect(portfolio === undefined).toBe(problems.length > 0);
  return problems.map(say);
}

/** Changes a field of entry.json, such as `room.order`. Without a value it takes it out. */
const set = (path: string, value?: unknown) => (folder: Folder) => {
  const entry = JSON.parse(text(folder, 'entry.json'));
  const names = path.split('.');
  const last = names.pop() ?? '';
  const place = names.reduce((part, name) => part[name], entry);
  if (value === undefined) delete place[last];
  else place[last] = value;
  folder.set('entry.json', bytes(JSON.stringify(entry)));
};
const write = (name: string, content: string) => (folder: Folder) =>
  void folder.set(name, bytes(content));
const add = (story: string) => (folder: Folder) =>
  void folder.set('story.md', bytes(`${story}\n\n${text(folder, 'story.md')}`));

/** One part of a WebP file: its name, its length and what is in it. */
function part(name: string, content: Uint8Array): Uint8Array {
  const file = new Uint8Array(8 + content.length);
  file.set(bytes(name));
  new DataView(file.buffer).setUint32(4, content.length, true);
  file.set(content, 8);
  return file;
}
const joined = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
const riff = (...parts: Uint8Array[]) => part('RIFF', joined(bytes('WEBP'), ...parts));
function pixels(width: number, height: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(10));
  view.setUint32(2, 0x009d012a);
  view.setUint16(6, width, true);
  view.setUint16(8, height, true);
  return part('VP8 ', new Uint8Array(view.buffer));
}
/** As `cwebp` writes it, with the size but no pixels. */
const webp = (width: number, height: number) => riff(pixels(width, height));
/** With the part in front that says the size of the whole. */
function whole(width: number, height: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(10));
  view.setUint16(4, width - 1, true);
  view.setUint16(7, height - 1, true);
  return part('VP8X', new Uint8Array(view.buffer));
}
function jpeg(width: number, height: number, notes: number[] = []): Uint8Array {
  const size = [0xff, 0xc0, 0, 8, 8, height >> 8, height & 255, width >> 8, width & 255, 0];
  // With a loose FF and a mark in the pixels, as real ones have.
  const pixels = [0xff, 0xda, 0, 2, 1, 0xff, 0, 1, 0xff, 0xd0, 1];
  return new Uint8Array([0xff, 0xd8, ...notes, ...size, ...pixels, 0xff, 0xd9]);
}

const END = new Uint8Array([0xff, 0xd9]);
function woff2(length = 48): Uint8Array {
  const file = new Uint8Array(length);
  file.set(bytes('wOF2'));
  new DataView(file.buffer).setUint32(8, length);
  return file;
}

test('the good folder passes, and says what the page needs', () => {
  const { problems, portfolio } = checkFiles(good);

  expect(problems).toEqual([]);
  expect(portfolio?.entry).toMatchObject({ id: 'lantern', room: { ground: '#f2b84b' } });
  expect(portfolio?.story.map(({ kind }) => kind)).toEqual(
    'heading paragraph heading list picture heading paragraph'.split(' '),
  );
});

test('an app without a room, a font of its own, and other pictures in the story pass too', () => {
  const alone = (folder: Folder) => {
    set('room', null)(folder);
    set('code', null)(folder);
    for (const name of folder.keys()) if (name !== 'entry.json') folder.delete(name);
  };
  expect(wrongWith(alone)).toEqual([]);
  expect(
    wrongWith((folder) => {
      folder.set('title.woff2', woff2());
      folder.set('title-licence.txt', bytes('SIL Open Font License'));
      folder.set('evening-1440.webp', webp(1440, 2880));
      folder.set('evening-780.webp', webp(780, 1560));
      set('room.open', 'https://lantern.example')(folder);
      set('room.note', null)(folder);
      set('sentence', 'Keeps the light on ❤️.')(folder);
      folder.set('share.jpg', jpeg(1200, 630));
    }),
  ).toEqual([]);
});

const LINE = 'It should be one line of at most';
const bad: [name: string, change: (folder: Folder) => void, says: string][] = [
  // The folder
  ['no entry', (f) => f.delete('entry.json'), 'entry.json is missing.'],
  ['a name with a path', write('../evil-780.webp', ''), '../evil-780.webp has a name that'],
  ['a name that every object has', write('constructor', ''), 'constructor has a name that Prism'],
  ['an SVG', write('drawing.svg', '<svg/>'), 'drawing.svg has a name that Prism does not know.'],
  ['a page', write('page.html', '<p>'), 'page.html has a name that Prism does not know.'],
  ['a name with capitals', write('Hall-780.webp', ''), 'Hall-780.webp has a name that'],
  ['a file for nothing', write('hall-780.webp', ''), 'hall-780.webp is not used.'],
  ['files without a room', set('room', null), 'story.md is not used. It should be left out'],
  [
    'too many files',
    (f) => {
      for (let count = 0; count < 25; count += 1) f.set(`hall-${count}-780.webp`, webp(780, 400));
    },
    'portfolio/ has 35 files. It should be at most 30.',
  ],
  [
    'too much in all',
    (f) => {
      for (let count = 0; count < 11; count += 1) {
        f.set(`hall-${count}-780.webp`, new Uint8Array(400_000));
      }
    },
    'It should be at most 4000 kB.',
  ],
  // The size of each kind
  ...(
    [
      ['entry.json', 8],
      ['story.md', 20],
      ['title-licence.txt', 20],
      ['title.woff2', 3],
      ['strip-360.webp', 25],
      ['laptop-1440.webp', 400],
      ['share.jpg', 400],
      ['evening-1440.webp', 400],
    ] as const
  ).map(([name, most]): [string, (folder: Folder) => void, string] => [
    `${name} that is too large`,
    (f) => f.set(name, new Uint8Array(most * 1000 + 1)),
    `${name} is ${most}.1 kB. It should be at most ${most} kB.`,
  ]),
  // entry.json
  ['no JSON', write('entry.json', '{"form": 1,}'), 'entry.json cannot be read: '],
  ['no UTF-8', (f) => f.set('entry.json', new Uint8Array([0xff])), 'It should be text in UTF-8.'],
  ['a list', write('entry.json', '[]'), 'entry.json is []. It should be an object.'],
  ['another form', set('form', 2), 'entry.json, form is 2. It should be 1, the form that Prism'],
  ['a field that is missing', set('sentence'), `entry.json, sentence is missing. ${LINE} 100`],
  ['a field too many', set('colour', 'red'), 'entry.json, colour is not a field of this form.'],
  [
    'a field that every object has',
    write('entry.json', text(new Map(good), 'entry.json').replace('{', '{"__proto__": {},')),
    'entry.json, __proto__ is not a field of this form.',
  ],
  ['a field too many in the room', set('room.x', 1), 'entry.json, room.x is not a field'],
  ['an id with a sign', set('id', 'a/b'), 'entry.json, id is "a/b", 3 characters. It should be'],
  ['an id that is too long', set('id', 'a'.repeat(25)), 'It should be at most 24 of a-z'],
  ['an id that Prism uses', set('id', 'architecture'), 'entry.json, id is "architecture"'],
  ['a name that is too long', set('name', 'a'.repeat(25)), `25 characters. ${LINE} 24`],
  ['a name with a line in it', set('name', 'a\nb'), `entry.json, name is "a\\nb"`],
  ['a name that turns around', set('name', 'a\u202eb'), 'entry.json, name is "a\\u{202e}b"'],
  ['a name of nothing but a filler', set('name', '\u3164'), 'entry.json, name is'],
  ['a name without a letter', set('name', '\u2800'), 'entry.json, name is'],
  ['an empty sentence', set('sentence', ' '), 'entry.json, sentence is " "'],
  ['a long sentence', set('sentence', 'a'.repeat(101)), `101 characters. ${LINE} 100`],
  ['another server', set('runsOn', 'third'), 'It should be "first", "second" or "outside".'],
  ['code of someone else', set('code', 'https://github.com/other/x'), 'entry.json, code is'],
  [
    'code that climbs out',
    set('code', 'https://github.com/sergeantjonas/../other/x'),
    'It should be an address under https://github.com/sergeantjonas/ with only letters, numbers and ./_-, or null.',
  ],
  ['a room that is a text', set('room', 'yes'), 'It should be an object, or null for an app'],
  ['an order of 0', set('room.order', 0), 'entry.json, room.order is 0. It should be a whole'],
  ['an order of 100', set('room.order', 100), 'entry.json, room.order is 100.'],
  ['an order of 1.5', set('room.order', 1.5), 'entry.json, room.order is 1.5.'],
  ['a colour with more', set('room.ground', 'red;}'), 'entry.json, room.ground is "red;}"'],
  ['a colour by name', set('room.text', 'black'), 'It should be a colour as #rrggbb'],
  [
    'colours that look alike',
    set('room.text', '#ffffff'),
    'entry.json, room.text has a contrast of 1.7 to 1 with room.ground. It should be a colour',
  ],
  ['http', set('room.open', 'http://a.example/'), 'It should be an address that starts with https'],
  [
    'a long address',
    set('room.open', `https://a.example/${'a'.repeat(300)}`),
    'as a browser writes it, in at most 300 characters, or null.',
  ],
  ['code with a hidden slash', set('code', 'https://github.com/sergeantjonas/..%2fx'), 'code is'],
  ['a script', set('room.open', 'javascript:alert(1)'), 'entry.json, room.open is "javascript:'],
  ['a name before @', set('room.open', 'https://a.example@b.example/'), 'entry.json, room.open is'],
  ['a backslash', set('room.open', 'https://a.example\\b'), 'entry.json, room.open is'],
  ['a long note', set('room.note', 'a'.repeat(321)), `321 characters. ${LINE} 320`],
  ['no text for a picture', set('room.pictures.phone', ''), 'room.pictures.phone is ""'],
  ['a long text for one', set('room.pictures.laptop', 'a'.repeat(201)), `${LINE} 200`],
  // story.md
  ['no story', (f) => f.delete('story.md'), 'story.md is missing.'],
  ['a story that is no text', (f) => f.set('story.md', new Uint8Array([0xff])), 'story.md cannot'],
  ['a link with http', add('See [a](http://a.example/).'), 'story.md, line 1 has a link that does'],
  ['a link without words', add('[ ](https://example.org/)'), 'story.md, line 1 has a link without'],
  ['a script in a link', add('[a](javascript:x)'), 'story.md, line 1 has a link that does not'],
  ['a link here', add('[a](../secret)'), 'story.md, line 1 has a link that does not lead'],
  ['a link with a title', add('[a](https://a.example "b")'), 'line 1 has a link that Prism cannot'],
  ['a picture from outside', add('![a](https://a.example/b.webp)'), 'line 1 has a picture that is'],
  ['a picture above', add('![a](../b-1440.webp)'), 'line 1 has a picture that is not in this'],
  ['a picture without a text', add('![](evening-1440.webp)'), 'line 1 has a picture without a'],
  ['a picture in a text', add('A ![a](b-1440.webp)'), 'line 1 has a picture inside a text.'],
  ['a large heading', add('# Lantern'), 'line 1 has Markdown that Prism does not read.'],
  ...[
    '### A',
    '> A',
    '```',
    '~~~',
    '* A',
    '1. A',
    '| A |',
    '---',
    'A\n--',
    'A\n=',
    '- A\n  - B',
  ].map((markdown): [string, (folder: Folder) => void, string] => [
    `other Markdown: ${JSON.stringify(markdown)}`,
    add(markdown),
    'has Markdown that Prism does not read.',
  ]),
  ['an empty story', write('story.md', '\n'), 'story.md, line 1 is empty.'],
  [
    'a sign that nobody sees',
    add('a\u200bb'),
    'line 1 has a tab or a sign that nobody can see, \\u{200b}.',
  ],
  // The pictures
  ...(
    [
      ['laptop-1440.webp', '1440 × 900'],
      ['laptop-960.webp', '960 × 600'],
      ['phone-780.webp', '780 × 1688'],
      ['phone-390.webp', '390 × 844'],
      ['strip-360.webp', '360 × 779'],
    ] as const
  ).flatMap(([name, size]): [string, (folder: Folder) => void, string][] => [
    [`no ${name}`, (f) => f.delete(name), `${name} is missing.`],
    [
      `${name} in another size`,
      (f) => f.set(name, webp(100, 50)),
      `${name} is 100 × 50 pixels. It should be ${size} pixels.`,
    ],
  ]),
  ['no picture for a link', (f) => f.delete('share.jpg'), 'share.jpg is missing.'],
  [
    'another kind in a picture',
    write('laptop-960.webp', '<svg onload="alert(1)">'),
    'laptop-960.webp is not a whole WebP picture.',
  ],
  ['a WebP as JPEG', (f) => f.set('share.jpg', webp(1200, 630)), 'share.jpg is not a whole JPEG'],
  [
    'a picture that moves',
    (f) =>
      f.set(
        'laptop-960.webp',
        riff(whole(960, 600), part('ANIM', new Uint8Array(6)), pixels(960, 600)),
      ),
    'It should be a still WebP picture.',
  ],
  [
    'something behind a picture',
    (f) => f.set('laptop-960.webp', joined(webp(960, 600), bytes('<script>'))),
    'laptop-960.webp is not a whole WebP picture.',
  ],
  [
    'a picture that says it moves',
    (f) => {
      const file = riff(whole(960, 600), pixels(960, 600));
      file[20] = 2;
      f.set('laptop-960.webp', file);
    },
    'laptop-960.webp is not a whole WebP picture.',
  ],
  [
    'an unknown part in a picture',
    (f) => f.set('laptop-960.webp', riff(pixels(960, 600), part('JUNK', bytes('home')))),
    'laptop-960.webp is not a whole WebP picture.',
  ],
  [
    'a picture without its start code',
    (f) => f.set('laptop-960.webp', webp(960, 600).fill(0, 23, 26)),
    'laptop-960.webp is not a whole WebP picture.',
  ],
  [
    'something behind a JPEG that ends like one',
    (f) => f.set('share.jpg', joined(jpeg(1200, 630), bytes('<script>'), END)),
    'share.jpg is not a whole JPEG picture.',
  ],
  [
    'a JPEG without pixels',
    (f) => f.set('share.jpg', joined(jpeg(1200, 630).slice(0, 12), END)),
    'share.jpg is not a whole JPEG picture.',
  ],
  [
    'notes behind the pixels of a JPEG',
    (f) => {
      const notes = new Uint8Array([0xff, 0xfe, 0, 4, 1, 1]);
      f.set('share.jpg', joined(jpeg(1200, 630).slice(0, -2), notes, END));
    },
    'share.jpg has notes in it',
  ],
  [
    'a picture that says two sizes',
    (f) => f.set('laptop-960.webp', riff(whole(960, 600), pixels(9000, 9000))),
    'laptop-960.webp is not a whole WebP picture.',
  ],
  ...['EXIF', 'XMP '].map((notes): [string, (folder: Folder) => void, string] => [
    `a picture with ${notes}`,
    (f) => f.set('laptop-960.webp', riff(pixels(960, 600), part(notes, bytes('home')))),
    'laptop-960.webp has notes in it',
  ]),
  ...[0xe1, 0xfe].map((kind): [string, (folder: Folder) => void, string] => [
    `a JPEG with notes of kind ${kind}`,
    (f) => f.set('share.jpg', jpeg(1200, 630, [0xff, kind, 0, 4, 1, 1])),
    'share.jpg has notes in it',
  ]),
  [
    'a JPEG in another size',
    (f) => f.set('share.jpg', jpeg(100, 50)),
    'share.jpg is 100 × 50 pixels. It should be 1200 × 630 pixels.',
  ],
  [
    'something behind a JPEG',
    (f) => f.set('share.jpg', joined(jpeg(1200, 630), bytes('<script>'))),
    'share.jpg is not a whole JPEG picture.',
  ],
  [
    'a picture of the story that is too high',
    (f) => f.set('evening-1440.webp', webp(1440, 2881)),
    'evening-1440.webp is 1440 × 2881 pixels.',
  ],
  ...['laptop', 'phone'].map((name): [string, (folder: Folder) => void, string] => [
    `the ${name} as a picture of the story`,
    (f) => {
      add(`![a](${name}-1440.webp)`)(f);
      f.set('laptop-780.webp', bytes('<svg onload="alert(1)">'));
    },
    `story.md has the picture ${name}-1440.webp, which is a name for the room.`,
  ]),
  ['no small picture', (f) => f.delete('evening-780.webp'), 'evening-780.webp is missing.'],
  [
    'a wide picture that is not wide',
    (f) => f.set('evening-1440.webp', webp(1000, 800)),
    'evening-1440.webp is 1000 × 800 pixels. It should be 1440 pixels wide and at most 2880 high.',
  ],
  [
    'a small picture in another shape',
    (f) => f.set('evening-780.webp', webp(780, 780)),
    'It should be 780 × 433 pixels, as evening-1440.webp but smaller.',
  ],
  // The font
  ['a font alone', (f) => f.set('title.woff2', woff2()), 'title-licence.txt is missing.'],
  ['a licence alone', write('title-licence.txt', 'OFL'), 'title.woff2 is missing.'],
  [
    'an empty licence',
    (f) => f.set('title.woff2', woff2()).set('title-licence.txt', bytes('\n')),
    'title-licence.txt is empty.',
  ],
  [
    'something behind a font',
    (f) => f.set('title.woff2', joined(woff2(), bytes('x'))).set('title-licence.txt', bytes('OFL')),
    'title.woff2 is not a whole WOFF2 file.',
  ],
  [
    'a font that is something else',
    (f) => f.set('title.woff2', bytes('OTTO')).set('title-licence.txt', bytes('OFL')),
    'title.woff2 is not a whole WOFF2 file.',
  ],
];

test.each(bad)('refuses %s', (_name, change, says) => {
  expect(wrongWith(change).join('\n')).toContain(says);
});

test('reads the size of a WebP without loss, which is written in another way', () => {
  const view = new DataView(new ArrayBuffer(6));
  view.setUint8(0, 0x2f);
  view.setUint32(1, 1439 | (899 << 14), true);
  const file = riff(part('VP8L', new Uint8Array(view.buffer)));
  expect(readWebp(file)).toEqual({ width: 1440, height: 900 });
});

test('says all that is wrong in the entry at once', () => {
  const wrong = wrongWith((folder) => {
    set('name', '')(folder);
    set('room.order', 'first')(folder);
  });
  expect(wrong).toHaveLength(2);
});

test('reads the Markdown that a story can have, and keeps HTML as text', () => {
  const { blocks, problems } = readStory(
    '**A** *b* _c_ `d_e_f`, x_y_z\n<b onclick="x">g</b>\n\n- one\n  goes on\n- [two](https://a.example/)\n',
  );

  expect(problems).toEqual([]);
  const plain = (text: string) => ({ kind: 'text', text });
  expect(blocks).toEqual([
    {
      kind: 'paragraph',
      parts: [
        { kind: 'bold', text: 'A' },
        plain(' '),
        { kind: 'italic', text: 'b' },
        plain(' '),
        { kind: 'italic', text: 'c' },
        plain(' '),
        { kind: 'code', text: 'd_e_f' },
        plain(', x_y_z <b onclick="x">g</b>'),
      ],
    },
    {
      kind: 'list',
      items: [
        [plain('one goes on')],
        [{ kind: 'link', text: 'two', address: 'https://a.example/' }],
      ],
    },
  ]);
});

test('a story of the most bytes that is made to be slow is read at once', () => {
  for (const sign of ['[', '*', '_', '`', '**a', '_a ', '[a](', '- ', '-', ' ', '= ', '![']) {
    const start = performance.now();
    readStory(sign.repeat(20_000 / sign.length));
    expect(performance.now() - start, sign).toBeLessThan(500);
  }
});

// The command itself, with a home of its own so that it does not need the real list.
const home = mkdtempSync(join(tmpdir(), 'prism-home-'));
afterAll(() => rmSync(home, { recursive: true }));
const command = (list: string | null, ...folders: string[]) => {
  rmSync(join(home, '.claude'), { recursive: true, force: true });
  mkdirSync(join(home, '.claude/personal'), { recursive: true });
  if (list !== null) writeFileSync(join(home, '.claude/personal/prism-words.txt'), list);
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(root, 'scripts/check-entry.ts'), ...folders],
    { cwd: root, env: { ...process.env, HOME: home }, encoding: 'utf8' },
  );
  return { status, says: stdout + stderr };
};

test('check-entry passes the good folder', () => {
  expect(command('# a comment\nforbidden\n', lantern)).toEqual({
    status: 0,
    says: expect.stringContaining('is good: 10 files, and none of the 1 words.'),
  });
});

test('check-entry passes over what Finder leaves, and the site refuses it', () => {
  const app = join(home, 'seen');
  cpSync(lantern, app, { recursive: true });
  writeFileSync(join(app, 'portfolio/.DS_Store'), '');
  expect(command('forbidden', app).status).toBe(0);
  expect(wrongWith(write('.DS_Store', ''))).toHaveLength(1);
});

test.each([
  ['without its list of words', null, [lantern], 'has no words'],
  ['with an empty list', '# a comment\n', [lantern], 'has no words'],
  ['with a comment behind a word', 'x # why', [lantern], 'a comment has its own line'],
  ['on a word inside a longer one', 'antern', [lantern], '- entry.json, line 3 has "antern"'],
  ['on a word in two parts', 'lamp-lighter', [lantern], '- story.md, line 16 has "lamp-lighter"'],
  ['on a word in two halves', 'dark.hall', [lantern], '- story.md, line 3 has "dark.hall"'],
  ['on a word in wide letters', 'ｌamplight', [lantern], '- story.md, line 16 has'],
  ['without a folder', 'x', [], 'Name the folder of one app'],
  ['for an app without portfolio/', 'x', ['src'], 'There is no folder'],
  ['on a word in the entry', 'COMES  home', [lantern], '- entry.json, line 5 has "COMES  home"'],
  ['on a word in the story', 'lamplight', [lantern], '- story.md, line 16 has "lamplight"'],
  ['on a word in a name', 'evening', [lantern], '- evening-780.webp has "evening"'],
])('check-entry fails %s', (_name, list, folders, says) => {
  const answer = command(list, ...folders);
  expect(answer.status).toBe(1);
  expect(answer.says).toContain(says);
});

test('check-entry finds a word that is written with numbers or wide letters, and refuses links and folders', () => {
  const app = join(home, 'app');
  cpSync(lantern, app, { recursive: true });
  const entry = text(new Map(good), 'entry.json').replace('Keeps', '\\u004beeps');
  writeFileSync(join(app, 'portfolio/entry.json'), entry);
  writeFileSync(join(app, 'portfolio/story.md'), 'It ｋeeps on.');
  symlinkSync('/etc/hosts', join(app, 'portfolio/hall-780.webp'));
  mkdirSync(join(app, 'portfolio/more'));

  const { status, says } = command('keeps', app);
  expect(status).toBe(1);
  expect(says).toContain('- story.md, line 1 has "keeps"');
  expect(says).toContain('- hall-780.webp is a link to somewhere else.');
  expect(says).toContain('- more is a folder.');
  expect(says).toContain('- entry.json, line 5 has "keeps"');
});
