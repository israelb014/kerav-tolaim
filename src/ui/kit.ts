// UI kit: canvas-generated textures (glossy buttons, panels, pills), buttons with hover/press
// animation, and a focus manager for keyboard / gamepad / TV-remote navigation.
import Phaser from 'phaser';
import { FONT, TEAM_INFO, TEAM_IDS } from '../core/consts';
import { input } from '../core/input';
import { sfx } from '../core/audio';

export type BtnStyle = 'blue' | 'orange' | 'navy' | 'cream' | 'green' | 'red' | 'dark';

const STYLES: Record<BtnStyle, { top: string; bot: string; border: string; rim: string; text: string; shadow: string }> = {
  blue: { top: '#55bdf0', bot: '#1c6aab', border: '#0c3560', rim: '#9fe0ff', text: '#ffffff', shadow: '#0a2a4a' },
  orange: { top: '#ffcc4d', bot: '#f07a16', border: '#8a3e05', rim: '#ffe9a6', text: '#ffffff', shadow: '#6b2e02' },
  navy: { top: '#2b5a82', bot: '#14324f', border: '#0a1a2b', rim: '#6cc9f2', text: '#ffffff', shadow: '#061220' },
  cream: { top: '#fff7e2', bot: '#f1dfb6', border: '#a78350', rim: '#ffffff', text: '#5a3b16', shadow: '#7a5a2e' },
  green: { top: '#7fdc6a', bot: '#2f9a3a', border: '#145a1c', rim: '#c8ffb6', text: '#ffffff', shadow: '#0e3d12' },
  red: { top: '#ff7a6a', bot: '#c9302a', border: '#6a0f0c', rim: '#ffc2b8', text: '#ffffff', shadow: '#4a0806' },
  dark: { top: '#33475c', bot: '#1b2735', border: '#0a1119', rim: '#7d93a8', text: '#e8f2ff', shadow: '#05090e' },
};

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

export function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, w, h)!;
  draw(t.context);
  t.refresh();
  return key;
}

export function buttonTex(scene: Phaser.Scene, style: BtnStyle, w: number, h: number, radius = 16) {
  const key = `btn_${style}_${w}x${h}_${radius}`;
  const s = STYLES[style];
  return canvasTex(scene, key, w + 12, h + 16, (c) => {
    const x = 6, y = 4;
    // drop shadow
    c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, x, y + 6, w, h, radius); c.fill();
    // border
    c.fillStyle = s.border; rr(c, x, y, w, h, radius); c.fill();
    // body gradient
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, s.top); g.addColorStop(1, s.bot);
    c.fillStyle = g; rr(c, x + 3, y + 3, w - 6, h - 6, radius - 3); c.fill();
    // gloss
    const gl = c.createLinearGradient(0, y + 3, 0, y + h * 0.55);
    gl.addColorStop(0, 'rgba(255,255,255,0.45)'); gl.addColorStop(1, 'rgba(255,255,255,0.02)');
    c.fillStyle = gl; rr(c, x + 6, y + 5, w - 12, h * 0.48, radius - 6); c.fill();
    // inner rim
    c.strokeStyle = s.rim; c.globalAlpha = 0.55; c.lineWidth = 2; rr(c, x + 4, y + 4, w - 8, h - 8, radius - 4); c.stroke(); c.globalAlpha = 1;
  });
}

export function focusTex(scene: Phaser.Scene, w: number, h: number, radius = 16) {
  const key = `focus_${w}x${h}_${radius}`;
  return canvasTex(scene, key, w + 28, h + 28, (c) => {
    c.shadowColor = '#ffd23c'; c.shadowBlur = 12;
    c.strokeStyle = '#ffd23c'; c.lineWidth = 5;
    rr(c, 14, 14, w, h, radius); c.stroke();
    c.shadowBlur = 0; c.strokeStyle = '#fff6c8'; c.lineWidth = 1.5; rr(c, 14, 14, w, h, radius); c.stroke();
  });
}

