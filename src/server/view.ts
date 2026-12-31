import type { Entry, EntryWithRoom } from '../contract/entry.ts';
import { type Html, html } from './html.ts';
import type { Block, Part } from './story.ts';

export type Page = {
  title: string;
  description: string;
  /** Null for a page that has no address of its own. */
  address: string | null;
  /** What a chat shows with a link to this page, under `/files/`. */
  picture: string;
  body: Html;
};

/** An app with a room, and the addresses of the files that its room shows. */
export type Shown = { entry: EntryWithRoom; files: RoomFiles };
export type RoomFiles = {
  laptop: { wide: string; narrow: string };
  phone: { wide: string; narrow: string };
  strip: string;
  share: string;
  /** The font of the name, or null for the font of the site. */
  title: string | null;
};

/** An app with its story, and the pictures that only the story has, by their name in it. */
export type Told = Shown & { story: Block[]; pictures: ReadonlyMap<string, StoryPicture> };
export type StoryPicture = { wide: string; narrow: string; width: number; height: number };

/** One more would make the first visit heavier, and each of them narrower. */
const MOST_IN_STRIP = 6;
/**
 * A phone shows this many, which styles.css says too. The others wait until a window is wide
 * enough: on a laptop they start a little later, and a phone never loads them.
 */
const IN_STRIP_ON_PHONE = 3;

/** `model` is its last room, from model.ts. */
export const front = (rooms: Shown[], model: Html | null, picture: string): Page => ({
  title: 'Jonas Sergeant builds apps',
  description: 'The apps that Jonas Sergeant made, each in a look of its own.',
  address: '/',
  picture,
  body: html`<main>
  <header class="opening with-strip">
    <div class="strip">${rooms.slice(0, MOST_IN_STRIP).map(inStrip)}</div>
    <h1>Jonas Sergeant builds apps</h1>
    <p>These are mine. Each has a look of its own, and they all run on one platform that I made for them.</p>
  </header>
  ${rooms.map(room)}
  ${model}
</main>`,
});

const inStrip = ({ files }: Shown, index: number) =>
  html`<img src="${files.strip}" alt="" width="360" height="779" loading="${index < IN_STRIP_ON_PHONE ? 'eager' : 'lazy'}" />`;

// "Its story" alone says too little to someone who hears only the links.
const button = (id: string, kind: string, text: string, address: string, start: string) =>
  html`<a class="${kind}" id="${start}${kind}-${id}" href="${address}" aria-labelledby="${start}${kind}-${id} ${start}name-${id}">${text}</a>`;

/** `start` is for the names in the page, because an app has its links in the model too. */
export const ways = ({ id, code, room }: Entry, start = '', withStory = false) =>
  html`${withStory && room && button(id, 'story', 'Its story', `/${id}`, start)}${room?.open && button(id, 'open', 'Open it', room.open, start)}${code && button(id, 'code', 'Code', code, start)}`;

/** The model shows it in the same size as its room, so nobody loads it twice. */
const IN_ROOM = '(max-width: 50em) 50em, 66vw';
export const laptop = (
  { entry: { room }, files }: Shown,
  loading: 'lazy' | 'eager',
  shows = room.pictures.laptop,
  sizes = IN_ROOM,
) =>
  html`<img src="${files.laptop.narrow}" srcset="${files.laptop.narrow} 960w, ${files.laptop.wide} 1440w" sizes="${sizes}" alt="${shows}" width="1440" height="900" loading="${loading}" />`;

/** Where a room is on the front, for the way back from its story. */
const placeOf = (id: string) => `room-${id}`;

const room = (shown: Shown) => {
  const { entry, files } = shown;
  const { id, name, sentence, room } = entry;
  return html`<span class="arrival arrival-${id}"></span><section class="room room-${id}" id="${placeOf(id)}" aria-labelledby="name-${id}">
    <div class="about">
      <h2 id="name-${id}">${name}</h2>
      <p class="sentence">${sentence}</p>
      <div class="links">${ways(entry, '', true)}</div>
      ${room.note && html`<p class="note">${room.note}</p>`}
    </div>
    <div class="pictures">
      <div class="laptop">${laptop(shown, 'lazy')}</div>
      <div class="phone"><img src="${files.phone.narrow}" srcset="${files.phone.narrow} 390w, ${files.phone.wide} 780w" sizes="(max-width: 50em) 36vw, 15vw" alt="${room.pictures.phone}" width="390" height="844" loading="lazy" /></div>
    </div>
  </section>`;
};

