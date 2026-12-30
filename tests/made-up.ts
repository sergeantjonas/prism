import { readMadeUp } from '../src/server/rooms.ts';
import type { Shown } from '../src/server/view.ts';

const lantern = readMadeUp().find(({ entry }) => entry.id === 'lantern')?.entry;
if (!lantern?.room) throw new Error('There is no Lantern with a room.');

/** A good room as the page gets it, for a test to change. */
export const shownRoom: Shown = {
  entry: { ...lantern, room: lantern.room },
  files: {
    laptop: { wide: '/files/a.webp', narrow: '/files/b.webp' },
    phone: { wide: '/files/c.webp', narrow: '/files/d.webp' },
    strip: '/files/e.webp',
    share: '/files/g.jpg',
    title: '/files/f.woff2',
  },
};
