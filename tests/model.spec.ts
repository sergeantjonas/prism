import { expect, type Page, test } from '@playwright/test';

// The project "phone" runs this in WebKit and "desktop" in Chromium. A picture of the model by
// Playwright is flat in WebKit, so this asks for places and links and compares no picture.

const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const APPS = [
  'Lantern',
  'Ebb',
  'Nightjar',
  'Polder',
  'Every recipe grandma had',
  'Verso',
  'Beacon',
];

async function open(page: Page, size: typeof LAPTOP) {
  await page.setViewportSize(size);
  await page.goto('/');
  await page.locator('.model').scrollIntoViewIfNeeded();
}
const model = (page: Page) => page.getByRole('region', { name: 'Everything I run' });
const angle = (page: Page) =>
  page
    .locator('.world')
    .evaluate((world) =>
      Number.parseFloat((world as HTMLElement).style.getPropertyValue('--turn')),
    );

test('the keyboard picks an app in the model, and goes on to its links', async ({ page }) => {
  await open(page, LAPTOP);
  const tabs = model(page).getByRole('tab');
  await expect(tabs).toHaveCount(APPS.length);
  for (const [index, name] of APPS.entries())
    await expect(tabs.nth(index)).toHaveAccessibleName(name);

  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  const card = model(page).getByRole('tabpanel', { name: 'Ebb' });
  await expect(card.getByRole('heading')).toHaveText(['First server', 'Ebb']);
  const story = card.getByRole('link', { name: 'Its story Ebb' });
  await expect(story).toHaveAttribute('href', '/ebb');

  // Around the end, to the app that has no page and nothing that leads to it.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(tabs.last()).toBeFocused();
  const last = model(page).getByRole('tabpanel', { name: 'Beacon' });
  await expect(last).toContainText('Blinks when one of the others stops.');
  await expect(last.getByRole('link')).toHaveCount(0);
  // So the keyboard goes on to the card itself.
  await expect(last).toHaveAttribute('tabindex', '0');
});

test('Tab goes from the last room to the model, its buttons and the card', async ({
  page,
  browserName,
}) => {
  await open(page, LAPTOP);
  const left = page.getByRole('button', { name: 'Turn the model left' });
  const right = page.getByRole('button', { name: 'Turn the model right' });
  const tab = model(page).getByRole('tab', { name: 'Lantern' });
  // In Safari Tab passes over links, unless someone sets that otherwise.
  const hasLinks = browserName === 'chromium';
  if (hasLinks) {
    await page.locator('#code-verso').focus();
    await page.keyboard.press('Tab');
  } else await tab.focus();
  await expect(tab).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(left).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(right).toBeFocused();
  const before = await angle(page);
  for (let times = 0; times < 5; times += 1) await page.keyboard.press('Enter');
  expect(await angle(page)).not.toBe(before);
  await expect(right).toHaveAttribute('aria-disabled', 'true');
  if (!hasLinks) return;
  await page.keyboard.press('Tab');
  await expect(page.locator('#model-story-lantern')).toBeFocused();
});

test.describe('in the pixels of a laptop', () => {
  // Each click waits until the app stands still. With the nine times as many pixels of a phone
  // that took GitHub's machine two seconds, and all of them together too long.
  test.use({ deviceScaleFactor: 1 });

  test('beside its card a finger turns the model no further than the buttons do', async ({
    page,
  }) => {
    await open(page, LAPTOP);
    const before = await angle(page);
    await drag(page, [
      [900, 20],
      [870, 200],
    ]);
    expect(await angle(page)).toBeCloseTo(before + 15);
    // The finger itself gets to 20, and the rest is the model that goes on, up to its limit.
    const right = page.getByRole('button', { name: 'Turn the model right' });
    await drag(page, [
      [900, 20],
      [890, 0],
    ]);
    await expect(right).toHaveAttribute('aria-disabled', 'true');
    await page.waitForTimeout(1600);
    expect(await angle(page)).toBeCloseTo(before + 24);
    // Also in one step of almost half a turn.
    await drag(page, [
      [900, 20],
      [560, 200],
    ]);
    expect(await angle(page)).toBeCloseTo(before + 24);

    // A button stops a model that still moves: 20 degrees back by the finger, and 12 by the button.
    await page.locator('.turns').evaluate(async (turns) => {
      const stage = document.querySelector('.stage');
      const send = (type: string, clientX: number) =>
        stage?.dispatchEvent(
          new PointerEvent(type, { pointerType: 'touch', pointerId: 5, clientX, bubbles: true }),
        );
      const wait = () => new Promise((done) => setTimeout(done, 20));
      send('pointerdown', 860);
      await wait();
      send('pointermove', 880);
      await wait();
      send('pointermove', 900);
      send('pointerup', 900);
      turns.querySelector<HTMLElement>('button:last-child')?.click();
    });
    await page.waitForTimeout(300);
    expect(await angle(page)).toBeCloseTo(before + 16);
  });

  test('every app can be clicked, however far the model is turned', async ({ page }) => {
    await open(page, LAPTOP);
    for (const way of ['left', 'right']) {
      const button = page.getByRole('button', { name: `Turn the model ${way}` });
      while ((await button.getAttribute('aria-disabled')) !== 'true') await button.click();
      await page.waitForTimeout(400);
      // WebKit of Playwright draws it flat, and still knows what stands where.
      for (const name of APPS) {
        const tab = model(page).getByRole('tab', { name });
        const covered = await tab.evaluate((element) => {
          // A click of Playwright can scroll the page, and an app outside the window
          // has nothing at its place.
          element.scrollIntoView({ block: 'center', behavior: 'instant' });
          const { x, y, width, height } = element.getBoundingClientRect();
          const top = document.elementFromPoint(x + width / 2, y + height / 2);
          return top !== element && !element.contains(top) ? (top?.className ?? 'nothing') : null;
        });
        expect(covered, `${name}, turned ${way}`).toBeNull();
        await tab.click();
        await expect(model(page).getByRole('tabpanel')).toHaveAccessibleName(name);
      }
    }
  });
});

