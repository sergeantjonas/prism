import { setTimeout as sleep } from 'node:timers/promises';
import { defineConfig, type Plugin } from 'vite';

// `pnpm dev` picks a free port for the server, so two projects can run at once.
const server = `http://127.0.0.1:${process.env.PORT || 3000}`;

/** In `pnpm dev`, asks the server for each page. Vite would show index.html without a room. */
function pagesFromServer(): Plugin {
  return {
    name: 'pages-from-server',
    apply: 'serve',
    configureServer(vite) {
      vite.middlewares.use(async (request, response, next) => {
        const path = request.url?.split('?', 1)[0] ?? '/';
        const reads = request.method === 'GET' || request.method === 'HEAD';
        // What begins with @ or __ is Vite's own.
        const isPage = /^\/(?!@|__|(api|health)(\/|$))/.test(path) && !/\.[^/]*$/.test(path);
        if (!reads || (!isPage && path !== '/index.html')) return next();
        try {
          const answer = await ask(path);
          const text = await answer.text();
          const isHtml = answer.headers.get('content-type')?.startsWith('text/html');
          const body = isHtml ? await vite.transformIndexHtml(path, text) : text;
          // Vite writes scripts of its own in the page, which the policy refuses.
          const leftOut = [
            'content-security-policy',
            'content-length',
            'content-encoding',
            'transfer-encoding',
            'connection',
            'keep-alive',
          ];
          for (const [name, value] of answer.headers) {
            if (!leftOut.includes(name)) response.setHeader(name, value);
          }
          response.writeHead(answer.status).end(body);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

/** Waits for a server that is still starting, as after every change in its code. */
async function ask(path: string): Promise<Response> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await fetch(server + path, { redirect: 'manual' });
    } catch (error) {
      if (tries === 50) throw error;
      await sleep(100);
    }
  }
}

export default defineConfig({
  // Vite would otherwise answer a missing file with index.html, without a room.
  appType: 'custom',
  plugins: [pagesFromServer()],
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    // The first ones that know `light-dark()`, which Vite otherwise rewrites. The plugin of
    // @vyoh/ui does the same, and also puts a script in the page that one mode does not need.
    cssTarget: ['chrome123', 'firefox128', 'safari17.5'],
    // The security policy refuses a file that is written in the styles as text.
    assetsInlineLimit: 0,
  },
  server: {
    // In development Vite serves the styles and passes the rest on to Fastify.
    // Written out, because the short form gives the server another host than the page has.
    // It then takes a change from a phone in the same network for one from another site.
    proxy: {
      '/api': { target: server },
      '/health': { target: server },
      '/files': { target: server },
    },
  },
});
