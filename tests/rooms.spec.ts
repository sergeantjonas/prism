import { expect, type Page, test } from '@playwright/test';
import { contrast } from '../src/contract/entry.ts';

// The rooms slide over each other, and that can hide things. The project "phone" runs all of
// this in WebKit and "desktop" in Chromium, so the sizes stand here and not in the projects.

const windows = [
  { name: 'a laptop', width: 1440, height: 900, text: '100%' },
  { name: 'a phone', width: 390, height: 844, text: '100%' },
  { name: 'a phone on its side', width: 844, height: 390, text: '100%' },
  { name: 'a low window', width: 1280, height: 500, text: '100%' },
  { name: 'a laptop with large text', width: 1280, height: 720, text: '200%' },
  { name: 'a phone with large text', width: 390, height: 844, text: '200%' },
];

async function open(page: Page, { width, height, text }: (typeof windows)[number]) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.evaluate(async (size) => {
    document.documentElement.style.fontSize = size;
    await document.fonts.ready;
  }, text);
  await drawn(page);
}

/** Two frames: one for the script that measures the rooms, and one to draw what it did. */
const drawn = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

for (const size of windows) {
  test.describe(() => {
    // Only places count here. The project "phone" draws nine times as many pixels, and with those
    // the frames after all the buttons together took GitHub's machine almost the whole time limit.
    test.use({ deviceScaleFactor: 1 });

    test(`no button with the focus is covered on ${size.name}`, async ({ page }) => {
      await open(page, size);
      const covered = await page.evaluate(async () => {
        const links = [...document.querySelectorAll<HTMLElement>('.links a')].filter((link) =>
          link.checkVisibility(),
        );
        const frames = () =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const isCovered = (link: HTMLElement) => {
          const { x, y, width, height } = link.getBoundingClientRect();
          // Each corner, just inside the round of it.
          return [
            [x + 6, y + 6],
            [x + width - 6, y + 6],
            [x + 6, y + height - 6],
            [x + width - 6, y + height - 6],
          ].some(([x = 0, y = 0]) => !link.contains(document.elementFromPoint(x, y)));
        };
        const found: string[] = [];
        for (const [way, order] of [
          ['forward', links],
          ['back', [...links].reverse()],
        ] as const) {
          scrollTo(0, way === 'forward' ? 0 : document.documentElement.scrollHeight);
          await frames();
          for (const link of order) {
            link.focus();
            await frames();
            if (!link.matches(':focus-visible') || isCovered(link))
              found.push(`${way}: ${link.id}`);
          }
        }
        return { rooms: links.filter((link) => link.closest('.room')).length, found };
      });
      expect(covered).toEqual({ rooms: 16, found: [] });
    });
  });

  test(`no room is cut off or too wide on ${size.name}`, async ({ page }) => {
    await open(page, size);
    const rooms = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.opening, .room, .model')].map((room) => {
        const edge = room.getBoundingClientRect();
        const texts = [...room.querySelectorAll('h1, h2, h3, h4, p, a')].filter((text) =>
          text.checkVisibility(),
        );
        return {
          name: room.className,
          slides: getComputedStyle(room).position === 'sticky',
          fits: room.offsetHeight <= innerHeight + 1,
          // The room clips what is outside it, so a text there would be lost.
          lost: texts.filter((text) => {
            const { left, right, top, bottom } = text.getBoundingClientRect();
            const outside = left < edge.left || right > edge.right;
            return outside || top < edge.top || bottom > edge.bottom;
          }).length,
        };
      }),
    );
    expect(rooms).toHaveLength(8);
    for (const { name, slides, fits, lost } of rooms) {
      expect(slides, name).toBe(size.height >= 620 && fits);
      expect(lost, name).toBe(0);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test(`the name can be read on a strip of white pictures on ${size.name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, size);
    const place = await page.evaluate(() => {
      for (const picture of document.querySelectorAll<HTMLElement>('.strip img')) {
        // Chromium then makes them wider than they are, and white still covers the whole strip.
        picture.removeAttribute('src');
        picture.style.background = 'white';
      }
      const name = document.querySelector('h1') as HTMLElement;
      name.style.visibility = 'hidden';
      const { x, y, width, height } = name.getBoundingClientRect();
      return { x, y, width, height };
    });
    const png = await page.screenshot({ clip: place, scale: 'css' });
    const lightest = await page.evaluate(
      async (bytes) => {
        const picture = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
        const canvas = new OffscreenCanvas(picture.width, picture.height);
        const pen = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        pen.drawImage(picture, 0, 0);
        const { data } = pen.getImageData(0, 0, picture.width, picture.height);
        let [most, colour] = [-1, ''];
        for (let at = 0; at < data.length; at += 4) {
          const parts = [...data.slice(at, at + 3)];
          const sum = parts.reduce((total, part) => total + part, 0);
          if (sum <= most) continue;
          most = sum;
          colour = `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
        }
        return colour;
      },
      [...png],
    );
    expect(contrast('#ffffff', lightest), lightest).toBeGreaterThanOrEqual(4.5);
  });
}

