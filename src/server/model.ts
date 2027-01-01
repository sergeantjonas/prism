import type { Entry } from '../contract/entry.ts';
import { type Html, html } from './html.ts';
import { type Area, PLATE, type Point, type Scene, sceneOf } from './scene.ts';
import { laptop, type Shown, ways } from './view.ts';

const PLACES = { first: 'First server', second: 'Second server', outside: 'Outside' };

/**
 * The last room: the two servers with the apps on them. The list below it has the same apps
 * and links. On a wide window model.ts shows one of the list at a time, for the app that
 * someone picks in the model. Without it, and on a phone, the model is only a picture.
 */
export function modelOf(rooms: Shown[], bare: Entry[]): { room: Html; styles: string } {
  const entries = [...rooms.map(({ entry }) => entry), ...bare];
  const scene = sceneOf(entries);
  const { plates, wires, dots } = scene;
  const room = html`<section class="model" id="model" aria-labelledby="model-title">
    <div class="intro">
      <h2 id="model-title">Everything I run, on two servers</h2>
      <p>Each app stands where it runs. The dots are what they tell each other.</p>
    </div>
    <div class="stage"><div class="tilt"><div class="world" role="tablist" aria-label="The apps" inert>
      ${plates.map(({ place }) => html`<div class="solid plate plate-${place}" aria-hidden="true"><span class="shade"></span><span class="top"></span><span class="front">${PLACES[place]}</span><span class="side"></span></div>`)}
      ${wires.map((_, index) => html`<span class="wire wire-${index}"></span>`)}
      ${dots.map((_, index) => html`<span class="dot dot-${index}"></span>`)}
      ${rooms.map((shown) => block(shown.entry, laptop(shown, 'lazy', '')))}
      ${bare.map((entry) => block(entry))}
    </div></div></div>
    <div class="turns" hidden><button type="button" data-turn="-1" aria-label="Turn the model left"></button><button type="button" data-turn="1" aria-label="Turn the model right"></button></div>
    <div class="places" id="model-places">
      ${plates.map(({ place }) => inList(place, entries))}
    </div>
  </section>`;
  return { room, styles: stylesOf(scene) };
}

const block = ({ id, name, room }: Entry, picture?: Html) =>
  html`<div class="solid block block-${id} ${room ? `room-${id}` : 'bare'}"><button type="button" role="tab" class="top" id="model-tile-${id}" aria-label="${name}" aria-selected="false" aria-controls="model-places" tabindex="-1" data-app="${id}">${picture}</button><span class="front" aria-hidden="true">${name}</span><span class="side"></span><span class="sign" aria-hidden="true">${name}</span></div>`;

const inList = (place: Entry['runsOn'], entries: Entry[]) => {
  const here = entries.filter(({ runsOn }) => runsOn === place);
  return (
    here.length > 0 &&
    html`<div class="place"><h3>${PLACES[place]}</h3><ul>${here.map(
      (entry) =>
        html`<li class="app ${entry.room ? `room-${entry.id}` : 'bare'}" id="model-app-${entry.id}"><h4 id="model-name-${entry.id}">${entry.name}</h4><p>${entry.sentence}</p>${(entry.room || entry.code) && html`<div class="links">${ways(entry, 'model-', true)}</div>`}</li>`,
    )}</ul></div>`
  );
};

/** The places in the model, because the security policy refuses them in the page. */
function stylesOf({ plates, blocks, wires, dots, span, round: all }: Scene): string {
  const rules = [
    `.model{--span-w:${round(all.width)};--span-h:${round(all.height)}}`,
    `.model.picks{--span-w:${round(span.width)};--span-h:${round(span.height)}}`,
  ];
  for (const plate of plates) rules.push(`.plate-${plate.place}{${area(plate)}}`);
  for (const [index, wire] of wires.entries()) rules.push(`.wire-${index}{${area(wire)}}`);
  for (const { id, deep, text, ...at } of blocks) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" cannot be the id of a block.`);
    rules.push(`.block-${id}{${area(at)};--deep:${deep};--letters:${round(text)}}`);
  }
  for (const [index, way] of dots.entries()) rules.push(...dot(index, way));
  return `${rules.join('\n')}\n`;
}

const round = (value: number) => Math.round(value * 10) / 10;
const area = ({ x, y, width, height }: Area) =>
  `--x:${round(x)};--y:${round(y)};--w:${round(width)};--h:${round(height)}`;

/** How far a dot goes in a second. */
const SPEED = 190;

function dot(index: number, way: Point[]): string[] {
  const far = way.map((to, at) => {
    const from = way[at - 1] ?? to;
    return Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  });
  const whole = far.reduce((sum, part) => sum + part, 0);
  let gone = 0;
  const steps = way.map(({ x, y }, at) => {
    gone += far[at] ?? 0;
    const place = [x, y].map((value) => `calc(${round(value)}*var(--u))`).join(' ');
    return `${round((gone / whole) * 100)}%{translate:${place} calc(${PLATE + 1}*var(--u))}`;
  });
  const seconds = round(whole / SPEED);
  return [
    `@keyframes dot-${index}{${steps.join('')}}`,
    `.dot-${index}{animation:dot-${index} ${seconds}s linear -${round(index * 1.7)}s infinite}`,
  ];
}
