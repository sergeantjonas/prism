import { type AppOptions, createServer, type Server } from '@vyoh/server';
import { openDatabase } from '@vyoh/server/database';
import { en } from 'zod/locales';
import * as z from 'zod/mini';
import pkg from '../../package.json' with { type: 'json' };
import { apps, type CollectingOptions } from './collecting.ts';
import * as schema from './db/schema.ts';
import type { Portfolio } from './folder.ts';
import { setHeaders } from './headers.ts';
import { hideTemplate, openPages } from './pages.ts';

// zod/mini has no texts of its own: without these, a refused request only
// hears "Invalid input".
z.config(en());

type Options = AppOptions & {
  /** The `index.html` that the pages go into. */
  template?: string;
  /** What a test shows in the place of the apps. */
  portfolios?: readonly Portfolio[];
  collecting?: CollectingOptions;
};

export function buildApp({ portfolios, template, collecting, ...options }: Options = {}): Server {
  const app = createServer({
    name: pkg.name,
    toJsonSchema: (schema) => z.toJSONSchema(schema, { io: 'input' }),
    ...options,
  });
  const db = openDatabase(app, schema);
  setHeaders(app);
  hideTemplate(app);
  const real = apps(app, db, collecting ?? {});
  const pages = openPages({ read: portfolios ? async () => portfolios : real.read, template });
  app.register(pages.routes);
  app.register(real.collecting(pages));
  return app;
}
