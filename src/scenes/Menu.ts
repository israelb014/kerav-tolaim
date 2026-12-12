// Main menu: animated tropical scene with idle worms, logo, four big buttons, version + download link.
import Phaser from 'phaser';
import { W, H, TEAM_INFO, type TeamId } from '../core/consts';
import { input } from '../core/input';
import { playMusic, sfx } from '../core/audio';
import { VERSION, DOWNLOAD_PAGE, openUrl, platform } from '../core/platform';
import { Button, FocusNav, panelTex, txt, fadeTo, fadeIn } from '../ui/kit';
import { Terrain } from '../game/terrain';
import { Fx } from '../game/fx';
import type { MatchConfig } from '../game/match';

export class MenuScene extends Phaser.Scene {
  nav = new FocusNav();
  fx!: Fx;
  terrain!: Terrain;
  worms: { img: Phaser.GameObjects.Image; base: number; sx: number; t: number }[] = [];
  boomT = 2;
  fwT = 1;
  constructor() { super('Menu'); }

  create() {
    fadeIn(this);
    input.clearAll();
    playMusic('menu');
    this.nav = new FocusNav();
    this.worms = [];
    // sky + sea background
    const bg = this.add.image(W / 2, H / 2, 'bg_tropical');
    bg.setScale(Math.max(W / bg.width, H / bg.height) * 1.04);
    this.tweens.add({ targets: bg, x: W / 2 + 18, duration: 9000, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    // a small island made with the real terrain renderer
    this.terrain = new Terrain(W, H);
    const meta = this.cache.json.get('terrainMeta').tropical;
    this.terrain.setLook({ fill: imgData(this, 'fill_tropical'), top: imgData(this, 'top_tropical'), blade: meta.blade });
    const m = this.terrain.mask;
    for (let x = 0; x < W; x++) {
      const hills = [
        x < 760 ? 560 + Math.sin(x * 0.006) * 30 + Math.max(0, (x - 560) * 0.9) : 9999,
        x > 1080 ? 600 + Math.sin(x * 0.02) * 10 - Math.max(0, (x - 1080) * 0.15) : 9999,
      ];
      const top = Math.min(...hills);
      for (let y = Math.max(0, Math.floor(top)); y < H; y++) m[y * W + x] = 1;
    }
    for (let x = 120; x < 260; x++) for (let y = 0; y < H; y++) { const dx = (x - 190) / 70, dy = (y - 650) / 46; if (dx * dx + dy * dy < 1) m[y * W + x] = 0; }
    this.terrain.markDirty(0, 0, W - 1, H - 1);
    this.terrain.attach(this, 5);
    this.events.once('shutdown', () => this.terrain.destroy());
    // props
    this.add.image(90, 575, 'props_tropical', 'palm').setOrigin(0.5, 1).setDepth(4).setScale(1.25);
    this.add.image(1210, 610, 'props_tropical', 'palm').setOrigin(0.5, 1).setDepth(4).setFlipX(true);
    this.add.image(640, 590, 'props_tropical', 'bush').setOrigin(0.5, 1).setDepth(4).setScale(0.9);
    // water strip
    const water = this.add.graphics().setDepth(6);
    water.fillStyle(0x2aa3c9, 0.9).fillRect(0, 690, W, 40);
    this.tweens.add({ targets: water, y: 4, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    // worms
    const worm = (team: TeamId, pose: string, x: number, y: number, s: number, flip = false) => {
      const meta = (this.cache.json.get('wormMeta') as any)[team][pose];
      const img = this.add.image(x, y, 'worms', `${team}_${pose}`).setOrigin(meta.ox, meta.oy).setScale(flip ? -s : s, s).setDepth(8);
      this.worms.push({ img, base: s, sx: flip ? -1 : 1, t: Math.random() * 6 });
      return img;
    };
    worm('red', 'aim_bazooka', 330, 580, 1.55);
    worm('blue', 'scared', 600, 610, 0.8);
    worm('green', 'idle', 1150, 612, 0.55, true);
    worm('yellow', 'celebrate', 1040, 618, 0.5, true);
    this.fx = new Fx(this, 120);
    // logo
    const logo = this.add.image(W / 2 - 40, 170, 'logo').setScale(1.18).setDepth(20);
    this.tweens.add({ targets: logo, scale: 1.23, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    logo.setAlpha(0).setY(120);
    this.tweens.add({ targets: logo, alpha: 1, y: 170, duration: 600, ease: 'Back.Out' });
    // menu panel
    const px = 925, py = 528;
    this.add.image(px, py, panelTex(this, 'glass', 430, 360, 24)).setDepth(20);
    const items: [string, string | undefined, () => void][] = [
      ['שחקן מול מחשב', undefined, () => fadeTo(this, 'Setup', { mode: 'vsbot' })],
      ['משחק מרובה שחקנים', '(מסך אחד)', () => fadeTo(this, 'Setup', { mode: 'hotseat' })],
      ['אתגרים', undefined, () => fadeTo(this, 'Challenges')],
      ['הגדרות', undefined, () => fadeTo(this, 'Settings', {})],
    ];
    items.forEach(([label, sub, cb], i) => {
      const b = new Button(this, px, py - 120 + i * 80, 380, 66, label, cb, { style: 'blue', size: 26, sub, nav: this.nav });
      b.setDepth(21);
      this.nav.add(b);
      b.setAlpha(0); b.x += 60;
      this.tweens.add({ targets: b, alpha: 1, x: px, duration: 380, delay: 150 + i * 70, ease: 'Back.Out' });
    });
    // decorative icons inside the buttons (drawn, language-neutral)
    // bottom bar: version, download page, settings, exit
    txt(this, 40, H - 14, `v${VERSION}`, 15, '#ffffff', { weight: '700', stroke: '#0a1a2b', sw: 3 }).setDepth(30);
    if (platform() === 'web') {
      const dl = new Button(this, 150, H - 44, 180, 46, 'הורדת המשחק', () => openUrl(DOWNLOAD_PAGE), { style: 'navy', size: 18, nav: this.nav });
      dl.setDepth(30); this.nav.add(dl);
    }
    if (platform() !== 'web') {
      const ex = new Button(this, W - 60, H - 44, 72, 52, 'יציאה', () => this.quit(), { style: 'navy', size: 16, nav: this.nav });
      ex.setDepth(30); this.nav.add(ex);
    }
    this.nav.focus(0, false);
    // quick-start hint for TV / keyboard
    (window as any).__kt = { menu: this };
  }

  quit() {
    sfx.back();
    if (platform() === 'desktop') window.desktop?.quit();
    else window.Capacitor?.Plugins?.App?.exitApp?.();
  }

  update(_t: number, dms: number) {
    const dt = dms / 1000;
    this.nav.update();
    for (const w of this.worms) {
      w.t += dt;
      const b = Math.sin(w.t * 2.6) * 0.03;
      w.img.setScale(w.base * w.sx * (1 - b * 0.6), w.base * (1 + b));
    }
    this.fx.update(dt);
    this.terrain.flush();
    // distant explosions + fireworks
    this.boomT -= dt;
    if (this.boomT <= 0) {
      this.boomT = 2.5 + Math.random() * 3;
      const x = 1000 + Math.random() * 220, y = 600 + Math.random() * 30;
      this.fx.explosion(x, y, 30 + Math.random() * 20);
      this.terrain.carve(x, y + 10, 16);
    }
    this.fwT -= dt;
    if (this.fwT <= 0) {
      this.fwT = 1.2 + Math.random() * 1.6;
      const x = 150 + Math.random() * (W - 300), y = 60 + Math.random() * 180;
      const tint = [0xff7ab0, 0xffe066, 0x7ad8ff, 0xa0ff8a][Math.floor(Math.random() * 4)];
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2, sp = 120 + Math.random() * 60;
        this.fx.spawn('spark_trail', x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grav: 90, drag: 1.2, max: 1.1, s0: 0.28, s1: 0.06, a0: 1, a1: 0, rot: a, tint, add: true, depth: 3 });
      }
    }
  }
}

function imgData(scene: Phaser.Scene, key: string): ImageData {
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}
export { imgData };
void TEAM_INFO;
export type { MatchConfig };
