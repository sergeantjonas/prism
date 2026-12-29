import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { checkLook } from '@vyoh/ui/test';

// The page of one app. Lantern has the longest story of the made-up ones, with a picture.

const windows = [
  { name: 'a laptop', width: 1440, height: 900, text: '100%' },
  { name: 'a phone', width: 390, height: 844, text: '100%' },
  { name: 'a phone on its side', width: 844, height: 390, text: '100%' },
  { name: 'a laptop with large text', width: 1280, height: 720, text: '200%' },
  { name: 'a phone with large text', width: 390, height: 844, text: '200%' },
];

/** Whether the room of an app is at the top of the window, with no other room over it. */
const isAt = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const room = document.getElementById(`room-${id}`);
    if (!room || Math.abs(room.getBoundingClientRect().top) > 1) return false;
    // The one that slides over it comes from below.
    const last = Math.min(room.offsetHeight, innerHeight) - 2;
    return room.contains(document.elementFromPoint(innerWidth / 2, last));
  }, id);

for (const { name, width, height, text } of windows) {
  test(`a story can be read on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // One with everything that a story can have, and one with the longest name.
    for (const id of ['lantern', 'every-recipe-grandma-had']) {
      await page.goto(`/${id}`);
      const found = await page.evaluate(async (size) => {
        const root = document.documentElement;
        root.style.fontSize = size;
        await document.fonts.ready;
        const measure = document.createElement('canvas').getContext('2d');
        const longest = [...document.querySelectorAll('.text p, .text li')].map((element) => {
          const { font, width } = getComputedStyle(element);
          if (measure) measure.font = font;
          const letter =
            (measure?.measureText('the lamp goes off when all are in').width ?? 0) / 33;
          return Number.parseFloat(width) / letter;
        });
        return {
          tooWide: root.scrollWidth - root.clientWidth,
          signs: Math.max(...longest),
          outside: [...document.querySelectorAll('main *')].filter((element) => {
            const { left, right } = element.getBoundingClientRect();
            return left < 0 || right > innerWidth;
          }).length,
        };
      }, text);
      expect(found).toMatchObject({ tooWide: 0, outside: 0 });
      expect(found.signs).toBeLessThanOrEqual(80);
    }
  });

  test(`the way back lands at the room of the story on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // Before anything is drawn, as the setting of a browser is.
    await page.addInitScript((size) => {
      new MutationObserver((_, watch) => {
        if (!document.documentElement) return;
        document.documentElement.style.fontSize = size;
        watch.disconnect();
      }).observe(document, { childList: true });
    }, text);
    for (const id of ['lantern', 'polder', 'verso']) {
      await page.goto(`/${id}`);
      await page.getByRole('link', { name: 'All apps' }).click();
      await expect(page).toHaveURL(`/#room-${id}`);
      await expect.poll(() => isAt(page, id), id).toBe(true);
      const size = text === '200%' ? '32px' : '16px';
      await expect(page.locator('html')).toHaveCSS('font-size', size);
    }
  });
}

test('the keyboard goes from a room to its story, and back to that room', async ({ page }) => {
  await page.goto('/');
  await page.locator('#story-polder').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/polder');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Polder');
  await page.getByRole('link', { name: 'See the other apps' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/#room-polder');
  await expect.poll(() => isAt(page, 'polder')).toBe(true);
});

test('a story of a dark room can be read on paper, which has no ground', async ({ page }) => {
  await page.goto('/ebb');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.text p').first()).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('without the script a story is whole, and leads back to its room', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort());
  await page.goto('/lantern');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Why',
    'What was hard',
    'What I chose',
  ]);
  await page.getByRole('link', { name: 'All apps' }).click();
  await expect.poll(() => isAt(page, 'lantern')).toBe(true);
});

test('a story shows its own picture, on the ground of its room, and nothing is refused', async ({
  page,
}) => {
  const refused: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') refused.push(message.text());
  });
  await page.goto('/lantern');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(242, 184, 75)');
  const picture = page.getByRole('img', { name: /^A week of evenings/ });
  await picture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(refused).toEqual([]);
});

test('a story has a look that everyone can read, and no accessibility errors', async ({ page }) => {
  for (const id of ['lantern', 'ebb']) {
    await page.goto(`/${id}`);
    expect(await checkLook(page)).toEqual([]);
    const { violations, incomplete } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
    expect(incomplete.flatMap(({ nodes }) => nodes.map(({ html }) => html))).toEqual([]);
  }
});
