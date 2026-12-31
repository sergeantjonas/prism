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
    .evaluate((world) => Number.parseFloat((world as HTMLElement).style.rotate));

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
  // Each click waits until the page stands still. With the three times as many pixels of a phone
  // that took GitHub's machine two seconds, and all of them together too long.
  test.use({ deviceScaleFactor: 1 });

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

test('a finger turns the model on a phone', async ({ page }) => {
  await open(page, PHONE);
  const before = await angle(page);
  await page.locator('.stage').evaluate((stage) => {
    const send = (type: string, clientX: number) =>
      stage.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX, bubbles: true }));
    send('pointerdown', 300);
    send('pointermove', 240);
    send('pointerup', 240);
    send('pointermove', 100);
  });
  expect(await angle(page)).toBeCloseTo(before + 12);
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
