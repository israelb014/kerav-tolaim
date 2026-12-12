// Victory screen: ribbon title, celebrating winners with trophy, fireworks + confetti, battle stats,
// "play again" / "main menu". Also shows challenge results with stars.
import Phaser from 'phaser';
import { W, H, TEAM_INFO, type TeamId } from '../core/consts';
import { input } from '../core/input';
import { sfx, playMusic } from '../core/audio';
import { setStars } from '../core/save';
import { Button, FocusNav, panelTex, txt, fadeTo, fadeIn, canvasTex } from '../ui/kit';
import { Fx } from '../game/fx';
import type { MatchResult, MatchConfig } from '../game/match';
import { drawStar, challengeConfig } from './Challenges';
import { CHALLENGES } from '../game/challenges';

export class VictoryScene extends Phaser.Scene {
  nav = new FocusNav();
  fx!: Fx;
  res!: MatchResult;
  fwT = 0;
  confetti: { o: Phaser.GameObjects.Rectangle; vx: number; vy: number; vr: number }[] = [];
  constructor() { super('Victory'); }
  init(r: MatchResult) { this.res = r; this.confetti = []; }

  create() {
    fadeIn(this);
    input.clearAll();
    playMusic('menu');
    const r = this.res;
    const ch = r.challenge;
    const won = ch ? ch.won : !!r.winner;
    const team: TeamId = r.winner?.id ?? 'blue';
    const info = TEAM_INFO[team];
    // backdrop: battlefield at dusk
    const bg = this.add.image(W / 2, H / 2, 'bg_city');
    bg.setScale(Math.max(W / bg.width, H / bg.height)).setTint(0xffb890);
    this.add.rectangle(W / 2, H / 2, W, H, 0x3a1e3a, 0.25);
    const rays = this.add.image(W / 2, 300, 'rays').setScale(2.4).setAlpha(won ? 0.7 : 0.25);
    this.tweens.add({ targets: rays, angle: 360, duration: 40000, repeat: -1 });
    this.fx = new Fx(this, 160);
    // ground mound
    this.add.image(W / 2, 470, canvasTex(this, 'mound', 760, 140, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 140); gr.addColorStop(0, '#b0895a'); gr.addColorStop(1, '#5e4126');
      g.fillStyle = gr; g.beginPath(); g.ellipse(380, 120, 370, 110, 0, Math.PI, 0); g.fill();
    }));
    // winners
    if (won) {
      const meta = this.cache.json.get('wormMeta')[team];
      const mk = (pose: string, x: number, s: number, flip: boolean, delay: number) => {
        const m = meta[pose];
        const img = this.add.image(x, 450, 'worms', `${team}_${pose}`).setOrigin(m.ox, m.oy).setScale(flip ? -s : s, s);
        img.y += 200;
        this.tweens.add({ targets: img, y: 450, duration: 600, delay, ease: 'Back.Out' });
        this.tweens.add({ targets: img, y: 436, duration: 380 + delay / 3, yoyo: true, repeat: -1, delay: 700 + delay, ease: 'Sine.InOut' });
        return img;
      };
      mk('celebrate', W / 2 - 230, 1.15, false, 150);
      mk('celebrate', W / 2 + 230, 1.15, true, 300);
      const mid = mk('celebrate', W / 2, 1.45, false, 0);
      const trophy = this.add.image(W / 2 - 70, 250, 'fx', 'trophy').setScale(0.7).setAlpha(0);
      this.tweens.add({ targets: trophy, alpha: 1, y: 230, duration: 700, delay: 500, ease: 'Back.Out' });
      this.tweens.add({ targets: trophy, angle: { from: -6, to: 6 }, duration: 900, yoyo: true, repeat: -1 });
      void mid;
      if (team === 'blue') this.add.image(W / 2 + 300, 320, 'fx', 'flag_blue').setScale(0.7);
      sfx.victory();
    } else {
      const meta = this.cache.json.get('wormMeta').red;
      this.add.image(W / 2, 450, 'worms', 'red_hurt').setOrigin(meta.hurt.ox, meta.hurt.oy).setScale(1.3);
    }
    // ribbon title
    const title = ch ? (ch.won ? 'האתגר הושלם!' : 'האתגר נכשל') : r.winner ? `הקבוצה ${info.short} ניצחה!` : 'תיקו!';
    const ribColor = ch ? (ch.won ? '#2f78c8' : '#8a3a3a') : r.winner ? info.css : '#6a6a8a';
    const rib = this.add.image(W / 2, 112, canvasTex(this, `vribbon_${ribColor}`, 900, 140, (g) => {
      const dark = '#1a1430';
      g.fillStyle = dark; g.beginPath(); g.moveTo(20, 50); g.lineTo(140, 40); g.lineTo(140, 120); g.lineTo(20, 120); g.lineTo(60, 85); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(880, 50); g.lineTo(760, 40); g.lineTo(760, 120); g.lineTo(880, 120); g.lineTo(840, 85); g.closePath(); g.fill();
      g.fillStyle = '#d9a43a'; g.beginPath(); g.moveTo(100, 18); g.quadraticCurveTo(450, -6, 800, 18); g.lineTo(800, 112); g.quadraticCurveTo(450, 88, 100, 112); g.closePath(); g.fill();
      g.fillStyle = ribColor; g.beginPath(); g.moveTo(110, 26); g.quadraticCurveTo(450, 4, 790, 26); g.lineTo(790, 104); g.quadraticCurveTo(450, 80, 110, 104); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(110, 26); g.quadraticCurveTo(450, 4, 790, 26); g.lineTo(790, 50); g.quadraticCurveTo(450, 30, 110, 50); g.closePath(); g.fill();
    }));
    const tt = txt(this, W / 2, 104, title, 50, '#fff3c4', { weight: '900', stroke: '#2a1606', sw: 8 });
    for (const o of [rib, tt]) { o.setScale(0.3).setAlpha(0); this.tweens.add({ targets: o, scale: 1, alpha: 1, duration: 500, ease: 'Back.Out' }); }
    const sg = this.add.graphics();
    const nStars = ch ? ch.stars : r.winner ? 3 : 0;
    for (let k = 0; k < 3; k++) drawStar(sg, W / 2 + (k - 1) * 46, 30 + (k === 1 ? -4 : 4), k === 1 ? 22 : 17, k < nStars ? 0xffd23c : 0x5a5a7a);
    if (ch) setStars(ch.id, ch.stars);
    // stats panel
    const py = 575;
    this.add.image(W / 2, py, panelTex(this, 'navy', 680, 150, 22));
    const head = this.add.image(W / 2, py - 75, canvasTex(this, 'stathead', 280, 46, (g) => {
      g.fillStyle = '#d9a43a'; g.beginPath(); g.moveTo(20, 4); g.lineTo(260, 4); g.lineTo(276, 23); g.lineTo(260, 42); g.lineTo(20, 42); g.lineTo(4, 23); g.closePath(); g.fill();
      g.fillStyle = '#1f5480'; g.beginPath(); g.moveTo(24, 8); g.lineTo(256, 8); g.lineTo(270, 23); g.lineTo(256, 38); g.lineTo(24, 38); g.lineTo(10, 23); g.closePath(); g.fill();
    }));
    void head;
    txt(this, W / 2, py - 75, ch ? 'תוצאה' : 'סטטיסטיקת קרב', 20, '#ffffff', { weight: '800' });
    if (ch) {
      txt(this, W / 2, py + 8, ch.text, 30, '#ffe08a', { weight: '900' });
    } else {
      const boxes: [string, string, string][] = [
        ['נזק כולל', r.stats.damage.toLocaleString('en-US'), 'icon_grenade'],
        ['הריגות', `${r.stats.kills} תולעים`, 'icon_mine'],
        ['היריה הכי ארוכה', `${r.stats.longest} מ׳`, 'proj_rocket'],
      ];
      boxes.forEach(([label, val, icon], i) => {
        const x = W / 2 + (1 - i) * 215;
        this.add.image(x, py + 12, panelTex(this, 'glass', 196, 92, 14));
        txt(this, x, py - 12, label, 17, '#cfe9ff', { weight: '700' });
        const v = txt(this, x + 14, py + 28, val, 28, '#ffe08a', { weight: '900' });
        this.add.image(x - 70, py + 28, 'fx', icon).setScale(0.32);
        v.setScale(0); this.tweens.add({ targets: v, scale: 1, duration: 400, delay: 400 + i * 150, ease: 'Back.Out' });
      });
    }
    // buttons
    this.nav = new FocusNav();
    const again = new Button(this, W / 2 + 150, H - 48, 250, 62, ch ? 'נסה שוב' : 'שחק שוב', () => this.again(), { style: 'orange', size: 26, nav: this.nav });
    const menu = new Button(this, W / 2 - 150, H - 48, 250, 62, ch ? 'אתגרים' : 'תפריט ראשי', () => fadeTo(this, ch ? 'Challenges' : 'Menu'), { style: 'blue', size: 26, nav: this.nav });
    this.nav.add(again); this.nav.add(menu);
    this.nav.onBack = () => fadeTo(this, 'Menu');
    this.nav.focus(0, false);
    // next challenge shortcut
    if (ch?.won) {
      const idx = CHALLENGES.findIndex((c) => c.id === ch.id);
      if (idx >= 0 && idx < CHALLENGES.length - 1) {
        const next = new Button(this, W / 2 + 420, H - 48, 190, 56, 'לאתגר הבא', () => fadeTo(this, 'Game', challengeConfig(CHALLENGES[idx + 1])), { style: 'green', size: 22, nav: this.nav });
        this.nav.add(next);
      }
    }
    (window as any).__kt = { victory: this, result: r };
  }

  again() {
    const cfg: MatchConfig = { ...this.res.config, seed: Math.floor(Math.random() * 1e9) };
    if (cfg.mode === 'challenge') cfg.seed = 12345;
    fadeTo(this, 'Game', cfg);
  }

  update(_t: number, dms: number) {
    const dt = dms / 1000;
    this.nav.update();
    this.fx.update(dt);
    const won = this.res.challenge ? this.res.challenge.won : !!this.res.winner;
    if (!won) return;
    this.fwT -= dt;
    if (this.fwT <= 0) {
      this.fwT = 0.5 + Math.random() * 0.8;
      const x = 120 + Math.random() * (W - 240), y = 60 + Math.random() * 200;
      const tint = [0xff7ab0, 0xffe066, 0x7ad8ff, 0xa0ff8a, 0xffffff][Math.floor(Math.random() * 5)];
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2, sp = 140 + Math.random() * 70;
        this.fx.spawn('spark_trail', x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grav: 90, drag: 1.1, max: 1.2, s0: 0.3, s1: 0.05, a0: 1, a1: 0, rot: a, tint, add: true, depth: 1 });
      }
    }
    if (this.confetti.length < 70 && Math.random() < 0.5) {
      const colors = [0xff5a7a, 0xffd23c, 0x5ac8ff, 0x7aff8a, 0xffffff, 0xff9a3a];
      const o = this.add.rectangle(Math.random() * W, -10, 8, 14, colors[Math.floor(Math.random() * colors.length)]).setDepth(5);
      this.confetti.push({ o, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 80, vr: (Math.random() - 0.5) * 8 });
    }
    for (const c of this.confetti) {
      c.o.x += c.vx * dt + Math.sin(c.o.y / 30) * 0.6; c.o.y += c.vy * dt; c.o.rotation += c.vr * dt;
      c.o.scaleX = Math.cos(c.o.y / 20);
      if (c.o.y > H + 20) { c.o.y = -10; c.o.x = Math.random() * W; }
    }
  }
}
