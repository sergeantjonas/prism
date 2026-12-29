import { join } from 'node:path';
import type { EntryWithRoom } from '../contract/entry.ts';
import { loadPortfolio } from './folder.ts';

const folder = join(import.meta.dirname, 'made-up/lantern/portfolio');
const { entry } = loadPortfolio(folder);
if (!entry.room) throw new Error('Lantern needs a room.');

/** No real app: it stands here until the apps bring their own. */
export const madeUpRooms: EntryWithRoom[] = [{ ...entry, room: entry.room }];
