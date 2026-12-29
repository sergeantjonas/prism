import { createHash } from 'node:crypto';
import type { Portfolio } from './folder.ts';
import { front, nothingHere, type Page, roomStyles, type Shown } from './view.ts';

/** All that the site says, made once and kept in memory. */
export type Site = {
  front: Page;
  nothingHere: Page;
  /** The address of the stylesheet with the colours of the rooms. */
  styles: string;
  /** What is under `/files/`, by its name there. */
  files: ReadonlyMap<string, SiteFile>;
};
export type SiteFile = { type: string; body: string | Uint8Array };

/** Makes the site from what the apps say. An app without a room is not on the front. */
export function makeSite(portfolios: readonly Portfolio[]): Site {
  const files = new Map<string, SiteFile>();
  // The name changes with what is in it, so a browser may keep the file for a year.
  const keep = (body: SiteFile['body'], type: string, ending: string, start = ''): string => {
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const name = `${start}${hash}${ending}`;
    files.set(name, { type, body });
    return `/files/${name}`;
  };

  const rooms = portfolios
    .flatMap(({ entry, files: own }): Shown[] => {
      const { room } = entry;
      if (!room) return [];
      const picture = (name: string) => {
        const bytes = own.get(name);
        if (!bytes) throw new Error(`${entry.id} has no ${name}.`);
        return keep(bytes, 'image/webp', '.webp');
      };
      const title = own.get('title.woff2');
      const shown = {
        laptop: { wide: picture('laptop-1440.webp'), narrow: picture('laptop-960.webp') },
        phone: { wide: picture('phone-780.webp'), narrow: picture('phone-390.webp') },
        strip: picture('strip-360.webp'),
        title: title ? keep(title, 'font/woff2', '.woff2') : null,
      };
      return [{ entry: { ...entry, room }, files: shown }];
    })
    // By id when two have the same number, so the order never depends on who came first.
    .sort(({ entry: a }, { entry: b }) => a.room.order - b.room.order || (a.id < b.id ? -1 : 1));

  const styles = keep(roomStyles(rooms), 'text/css; charset=utf-8', '.css', 'rooms-');
  return { front: front(rooms), nothingHere, styles, files };
}
