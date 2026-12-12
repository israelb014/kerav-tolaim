// Download page: resolves the newest release's files through the GitHub API so links never go stale.
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/900.css';
import './download.css';

const REPO = 'israelb014/kerav-tolaim';

async function main() {
  const ver = document.getElementById('ver')!;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    ver.textContent = String(j.tag_name).replace(/^v/, '');
    const find = (re: RegExp) => (j.assets || []).find((a: { name: string }) => re.test(a.name));
    const set = (id: string, a: { browser_download_url: string; size: number } | undefined) => {
      const el = document.getElementById(id) as HTMLAnchorElement | null;
      if (el && a) { el.href = a.browser_download_url; el.title = `${Math.round(a.size / 1e6)} MB`; el.dataset.size = `${Math.round(a.size / 1e6)} MB`; }
    };
    set('dl-android', find(/\.apk$/));
    set('dl-windows', find(/-setup\.exe$/));
    set('dl-linux', find(/\.AppImage$/));
    const portable = find(/-portable\.exe$/);
    if (portable) {
      const extra = document.getElementById('extra')!;
      const a = document.createElement('a');
      a.href = portable.browser_download_url; a.textContent = 'Windows בלי התקנה (portable)';
      extra.append(a);
    }
  } catch {
    ver.textContent = 'האחרונה';
  }
}
main();
