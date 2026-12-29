import { join } from 'node:path';
import { start } from '@vyoh/server';
import { buildApp } from './app.ts';

const root = join(import.meta.dirname, '../..');
const webRoot = join(root, 'dist/web');
// `pnpm dev` starts this with --dev. Vite then builds the styles for each page, so the
// pages go into the index.html that is not built. One in dist/ can be old.
const template = join(process.argv.includes('--dev') ? root : webRoot, 'index.html');

await start(buildApp({ webRoot, template }));
