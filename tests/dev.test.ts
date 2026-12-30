import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createServer } from 'vite';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';

// What `pnpm dev` shows: Vite in front of the server, with the index.html that is not built.
const root = join(import.meta.dirname, '..');
const app = buildApp({ logger: false, template: join(root, 'index.html') });
let close = async () => {};
let address = '';

beforeAll(async () => {
  await app.listen({ host: '127.0.0.1', port: 0 });
  process.env.PORT = String((app.server.address() as AddressInfo).port);
  // After PORT is set, because vite.config.ts reads it when Vite loads that.
  const vite = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'silent',
    // A folder of its own, because `pnpm dev` can run beside this.
    cacheDir: 'node_modules/.vite-test',
    server: { host: '127.0.0.1', port: 0, hmr: false, ws: false },
  });
  await vite.listen();
  close = () => vite.close();
  address = vite.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? '';
});
afterAll(async () => {
  await close();
  await app.close();
});

test('shows the rooms, and what is not there as the server does', async () => {
  const front = await fetch(`${address}/`);
  const body = await front.text();
  expect(front.headers.get('x-robots-tag')).toBe('noindex');
  expect(front.headers.get('content-security-policy')).toBeNull();
  expect(body).toContain('Lantern');
  expect(body).toContain('/@vite/client');
  const [styles = ''] = /\/files\/rooms-[0-9a-f]+\.css/.exec(body) ?? [];
  expect((await fetch(address + styles)).status).toBe(200);

  const slash = await fetch(`${address}/lantern/`, { redirect: 'manual' });
  expect(slash.status).toBe(308);
  expect(slash.headers.get('location')).toBe('/lantern');

  const nothing = await fetch(`${address}/nothing`);
  expect(nothing.status).toBe(404);
  expect(await nothing.text()).toContain('Nothing here');
  for (const path of ['/index.html', '/nothing.html', '/v1.2']) {
    const missing = await fetch(address + path);
    expect(missing.status, path).toBe(404);
    expect(await missing.text(), path).not.toContain('<!--body-->');
  }
});

test('leaves the addresses of Vite alone', async () => {
  const response = await fetch(`${address}/__open-in-editor`);
  expect(await response.text()).not.toContain('Nothing here');
});
