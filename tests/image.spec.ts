import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { readJpeg } from '../src/server/media.ts';
import { modelOf } from '../src/server/model.ts';
import { front, roomStyles, type Shown } from '../src/server/view.ts';
import { shownRoom } from './made-up.ts';

// What a deploy, a browser's cache and a search engine rely on, asked of the built image.
// The other tests of the server have a small copy of the page and not the real one.

test('/health names the commit and the deploy number that run', async ({ request }) => {
  const response = await request.get('/health');

  expect(await response.json()).toEqual({
    status: 'ok',
    commit: process.env.EXPECTED_COMMIT,
    deployNumber: Number(process.env.EXPECTED_DEPLOY_NUMBER),
  });
});

test('the page is checked on every visit, and its files are kept', async ({ request }) => {
  const page = await request.get('/');
  expect(page.headers()).toMatchObject({ 'cache-control': 'no-cache' });

  const files = [...(await page.text()).matchAll(/["\s](\/(?:assets|files)\/[^"\s,]+)/g)];
  const addresses = files.map(([, address = '']) => address);
  // The font, the styles and the colours of the rooms, the script, and the pictures.
  for (const ending of ['.woff2', '.css', '.js', '.webp'])
    expect(addresses.join(' ')).toContain(ending);
  for (const address of addresses) {
    const file = await request.get(address);
    expect(file.status(), address).toBe(200);
    expect(file.headers(), address).toMatchObject({
      'cache-control': expect.stringContaining('immutable'),
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
    });
  }
});

test('every page names a picture for who shares its link, and that picture answers', async ({
  request,
}) => {
  const named: string[] = [];
  for (const path of ['/', '/lantern', '/ebb', '/nothing-here']) {
    const text = await (await request.get(path)).text();
    const [, picture = ''] =
      /property="og:image" content="https:\/\/prism\.vyoh\.gg([^"]+)"/.exec(text) ?? [];
    const file = await request.get(picture);
    expect(file.status(), path).toBe(200);
    expect(file.headers()['content-type']).toBe('image/jpeg');
    expect(readJpeg(await file.body())).toEqual({ width: 1200, height: 630 });
    named.push(picture);
  }
  expect(new Set(named).size).toBe(3);
});

test('no answer is for search engines', async ({ request }) => {
  const kinds = {
    '/': 200,
    '/lantern': 200,
    '/favicon.svg': 200,
    '/health': 200,
    '/nothing-here': 404,
    '/index.html': 404,
    '/assets/missing.js': 404,
    '/api/nothing-here': 404,
    '/%ff': 400,
  };
  for (const [address, status] of Object.entries(kinds)) {
    const response = await request.get(address);
    expect(response.status(), address).toBe(status);
    expect(response.headers()['x-robots-tag'], address).toBe('noindex');
  }
});

test('ten rooms with the longest texts are at most 30 kB of HTML, styles and script', async ({
  request,
}) => {
  const text = await (await request.get('/')).text();
  const own = [...text.matchAll(/"(\/assets\/[^"]+\.(?:css|js))"/g)];
  expect(own).toHaveLength(2);
  const files = await Promise.all(
    own.map(async ([, address = '']) => (await request.get(address)).text()),
  );

  // Letters without any order, because the same text ten times would be as small as once.
  let seed = 1;
  const letters = (length: number) =>
    Array.from({ length }, () => {
      seed = (seed * 48271) % 2147483647;
      return (seed % 36).toString(36);
    }).join('');
  const address = (start: string) => start + letters(300 - start.length);
  const rooms = Array.from({ length: 10 }, (): Shown => {
    const file = () => `/files/${letters(16)}.webp`;
    return {
      entry: {
        ...shownRoom.entry,
        id: letters(24),
        name: letters(24),
        sentence: letters(100),
        code: address('https://github.com/sergeantjonas/'),
        room: {
          ...shownRoom.entry.room,
          open: address('https://'),
          note: letters(320),
          pictures: { laptop: letters(200), phone: letters(200) },
        },
      },
      files: {
        laptop: { wide: file(), narrow: file() },
        phone: { wide: file(), narrow: file() },
        strip: file(),
        share: file(),
        title: `/files/${letters(16)}.woff2`,
      },
    };
  });
  // The head of the page counts too, and the rooms that it has now come on top.
  const model = modelOf(rooms, []);
  const parts = [
    text,
    front(rooms, model.room, '').body.text,
    roomStyles(rooms),
    model.styles,
    ...files,
  ];
  const bytes = parts.reduce((sum, part) => sum + gzipSync(part).length, 0);
  expect(bytes).toBeLessThanOrEqual(30_000);
});
