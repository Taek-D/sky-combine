// Zero-dependency static server for the exported booth build (out/).
// Usage: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve('out');
const PORT = Number(process.argv[2] || process.env.PORT || 3000);
// set BASE_PATH=/sky-combine to preview a GitHub Pages build locally
const BASE = process.env.BASE_PATH || '';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain',
};

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (BASE) {
      if (p === BASE) p = BASE + '/';
      if (!p.startsWith(BASE + '/')) throw new Error('outside base path');
      p = p.slice(BASE.length);
    }
    let file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) throw new Error('bad path');
    const s = await stat(file).catch(() => null);
    if (s?.isDirectory()) file = path.join(file, 'index.html');
    else if (!s) file = path.join(ROOT, '404.html');
    const body = await readFile(file);
    res.writeHead(s || file.endsWith('index.html') ? 200 : 404, {
      'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
      'cache-control': file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=0',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => console.log(`Sky Combine on http://localhost:${PORT}`));
