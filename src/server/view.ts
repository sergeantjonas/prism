import type { EntryWithRoom } from '../contract/entry.ts';
import { type Html, html } from './html.ts';

export type Page = { title: string; description: string; body: Html };

/** An app with a room, and the addresses of the files that its room shows. */
export type Shown = { entry: EntryWithRoom; files: RoomFiles };
export type RoomFiles = {
  laptop: { wide: string; narrow: string };
  phone: { wide: string; narrow: string };
  strip: string;
  /** The font of the name, or null for the font of the site. */
  title: string | null;
};

/** One more would make the first visit heavier, and each of them narrower. */
const MOST_IN_STRIP = 6;
/**
 * A phone shows this many, which styles.css says too. The others wait until a window is wide
 * enough: on a laptop they start a little later, and a phone never loads them.
 */
const IN_STRIP_ON_PHONE = 3;

export const front = (rooms: Shown[]): Page => ({
  title: 'Jonas Sergeant builds apps',
  description: 'The apps that Jonas Sergeant made, each in a look of its own.',
  body: html`<main>
  <header class="opening with-strip">
    <div class="strip">${rooms.slice(0, MOST_IN_STRIP).map(inStrip)}</div>
    <h1>Jonas Sergeant builds apps</h1>
    <p>These are mine. Each has a look of its own, and they all run on one platform that I made for them.</p>
  </header>
  ${rooms.map(room)}
</main>`,
});

const inStrip = ({ files }: Shown, index: number) =>
  html`<img src="${files.strip}" alt="" width="360" height="779" loading="${index < IN_STRIP_ON_PHONE ? 'eager' : 'lazy'}" />`;

const room = ({ entry: { id, name, sentence, code, room }, files }: Shown) => {
  // "Its story" alone says too little to someone who hears only the links.
  const link = (kind: string, text: string, address: string) =>
    html`<a class="${kind}" id="${kind}-${id}" href="${address}" aria-labelledby="${kind}-${id} name-${id}">${text}</a>`;
  return html`<section class="room room-${id}" aria-labelledby="name-${id}">
    <div class="about">
      <h2 id="name-${id}">${name}</h2>
      <p class="sentence">${sentence}</p>
      <div class="links">${link('story', 'Its story', `/${id}`)}${room.open && link('open', 'Open it', room.open)}${code && link('code', 'Code', code)}</div>
      ${room.note && html`<p class="note">${room.note}</p>`}
    </div>
    <div class="pictures">
      <div class="laptop"><img src="${files.laptop.narrow}" srcset="${files.laptop.narrow} 960w, ${files.laptop.wide} 1440w" sizes="(max-width: 50em) 50em, 66vw" alt="${room.pictures.laptop}" width="1440" height="900" loading="lazy" /></div>
      <div class="phone"><img src="${files.phone.narrow}" srcset="${files.phone.narrow} 390w, ${files.phone.wide} 780w" sizes="(max-width: 50em) 36vw, 15vw" alt="${room.pictures.phone}" width="390" height="844" loading="lazy" /></div>
    </div>
  </section>`;
};

export const nothingHere: Page = {
  title: 'Nothing here · Prism',
  description: 'This address leads nowhere.',
  body: html`<main>
  <div class="opening">
    <h1>Nothing here</h1>
    <p>This address leads nowhere. <a href="/">See the apps</a></p>
  </div>
</main>`,
};

/**
 * The colours of the rooms and the fonts of their names. They are in a file of their own,
 * because the security policy refuses styles that are written in the page.
 */
export const roomStyles = (rooms: Shown[]): string =>
  rooms
    .map(({ entry: { id, room }, files: { title } }) => {
      if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" cannot be the id of a room.`);
      if (title !== null && !/^\/files\/[a-z0-9.-]+$/.test(title))
        throw new Error(`"${title}" cannot be the address of a font.`);
      // It has one weight. Without all of them named here, a browser makes it bolder itself.
      const font = title
        ? `@font-face{font-family:"title-${id}";font-weight:100 900;font-display:swap;src:url("${title}") format("woff2")}\n`
        : '';
      const name = title ? `;--room-title:"title-${id}",var(--font-heading)` : '';
      return `${font}.room-${id}{--room-ground:${colour(room.ground)};--room-text:${colour(room.text)}${name}}\n`;
    })
    .join('');

function colour(value: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`"${value}" is not a colour as #rrggbb.`);
  return value;
}