/** The page of one app, on the ground of its room. */
export const storyPage = (told: Told): Page => {
  const { entry, files, story, pictures } = told;
  const { id, name, sentence, code, room } = entry;
  const back = `/#${placeOf(id)}`;
  return {
    title: `${name} · Prism`,
    description: sentence,
    address: `/${id}`,
    picture: files.share,
    body: html`<main class="telling room-${id}">
  <a class="back" href="${back}">All apps</a>
  <header>
    <h1 id="name-${id}">${name}</h1>
    <p class="sentence">${sentence}</p>
    ${(room.open || code) && html`<div class="links">${ways(entry)}</div>`}
    ${room.note && html`<p class="note">${room.note}</p>`}
  </header>
  ${laptop(told, 'eager', room.pictures.laptop, WIDE)}
  <div class="text">${story.map((block) => blockOf(block, pictures))}</div>
  <a class="back" href="${back}">See the other apps</a>
</main>`,
  };
};
/** As wide as the page, less its edges. The styles stop it at 80rem. */
const WIDE = '(max-width: 88em) 92vw, 80em';

function blockOf(block: Block, pictures: Told['pictures']): Html {
  switch (block.kind) {
    case 'heading':
      return html`<h2>${block.parts.map(partOf)}</h2>`;
    case 'paragraph':
      return html`<p>${block.parts.map(partOf)}</p>`;
    case 'list':
      return html`<ul>${block.items.map((item) => html`<li>${item.map(partOf)}</li>`)}</ul>`;
    case 'picture': {
      const picture = pictures.get(block.file);
      if (!picture) throw new Error(`A story has no ${block.file}.`);
      const { wide, narrow, width, height } = picture;
      return html`<img src="${narrow}" srcset="${narrow} 780w, ${wide} 1440w" sizes="${WIDE}" alt="${block.shows}" width="${width}" height="${height}" loading="lazy" />`;
    }
  }
}

function partOf(part: Part): Html {
  switch (part.kind) {
    case 'text':
      return html`${part.text}`;
    case 'bold':
      return html`<strong>${part.text}</strong>`;
    case 'italic':
      return html`<em>${part.text}</em>`;
    case 'code':
      return html`<code>${part.text}</code>`;
    case 'link':
      return html`<a href="${part.address}">${part.text}</a>`;
  }
}

export const nothingHere = (picture: string): Page => ({
  title: 'Nothing here · Prism',
  description: 'This address leads nowhere.',
  address: null,
  picture,
  body: html`<main>
  <div class="opening">
    <h1>Nothing here</h1>
    <p>This address leads nowhere. <a href="/">See the apps</a></p>
  </div>
</main>`,
});

/**
 * The colours of the rooms, the fonts of their names, and what moves their pictures. They are in
 * a file of their own, because the security policy refuses styles that are written in the page.
 */
export const roomStyles = (rooms: Shown[]): string =>
  // The marker is no parent of its room, so `main` passes on what each of them measures.
  `main{timeline-scope:${rooms.map(({ entry }) => `--arrival-${entry.id}`).join() || 'none'}}\n${rooms
    .map(({ entry: { id, room }, files: { title } }) => {
      if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" cannot be the id of a room.`);
      if (title !== null && !/^\/files\/[a-z0-9.-]+$/.test(title))
        throw new Error(`"${title}" cannot be the address of a font.`);
      // It has one weight. Without all of them named here, a browser makes it bolder itself.
      const font = title
        ? `@font-face{font-family:"title-${id}";font-weight:100 900;font-display:swap;src:url("${title}") format("woff2")}\n`
        : '';
      const name = title ? `;--room-title:"title-${id}",var(--font-heading)` : '';
      const colours = `{--room-ground:${colour(room.ground)};--room-text:${colour(room.text)}${name}}\n`;
      const arrival = `.arrival-${id}{view-timeline-name:--arrival-${id}}\n.room-${id}{--arrival:--arrival-${id}}\n`;
      // The body has them too on the page of a story, for what a phone shows past the ends of it.
      // A rule of its own, because a browser that cannot read `:has` skips all of a rule with it.
      return `${font}.room-${id}${colours}body:has(>.room-${id})${colours}${arrival}`;
    })
    .join('')}`;

function colour(value: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`"${value}" is not a colour as #rrggbb.`);
  return value;
}
