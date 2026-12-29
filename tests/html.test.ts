import { expect, test } from 'vitest';
import type { EntryWithRoom } from '../src/contract/entry.ts';
import { Html, html } from '../src/server/html.ts';
import { madeUpRooms } from '../src/server/rooms.ts';
import { front, roomStyles } from '../src/server/view.ts';

const EVIL = `"><img src=x onerror='alert(1)'>&amp;</title>`;
const SAFE = '&#34;&#62;&#60;img src=x onerror=&#39;alert(1)&#39;&#62;&#38;amp;&#60;/title&#62;';

test('makes a value safe, also in a list and from an object that looks like HTML', () => {
  expect(html`<p title="${EVIL}">${EVIL}</p>`.text).toBe(`<p title="${SAFE}">${SAFE}</p>`);
  expect(html`${[EVIL, [EVIL]]}`.text).toBe(SAFE + SAFE);
  const fromJson = JSON.parse('{"text":"<b>"}');
  expect(() => html`${fromJson}`.text).toThrow('An object');
});

test('keeps what the code made itself, and leaves out what is not there', () => {
  expect(html`${html`<b>${1}</b>`}${new Html('<i>')}${null}${undefined}`.text).toBe('<b>1</b><i>');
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
  const [good] = madeUpRooms as [EntryWithRoom];
  const evil = {
    ...good,
    id: EVIL,
    name: EVIL,
    sentence: EVIL,
    room: { ...good.room, note: EVIL, open: EVIL, ground: EVIL, text: EVIL },
  };

  const page = front([evil]).body.text;
  expect(page).not.toContain('<img');
  expect(page.split(SAFE).length - 1).toBe(5);

  expect(() => roomStyles([{ ...good, id: EVIL }])).toThrow('id of a room');
  for (const field of ['ground', 'text'] as const) {
    const room = { ...good.room, [field]: EVIL };
    expect(() => roomStyles([{ ...good, room }]), field).toThrow('not a colour');
  }
});
