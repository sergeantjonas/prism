import type { Server } from '@vyoh/server';

const HEADERS = {
  // Not a robots.txt that shuts search engines out: they would then never see this.
  'x-robots-tag': 'noindex',
  // Only files of the site itself, and nothing that is written in the page.
  'content-security-policy':
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
};

/**
 * Puts these on every answer. Not in a hook of Fastify, because an address that it cannot
 * read, such as /%ff, gets its 400 before any hook. `app.inject` does not come past here.
 * Nor does what is no HTTP at all: Node refuses that itself, and nginx stands before it.
 */
export function setHeaders(app: Server): void {
  app.server.prependListener('request', (_request, response) => {
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
  });
}
