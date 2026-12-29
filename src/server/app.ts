import { type AppOptions, createServer, type Server } from '@vyoh/server';
import { en } from 'zod/locales';
import * as z from 'zod/mini';
import pkg from '../../package.json' with { type: 'json' };
import { setHeaders } from './headers.ts';
import { hideTemplate, type PagesOptions, pages } from './pages.ts';
import { madeUpRooms } from './rooms.ts';

// zod/mini has no texts of its own: without these, a refused request only
// hears "Invalid input".
z.config(en());

export function buildApp({
  rooms = madeUpRooms,
  template,
  ...options
}: AppOptions & Partial<PagesOptions> = {}): Server {
  const app = createServer({
    name: pkg.name,
    toJsonSchema: (schema) => z.toJSONSchema(schema, { io: 'input' }),
    ...options,
  });
  setHeaders(app);
  hideTemplate(app);
  app.register(pages({ rooms, template }));
  return app;
}
