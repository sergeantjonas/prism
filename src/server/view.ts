import type { EntryWithRoom } from '../contract/entry.ts';
import { type Html, html } from './html.ts';

export type Page = { title: string; description: string; body: Html };

export const front = (rooms: EntryWithRoom[]): Page => ({
  title: 'Jonas Sergeant builds apps',
  description: 'The apps that Jonas Sergeant made, each in a look of its own.',
  body: html`<main>
  <header class="opening">
    <h1>Jonas Sergeant builds apps</h1>
    <p>These are mine. Each has a look of its own, and they all run on one platform that I made for them.</p>
  </header>
  ${rooms.map(room)}
</main>`,
});

const room = ({
  id,
  name,
  sentence,
}: EntryWithRoom) => html`<section class="room room-${id}" aria-labelledby="name-${id}">
    <h2 id="name-${id}">${name}</h2>
    <p>${sentence}</p>
  </section>`;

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
 * The colours of the rooms. They are in a file of their own, because the security policy
 * refuses styles that are written in the page.
 */
export const roomStyles = (rooms: EntryWithRoom[]): string =>
  rooms
    .map(({ id, room: { ground, text } }) => {
      if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" cannot be the id of a room.`);
      return `.room-${id}{--room-ground:${colour(ground)};--room-text:${colour(text)}}\n`;
    })
    .join('');

function colour(value: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`"${value}" is not a colour as #rrggbb.`);
  return value;
}
