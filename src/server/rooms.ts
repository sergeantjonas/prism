import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadPortfolio, type Portfolio } from './folder.ts';

const folder = join(import.meta.dirname, 'made-up');

/** No real apps. They stand on a laptop and in the tests, and never on the live site. */
export const readMadeUp = (): Portfolio[] =>
  readdirSync(folder, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map(({ name }) => loadPortfolio(join(folder, name, 'portfolio')));
