// Settings: volumes, turn time, worm health, crates, sudden death, camera shake, reset progress.
// Opens as a full screen from the menu, or as an overlay over the pause menu.
import Phaser from 'phaser';
import { W, H } from '../core/consts';
import { input } from '../core/input';
import { sfx, applyVolumes, playMusic } from '../core/audio';
import { settings, persist, resetProgress } from '../core/save';
import { Button, FocusNav, panelTex, txt, fadeTo, fadeIn, canvasTex, type Focusable } from '../ui/kit';

type Row = { label: string; kind: 'slider'; get: () => number; set: (v: number) => void }
  | { label: string; kind: 'choice'; options: string[]; get: () => number; set: (i: number) => void };

export class SettingsScene extends Phaser.Scene {
  nav = new FocusNav();
  overlay = false;
  confirm: Phaser.GameObjects.Container | null = null;
  confirmNav = new FocusNav();
  constructor() { super('Settings'); }
  init(data: { overlay?: boolean }) { this.overlay = !!data.overlay; this.confirm = null; }

  create() {
    if (!this.overlay) fadeIn(this);
    input.clearAll();
    if (this.overlay) this.add.rectangle(W / 2, H / 2, W, H, 0x06101a, 0.75).setInteractive();
    else {
      const bg = this.add.image(W / 2, H / 2, 'bg_ice');
      bg.setScale(Math.max(W / bg.width, H / bg.height)).setTint(0x8fa8c0);
      playMusic('menu');
    }
    this.add.image(W / 2, H / 2 + 10, panelTex(this, 'navy', 760, 620, 26));
    txt(this, W / 2, 62, 'הגדרות', 40, '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 6 });
    this.nav = new FocusNav();
    this.nav.onBack = () => this.close();
    const rows: Row[] = [
      { label: 'מוזיקה', kind: 'slider', get: () => settings.music, set: (v) => { settings.music = v; applyVolumes(); } },
      { label: 'אפקטים', kind: 'slider', get: () => settings.sfx, set: (v) => { settings.sfx = v; applyVolumes(); sfx.click(); } },
      { label: 'זמן תור', kind: 'choice', options: ['30 שנ׳', '45 שנ׳', '60 שנ׳'], get: () => [30, 45, 60].indexOf(settings.turnTime), set: (i) => { settings.turnTime = ([30, 45, 60] as const)[i]; } },
      { label: 'חיים לתולעת', kind: 'choice', options: ['100', '150', '200'], get: () => [100, 150, 200].indexOf(settings.health), set: (i) => { settings.health = ([100, 150, 200] as const)[i]; } },
      { label: 'ארגזי אספקה', kind: 'choice', options: ['בלי', 'מעט', 'רגיל', 'הרבה'], get: () => settings.crates, set: (i) => { settings.crates = i as 0 | 1 | 2 | 3; } },
      { label: 'מוות פתאומי', kind: 'choice', options: ['כבוי', 'פעיל'], get: () => (settings.suddenDeath ? 1 : 0), set: (i) => { settings.suddenDeath = i === 1; } },
      { label: 'רעידת מצלמה', kind: 'choice', options: ['כבויה', 'פעילה'], get: () => (settings.shake ? 1 : 0), set: (i) => { settings.shake = i === 1; } },
    ];
    rows.forEach((r, i) => this.row(r, 140 + i * 62));
    const reset = new Button(this, W / 2 + 160, 600, 260, 56, 'איפוס התקדמות', () => this.askReset(), { style: 'red', size: 22, nav: this.nav });
    const back = new Button(this, W / 2 - 160, 600, 260, 56, this.overlay ? 'חזרה למשחק' : 'חזרה', () => this.close(), { style: 'orange', size: 24, nav: this.nav });
    this.nav.add(reset); this.nav.add(back);
    this.nav.focus(0, false);
  }

  row(r: Row, y: number) {
    const lx = W / 2 + 230, cx = W / 2 - 90;
    txt(this, lx, y, r.label, 24, '#ffffff', { weight: '800' });
    const ring = this.add.graphics().setVisible(false);
    ring.lineStyle(4, 0xffd23c, 1).strokeRoundedRect(W / 2 - 350, y - 26, 700, 52, 14);
    let refresh: () => void;
    let adjust: (dir: -1 | 1) => void;
    if (r.kind === 'slider') {
      const w = 380;
      const track = this.add.image(cx, y, canvasTex(this, 'slidertrack', w + 8, 22, (g) => {
        g.fillStyle = '#081624'; g.beginPath(); g.roundRect(2, 3, w + 4, 16, 8); g.fill();
      }));
      const fill = this.add.rectangle(cx + w / 2, y, w, 12, 0xffb020).setOrigin(1, 0.5);
      const knob = this.add.circle(cx, y, 16, 0xffffff).setStrokeStyle(4, 0xf07a16);
      const pct = txt(this, cx - w / 2 - 44, y, '', 20, '#ffe08a', { weight: '800' });
      // RTL slider: full on the left? keep the natural "more = further from start" with start on the right
      refresh = () => {
        const v = r.get();
        fill.width = Math.max(1, w * v);
        knob.x = cx + w / 2 - w * v;
        pct.setText(`${Math.round(v * 100)}%`);
      };
      const setFromX = (px: number) => { r.set(Phaser.Math.Clamp((cx + w / 2 - px) / w, 0, 1)); refresh(); persist(); };
      track.setInteractive({ useHandCursor: true, draggable: false });
      track.on('pointerdown', (p: Phaser.Input.Pointer) => setFromX(p.x));
      knob.setInteractive({ draggable: true, useHandCursor: true });
      this.input.setDraggable(knob);
      knob.on('drag', (p: Phaser.Input.Pointer) => setFromX(p.x));
      adjust = (dir) => { r.set(Phaser.Math.Clamp(Math.round((r.get() - dir * 0.1) * 10) / 10, 0, 1)); refresh(); persist(); };
    } else {
      const n = r.options.length;
      const bw = Math.min(120, 420 / n), gap = 8;
      const total = n * bw + (n - 1) * gap;
      const btns: { bg: Phaser.GameObjects.Image; t: Phaser.GameObjects.Text }[] = [];
      r.options.forEach((o, i) => {
        const x = cx + total / 2 - bw / 2 - i * (bw + gap); // RTL order
        const bg = this.add.image(x, y, canvasTex(this, `opt_off_${bw}`, bw + 4, 46, (g) => { g.fillStyle = '#163552'; g.beginPath(); g.roundRect(2, 2, bw, 42, 10); g.fill(); g.strokeStyle = '#5cc6ef'; g.lineWidth = 2; g.stroke(); }));
        const t = txt(this, x, y, o, 19, '#ffffff', { weight: '800' });
        bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => { r.set(i); sfx.click(); refresh(); persist(); });
        btns.push({ bg, t });
      });
      canvasTex(this, `opt_on_${bw}`, bw + 4, 46, (g) => {
        const gr = g.createLinearGradient(0, 2, 0, 44); gr.addColorStop(0, '#ffcc4d'); gr.addColorStop(1, '#f07a16');
        g.fillStyle = gr; g.beginPath(); g.roundRect(2, 2, bw, 42, 10); g.fill(); g.strokeStyle = '#8a3e05'; g.lineWidth = 2; g.stroke();
      });
      refresh = () => { const cur = r.get(); btns.forEach((b, i) => { b.bg.setTexture(i === cur ? `opt_on_${bw}` : `opt_off_${bw}`); }); };
      adjust = (dir) => { r.set(Phaser.Math.Clamp(r.get() - dir, 0, n - 1)); sfx.click(); refresh(); persist(); };
    }
    refresh();
    const f: Focusable = { x: W / 2, y, w: 700, h: 52, setFocus: (on) => ring.setVisible(on), activate: () => adjust(-1), adjust };
    this.nav.add(f);
  }

