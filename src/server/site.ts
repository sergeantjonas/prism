import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Portfolio, storyPictures } from './folder.ts';
import { readWebp } from './media.ts';
import { modelOf } from './model.ts';
import { front, nothingHere, type Page, roomStyles, storyPage, type Told } from './view.ts';

/** All that the site says, made once and kept in memory. */
export type Site = {
  front: Page;
  /** The page of each app with a room, by its id. A Map, because `constructor` is a good id. */
  stories: ReadonlyMap<string, Page>;
  nothingHere: Page;
  /** The address of the stylesheet with the colours of the rooms. */
  styles: string;
  /** What is under `/files/`, by its name there. */
  files: ReadonlyMap<string, SiteFile>;
};
/** The picture of a link to the front. `pnpm share-picture` takes it. */
const ownPicture = readFileSync(join(import.meta.dirname, 'share.jpg'));

export type SiteFile = { type: string; body: string | Uint8Array };

/**
 * Makes the site from what the apps say. An app without a room stands in the model only. A file that
 * is among `before` too is taken from there, so a page that stays does not keep its pictures twice.
 */
export function makeSite(portfolios: readonly Portfolio[], before?: Site['files']): Site {
  const files = new Map<string, SiteFile>();
  // The name changes with what is in it, so a browser may keep the file for a year.
  const keep = (body: SiteFile['body'], type: string, ending: string, start = ''): string => {
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const name = `${start}${hash}${ending}`;
    files.set(name, before?.get(name) ?? { type, body });
    return `/files/${name}`;
  };

  const rooms = portfolios
    .flatMap(({ entry, story, files: own }): Told[] => {
      const { room } = entry;
      if (!room) return [];
      const bytesOf = (name: string) => {
        const bytes = own.get(name);
        if (!bytes) throw new Error(`${entry.id} has no ${name}.`);
        return bytes;
      };
      const picture = (name: string) => keep(bytesOf(name), 'image/webp', '.webp');
      const title = own.get('title.woff2');
      const files = {
        laptop: { wide: picture('laptop-1440.webp'), narrow: picture('laptop-960.webp') },
        phone: { wide: picture('phone-780.webp'), narrow: picture('phone-390.webp') },
        strip: picture('strip-360.webp'),
        share: keep(bytesOf('share.jpg'), 'image/jpeg', '.jpg'),
        title: title ? keep(title, 'font/woff2', '.woff2') : null,
      };
      const pictures = storyPictures(story).map(({ wide, narrow }) => {
        const size = readWebp(bytesOf(wide));
        if ('wrong' in size) throw new Error(`${entry.id} has a ${wide} that is no picture.`);
        return [wide, { wide: picture(wide), narrow: picture(narrow), ...size }] as const;
      });
      return [{ entry: { ...entry, room }, files, story, pictures: new Map(pictures) }];
    })
    // By id when two have the same number, so the order never depends on who came first.
    .sort(({ entry: a }, { entry: b }) => a.room.order - b.room.order || (a.id < b.id ? -1 : 1));

  const bare = portfolios
    .map(({ entry }) => entry)
    .filter(({ room }) => !room)
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  // Before GitHub answered for the first time there is nothing to stand on the servers.
  const model = rooms.length + bare.length > 0 ? modelOf(rooms, bare) : null;

  const styles = keep(
    roomStyles(rooms) + (model?.styles ?? ''),
    'text/css; charset=utf-8',
    '.css',
    'rooms-',
  );
  const stories = new Map(rooms.map((told) => [told.entry.id, storyPage(told)]));
  const share = keep(ownPicture, 'image/jpeg', '.jpg');
  return {
    front: front(rooms, model?.room ?? null, share),
    stories,
    nothingHere: nothingHere(share),
    styles,
    files,
  };
}
