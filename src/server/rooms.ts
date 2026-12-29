import type { Room } from '../contract/room.ts';

/** No real app: it stands here until the apps bring their own. */
export const madeUpRooms: Room[] = [
  {
    id: 'lantern',
    name: 'Lantern',
    sentence: 'Keeps the light on for whoever comes home last.',
    ground: '#f2b84b',
    text: '#1c1408',
  },
];
