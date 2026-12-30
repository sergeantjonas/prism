import { readFileSync } from 'node:fs';
import type { Server } from '@vyoh/server';
import type { FastifyReply } from 'fastify';
import { codeOf } from './collect.ts';
import type { Portfolio } from './folder.ts';
import { html } from './html.ts';
import { makeSite, type Site } from './site.ts';
import type { Page } from './view.ts';

export type PagesOptions = {
  /** Reads the apps, also when they changed. */
  read: () => Promise<readonly Portfolio[]>;
  /** The `index.html` that the pages go into. Without one they have no styles. */
  template?: string | undefined;
};

/** The pages as they are now. */
export type Pages = {
  /** Reads the apps the first time that someone asks, and again when that failed. */
  current: () => Promise<Made>;
  /** Makes all pages again. When that fails, those of before stay. */
  reload: () => Promise<Made>;
};
type Made = {
  front: string;
  /** By the id of the app, which is its address. */
  stories: ReadonlyMap<string, string>;
  nothingHere: string;
  files: Site['files'];
};

/**
 * A chat asks for the picture of a link itself, so it needs the whole address. It is that of
 * `platform.jsonc`, also on a laptop.
 */
const HOME = 'https://prism.vyoh.gg';

/** Whoever opened the page just before a change still loads the pictures of that page. */
const KEEP_OLD_MS = 10 * 60_000;

// The end and not a mark in the head: the build puts the styles of the site last, and the
// colours of the rooms come after those, as in `pnpm dev`.
const HEAD = '</head>';
const BODY = '<!--body-->';
// For what starts the app without a built page: the API tests, and the command that
// writes contract.json.
const BARE = `<!doctype html><html lang="en"><head>${HEAD}<body>${BODY}</body></html>`;

/** Makes the pages as plain HTML, and keeps them in memory until the apps change. */
export function openPages({ read, template }: PagesOptions) {
  let made: Made | undefined;
  let before: Site['files'] | undefined;
  let forgetBefore: NodeJS.Timeout | undefined;
  let making: Promise<Made> | undefined;

  const readShell = (): string => {
    const shell = template === undefined ? BARE : readFileSync(template, 'utf8');
    for (const place of [HEAD, BODY]) {
      if (shell.split(place).length !== 2)
        throw new Error(`${template ?? 'The bare page'} needs one ${place}.`);
    }
    return shell;
  };

  const make = async (): Promise<Made> => {
    const site = makeSite(await read(), made?.files);
    const shell = readShell();
    const fill = ({ title, description, address, picture, body }: Page): string => {
      const head = html`<title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Prism" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    ${address && html`<meta property="og:url" content="${HOME}${address}" />`}
    <meta property="og:image" content="${HOME}${picture}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="stylesheet" href="${site.styles}" />`;
      // Functions, because a text such as $& means something to `replace`.
      return shell.replace(HEAD, () => `${head.text}\n  ${HEAD}`).replace(BODY, () => body.text);
    };
    const next: Made = {
      front: fill(site.front),
      stories: new Map([...site.stories].map(([id, page]) => [id, fill(page)])),
      nothingHere: fill(site.nothingHere),
      files: site.files,
    };
    clearTimeout(forgetBefore);
    // What was taken down has to be gone at once.
    const ids = [...(made?.stories.keys() ?? [])];
    before = ids.every((id) => next.stories.has(id)) ? made?.files : undefined;
    forgetBefore = setTimeout(() => {
      before = undefined;
    }, KEEP_OLD_MS).unref();
    made = next;
    return next;
  };

  // One after another, so an older reading never takes the place of a newer one.
  const reload = (): Promise<Made> => {
    const next = making ? making.then(make, make) : make();
    making = next;
    const done = () => {
      if (making === next) making = undefined;
    };
    next.then(done, done);
    return next;
  };
  const current = async (): Promise<Made> => made ?? (await (making ?? reload()));

  const routes = async (app: Server): Promise<void> => {
    readShell();
    let isFailing = false;
    const ask = async (reply: FastifyReply): Promise<Made | undefined> => {
      try {
        const now = await current();
        isFailing = false;
        return now;
      } catch (error) {
        // Every visitor gets here while the database is away, so only the first is in the log.
        if (!isFailing) app.log.error({ code: codeOf(error) }, 'the apps cannot be read');
        isFailing = true;
        reply
          .code(503)
          .header('cache-control', 'no-store')
          .header('retry-after', '5')
          .type('text/plain; charset=utf-8')
          .send('Not ready yet. Try again in a moment.\n');
        return undefined;
      }
    };
    // So the first visitor does not wait for it. When it fails, the next visitor tries again.
    app.addHook('onListen', async () => {
      current().catch(() => {});
    });
    app.addHook('onClose', async () => clearTimeout(forgetBefore));

    app.get<{ Params: { name: string } }>('/files/:name', async (request, reply) => {
      const now = await ask(reply);
      if (!now) return reply;
      const { name } = request.params;
      const file = now.files.get(name) ?? before?.get(name);
      if (!file) return reply.callNotFound();
      return reply
        .type(file.type)
        .header('cache-control', 'public, max-age=31536000, immutable')
        .send(file.body);
    });

    app.get('/', async (_request, reply) => {
      const now = await ask(reply);
      if (!now) return reply;
      return reply
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-cache')
        .send(now.front);
    });

    // The platform gives index.html to any address that could be a page.
    app.get('/*', async (request, reply) => {
      const path = request.url.split('?', 1)[0] ?? '';
      const isFile = path.slice(path.lastIndexOf('/') + 1).includes('.');
      if (path === '/api' || path.startsWith('/api/') || isFile) return reply.callNotFound();
      const now = await ask(reply);
      if (!now) return reply;
      // Not a route for each app, because Fastify takes no new ones once it runs.
      const story = now.stories.get(path.slice(1));
      if (story !== undefined) {
        return reply
          .type('text/html; charset=utf-8')
          .header('cache-control', 'no-cache')
          .send(story);
      }
      // Someone types or pastes a link that way. Only the id of an app goes in the address, and
      // the form allows no slash in one, so this never leads to another site.
      const id = path.endsWith('/') ? path.slice(1, -1) : '';
      if (now.stories.has(id)) {
        return reply.header('cache-control', 'no-cache').redirect(`/${id}`, 308);
      }
      return reply
        .code(404)
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-store')
        .send(now.nothingHere);
    });
  };
  return { current, reload, routes };
}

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
