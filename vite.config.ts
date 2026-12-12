import { defineConfig } from 'vite';
import { resolve } from 'path';
import { readFileSync, readdirSync } from 'fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// dist/sw.js precaches the whole build (code + public assets) under a versioned cache.
// A new version ships a new sw.js; the page shows "גרסה חדשה זמינה — רענן".
function serviceWorker() {
  return {
    name: 'kt-sw',
    apply: 'build' as const,
    generateBundle(_o: unknown, bundle: Record<string, unknown>) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'download.html' && !f.startsWith('assets/download'));
      const pub = (dir: string) => {
        const out: string[] = [];
        const walk = (d: string, rel: string) => {
          for (const e of readdirSync(d, { withFileTypes: true })) {
            if (e.isDirectory()) walk(`${d}/${e.name}`, `${rel}${e.name}/`);
            else out.push(`${rel}${e.name}`);
          }
        };
        walk(dir, '');
        return out;
      };
      const gen = pub(resolve(__dirname, 'public/gen')).filter((f) => !f.startsWith('shot_') && f !== 'stamp.json').map((f) => `gen/${f}`);
      const extra = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
      const list = JSON.stringify([...new Set([...extra, ...files, ...gen])]);
      const src = `// generated at build time
const CACHE = 'kerav-tolaim-${pkg.version}';
const FILES = ${list};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('kerav-tolaim-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
`;
      (this as any).emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [serviceWorker()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 3000,
    assetsInlineLimit: 0,
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), download: resolve(__dirname, 'download/index.html') } },
  },
  server: { port: 4341, host: '127.0.0.1' },
});