test('a pointer turns the model, unless someone asked for less movement', async ({ page }) => {
  await open(page, LAPTOP);
  await page.mouse.move(500, 450);
  const left = await angle(page);
  await page.mouse.move(1300, 450);
  await expect.poll(() => angle(page)).toBeGreaterThan(left);
  await expect(page.locator('.dot').first()).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, LAPTOP);
  await page.mouse.move(500, 450);
  const still = await angle(page);
  await page.mouse.move(1300, 450);
  expect(await angle(page)).toBe(still);
  await expect(page.locator('.dot').first()).toBeHidden();
  await expect(page.getByRole('button', { name: /^Turn/ })).toHaveCount(0);
});

/** A finger on the model, in steps of a place and how long it waits there. */
const drag = (page: Page, steps: [x: number, wait: number][], end = 'pointerup') =>
  page.locator('.stage').evaluate(
    async (stage, { steps, end }) => {
      const send = (type: string, clientX: number) =>
        stage.dispatchEvent(
          new PointerEvent(type, { pointerType: 'touch', pointerId: 5, clientX, bubbles: true }),
        );
      let type = 'pointerdown';
      let last = 0;
      for (const [x, wait] of steps) {
        send(type, x);
        if (wait) await new Promise((done) => setTimeout(done, wait));
        type = 'pointermove';
        last = x;
      }
      send(end, last);
      // No finger is there any more.
      send('pointermove', 0);
    },
    { steps, end },
  );

test('a finger turns the model on a phone all the way round, and no further than it goes', async ({
  page,
}) => {
  await open(page, PHONE);
  const before = await angle(page);
  // It stands still before it lets go, so the model does too.
  for (const turned of [120, 240, 360]) {
    await drag(page, [
      [380, 20],
      [260, 20],
      [140, 200],
    ]);
    await page.waitForTimeout(100);
    const radians = ((before + turned - (await angle(page))) * Math.PI) / 180;
    expect(Math.cos(radians)).toBeCloseTo(1, 5);
  }
});

test('a second finger changes nothing, and one that lets go elsewhere is gone', async ({
  page,
}) => {
  await open(page, PHONE);
  const before = await angle(page);
  await page.locator('.stage').evaluate((stage) => {
    const send = (on: Element, type: string, pointerId: number, clientX: number) =>
      on.dispatchEvent(
        new PointerEvent(type, { pointerType: 'touch', pointerId, clientX, bubbles: true }),
      );
    send(stage, 'pointerdown', 5, 300);
    send(stage, 'pointerdown', 6, 100);
    send(stage, 'pointermove', 6, 20);
    send(document.body, 'pointercancel', 5, 300);
    send(stage, 'pointerdown', 7, 300);
    send(stage, 'pointermove', 7, 260);
    send(stage, 'pointercancel', 7, 260);
  });
  expect(await angle(page)).toBeCloseTo(before + 20);
});

test('a model that a finger throws goes on for a moment, unless the page scrolls', async ({
  page,
}) => {
  await open(page, PHONE);
  const before = await angle(page);
  const flick: [number, number][] = [
    [300, 20],
    [280, 20],
    [260, 0],
  ];
  await drag(page, flick, 'pointercancel');
  await page.waitForTimeout(100);
  expect(await angle(page)).toBeCloseTo(before + 20);

  await drag(page, flick);
  await expect.poll(() => angle(page)).toBeGreaterThan(before + 45);
  // The fastest one takes a second and a half.
  await page.waitForTimeout(2000);
  const last = await angle(page);
  await page.waitForTimeout(200);
  expect(await angle(page)).toBe(last);
  // With less movement a finger does not turn it at all.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drag(page, flick);
  expect(await angle(page)).toBe(last);
});

