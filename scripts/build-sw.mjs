// Writes out/sw.js: precaches every file of the static export so the booth
// keeps working with no network after the first load.
import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve('out');

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walk(p)));
    else files.push(p);
  }
  return files;
}

const files = (await walk(OUT)).filter((f) => !f.endsWith('sw.js') && !f.endsWith('.txt'));
const hash = createHash('sha256');
const urls = [];
for (const f of files) {
  // relative to sw.js, so the same worker works at / and under a GitHub Pages /<repo>/ path
  const rel = './' + path.relative(OUT, f).split(path.sep).join('/');
  hash.update(rel + (await stat(f)).size);
  urls.push(rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel);
}
const version = hash.digest('hex').slice(0, 12);
const tpl = await readFile(path.resolve('scripts/sw-template.js'), 'utf8');
const sw = tpl.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(urls, null, 0));
await writeFile(path.join(OUT, 'sw.js'), sw);
console.log(`sw.js written: ${urls.length} files, version ${version}`);