export function panelTex(scene: Phaser.Scene, kind: 'navy' | 'parchment' | 'glass', w: number, h: number, radius = 22) {
  const key = `panel_${kind}_${w}x${h}_${radius}`;
  return canvasTex(scene, key, w + 20, h + 24, (c) => {
    const x = 10, y = 8;
    c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, x, y + 8, w, h, radius); c.fill();
    if (kind === 'navy') {
      c.fillStyle = '#0b1d30'; rr(c, x, y, w, h, radius); c.fill();
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#24557d'); g.addColorStop(1, '#122c45');
      c.fillStyle = g; rr(c, x + 4, y + 4, w - 8, h - 8, radius - 3); c.fill();
      c.strokeStyle = '#5cc6ef'; c.lineWidth = 3; rr(c, x + 6, y + 6, w - 12, h - 12, radius - 5); c.stroke();
      // gold corners
      c.strokeStyle = '#f2c14a'; c.lineWidth = 6; c.lineCap = 'round';
      const L = Math.min(46, w / 5, h / 5);
      for (const [cx, cy, sx, sy] of [[x + 3, y + 3, 1, 1], [x + w - 3, y + 3, -1, 1], [x + 3, y + h - 3, 1, -1], [x + w - 3, y + h - 3, -1, -1]]) {
        c.beginPath(); c.moveTo(cx, cy + sy * L); c.lineTo(cx, cy + sy * radius * 0.5); c.quadraticCurveTo(cx, cy, cx + sx * radius * 0.5, cy); c.lineTo(cx + sx * L, cy); c.stroke();
      }
    } else if (kind === 'parchment') {
      c.fillStyle = '#b48a52'; rr(c, x, y, w, h, radius); c.fill();
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#fbf2dc'); g.addColorStop(1, '#efdcb2');
      c.fillStyle = g; rr(c, x + 3, y + 3, w - 6, h - 6, radius - 3); c.fill();
    } else {
      c.fillStyle = 'rgba(8,24,40,0.78)'; rr(c, x, y, w, h, radius); c.fill();
      c.strokeStyle = 'rgba(120,200,240,0.8)'; c.lineWidth = 2.5; rr(c, x + 2, y + 2, w - 4, h - 4, radius - 2); c.stroke();
    }
  });
}

