#!/usr/bin/env node
// In short: Checks the Map page's modules still run in the order they must
// (map/page/index.ts explains it). Run by `npm run check`.
/**
 * map/page/index.ts lists the page's modules in the order they run, and that
 * order holds only while each module's first import is the module before it.
 * This reads the list and each module's first import, and says what's out.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const DIR = 'map/page';
const index = readFileSync(join(DIR, 'index.ts'), 'utf8');
const order = [...index.matchAll(/^ \*\s+\d+\.\s+(\S+\.ts)\s/gm)].map((m) => m[1]);
const firstImport = (file) => {
  const m = readFileSync(join(DIR, file), 'utf8').match(/^import\s[^'"]*['"]([^'"]+)['"]/m);
  return m ? normalize(join(dirname(file), m[1])) + '.ts' : null;
};
const problems = [];
if (order.length < 2) problems.push(`${DIR}/index.ts: its list of modules doesn't read`);
order.forEach((file, k) => {
  if (!k) return;
  const first = firstImport(file);
  if (first !== normalize(order[k - 1])) problems.push(`${DIR}/${file}: its first import is ${first ?? 'missing'}, and should be ${order[k - 1]} (the module before it)`);
});
const started = index.match(/^import '\.\/([^']+)';/m)?.[1];
if (started + '.ts' !== order.at(-1)) problems.push(`${DIR}/index.ts imports ${started}, and should import the last module in its list (${order.at(-1)})`);
if (problems.length) {
  console.error(`The Map page's modules are out of order:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`The Map page's ${order.length} modules run in order.`);
