import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from '@vyoh/server';
import type { EntryWithRoom } from '../contract/entry.ts';
import { html } from './html.ts';
import { front, nothingHere, type Page, roomStyles } from './view.ts';

export type PagesOptions = {
  rooms: EntryWithRoom[];
  /** The `index.html` that the pages go into. Without one they have no styles. */
  template?: string | undefined;
};

// The end and not a mark in the head: the build puts the styles of the site last, and the
// colours of the rooms come after those, as in `pnpm dev`.
const HEAD = '</head>';
const BODY = '<!--body-->';
// For what starts the app without a built page: the API tests, and the command that
// writes contract.json.
const BARE = `<!doctype html><html lang="en"><head>${HEAD}<body>${BODY}</body></html>`;

/** The pages, as plain HTML that is made once and kept in memory. */
export const pages =
  ({ rooms, template }: PagesOptions) =>
  async (app: Server): Promise<void> => {
    const shell = template === undefined ? BARE : readFileSync(template, 'utf8');
    for (const place of [HEAD, BODY]) {
      if (shell.split(place).length !== 2)
        throw new Error(`${template ?? 'The bare page'} needs one ${place}.`);
    }
    const styles = roomStyles(rooms);
    // Its name changes with what is in it, so a browser may keep it.
    const hash = createHash('sha256').update(styles).digest('hex').slice(0, 12);
    const stylesAddress = `/files/rooms-${hash}.css`;
    const fill = ({ title, description, body }: Page): string => {
      const head = html`<title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="stylesheet" href="${stylesAddress}" />`;
      // Functions, because a text such as $& means something to `replace`.
      return shell.replace(HEAD, () => `${head.text}\n  ${HEAD}`).replace(BODY, () => body.text);
    };
    const frontPage = fill(front(rooms));
    const nothingHerePage = fill(nothingHere);

    app.get(stylesAddress, async (_request, reply) =>
      reply
        .type('text/css; charset=utf-8')
        .header('cache-control', 'public, max-age=31536000, immutable')
        .send(styles),
    );

    app.get('/', async (_request, reply) =>
      reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(frontPage),
    );

    // The platform gives index.html to any address that could be a page.
    app.get('/*', async (request, reply) => {
      const path = request.url.split('?', 1)[0] ?? '';
      const isFile = path.slice(path.lastIndexOf('/') + 1).includes('.');
      if (path === '/api' || path.startsWith('/api/') || isFile) return reply.callNotFound();
      return reply
        .code(404)
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-store')
        .send(nothingHerePage);
    });
  };

/**
 * Keeps the empty page away from visitors. The platform has a route for every built file,
 * so also for index.html and its compressed copies, and a second route would stop the server.
 */
export function hideTemplate(app: Server): void {
  app.addHook('onRequest', async (request, reply) => {
    // The route and not the address, which can be written in more ways.
    if (!request.routeOptions.url?.startsWith('/index.html')) return;
    // Not `callNotFound`: the platform would answer /index%2ehtml with this same file.
    return reply
      .code(404)
      .header('cache-control', 'no-store')
      .type('text/plain; charset=utf-8')
      .send('Not found\n');
  });
}
