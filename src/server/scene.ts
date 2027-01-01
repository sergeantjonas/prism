import type { Entry } from '../contract/entry.ts';

/**
 * Where each app stands in the model, worked out from where its entry says that it runs. All
 * numbers are in a unit of our own, from the middle of the model, and styles.css makes that as
 * large as its frame.
 */
export type Scene = {
  plates: Plate[];
  blocks: Block[];
  wires: Area[];
  /** What the model covers on the screen, however someone turns it beside its card. */
  span: Span;
  /** The same where a finger turns it all the way round. */
  round: Span;
  /** The way of each dot along the wires, corner by corner. */
  dots: Point[][];
};
type Span = { width: number; height: number };
export type Point = { x: number; y: number };
export type Area = Point & { width: number; height: number };
export type Plate = Area & { place: Entry['runsOn'] };
/** `text` is the size of the letters of its name, so the longest one fits. */
export type Block = Area & { id: string; deep: number; text: number };

/** styles.css draws with these numbers too, and src/web/model.ts turns with TURN and MOST_TURN. */
export const TILT = 50;
export const TURN = -36;
export const MOST_TURN = 24;
export const FAR = 2600;
export const PLATE = 28;

const EDGE = 40;
/** So a block does not hide the name on the front of the one behind it. */
const GAP = 54;
const LARGE = { width: 330, height: 206, deep: 24 };
const SMALL = { width: 190, height: 119, deep: 24 };
/** An app without a screen is a block with only its name on it. */
const BARE = { width: 130, height: 84, deep: 58 };
const BEFORE_BARE = 84;
const SMALLEST = { width: 330, height: 250 };
const BETWEEN = 100;
/** More than this many get tiles of one size. */
const MOST_WITH_LARGE = 5;

type Standing = Pick<Entry, 'id' | 'name' | 'runsOn' | 'room'>;

export function sceneOf(entries: readonly Standing[]): Scene {
  const on = (place: Entry['runsOn']) =>
    fill(
      place,
      entries.filter(({ runsOn }) => runsOn === place),
    );
  const first = on('first');
  const second = on('second');
  const outside = entries.some(({ runsOn }) => runsOn === 'outside') ? on('outside') : undefined;

  const x = first.plate.width + BETWEEN;
  const placed = [first, move(second, x, 0)];
  if (outside) placed.push(move(outside, x, second.plate.height + BETWEEN));

  // In the middle beside each other, and all of it around the point that the model turns on.
  const edges = placed.map(({ plate }) => ({
    right: plate.x + plate.width,
    end: plate.y + plate.height,
  }));
  const wide = Math.max(...edges.map(({ right }) => right));
  const secondEnds = Math.max(...edges.slice(1).map(({ end }) => end));
  const groups = placed.map((group, index) =>
    move(group, -wide / 2, -(index === 0 ? first.plate.height : secondEnds) / 2),
  );

  const plates = groups.map(({ plate }) => plate);
  const blocks = groups.flatMap((group) => group.blocks);
  const span = spanOf(plates, blocks, MOST_TURN);
  return { plates, blocks, ...connect(groups), span, round: spanOf(plates, blocks, 180) };
}

type Group = { plate: Plate; blocks: Block[] };

