import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadPortfolio, type Portfolio } from './folder.ts';

const folder = join(import.meta.dirname, 'made-up');

/** No real apps: they stand here until the apps bring their own. */
export const madeUp: Portfolio[] = readdirSync(folder, { withFileTypes: true })
  .filter((item) => item.isDirectory())
  .map(({ name }) => loadPortfolio(join(folder, name, 'portfolio')));