  askReset() {
    if (this.confirm) return;
    const c = this.add.container(W / 2, H / 2).setDepth(50);
    this.confirm = c;
    c.add(this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setInteractive());
    c.add(this.add.image(0, 0, panelTex(this, 'navy', 520, 260, 22)));
    c.add(txt(this, 0, -60, 'לאפס את כל הכוכבים באתגרים?', 26, '#ffffff', { weight: '800' }));
    this.confirmNav = new FocusNav();
    const close = () => { c.destroy(); this.confirm = null; input.clearAll(); };
    this.confirmNav.onBack = close;
    const yes = new Button(this, 110, 50, 180, 58, 'כן, לאפס', () => { resetProgress(); close(); }, { style: 'red', size: 22, nav: this.confirmNav });
    const no = new Button(this, -110, 50, 180, 58, 'ביטול', close, { style: 'blue', size: 22, nav: this.confirmNav });
    c.add([yes, no]);
    // container children: focus coordinates must be in screen space
    this.confirmNav.items = [no, yes].map((b) => ({ x: W / 2 + b.x, y: H / 2 + b.y, w: b.w, h: b.h, setFocus: (on: boolean) => b.setFocus(on), activate: () => b.activate() }));
    this.confirmNav.focus(0, false);
  }

  close() {
    persist();
    if (this.overlay) {
      this.scene.get('Hud')?.events.emit('resume-pause');
      input.clearAll();
      this.scene.stop();
    } else fadeTo(this, 'Menu');
  }

  update() {
    if (this.confirm) this.confirmNav.update(); else this.nav.update();
  }
}
