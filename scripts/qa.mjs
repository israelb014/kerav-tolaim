// QA driver: node scripts/qa.mjs <url> <outdir> <scenario...>
// scenarios: menu setup challenges settings game weapons pause victory botmatch:<theme>:<speed> touch
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'fs';

const [url = 'http://127.0.0.1:4341/', out = 'shots', ...scen] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  headless: !process.env.DISPLAY,
  executablePath: process.env.CHROME || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, hasTouch: scen.includes('touch') });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const waitScene = async (key, ms = 15000) => {
  await page.waitForFunction((k) => window.__game?.scene?.isActive(k), key, { timeout: ms });
};
async function start(q = '') {
  await page.goto(url + '?noupdate' + q);
  await waitScene(q.includes('botmatch') ? 'Game' : q.includes('scene=') ? q.split('scene=')[1].split('&')[0] : 'Menu', 30000);
  await sleep(1500);
}
const res = {};
for (const s of scen) {
  const [kind, a, b] = s.split(':');
  if (kind === 'menu') { await start(); await sleep(1500); await shot('01_menu'); }
  if (kind === 'setup') { await start(); await page.keyboard.press('Space'); await waitScene('Setup'); await sleep(900); await shot('02_setup'); }
  if (kind === 'challenges') { await start('&scene=Challenges'); await sleep(800); await shot('07_challenges'); }
  if (kind === 'settings') { await start('&scene=Settings'); await sleep(800); await shot('08_settings'); }
  if (kind === 'game' || kind === 'touch') {
    await start(`&botmatch=${a || 'tropical'}&teams=2&worms=4&seed=${b || 7}${kind === 'touch' ? '&touch' : ''}`);
    await sleep(3500); await shot(kind === 'touch' ? '03_game_touch' : `03_game_${a || 'tropical'}`);
  }
  if (kind === 'weapons') {
    await start('&botmatch=tropical&teams=2&worms=4&seed=7');
    await page.evaluate(() => { const g = window.__kt.scene; g.world.teams.forEach((t) => (t.human = true)); g.bot = null; });
    await page.waitForFunction(() => window.__kt.scene.phase === 'play', null, { timeout: 15000 });
    await page.evaluate(() => { const g = window.__kt.scene; g.bot = null; g.active.thinking = false; g.hudEvents.emit('toggleMenu'); });
    await sleep(700); await shot('04_weapons');
  }
  if (kind === 'botmatch') {
    const speed = b || '8';
    const t0 = Date.now();
    await page.goto(url + `?noupdate&botmatch=${a}&teams=${process.env.TEAMS || 2}&worms=${process.env.WORMS || 2}&speed=${speed}&seed=${process.env.SEED || 11}`);
    await waitScene('Game', 30000);
    let last = '';
    let lastChange = Date.now();
    let mid = false;
    while (true) {
      await sleep(2000);
      const st = await page.evaluate(() => {
        const r = window.__ktResult; if (r) return { done: true, winner: r.winner?.name ?? null, stats: r.stats };
        return window.__kt?.debug?.() ?? null;
      });
      if (!st) continue;
      if (st.done) { res[a] = { ...st, secs: Math.round((Date.now() - t0) / 1000) }; console.log('DONE', a, JSON.stringify(res[a])); break; }
      const key = `${st.turn}|${st.phase}`;
      if (key !== last) { last = key; lastChange = Date.now(); }
      if (!mid && st.turn >= 4) { mid = true; await shot(`05_match_${a}`); }
      if (Date.now() - lastChange > 90000) { console.log('STUCK', a, JSON.stringify(st)); res[a] = { stuck: st }; await shot(`stuck_${a}`); break; }
      if (Date.now() - t0 > 20 * 60000) { console.log('TIMEOUT', a, JSON.stringify(st)); res[a] = { timeout: st }; break; }
      process.stdout.write(`  ${a} t${st.turn} ${st.phase} ${st.teams.map((t) => t.id + ':' + t.hp).join(' ')} ${st.matchTime}s\r`);
    }
    await waitScene('Victory', 20000).catch(() => {});
    await sleep(1800);
    await shot(`06_victory_${a}`);
  }
}
console.log('ERRORS', errors.length ? errors.slice(0, 20).join('\n') : 'none');
console.log('RESULT', JSON.stringify(res));
await browser.close();
