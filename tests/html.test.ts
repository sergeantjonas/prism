import { expect, test } from 'vitest';
import { Html, html } from '../src/server/html.ts';
import { modelOf } from '../src/server/model.ts';
import { type Block, type Part, readStory } from '../src/server/story.ts';
import { front, roomStyles, type Shown, storyPage } from '../src/server/view.ts';
import { shownRoom } from './made-up.ts';

const EVIL = `"><img src=x onerror='alert(1)'>&amp;</title>`;
const SAFE = '&#34;&#62;&#60;img src=x onerror=&#39;alert(1)&#39;&#62;&#38;amp;&#60;/title&#62;';

test('makes a value safe, also in a list and from an object that looks like HTML', () => {
  expect(html`<p title="${EVIL}">${EVIL}</p>`.text).toBe(`<p title="${SAFE}">${SAFE}</p>`);
  expect(html`${[EVIL, [EVIL]]}`.text).toBe(SAFE + SAFE);
  const fromJson = JSON.parse('{"text":"<b>"}');
  expect(() => html`${fromJson}`.text).toThrow('An object');
});

test('keeps what the code made itself, and leaves out what is not there', () => {
  expect(html`${html`<b>${1}</b>`}${new Html('<i>')}${null}${undefined}${false}`.text).toBe(
    '<b>1</b><i>',
  );
});

test('takes a value as text and between double quotes', () => {
  expect(html`<a title='"' class="a > b" href="/x?y=${1}">1 < ${2}</a>`.text).toBe(
    `<a title='"' class="a > b" href="/x?y=1">1 < 2</a>`,
  );
});

test('refuses a value anywhere else', () => {
  const refused = [
    () => html`<${EVIL}>`,
    () => html`</${EVIL}>`,
    () => html`<a ${EVIL}>`,
    () => html`<a href=${EVIL}>`,
    () => html`<a href='${EVIL}'>`,
    () => html`<a title="a > b" href=${EVIL}>`,
    () => html`<a title='say "hi' href=${EVIL}>`,
    () => html`${new Html('<a ')}href=${EVIL}>`,
    () => html`<a title="${new Html('" onclick="alert(1)')}">`,
    () => html`<a onclick="${EVIL}">`,
    () => html`<a style="${EVIL}">`,
    () => html`<script>${EVIL}</script>`,
    () => html`<style>p{}${EVIL}</style>`,
    () => html`<!-- 6" --><a href=${EVIL}><!-- 7" -->`,
    () => html`<a srcdoc="${EVIL}">`,
    () => html`<a href=x"y ${EVIL} title="z">`,
    () => html`${new Html('<script>')}${EVIL}`,
    () => html`<a href="/"`,
  ];
  for (const make of refused)
    expect(make, String(make)).toThrow(/cannot stand|cannot have|ends inside/);
});

test('a room with HTML in every field puts none in the page or in the styles', () => {
  // Each with its own name behind it, so one that the page leaves out is missed here.
  const evil = (field: string) => `${EVIL}${field}`;
  const room = {
    ...shownRoom.entry.room,
    note: evil('note'),
    open: evil('open'),
    ground: evil('ground'),
    text: evil('text'),
    pictures: { laptop: evil('laptop'), phone: evil('phone') },
  };
  const entry = { ...shownRoom.entry, id: evil('id'), code: evil('code'), room };
  const texts = { name: evil('name'), sentence: evil('sentence') };

  const good = shownRoom.entry;
  const page = front([{ ...shownRoom, entry: { ...entry, ...texts } }], null, '/files/g.jpg').body
    .text;
  // The model refuses such an id for its styles, so there only the rest is tried.
  const bare = { ...good, id: 'bare', name: evil('bare'), sentence: evil('says'), room: null };
  const inModel = { ...shownRoom, entry: { ...entry, ...texts, id: 'odd' } };
  const model = modelOf([inModel], [bare]).room.text;
  for (const [text, fields] of [
    [page, ['id', 'name', 'sentence', 'note', 'open', 'code', 'laptop', 'phone']],
    [model, ['name', 'sentence', 'open', 'code', 'bare', 'says']],
  ] as const) {
    expect(text).not.toContain('<img src=x');
    expect(text).not.toContain(EVIL);
    for (const field of fields) expect(text, field).toContain(`${SAFE}${field}`);
  }

  const styles = (change: Partial<Shown>) => () => roomStyles([{ ...shownRoom, ...change }]);
  expect(styles({ entry: { ...good, id: EVIL } })).toThrow('id of a room');
  expect(() => modelOf([], [{ ...good, id: EVIL }])).toThrow('id of a block');
  // Alone in its rule: a browser that cannot read `:has` skips all of a rule with it.
  expect(styles({})()).toMatch(/^\.room-lantern\{--room-ground/m);
  expect(styles({})()).toMatch(/^main\{timeline-scope:--arrival-lantern\}\n/);
  expect(roomStyles([])).toBe('main{timeline-scope:none}\n');
  expect(styles({ files: { ...shownRoom.files, title: EVIL } })).toThrow('address of a font');
  for (const field of ['ground', 'text'] as const) {
    const entry = { ...good, room: { ...good.room, [field]: EVIL } };
    expect(styles({ entry }), field).toThrow('not a colour');
  }
});

test('a story with HTML in every part puts none in the page', () => {
  const evil = (part: string) => `${EVIL}${part}`;
  const told = (story: Block[]) =>
    storyPage({
      ...shownRoom,
      story,
      pictures: new Map([
        ['a-1440.webp', { wide: '/files/a', narrow: '/files/b', width: 1440, height: 800 }],
      ]),
    }).body.text;
  const parts: Part[] = (['text', 'bold', 'italic', 'code'] as const).map((kind) => ({
    kind,
    text: evil(kind),
  }));
  parts.push({ kind: 'link', text: evil('link'), address: evil('address') });
  const page = told([
    { kind: 'heading', parts: [{ kind: 'text', text: evil('heading') }] },
    { kind: 'paragraph', parts },
    { kind: 'list', items: [[{ kind: 'text', text: evil('item') }]] },
    { kind: 'picture', file: 'a-1440.webp', shows: evil('shows') },
  ]);
  expect(page).not.toContain('<img src=x');
  expect(page).not.toContain(EVIL);
  const all = ['text', 'bold', 'italic', 'code', 'link', 'address', 'heading', 'item', 'shows'];
  for (const part of all) expect(page, part).toContain(`${SAFE}${part}`);
  expect(() => told([{ kind: 'picture', file: 'b-1440.webp', shows: 'b' }])).toThrow('has no b-');

  // The same from the file itself. Bold in a heading, and HTML around and inside of a link.
  const read = readStory('## **<b>**\n\n<a href="//x">[<i>](https://example.org/)</a>').blocks;
  const written = told(read);
  expect(written).toContain('<h2><strong>&#60;b&#62;</strong></h2>');
  expect(written).toContain('&#34;&#62;<a href="https://example.org/">&#60;i&#62;</a>&#60;/a&#62;');
});
