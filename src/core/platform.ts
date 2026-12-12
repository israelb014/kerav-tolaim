// Which shell runs the game (browser, Android via Capacitor, desktop via Electron) + update checks.
export const VERSION: string = __APP_VERSION__;
export const REPO = 'israelb014/kerav-tolaim';
export const PAGES = 'https://israelb014.github.io/kerav-tolaim/';
export const DOWNLOAD_PAGE = PAGES + 'download/';

export type Platform = 'web' | 'android' | 'desktop';
export function platform(): Platform {
  if (window.desktop) return 'desktop';
  if (window.Capacitor?.isNativePlatform?.()) return 'android';
  return 'web';
}
export const isTouchDevice = () =>
  platform() === 'android' || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;

export const params = new URLSearchParams(location.search);
export const debug = {
  noupdate: params.has('noupdate'),
  speed: Math.max(1, Math.min(16, parseInt(params.get('speed') || '1', 10) || 1)),
  scene: params.get('scene') || '',
  botmatch: params.get('botmatch') || '', // theme name or 'random' → straight into a bot-vs-bot match
  teams: parseInt(params.get('teams') || '2', 10) || 2,
  worms: parseInt(params.get('worms') || '2', 10) || 2,
  seed: parseInt(params.get('seed') || '0', 10) || 0,
  challenge: params.get('challenge') || '',
  touch: params.has('touch'),
  weapon: params.get('weapon') || '',
};

export function cmpVersion(a: string, b: string) {
  const p = (v: string) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

export function plugin(name: string): any {
  return window.Capacitor?.Plugins?.[name];
}

export function vibrate(ms = 40) {
  const h = plugin('Haptics');
  if (platform() === 'android' && h) h.vibrate({ duration: ms }).catch(() => {});
  else if (navigator.vibrate && isTouchDevice()) { try { navigator.vibrate(ms); } catch { /* ignore */ } }
}

export function openUrl(url: string) {
  if (platform() === 'desktop') { (window.desktop as any).openExternal(url); return; }
  if (platform() === 'android') { const b = plugin('ApkUpdater'); if (b?.openUrl) { b.openUrl({ url }); return; } }
  window.open(url, '_blank', 'noopener');
}

export interface UpdateOffer { version: string; apply: () => Promise<void>; kind: 'desktop' | 'android' }

// Native builds: look for a newer GitHub Release. Calls onFound when there is one.
export async function checkForUpdate(onFound: (u: UpdateOffer) => void) {
  if (debug.noupdate) return;
  const kind = platform();
  if (kind === 'desktop' && window.desktop) {
    // electron-updater downloads silently; we only ask to restart when it is ready
    let version = '';
    window.desktop.onUpdate((u) => { version = u.version; });
    window.desktop.onReady(() => onFound({ version, kind: 'desktop', apply: async () => window.desktop!.restart() }));
    window.desktop.checkUpdates();
    return;
  }
  if (kind === 'android') {
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return;
      const j = await r.json();
      const asset = (j.assets || []).find((a: any) => /\.apk$/.test(a.name));
      if (!asset || cmpVersion(j.tag_name, VERSION) <= 0) return;
      onFound({
        version: String(j.tag_name).replace(/^v/, ''), kind: 'android',
        apply: async () => plugin('ApkUpdater').downloadAndInstall({ url: asset.browser_download_url }),
      });
    } catch { /* offline: try on the next launch */ }
  }
}

// Web: the service worker caches the build. When a new version is waiting, show a Hebrew toast; tapping it reloads.
export function registerServiceWorker() {
  if (platform() !== 'web' || !('serviceWorker' in navigator) || location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  const offer = (w: ServiceWorker) => {
    const t = document.getElementById('toast')!;
    t.textContent = 'גרסה חדשה זמינה — רענן';
    t.classList.add('show');
    t.onclick = () => { w.postMessage('skip'); };
  };
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) offer(nw);
        else if (nw.state === 'installed') nw.postMessage('skip'); // first install: activate right away
      });
    });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
}
