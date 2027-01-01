import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { checkLook } from '@vyoh/ui/test';

const pages = [
  { name: 'the front', address: '/', heading: 'Jonas Sergeant builds apps' },
  { name: 'an address that leads nowhere', address: '/nothing-here', heading: 'Nothing here' },
];

test('shows a room on its own ground, with the font of its name', async ({ page }) => {
  const refused: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') refused.push(message.text());
  });
  await page.goto('/');

  const room = page.getByRole('region', { name: 'Lantern' });
  await expect(room).toBeVisible();
  await expect(room).toHaveCSS('background-color', 'rgb(242, 184, 75)');
  await expect(room).toHaveCSS('color', 'rgb(28, 20, 8)');
  const loaded = () =>
    page.evaluate(() => [...document.fonts].map(({ family, status }) => `${family} ${status}`));
  await expect.poll(loaded).toContainEqual(expect.stringMatching(/Geist"? loaded/));
  await expect.poll(loaded).toContainEqual(expect.stringMatching(/title-ebb"? loaded/));
  expect(refused).toEqual([]);
});

test('the security policy refuses a script and a style in the page', async ({ page }) => {
  await page.goto('/');
  const ground = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "not refused"';
    const style = document.createElement('style');
    style.textContent = 'body { background-color: red }';
    document.body.append(script, style);
    return getComputedStyle(document.body).backgroundColor;
  });

  expect(ground).toBe('rgb(12, 10, 18)');
  await expect(page).toHaveTitle('Jonas Sergeant builds apps');
});

test('leads from nowhere to the front', async ({ page }) => {
  await page.goto('/nothing-here');
  await page.getByRole('link', { name: 'See the apps' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jonas Sergeant builds apps');
});

test('has a look that everyone can read', async ({ page }) => {
  await page.goto('/');
  expect(await checkLook(page)).toEqual([]);
});

for (const { name, address, heading } of pages) {
  test(`${name} has no accessibility errors and does not scroll sideways`, async ({ page }) => {
    // The rooms then follow each other. One under another has colours that nothing can measure.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);

    // A text that gets its font while this measures has moved, and then stands on something else.
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    // Until someone scrolls the pictures wait under the texts, where only their frame hides them.
    await page.evaluate(async () => {
      scrollTo(0, 2);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    const { violations, incomplete } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
    const notMeasured = incomplete.flatMap(({ nodes }) => nodes.map(({ html }) => html));
    // Nor the names in the model, on the fronts and the signs, which are the two colours of a room again.
    const known = /^<(h1|p)>|^<span class="(front|sign)"/;
    expect(notMeasured.filter((element) => !known.test(element))).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
