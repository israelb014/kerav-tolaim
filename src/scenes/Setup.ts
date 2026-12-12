// Match setup: team count 2/3/4, per-team name / worms / human-computer / difficulty, map picker, start.
import Phaser from 'phaser';
import { W, H, TEAM_IDS, TEAM_INFO, DIFF_NAMES, THEMES, THEME_NAMES, FONT, type MapTheme, type Difficulty } from '../core/consts';
import { input } from '../core/input';
import { playMusic, sfx } from '../core/audio';
import { save, persist } from '../core/save';
import { Button, FocusNav, txt, canvasTex, fadeTo, fadeIn, type Focusable } from '../ui/kit';
import type { MatchConfig, TeamConfig } from '../game/match';

interface SetupState { count: number; teams: TeamConfig[]; theme: MapTheme | 'random' }

export class SetupScene extends Phaser.Scene {
  nav = new FocusNav();
  mode: 'vsbot' | 'hotseat' = 'vsbot';
  st!: SetupState;
  cards: Phaser.GameObjects.Container[] = [];
  dyn: Phaser.GameObjects.GameObject[] = [];
  mapTiles: { theme: MapTheme | 'random'; c: Phaser.GameObjects.Container; sel: Phaser.GameObjects.GameObject[] }[] = [];
  constructor() { super('Setup'); }

  init(data: { mode?: 'vsbot' | 'hotseat' }) { this.mode = data.mode ?? 'vsbot'; }

  create() {
    fadeIn(this);
    input.clearAll();
    playMusic('menu');
    const saved = (save.lastSetup as any)?.[this.mode] as SetupState | undefined;
    this.st = saved && saved.teams?.length === 4 ? saved : {
      count: 2,
      theme: 'tropical',
      teams: TEAM_IDS.map((id, i) => ({ id, name: TEAM_INFO[id].name, human: this.mode === 'hotseat' ? true : i === 0, diff: 1 as Difficulty, worms: 4 })),
    };
    if (this.mode === 'vsbot' && !saved) this.st.teams[1].human = false;
    this.drawBackground();
    this.rebuild();
  }

