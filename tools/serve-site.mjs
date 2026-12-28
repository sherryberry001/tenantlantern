// Serves the exported website on port 3210. Usage: npm run start:site
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../apps/site/out', import.meta.url)), port = Number(process.env.PORT ?? 3210);
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };
createServer((req, res) => {
  let path; try { path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch { res.writeHead(400).end(); return; }
  const inside = path === root || path.startsWith(root + sep), file = (f) => existsSync(f) && statSync(f).isFile(), hit = inside && [path, `${path.replace(/[/\\]$/, '')}.html`, join(path, 'index.html')].find(file);
  res.writeHead(hit ? 200 : 404, { 'content-type': hit ? (TYPE[extname(hit)] ?? 'application/octet-stream') : TYPE['.html'], 'x-content-type-options': 'nosniff' });
  createReadStream(hit || join(root, '404.html')).pipe(res);
}).listen(port, 'localhost', () => console.log(`Website: http://localhost:${port}`));
