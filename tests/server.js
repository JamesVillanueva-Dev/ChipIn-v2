// A tiny web server for the tests. It serves the app the way GitHub Pages does (with a 10-minute browser cache),
// and can pretend the internet is gone: close() takes the server away, hang() answers nothing (wifi with no internet).
// Run it by itself to try the app locally: npm run serve
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.json': 'application/json'
};

/**
 * Starts serving a folder.
 * @param {{root?: string, port?: number}} [options]  The folder (the app, if left out) and port (any free one, if left out)
 * @returns {Promise<{url: string, hang: function(): void, close: function(): Promise<void>}>}
 *   url: where it's served, ending in "/". hang(): from now on, take requests and never answer.
 *   close(): stop, and cut off open connections, like the internet going away.
 */
export function startServer({ root = APP_DIR, port = 0 } = {}) {
  let hanging = false;
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    if (hanging) return;   // take the request and never answer
    let file = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (file.endsWith('/')) file += 'index.html';
    file = path.join(root, file);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    fs.createReadStream(file).pipe(res);
  });
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}/`,
    hang() { hanging = true; },
    close() {
      for (const s of sockets) s.destroy();
      return new Promise(done => server.close(() => done()));
    }
  })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer({ port: +process.env.PORT || 8080 }).then(s => console.log(`ChipIn is at ${s.url}`));
}