  drawBackground() {
    this.add.image(W / 2, H / 2, canvasTex(this, 'parchbg', W, H, (c) => {
      const g = c.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 900);
      g.addColorStop(0, '#f6ead0'); g.addColorStop(1, '#dcc597');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // faint map grid + contour lines
      c.strokeStyle = 'rgba(140,105,60,0.12)'; c.lineWidth = 1;
      for (let x = 0; x < W; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y < H; y += 64) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.strokeStyle = 'rgba(140,105,60,0.16)'; c.lineWidth = 2;
      for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(200 + i * 140, 380 + Math.sin(i) * 160, 90 + i * 6, 50, i, 0, Math.PI * 2); c.stroke(); }
      // clouds
      c.fillStyle = 'rgba(255,255,255,0.65)';
      for (const [x, y, r] of [[80, 70, 60], [150, 60, 46], [1180, 60, 70], [1100, 76, 46], [1250, 90, 40]]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
    }));
    // title plaque
    this.add.image(W / 2, 70, canvasTex(this, 'plaque', 440, 96, (c) => {
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.roundRect(30, 18, 384, 74, 30); c.fill();
      c.fillStyle = '#a7834e'; c.beginPath(); c.moveTo(10, 50); c.lineTo(40, 12); c.lineTo(400, 12); c.lineTo(430, 50); c.lineTo(400, 86); c.lineTo(40, 86); c.closePath(); c.fill();
      const g = c.createLinearGradient(0, 16, 0, 82); g.addColorStop(0, '#fff8e8'); g.addColorStop(1, '#ead7ad');
      c.fillStyle = g; c.beginPath(); c.moveTo(20, 50); c.lineTo(46, 18); c.lineTo(394, 18); c.lineTo(420, 50); c.lineTo(394, 80); c.lineTo(46, 80); c.closePath(); c.fill();
    }));
    txt(this, W / 2, 70, 'הגדרת משחק', 40, '#4a3216', { weight: '900' });
    this.add.rectangle(700, 420, 3, 520, 0xb79a6a, 0.6);
    txt(this, 1015, 160, 'בחר מפה', 28, '#4a3216', { weight: '900' });
  }

  rebuild() {
    const keepFocus = this.nav.index;
    for (const o of this.dyn) o.destroy();
    this.dyn = []; this.cards = []; this.mapTiles = [];
    this.nav = new FocusNav();
    this.nav.onBack = () => this.back();
    const d = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.dyn.push(o); return o; };
    // back button (top right, RTL)
    const back = d(new Button(this, W - 100, 70, 130, 54, 'חזרה ›', () => this.back(), { style: 'cream', size: 22, nav: this.nav }));
    // team count
    d(txt(this, 470, 160, 'מספר קבוצות:', 26, '#4a3216', { weight: '900' }));
    [2, 3, 4].forEach((n, i) => {
      const b = d(new Button(this, 330 - i * 62, 160, 54, 50, String(n), () => { this.st.count = n; this.rebuild(); }, { style: this.st.count === n ? 'orange' : 'cream', size: 26, nav: this.nav }));
      this.nav.add(b);
    });
    // team cards (2 x 2), RTL: first card on the right
    for (let i = 0; i < 4; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 520 - col * 340, y = 330 + row * 240;
      this.card(i, x, y, i < this.st.count, d);
    }
    // maps
    const maps: (MapTheme)[] = ['city', 'tropical', 'kitchen', 'ice'];
    maps.forEach((t, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      this.mapTile(t, 880 + col * 262, 270 + row * 160, d);
    });
    this.mapTile('random', 1011, 470, d);
    const start = d(new Button(this, 1011, 630, 330, 84, 'התחל קרב', () => this.start(), { style: 'orange', size: 36, nav: this.nav }));
    this.tweens.add({ targets: start, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.nav.add(back);
    this.nav.add(start);
    if (keepFocus < this.nav.items.length) this.nav.focus(keepFocus, false);
    else this.nav.focus(this.nav.items.indexOf(start), false);
  }

  card(i: number, x: number, y: number, on: boolean, d: <T extends Phaser.GameObjects.GameObject>(o: T) => T) {
    const t = this.st.teams[i];
    const info = TEAM_INFO[t.id];
    const c = d(this.add.container(x, y));
    const cw = 310, ch = 222;
    const bg = this.add.image(0, 0, canvasTex(this, `tcard_${t.id}`, cw + 12, ch + 16, (g) => {
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.roundRect(6, 10, cw, ch, 18); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(6, 4, cw, ch, 18); g.fill();
      g.fillStyle = info.light; g.beginPath(); g.roundRect(9, 7, cw - 6, ch - 6, 15); g.fill();
      g.strokeStyle = info.css; g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.roundRect(9, 7, cw - 6, ch - 6, 15); g.stroke();
    }));
    const head = this.add.image(10, -ch / 2 + 14, canvasTex(this, `thead_${t.id}`, 250, 52, (g) => {
      g.fillStyle = info.dark; g.beginPath(); g.moveTo(14, 8); g.lineTo(240, 8); g.lineTo(250, 46); g.lineTo(4, 46); g.closePath(); g.fill();
      g.fillStyle = info.css; g.beginPath(); g.moveTo(18, 4); g.lineTo(236, 4); g.lineTo(244, 40); g.lineTo(10, 40); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(20, 6, 214, 10);
    }));
    const name = txt(this, 10, -ch / 2 + 8, t.name, 26, '#ffffff', { weight: '900', stroke: info.dark, sw: 4 });
    // emblem (crossed rockets) at the card corner
    const emb = this.add.image(cw / 2 - 28, -ch / 2 + 14, 'fx', 'icon_bazooka').setScale(0.36);
    c.add([bg, head, name, emb]);
    const items: Focusable[] = [];
    if (!on) {
      c.setAlpha(0.35);
      c.add(txt(this, 0, 20, 'לא משתתפת', 22, '#6a5432', { weight: '800' }));
      return;
    }
    // name: click to edit
    head.setInteractive({ useHandCursor: true });
    const editName = () => this.editName(i, x + 10, y - ch / 2 + 8);
    head.on('pointerdown', editName);
    items.push(this.focusFor(c, 10, -ch / 2 + 8, 240, 40, editName));
    // human / computer toggle
    const tg = this.add.container(0, -40);
    const lblH = txt(this, 60, 0, 'שחקן', 20, '#3a2810', { weight: t.human ? '900' : '600' });
    const lblC = txt(this, -82, 0, 'מחשב', 20, '#3a2810', { weight: !t.human ? '900' : '600' });
    const track = this.add.image(-12, 0, canvasTex(this, `toggle_${t.id}`, 64, 34, (g) => {
      g.fillStyle = info.css; g.beginPath(); g.roundRect(2, 2, 60, 30, 15); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.roundRect(4, 4, 56, 12, 6); g.fill();
    }));
    const knob = this.add.circle(t.human ? 4 : -28, 0, 12, 0xffffff).setStrokeStyle(2, 0xcccccc);
    tg.add([lblH, lblC, track, knob]);
    const toggle = () => {
      t.human = !t.human; sfx.click();
      this.tweens.add({ targets: knob, x: t.human ? 4 : -28, duration: 140 });
      this.time.delayedCall(150, () => this.rebuild());
    };
    track.setInteractive({ useHandCursor: true }).on('pointerdown', toggle);
    lblH.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (!t.human) toggle(); });
    lblC.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (t.human) toggle(); });
    c.add(tg);
    items.push(this.focusFor(c, -12, -40, 230, 40, toggle, (dir) => { if ((dir > 0) === t.human) toggle(); }));
    // worms count: 4 worm faces, click to set
    c.add(txt(this, 40, -2, `מספר תולעים: ${t.worms}`, 19, '#3a2810', { weight: '800' }));
    const faces: Phaser.GameObjects.Image[] = [];
    for (let k = 0; k < 4; k++) {
      const fx = 75 - k * 50, fy = 40;
      const frame = this.add.image(fx, fy, canvasTex(this, 'faceframe', 46, 46, (g) => {
        g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(1, 1, 44, 44, 9); g.fill();
        g.strokeStyle = '#c9b08a'; g.lineWidth = 2; g.stroke();
      }));
      const f = this.add.image(fx, fy + 18, 'worms', `${t.id}_idle`).setOrigin(0.5, 1).setScale(0.34).setCrop(0, 0, 200, 90);
      f.setAlpha(k < t.worms ? 1 : 0.25); frame.setAlpha(k < t.worms ? 1 : 0.5);
      frame.setInteractive({ useHandCursor: true }).on('pointerdown', () => { t.worms = k + 1; sfx.click(); this.rebuild(); });
      faces.push(f);
      c.add([frame, f]);
    }
    items.push(this.focusFor(c, 0, 40, 210, 50, () => { t.worms = (t.worms % 4) + 1; this.rebuild(); }, (dir) => { t.worms = Math.max(1, Math.min(4, t.worms - dir)); sfx.click(); this.rebuild(); }));
    // difficulty (computer only)
    if (!t.human) {
      c.add(txt(this, 70, 82, 'רמת קושי:', 17, '#3a2810', { weight: '800' }));
      [0, 1, 2].forEach((lv) => {
        const bx = 10 - (lv - 1) * -70; // RTL: קל on the right
        const sx = -bx + 10;
        const b = this.add.image(sx - 20, 84, canvasTex(this, `seg_${lv === t.diff ? 'on' : 'off'}_${t.id}`, 66, 30, (g) => {
          g.fillStyle = lv === t.diff ? info.css : 'rgba(255,255,255,0.75)'; g.beginPath(); g.roundRect(1, 1, 64, 28, 8); g.fill();
          g.strokeStyle = info.css; g.lineWidth = 2; g.stroke();
        }));
        const l = txt(this, sx - 20, 84, DIFF_NAMES[lv], 16, lv === t.diff ? '#ffffff' : '#3a2810', { weight: '800' });
        b.setInteractive({ useHandCursor: true }).on('pointerdown', () => { t.diff = lv as Difficulty; sfx.click(); this.rebuild(); });
        c.add([b, l]);
      });
      items.push(this.focusFor(c, -20, 84, 220, 34, () => { t.diff = ((t.diff + 1) % 3) as Difficulty; this.rebuild(); }, (dir) => { t.diff = Math.max(0, Math.min(2, t.diff - dir)) as Difficulty; sfx.click(); this.rebuild(); }));
    }
    for (const f of items) this.nav.add(f);
  }

  // invisible focus target with a gold ring over part of a card
  focusFor(c: Phaser.GameObjects.Container, lx: number, ly: number, w: number, h: number, act: () => void, adjust?: (dir: -1 | 1) => void): Focusable {
    const ring = this.add.graphics().setVisible(false);
    ring.lineStyle(4, 0xffb81c, 1).strokeRoundedRect(lx - w / 2, ly - h / 2, w, h, 10);
    c.add(ring);
    return {
      x: c.x + lx, y: c.y + ly, w, h,
      setFocus: (on) => ring.setVisible(on),
      activate: () => { sfx.click(); act(); },
      adjust,
    };
  }

  mapTile(theme: MapTheme | 'random', x: number, y: number, d: <T extends Phaser.GameObjects.GameObject>(o: T) => T) {
    const selected = this.st.theme === theme;
    const c = d(this.add.container(x, y));
    const isR = theme === 'random';
    const w = isR ? 500 : 240, h = isR ? 60 : 140;
    const frame = this.add.image(0, 0, canvasTex(this, `mapframe_${isR}_${selected}`, w + 16, h + 16, (g) => {
      if (selected) { g.shadowColor = '#ffcf3a'; g.shadowBlur = 12; }
      g.fillStyle = selected ? '#ffcf3a' : '#ffffff'; g.beginPath(); g.roundRect(8, 8, w, h, 16); g.fill();
      g.shadowBlur = 0;
      if (isR) { const gr = g.createLinearGradient(0, 12, 0, h); gr.addColorStop(0, '#6a5a9e'); gr.addColorStop(1, '#3d2f6e'); g.fillStyle = gr; g.beginPath(); g.roundRect(12, 12, w - 8, h - 8, 12); g.fill(); }
    }));
    c.add(frame);
    if (!isR) {
      const img = this.add.image(0, 0, `thumb_${theme}`).setDisplaySize(w - 10, h - 10);
      const mask = this.make.graphics({}, false).fillStyle(0xffffff).fillRoundedRect(x - w / 2 + 5, y - h / 2 + 5, w - 10, h - 10, 12);
      img.setMask(mask.createGeometryMask());
      const strip = this.add.rectangle(0, h / 2 - 22, w - 10, 34, 0x2a1e10, 0.65);
      const name = txt(this, 0, h / 2 - 22, THEME_NAMES[theme], 22, '#ffffff', { weight: '900' });
      c.add([img, strip, name]);
      if (selected) {
        const tag = this.add.container(w / 2 - 50, -h / 2 + 22);
        tag.add([this.add.rectangle(0, 0, 76, 26, 0x2a3a20, 0.85).setStrokeStyle(2, 0xffcf3a), txt(this, 0, 0, 'נבחר ✓', 15, '#ffe08a', { weight: '800' })]);
        c.add(tag);
      }
    } else {
      c.add(txt(this, 0, 0, 'מפה אקראית', 24, '#ffffff', { weight: '900' }));
    }
    const pick = () => { this.st.theme = theme; sfx.select(); this.rebuild(); };
    frame.setInteractive({ useHandCursor: true }).on('pointerdown', pick);
    frame.on('pointerover', () => this.tweens.add({ targets: c, scale: 1.04, duration: 100 }));
    frame.on('pointerout', () => this.tweens.add({ targets: c, scale: 1, duration: 100 }));
    const ring = this.add.graphics().setVisible(false);
    ring.lineStyle(5, 0xff8a00, 1).strokeRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 18);
    c.add(ring);
    this.nav.add({ x, y, w, h, setFocus: (on) => ring.setVisible(on), activate: pick });
    this.mapTiles.push({ theme, c, sel: [] });
  }

  editName(i: number, gx: number, gy: number) {
    const t = this.st.teams[i];
    const canvas = this.game.canvas.getBoundingClientRect();
    const sx = canvas.width / W, sy = canvas.height / H;
    const el = document.createElement('input');
    el.className = 'kt-input';
    el.value = t.name; el.maxLength = 14;
    el.style.left = `${canvas.left + (gx - 120) * sx}px`;
    el.style.top = `${canvas.top + (gy - 22) * sy}px`;
    el.style.width = `${240 * sx}px`;
    el.style.height = `${44 * sy}px`;
    el.style.fontSize = `${22 * sy}px`;
    input.textInputActive = true;
    const done = (ok: boolean) => {
      if (!el.isConnected) return;
      const v = el.value.trim();
      if (ok && v) t.name = v;
      el.remove();
      input.textInputActive = false;
      input.clearAll();
      this.rebuild();
    };
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    el.addEventListener('blur', () => done(true));
    document.body.appendChild(el);
    el.focus(); el.select();
  }

  back() { this.remember(); fadeTo(this, 'Menu'); }

  remember() {
    const all = (save.lastSetup as any) || {};
    all[this.mode] = this.st;
    save.lastSetup = all;
    persist();
  }

  start() {
    const teams = this.st.teams.slice(0, this.st.count);
    if (!teams.some((t) => t.human) && this.mode === 'vsbot') teams[0].human = true;
    this.remember();
    const cfg: MatchConfig = { teams: teams.map((t) => ({ ...t })), theme: this.st.theme, seed: Math.floor(Math.random() * 1e9), mode: this.mode };
    sfx.select();
    fadeTo(this, 'Game', cfg);
  }

  update() {
    this.nav.update();
  }
}
export { FONT };
