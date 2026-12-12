// Local-only preview. Production runs directly from the repository root.
import {createServer} from 'node:http';
import {createReadStream, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const base = fileURLToPath(new URL('../', import.meta.url));
const allowed = ['index.html', 'style.css', 'manifest.webmanifest', 'sw.js', 'precache.js', 'src/', 'vendor/', 'output/imagegen/', 'assets/'];
const mime = {'.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.webp':'image/webp', '.svg':'image/svg+xml', '.png':'image/png'};
const server = createServer((req, res) => {
  try {
    let name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice(1)) || 'index.html';
    if (name.includes('..') || name.includes('\\') || !allowed.some(prefix => prefix.endsWith('/') ? name.startsWith(prefix) : name===prefix)) throw Error();
    const file = path.join(base, name);
    const stat = statSync(file);
    if (!stat.isFile()) throw Error();
    res.writeHead(200, {'Content-Type': name==='manifest.webmanifest'?'application/manifest+json':mime[path.extname(name)] || 'application/octet-stream', 'Content-Length':stat.size});
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});
const port = Number(process.env.PORT || process.argv[2] || 4173);
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
