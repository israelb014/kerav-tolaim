// Pooled visual effects: particles (debris, smoke, sparks), explosion flipbooks, damage numbers, popups.
import Phaser from 'phaser';
import { FONT } from '../core/consts';

interface P {
  img: Phaser.GameObjects.Image;
  alive: boolean;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  s0: number; s1: number; a0: number; a1: number;
  rot: number; vr: number; grav: number; drag: number; wind: number;
  frames?: string[];
}

export class Fx {
  private pool: P[] = [];
  private texts: { t: Phaser.GameObjects.Text; alive: boolean; life: number; max: number; vy: number; x: number; y: number; big: boolean }[] = [];
  wind = 0;
  constructor(private scene: Phaser.Scene, size = 260) {
    for (let i = 0; i < size; i++) {
      const img = scene.add.image(0, 0, 'fx', 'smoke_small').setVisible(false).setActive(false);
      this.pool.push({ img, alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, s0: 1, s1: 1, a0: 1, a1: 0, rot: 0, vr: 0, grav: 0, drag: 0, wind: 0 });
    }
    for (let i = 0; i < 24; i++) {
      const t = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '34px', fontStyle: '900', color: '#ff7a1a', stroke: '#3b1200', strokeThickness: 7 })
        .setOrigin(0.5).setVisible(false).setDepth(60);
      this.texts.push({ t, alive: false, life: 0, max: 1, vy: 0, x: 0, y: 0, big: false });
    }
  }

  spawn(frame: string, x: number, y: number, o: Partial<Omit<P, 'img' | 'alive'>> & { depth?: number; tint?: number; add?: boolean } = {}) {
    let p = this.pool.find((q) => !q.alive);
    if (!p) {
      // recycle the oldest
      p = this.pool.reduce((a, b) => (a.life / a.max > b.life / b.max ? a : b));
    }
    p.alive = true; p.x = x; p.y = y;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.life = 0; p.max = o.max ?? 1;
    p.s0 = o.s0 ?? 1; p.s1 = o.s1 ?? p.s0; p.a0 = o.a0 ?? 1; p.a1 = o.a1 ?? 0;
    p.rot = o.rot ?? 0; p.vr = o.vr ?? 0; p.grav = o.grav ?? 0; p.drag = o.drag ?? 0; p.wind = o.wind ?? 0;
    p.frames = o.frames;
    p.img.setFrame(frame).setVisible(true).setActive(true).setPosition(x, y).setScale(p.s0).setAlpha(p.a0).setRotation(p.rot)
      .setDepth(o.depth ?? 40).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    if (o.tint !== undefined) p.img.setTint(o.tint); else p.img.clearTint();
    return p;
  }

  update(dt: number) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) { p.alive = false; p.img.setVisible(false).setActive(false); continue; }
      const k = p.life / p.max;
      p.vy += p.grav * dt;
      p.vx += p.wind * this.wind * dt;
      const dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.frames) p.img.setFrame(p.frames[Math.min(p.frames.length - 1, Math.floor(k * p.frames.length))]);
      p.img.setPosition(p.x, p.y).setRotation(p.rot).setScale(p.s0 + (p.s1 - p.s0) * k).setAlpha(p.a0 + (p.a1 - p.a0) * k);
    }
    for (const t of this.texts) {
      if (!t.alive) continue;
      t.life += dt;
      if (t.life >= t.max) { t.alive = false; t.t.setVisible(false); continue; }
      const k = t.life / t.max;
      t.y += t.vy * dt; t.vy *= 0.96;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : k < 0.2 ? 1.2 - ((k - 0.12) / 0.08) * 0.2 : 1;
      t.t.setPosition(t.x, t.y).setScale(pop * (t.big ? 1.3 : 1)).setAlpha(k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1);
    }
  }

  // explosion: flipbook + flash + smoke + debris + sparks
  explosion(x: number, y: number, r: number, debrisTint?: number) {
    const s = r / 55;
    this.spawn('explosion_1', x, y, { frames: ['explosion_1', 'explosion_2', 'explosion_3', 'explosion_4', 'explosion_5', 'explosion_6'], max: 0.5, s0: s * 0.9, s1: s * 1.25, a0: 1, a1: 0.6, depth: 45, rot: Math.random() * 6 });
    this.spawn('spark_2', x, y, { max: 0.18, s0: s * 1.2, s1: s * 3.2, a0: 0.9, a1: 0, depth: 46, add: true, tint: 0xffe2a0 });
    const nSmoke = Math.round(4 + s * 5);
    for (let i = 0; i < nSmoke; i++) {
      const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 90 * s;
      this.spawn(i % 3 ? 'smoke_medium' : 'smoke_large', x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3,
        { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, max: 1.4 + Math.random() * 1.2, s0: 0.25 * s, s1: 0.8 * s + Math.random() * 0.3, a0: 0.75, a1: 0, drag: 1.4, grav: -40, wind: 60, depth: 42, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.8 });
    }
    const nDeb = Math.round(6 + s * 9);
    for (let i = 0; i < nDeb; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6, sp = 220 + Math.random() * 420 * Math.min(1.6, s);
      this.spawn(`debris_${1 + (i % 5)}`, x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, max: 1.1 + Math.random() * 0.7, s0: 0.45 + Math.random() * 0.5, s1: 0.4, a0: 1, a1: 0.9, grav: 1100, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, depth: 44, tint: debrisTint });
    }
    for (let i = 0; i < 6 + s * 6; i++) {
      const a = Math.random() * Math.PI * 2, sp = 200 + Math.random() * 500;
      this.spawn('spark_trail', x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, max: 0.35 + Math.random() * 0.3, s0: 0.35, s1: 0.1, a0: 1, a1: 0, grav: 500, rot: a, depth: 47, add: true });
    }
  }

  smokePuff(x: number, y: number, s = 0.3, max = 0.9) {
    this.spawn('smoke_small', x, y, { vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 20, max, s0: s * 0.6, s1: s * 1.6, a0: 0.55, a1: 0, wind: 70, drag: 0.5, rot: Math.random() * 6, depth: 38 });
  }

  splash(x: number, y: number, big = 1) {
    this.spawn('water_splash', x, y - 30 * big, { max: 0.7, s0: 0.35 * big, s1: 0.75 * big, a0: 1, a1: 0, depth: 72 });
    for (let i = 0; i < 10; i++) {
      this.spawn('spark_1', x + (Math.random() - 0.5) * 30, y, { vx: (Math.random() - 0.5) * 200, vy: -200 - Math.random() * 260 * big, grav: 900, max: 0.8, s0: 0.18, s1: 0.1, a0: 0.9, a1: 0, tint: 0xd8f6ff, depth: 72 });
    }
  }

  number(x: number, y: number, text: string, color = '#ff7a1a', big = false) {
    const t = this.texts.find((q) => !q.alive) || this.texts[0];
    t.alive = true; t.life = 0; t.max = 1.7; t.vy = -70; t.x = x; t.y = y; t.big = big;
    t.t.setText(text).setColor(color).setVisible(true).setPosition(x, y).setScale(0.5).setAlpha(1);
  }
}
