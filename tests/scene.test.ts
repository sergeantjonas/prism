import { expect, test } from 'vitest';
import type { Entry } from '../src/contract/entry.ts';
import { type Area, sceneOf } from '../src/server/scene.ts';
import { shownRoom } from './made-up.ts';

const { room } = shownRoom.entry;
const apps = (count: number, runsOn: Entry['runsOn'], change: Partial<Entry> = {}): Entry[] =>
  Array.from({ length: count }, (_, index) => ({
    ...shownRoom.entry,
    id: `${runsOn}-${change.room === null ? 'bare-' : ''}${index}`,
    runsOn,
    ...change,
  }));
const LONGEST = 'W'.repeat(24);

test.each<[string, Entry[]]>([
  ['six on the second server and one outside', [...apps(6, 'second'), ...apps(1, 'outside')]],
  ['one outside, and nothing on the servers', apps(1, 'outside')],
  ['none on the second server', apps(3, 'first')],
  ['none on the first server', apps(2, 'second')],
  ['twenty on one server', apps(20, 'first')],
  [
    'twenty with the longest names and without a room',
    apps(20, 'second', { room: null, name: LONGEST }),
  ],
  [
    'some of all',
    [
      ...apps(5, 'first'),
      ...apps(6, 'second'),
      ...apps(2, 'second', { room: null }),
      ...apps(2, 'outside', { room }),
    ],
  ],
])('every app has a place of its own, with %s', (_, entries) => {
  const { plates, blocks, wires, dots, span, round } = sceneOf(entries);

  expect(blocks.map(({ id }) => id).sort()).toEqual(entries.map(({ id }) => id).sort());
  // Both servers are always there, and the third plate only when something stands on it.
  const hasOutside = entries.some(({ runsOn }) => runsOn === 'outside');
  const places = ['first', 'second', ...(hasOutside ? ['outside'] : [])];
  expect(plates.map(({ place }) => place)).toEqual(places);
  const all = [...plates, ...blocks, ...wires];
  for (const { x, y, width, height } of all)
    expect([x, y, width, height].every(Number.isFinite)).toBe(true);

  for (const group of [plates, blocks])
    for (const [index, one] of group.entries())
      for (const other of group.slice(index + 1)) expect(overlap(one, other)).toBe(false);
  for (const { id, ...block } of blocks) {
    const runsOn = entries.find((entry) => entry.id === id)?.runsOn;
    const plate = plates.find(({ place }) => place === runsOn);
    expect(plate && holds(plate, block), id).toBe(true);
  }
  // Each line ends at an app, or on the second server when that one is empty.
  const isEmpty = !entries.some(({ runsOn }) => runsOn === 'second');
  const ends = [...blocks, ...plates.filter(({ place }) => isEmpty && place === 'second')];
  for (const { x, y } of dots.flatMap((way) => [way.at(0), way.at(-1)]).filter((end) => !!end))
    expect(ends.some((area) => holds(area, { x, y, width: 0, height: 0 }))).toBe(true);
  expect(span.width).toBeGreaterThan(0);
  expect(span.height).toBeGreaterThan(0);
  // The whole way round needs at least the room of a part of it.
  expect(round.width).toBeGreaterThanOrEqual(span.width);
  expect(round.height).toBeGreaterThanOrEqual(span.height);
});

const overlap = (one: Area, other: Area) =>
  one.x < other.x + other.width &&
  other.x < one.x + one.width &&
  one.y < other.y + other.height &&
  other.y < one.y + one.height;
const holds = (outer: Area, inner: Area) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;
