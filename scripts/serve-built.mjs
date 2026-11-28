// Serves the built pages (.vercel/output/static) the way Vercel does for Lighthouse runs: HTTP/2, brotli for text, the
// same clean addresses, the 404 page with status 404. A plain HTTP/1.1 server gives Chrome at most six connections,
// and a page with more files than that queues them in a different order on each run; Lighthouse's phone simulation
// replays the queue, so the same page moved between LCP 1.80 and 1.95 s (99 and 100). Production multiplexes every
// file on one connection.
//
//   npm run build
//   node scripts/serve-built.mjs [--port 4430] [--dir <a copy of .vercel/output/static>]
//   npx -y lighthouse@13.6.0 https://127.0.0.1:4430/experience \
//     --chrome-flags="--headless=new --ignore-certificate-errors"     (add --preset=desktop for desktop)
//
// The TLS certificate is a throwaway one made by openssl in a temporary folder at start, for 127.0.0.1 only. Static
// files only: the API routes are Vercel functions and do not run here.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants } from 'node:zlib';

const { values } = parseArgs({ options: { port: { type: 'string', default: '4430' }, dir: { type: 'string' } } });
const root = values.dir ? resolve(values.dir) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '.vercel', 'output', 'static');
if (!existsSync(join(root, 'index.html'))) throw new Error(`no build in ${root}: run \`npm run build\` first`);

const certDir = mkdtempSync(join(tmpdir(), 'serve-built-'));
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
  '-addext', 'subjectAltName=IP:127.0.0.1',
  '-keyout', join(certDir, 'key.pem'), '-out', join(certDir, 'cert.pem'),
], { stdio: 'ignore' });

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf', '.ico': 'image/x-icon',
};
const COMPRESSIBLE = /text|javascript|json|svg|xml/;
const compressed = new Map();

/** The file an address answers with, as Vercel resolves it with cleanUrls; the 404 page when nothing matches. */
function resolveFile(pathname) {
  const file = join(root, pathname);
  if (!file.startsWith(root)) return null;
  for (const candidate of [file, `${file}.html`, join(file, 'index.html')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return { file: candidate, status: 200 };
  }
  return { file: join(root, '404.html'), status: 404 };
}

const server = createSecureServer(
  { key: readFileSync(join(certDir, 'key.pem')), cert: readFileSync(join(certDir, 'cert.pem')) },
  (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'https://127.0.0.1').pathname);
    const found = resolveFile(pathname);
    if (!found) {
      res.writeHead(403);
      res.end();
      return;
    }
    const type = TYPES[extname(found.file)] ?? 'application/octet-stream';
    const headers = {
      'content-type': type,
      'cache-control': pathname.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    };
    let body = readFileSync(found.file);
    if (COMPRESSIBLE.test(type) && String(req.headers['accept-encoding'] ?? '').includes('br')) {
      if (!compressed.has(found.file)) {
        compressed.set(found.file, brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
      }
      body = compressed.get(found.file);
      headers['content-encoding'] = 'br';
    }
    res.writeHead(found.status, headers);
    res.end(body);
  },
);
server.listen(Number(values.port), '127.0.0.1', () => {
  console.log(`serving ${root} over HTTP/2 at https://127.0.0.1:${values.port}`);
});
