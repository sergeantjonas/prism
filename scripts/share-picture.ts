import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

// Takes the picture that someone sees who gets a link to the front: the front itself, in the size
// of `share.jpg`. Give it the address of a Prism with the real apps, as the README says.

const [address] = process.argv.slice(2);
if (!address)
  throw new Error('Give the address of a Prism that runs, such as http://localhost:5173.');

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  // The strip then stands in its place at once.
  reducedMotion: 'reduce',
});
await page.goto(address, { waitUntil: 'networkidle' });
const picture = await page.screenshot({ type: 'jpeg', quality: 88 });
await browser.close();

const file = new URL('../src/server/share.jpg', import.meta.url);
writeFileSync(file, picture);
console.log(`${file.pathname}, ${Math.round(picture.length / 1000)} kB`);
