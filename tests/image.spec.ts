import { expect, test } from '@playwright/test';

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

  const files = [...(await page.text()).matchAll(/"(\/(?:assets|files)\/[^"]+)"/g)];
  // The font, the styles, and the colours of the rooms.
  expect(files).toHaveLength(3);
  for (const [, address = ''] of files) {
    const file = await request.get(address);
    expect(file.status(), address).toBe(200);
    expect(file.headers(), address).toMatchObject({
      'cache-control': expect.stringContaining('immutable'),
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
    });
  }
});

test('no answer is for search engines', async ({ request }) => {
  const kinds = {
    '/': 200,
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