/** The room in which the page stands, and how much of it is past the top of the window. */
const standing = (page: Page) =>
  page.evaluate(() => {
    let top = 0;
    for (const room of document.querySelectorAll<HTMLElement>('.opening, .room, .model')) {
      const { height } = room.getBoundingClientRect();
      if (scrollY < top + height) return { room: room.id, past: (scrollY - top) / height };
      top += height;
    }
    throw new Error('The page stands below its last room.');
  });

/** Puts the page 40% into the sixth of its eight rooms. */
async function goLow(page: Page) {
  await page.evaluate(() => {
    const heights = [...document.querySelectorAll('.opening, .room, .model')].map(
      (room) => room.getBoundingClientRect().height,
    );
    const above = heights.slice(0, 5).reduce((sum, height) => sum + height, 0);
    scrollTo(0, above + 0.4 * (heights[5] ?? 0));
  });
  await drawn(page);
  return standing(page);
}

test.describe(() => {
  // With a finger the rooms keep their height, in both engines.
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

  // Firefox on an iPhone makes the window itself lower and higher when its bars come and go. The
  // rooms do not slide in the lowest of these, and would if its higher window counted.
  for (const [low, high] of [
    [731, 855],
    [560, 684],
  ] as const)
    test(`the bars of a phone move nothing in a window ${low} high`, async ({ page }) => {
      await open(page, { name: '', width: 430, height: low, text: '100%' });
      const { room } = await goLow(page);
      const rooms = () =>
        page.evaluate(() => ({
          scrolled: scrollY,
          rooms: [...document.querySelectorAll('.opening, .room, .model')].map((room) => ({
            height: room.getBoundingClientRect().height,
            position: getComputedStyle(room).position,
          })),
        }));
      const before = await rooms();
      for (const height of [high, low]) {
        await page.setViewportSize({ width: 430, height });
        await drawn(page);
        expect(await rooms(), `${height} high`).toEqual(before);
        expect((await standing(page)).room).toBe(room);
      }
    });
});

for (const { name, width, height, sizes, finger = true } of [
  {
    name: 'the bars come back on a phone that was measured without them',
    width: 430,
    height: 855,
    sizes: [[430, 731]],
  },
  {
    name: 'a window that shares a phone gets all of it',
    width: 430,
    height: 400,
    sizes: [[430, 855]],
  },
  {
    name: 'a phone is turned',
    width: 430,
    height: 731,
    sizes: [
      [855, 330],
      [430, 731],
    ],
  },
  {
    name: 'someone makes the window of a laptop lower and higher',
    finger: false,
    width: 1440,
    height: 900,
    sizes: [
      [1440, 700],
      [1440, 1000],
    ],
  },
])
  test.describe(() => {
    test.use({ hasTouch: finger, isMobile: finger, deviceScaleFactor: 1 });

    test(`the page stays in the same room when ${name}`, async ({ page }) => {
      await open(page, { name: '', width, height, text: '100%' });
      const before = await goLow(page);
      for (const [width = 0, height = 0] of sizes) {
        await page.setViewportSize({ width, height });
        await drawn(page);
        const after = await standing(page);
        expect(after.room, `${width} × ${height}`).toBe(before.room);
        expect(Math.abs(after.past - before.past), `${width} × ${height}`).toBeLessThan(0.01);
      }
    });
  });