test('the names in the model can be read on a phone, however far it is turned', async ({
  page,
}) => {
  await open(page, PHONE);
  const signs = page.locator('.world .sign');
  await expect(signs).toHaveText(APPS);
  for (const by of [0, 90, 180, 270]) {
    await page
      .locator('.world')
      .evaluate((world, by) => (world as HTMLElement).style.setProperty('--turn', `${by}deg`), by);
    await page.waitForTimeout(400);
    for (const sign of await signs.all()) {
      const { width, height } = (await sign.boundingBox()) ?? { width: 0, height: 0 };
      // Lying down or from the side it would be much lower, or higher than it is wide.
      expect(height).toBeGreaterThan(15);
      expect(width).toBeGreaterThan(1.3 * height);
    }
  }
});

test('in a small window a mouse turns the model with its signs, and a finger at once', async ({
  page,
}) => {
  await open(page, PHONE);
  const before = await angle(page);
  const send = (type: string, pointerType: string, clientX: number) =>
    page
      .locator('.stage')
      .dispatchEvent(type, { pointerType, pointerId: 5, clientX, isPrimary: true, bubbles: true });
  const world = page.locator('.world');
  await send('pointermove', 'mouse', PHONE.width);
  expect(await angle(page)).toBeCloseTo(before + 8, 0);
  await expect(world).toHaveClass(/leans/);
  // The second of these has lost the end of the first, as with a pen that leaves the browser.
  for (const clientX of [300, 200]) await send('pointerdown', 'touch', clientX);
  await expect(world).not.toHaveClass(/leans/);
  await send('pointermove', 'touch', 180);
  expect(await angle(page)).toBeCloseTo(before + 18, 0);
});

test('a larger window shows the same side of a model that went round', async ({ page }) => {
  await open(page, PHONE);
  const before = await angle(page);
  // 350 degrees, which is 10 the other way.
  for (let times = 0; times < 2; times += 1)
    await drag(page, [
      [380, 20],
      [30, 200],
    ]);
  await page.setViewportSize({ width: 1120, height: 700 });
  await expect(page.locator('.world .sign').first()).toBeHidden();
  await expect.poll(() => angle(page)).toBeCloseTo(before - 10);
});

/** Then no keyboard and no screen reader gets to the apps in it. Playwright still counts those. */
const isPicture = (page: Page, value: boolean) =>
  expect(page.locator('.world')).toHaveJSProperty('inert', value);

const asList = async (page: Page) => {
  await isPicture(page, true);
  await expect(page.locator('.turns')).toBeHidden();
  const headings = model(page).getByRole('heading', { level: 4 });
  expect((await headings.allTextContents()).sort()).toEqual([...APPS].sort());
  // Three for each app with a room, less the address of Lantern and the code of Polder.
  await expect(model(page).getByRole('link')).toHaveCount(16);
  for (const link of await model(page).getByRole('link').all()) await expect(link).toBeVisible();
};

test('a phone has a list with the same apps and links', async ({ page }) => {
  await open(page, PHONE);
  await asList(page);
  const { height } = (await model(page).getByRole('link').first().boundingBox()) ?? { height: 0 };
  expect(height).toBeGreaterThanOrEqual(44);
});

test('without the script a laptop has the list too', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort());
  await open(page, LAPTOP);
  await asList(page);
});

test('large text makes a list of the card, and back', async ({ page }) => {
  await open(page, LAPTOP);
  const size = (value: string) =>
    page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, value);
  await size('200%');
  await isPicture(page, true);
  await expect(model(page).getByRole('link')).toHaveCount(16);
  await size('100%');
  await isPicture(page, false);
  await expect(model(page).getByRole('link')).toHaveCount(2);
});

for (const size of [{ width: 1120, height: 620 }, PHONE])
  test(`with one app the first visit is as light, ${size.width} wide`, async ({ page }) => {
    await page.route('/', async (route) => {
      const text = await (await route.fetch()).text();
      let rooms = 0;
      const body = text.replace(/<section class="room .*?<\/section>/gs, (room) =>
        rooms++ ? '' : room,
      );
      await route.fulfill({
        body: body.replace(/(<div class="strip">)(<img[^>]*>).*?(<\/div>)/s, '$1$2$3'),
        contentType: 'text/html',
      });
    });
    const loaded = new Set<string>();
    page.on('request', (request) => {
      if (request.url().endsWith('.webp')) loaded.add(new URL(request.url()).pathname);
    });
    await page.setViewportSize(size);
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.room')).toHaveCount(1);
    expect([...loaded]).toEqual([await page.locator('.strip img').getAttribute('src')]);
    // Its one wide picture does not push the name out of the window.
    const { y, height } = (await page.locator('h1').boundingBox()) ?? { y: size.height, height: 0 };
    expect(y + height).toBeLessThan(size.height);

    await page.locator('.model').scrollIntoViewIfNeeded();
    const picture = page.locator('.block-lantern img');
    await expect
      .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });

test('on paper every app is there, also after someone picked one', async ({ page }) => {
  await open(page, LAPTOP);
  await page.emulateMedia({ media: 'print' });
  await expect(model(page).locator('.app:visible')).toHaveCount(APPS.length);
  await expect(page.locator('#model-app-lantern')).toHaveCSS('color', 'rgb(22, 32, 31)');
});