export function makeCommonTextures(scene: Phaser.Scene) {
  for (const id of TEAM_IDS) {
    const info = TEAM_INFO[id];
    canvasTex(scene, `pill_${id}`, 46, 22, (c) => {
      c.fillStyle = '#ffffff'; rr(c, 1, 1, 44, 20, 9); c.fill();
      c.fillStyle = info.css; rr(c, 3, 3, 40, 16, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.25)'; rr(c, 4, 4, 38, 6, 3); c.fill();
    });
  }
  // parachute
  canvasTex(scene, 'parachute', 70, 64, (c) => {
    c.strokeStyle = '#5a4630'; c.lineWidth = 1.5;
    for (const sx of [6, 22, 48, 64]) { c.beginPath(); c.moveTo(sx, 24); c.lineTo(35, 63); c.stroke(); }
    const cols = ['#e8413c', '#ffffff', '#e8413c', '#ffffff', '#e8413c'];
    for (let i = 0; i < 5; i++) {
      c.fillStyle = cols[i];
      c.beginPath(); c.moveTo(35, 26);
      c.arc(35, 26, 32, Math.PI + (i * Math.PI) / 5, Math.PI + ((i + 1) * Math.PI) / 5); c.closePath(); c.fill();
    }
    c.strokeStyle = '#7a2a1a'; c.lineWidth = 2; c.beginPath(); c.arc(35, 26, 32, Math.PI, 0); c.stroke();
    c.beginPath(); c.moveTo(3, 26); c.quadraticCurveTo(19, 18, 35, 26); c.quadraticCurveTo(51, 18, 67, 26); c.stroke();
  });
  canvasTex(scene, 'dot', 16, 16, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(8, 8, 7, 0, Math.PI * 2); c.fill(); });
  canvasTex(scene, 'ring', 64, 64, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(32, 32, 27, 0, Math.PI * 2); c.stroke(); });
  canvasTex(scene, 'glow', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  canvasTex(scene, 'rays', 512, 512, (c) => {
    c.translate(256, 256);
    for (let i = 0; i < 18; i++) {
      c.rotate((Math.PI * 2) / 18);
      const g = c.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(255,240,180,0.55)'); g.addColorStop(1, 'rgba(255,240,180,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(256, -26); c.lineTo(256, 26); c.closePath(); c.fill();
    }
  });
  canvasTex(scene, 'bullet', 14, 22, (c) => {
    c.fillStyle = '#d9e2ea'; c.beginPath(); c.moveTo(7, 0); c.quadraticCurveTo(13, 6, 12, 10); c.lineTo(12, 21); c.lineTo(2, 21); c.lineTo(2, 10); c.quadraticCurveTo(1, 6, 7, 0); c.fill();
    c.fillStyle = '#8fa3b4'; c.fillRect(2, 16, 10, 5);
  });
}

export function txt(scene: Phaser.Scene, x: number, y: number, s: string, size: number, color = '#ffffff', opts: Partial<Phaser.Types.GameObjects.Text.TextStyle> & { weight?: string; stroke?: string; sw?: number } = {}) {
  const { weight, stroke, sw, ...rest } = opts;
  return scene.add.text(x, y, s, {
    fontFamily: FONT, fontSize: `${size}px`, fontStyle: weight ?? '800', color, rtl: true,
    stroke: stroke ?? undefined, strokeThickness: sw ?? (stroke ? Math.max(2, size / 7) : 0),
    ...rest,
  }).setOrigin(0.5);
}

// ---------- focus navigation ----------
export interface Focusable {
  x: number; y: number; w: number; h: number;
  setFocus(on: boolean): void;
  activate(): void;
  adjust?(dir: -1 | 1): void; // left/right change a value instead of moving focus
  enabled?: () => boolean;
  group?: string;
}

export class FocusNav {
  items: Focusable[] = [];
  index = 0;
  onBack: (() => void) | null = null;
  active = true;
  add(f: Focusable) { this.items.push(f); if (this.items.length === 1) this.focus(0, false); return f; }
  clear() { this.items = []; this.index = 0; }
  current() { return this.items[this.index]; }
  focus(i: number, sound = true) {
    if (i < 0 || i >= this.items.length) return;
    this.items[this.index]?.setFocus(false);
    this.index = i;
    this.items[i].setFocus(true);
    if (sound) sfx.hover();
  }
  focusItem(f: Focusable) { const i = this.items.indexOf(f); if (i >= 0 && i !== this.index) this.focus(i, false); }
  move(dx: number, dy: number) {
    const cur = this.items[this.index];
    if (!cur) return;
    let best = -1, bestScore = 1e9;
    this.items.forEach((it, i) => {
      if (i === this.index || (it.enabled && !it.enabled())) return;
      const vx = it.x - cur.x, vy = it.y - cur.y;
      const along = vx * dx + vy * dy;
      if (along <= 4) return;
      const across = Math.abs(vx * dy - vy * dx);
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0) this.focus(best);
  }
  update() {
    if (!this.active || !this.items.length) return;
    const cur = this.items[this.index];
    if (input.justDown('left')) { if (cur?.adjust) cur.adjust(-1); else this.move(-1, 0); }
    if (input.justDown('right')) { if (cur?.adjust) cur.adjust(1); else this.move(1, 0); }
    if (input.justDown('up')) this.move(0, -1);
    if (input.justDown('down')) this.move(0, 1);
    if (input.justDown('ok') && cur && (!cur.enabled || cur.enabled())) { input.consume('ok'); input.consume('fire'); input.consume('jump'); cur.activate(); }
    else if (input.justDown('back') && this.onBack) { input.consume('back'); input.consume('pause'); sfx.back(); this.onBack(); }
  }
}

export class Button extends Phaser.GameObjects.Container implements Focusable {
  w: number; h: number;
  bg: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  sub?: Phaser.GameObjects.Text;
  icon?: Phaser.GameObjects.Image;
  private focused = false;
  private down = false;
  disabled = false;
  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, private onClick: () => void,
    opts: { style?: BtnStyle; size?: number; icon?: { key: string; frame?: string; scale?: number }; sub?: string; nav?: FocusNav; radius?: number; textColor?: string } = {}) {
    super(scene, x, y);
    this.w = w; this.h = h;
    const style = opts.style ?? 'blue';
    const radius = opts.radius ?? Math.min(18, h / 3);
    this.bg = scene.add.image(0, 2, buttonTex(scene, style, w, h, radius));
    this.ring = scene.add.image(0, 0, focusTex(scene, w + 6, h + 6, radius + 3)).setVisible(false);
    const size = opts.size ?? Math.round(h * 0.42);
    const tc = opts.textColor ?? STYLES[style].text;
    const shadow = STYLES[style].shadow;
    this.label = txt(scene, 0, opts.sub ? -h * 0.14 : -1, text, size, tc, { stroke: style === 'cream' ? undefined : shadow, sw: style === 'cream' ? 0 : 3 });
    this.add([this.ring, this.bg, this.label]);
    if (opts.sub) { this.sub = txt(scene, 0, h * 0.24, opts.sub, Math.round(size * 0.62), tc, { weight: '600', stroke: shadow, sw: 2 }); this.add(this.sub); }
    if (opts.icon) {
      this.icon = scene.add.image(w / 2 - h * 0.55 - 6, 0, opts.icon.key, opts.icon.frame).setScale(opts.icon.scale ?? 1);
      this.add(this.icon);
    }
    this.setSize(w, h);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => { if (!this.disabled) { opts.nav?.focusItem(this); this.hover(true); } });
    this.on('pointerout', () => { this.hover(false); this.down = false; });
    this.on('pointerdown', () => { if (this.disabled) return; this.down = true; scene.tweens.add({ targets: this, scale: 0.94, duration: 60 }); });
    this.on('pointerup', () => {
      if (this.disabled || !this.down) return;
      this.down = false;
      this.activate();
    });
    scene.add.existing(this);
  }
  hover(on: boolean) {
    if (this.disabled) return;
    this.scene.tweens.add({ targets: this, scale: on || this.focused ? 1.05 : 1, duration: 120, ease: 'Back.Out' });
  }
  setFocus(on: boolean) {
    this.focused = on;
    this.ring.setVisible(on);
    if (on) this.scene.tweens.add({ targets: this.ring, alpha: { from: 0.6, to: 1 }, duration: 500, yoyo: true, repeat: -1 });
    else this.scene.tweens.killTweensOf(this.ring);
    this.scene.tweens.add({ targets: this, scale: on ? 1.05 : 1, duration: 120, ease: 'Back.Out' });
  }
  activate() {
    if (this.disabled) return;
    sfx.click();
    this.scene.tweens.add({ targets: this, scale: { from: 0.92, to: this.focused ? 1.05 : 1 }, duration: 160, ease: 'Back.Out' });
    this.onClick();
  }
  setText(s: string) { this.label.setText(s); return this; }
  setDisabled(d: boolean) { this.disabled = d; this.setAlpha(d ? 0.5 : 1); return this; }
  enabled = () => !this.disabled && this.visible;
}

// Fade between scenes
export function fadeTo(scene: Phaser.Scene, key: string, data?: object) {
  scene.input.enabled = false;
  scene.cameras.main.fadeOut(220, 6, 16, 28);
  scene.cameras.main.once('camerafadeoutcomplete', () => {
    for (const s of scene.scene.manager.getScenes(true)) if (s !== scene && s.scene.key !== key) s.scene.stop();
    scene.scene.start(key, data);
  });
}
export function fadeIn(scene: Phaser.Scene) {
  scene.cameras.main.fadeIn(260, 6, 16, 28);
}
