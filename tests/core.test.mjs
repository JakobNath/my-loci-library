// Runs the core tests (core/tests/*.tests.js), and the screen tests that need
// no page (adding.tests.js), with Node's built-in test runner: `node --test`
// from the repository folder. The same test files run in the browser through
// tests/index.html.

import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const folder = join(here, '..', 'core', 'tests');
const coreFiles = readdirSync(folder).filter(name => name.endsWith('.tests.js')).sort().map(name => join(folder, name));

for (const file of [...coreFiles, join(here, 'adding.tests.js')]) {
  const { tests } = await import(pathToFileURL(file).href);
  for (const check of tests) test(`${basename(file)} > ${check.name}`, check.fn);
}