function fill(place: Entry['runsOn'], entries: readonly Standing[]): Group {
  const tiles = entries.filter(({ room }) => room);
  const bare = entries.filter(({ room }) => !room);
  const large = tiles.length > MOST_WITH_LARGE ? 0 : Math.min(tiles.length, 2);
  const blocks: Block[] = [];
  const put = ({ id, name }: Standing, at: Point, size: typeof LARGE) => {
    // Most letters are about 0.6 as wide as they are high. A name with many wide ones is cut off
    // at the edge of the block, and stands in full beside the model.
    const text = Math.min(17, (size.width - 24) / ([...name].length * 0.62));
    blocks.push({ id, ...at, ...size, text });
  };

  for (const [index, tile] of tiles.slice(0, large).entries())
    put(tile, { x: EDGE, y: EDGE + index * (LARGE.height + GAP) }, LARGE);
  const small = tiles.slice(large);
  const from = large > 0 ? EDGE + LARGE.width + EDGE : EDGE;
  const across = large > 0 ? 1 : Math.ceil(Math.sqrt(small.length));
  for (const [index, tile] of small.entries()) {
    const [column, row] = [index % across, Math.floor(index / across)];
    const y = EDGE + row * (SMALL.height + GAP);
    put(tile, { x: from + column * (SMALL.width + EDGE), y }, SMALL);
  }

  const right = Math.max(SMALLEST.width, ...blocks.map((block) => block.x + block.width));
  const tilesEnd = Math.max(0, ...blocks.map((block) => block.y + block.height));
  let at = { x: EDGE, y: tilesEnd > 0 ? tilesEnd + BEFORE_BARE : EDGE };
  for (const app of bare) {
    const width = Math.max(BARE.width, [...app.name].length * 11 + 40);
    if (at.x > EDGE && at.x + width > right) at = { x: EDGE, y: at.y + BARE.height + BEFORE_BARE };
    put(app, at, { ...BARE, width });
    at = { ...at, x: at.x + width + EDGE };
  }
  const width = Math.max(SMALLEST.width, ...blocks.map((block) => block.x + block.width)) + EDGE;
  const end = Math.max(0, ...blocks.map((block) => block.y + block.height));
  const height = Math.max(SMALLEST.height, end + EDGE + 14);
  return { plate: { place, x: 0, y: 0, width, height }, blocks };
}

const shift = <T extends Point>(area: T, x: number, y: number): T => ({
  ...area,
  x: area.x + x,
  y: area.y + y,
});
const move = ({ plate, blocks }: Group, x: number, y: number): Group => ({
  plate: shift(plate, x, y),
  blocks: blocks.map((block) => shift(block, x, y)),
});

const WIRE = 5;

/** A line from each row of apps on the first server to the second one, and from there on. */
function connect([first, second, outside]: Group[]): Pick<Scene, 'wires' | 'dots'> {
  if (!first || !second) return { wires: [], dots: [] };
  const wires: Area[] = [];
  const dots: Point[][] = [];
  const line = (points: Point[]) => {
    dots.push(points);
    for (const [index, to] of points.entries()) {
      const from = points[index - 1];
      if (!from) continue;
      wires.push({
        x: Math.min(from.x, to.x) - WIRE / 2,
        y: Math.min(from.y, to.y) - WIRE / 2,
        width: Math.abs(from.x - to.x) + WIRE,
        height: Math.abs(from.y - to.y) + WIRE,
      });
    }
  };
  // The first of a row, because the line runs under the others.
  const rows = new Map<number, Block>();
  for (const block of first.blocks) {
    const y = block.y + block.height / 2;
    if (!rows.has(y)) rows.set(y, block);
  }
  const trunk = first.plate.x + first.plate.width + BETWEEN / 2;
  const to = second.blocks.at(-1) ?? { ...second.plate, height: second.plate.height, width: 80 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  for (const [y, block] of rows)
    line([{ x: block.x + block.width / 2, y }, { x: trunk, y }, { x: trunk, y: end.y }, end]);
  const beyond = outside?.blocks[0];
  if (beyond) {
    const last = { x: beyond.x + beyond.width / 2, y: beyond.y + beyond.height / 2 };
    line([end, { x: end.x, y: last.y }, last]);
  }
  return { wires, dots };
}

/** Looks at every corner in every turn, as the browser will draw it. */
function spanOf(plates: Plate[], blocks: Block[], most: number): Span {
  const tilt = (TILT * Math.PI) / 180;
  let [width, height] = [0, 0];
  const look = ({ x, y, ...area }: Area, z: number) => {
    for (const cx of [x, x + area.width])
      for (const cy of [y, y + area.height])
        for (let turn = TURN - most; turn <= TURN + most; turn += 4) {
          const angle = (turn * Math.PI) / 180;
          const right = cx * Math.cos(angle) - cy * Math.sin(angle);
          const down = cx * Math.sin(angle) + cy * Math.cos(angle);
          const near = down * Math.sin(tilt) + z * Math.cos(tilt);
          const larger = FAR / (FAR - near);
          width = Math.max(width, Math.abs(right) * larger);
          height = Math.max(height, Math.abs(down * Math.cos(tilt) - z * Math.sin(tilt)) * larger);
        }
  };
  for (const plate of plates) {
    look(plate, 0);
    look(plate, PLATE);
  }
  for (const block of blocks) look(block, PLATE + block.deep);
  return { width: 2 * width, height: 2 * height };
}