test('what moves the pictures of a room does not stand still with it', async ({ page }) => {
  await open(page, { name: '', width: 390, height: 844, text: '100%' });
  const rooms = await page.locator('.room').evaluateAll((all) =>
    all.map((room) => {
      const [laptop, phone] = ['.laptop', '.phone'].map(
        (picture) => room.querySelector(picture)?.getAnimations()[0]?.timeline,
      );
      const marker = laptop instanceof ViewTimeline ? laptop.subject : null;
      return {
        isOwn: marker?.nextElementSibling === room && phone === laptop,
        position: marker && getComputedStyle(marker).position,
      };
    }),
  );
  expect(rooms).toHaveLength(6);
  for (const room of rooms) expect(room).toEqual({ isOwn: true, position: 'absolute' });
});

test('without the script the rooms follow each other as a normal page', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort());
  await open(page, { name: '', width: 390, height: 844, text: '100%' });
  expect((await halfWay(page)).sliding).toBe(0);
});

test('a click on a button of a room that is still coming in does not move the page', async ({
  page,
}) => {
  await open(page, { name: '', width: 1440, height: 900, text: '100%' });
  await page.evaluate(() => {
    scrollTo(0, 700);
    addEventListener('click', (event) => event.preventDefault());
  });
  await drawn(page);
  await page.locator('#story-lantern').click();
  expect(await page.evaluate(() => scrollY)).toBe(700);
});

/** How far a picture is from its place, half way into the first room. */
async function halfWay(page: Page) {
  await page.evaluate(() => scrollTo(0, innerHeight / 2));
  await drawn(page);
  return page.evaluate(() => ({
    moved: getComputedStyle(document.querySelector('.laptop') as Element).transform !== 'none',
    sliding: [...document.querySelectorAll('.opening, .room, .model')].filter(
      (room) => getComputedStyle(room).position === 'sticky',
    ).length,
    // One that follows the scrolling has another kind of timeline.
    running: document.getAnimations().filter(({ timeline }) => timeline instanceof DocumentTimeline)
      .length,
  }));
}

test('the pictures move in with their room, unless someone asked for less movement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  expect(await halfWay(page)).toMatchObject({ moved: true, sliding: 8 });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  expect(await halfWay(page)).toEqual({ moved: false, sliding: 0, running: 0 });
});

for (const { name, width, height, inStrip } of [
  { name: 'a laptop', width: 1440, height: 900, inStrip: 6 },
  { name: 'a phone', width: 390, height: 844, inStrip: 3 },
])
  test(`before someone scrolls, only the strip and the fonts load on ${name}`, async ({ page }) => {
    const loaded: { kind: string; address: string; bytes: number }[] = [];
    page.on('response', async (response) => {
      const kind = response.request().resourceType();
      if (kind !== 'image' && kind !== 'font') return;
      const bytes = Number(response.headers()['content-length']);
      loaded.push({ kind, address: new URL(response.url()).pathname, bytes });
    });
    const sum = (kind: string) =>
      loaded.filter((file) => file.kind === kind).reduce((total, { bytes }) => total + bytes, 0);

    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'networkidle' });
    const strip = await page
      .locator('.strip img:visible')
      .evaluateAll((pictures) => pictures.map((picture) => picture.getAttribute('src')));
    expect(strip).toHaveLength(inStrip);
    const pictures = loaded.filter(
      ({ address }) => address.startsWith('/files/') && address.endsWith('.webp'),
    );
    expect(pictures.map(({ address }) => address).sort()).toEqual([...strip].sort());
    expect(sum('image')).toBeLessThanOrEqual(150_000);
    expect(sum('font')).toBeGreaterThan(0);
    expect(sum('font')).toBeLessThanOrEqual(65_000);

    // And then each room has its pictures when it comes.
    for (const picture of await page.locator('.pictures img').all()) {
      await picture.scrollIntoViewIfNeeded();
      await expect
        .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
  });
