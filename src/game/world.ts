// The battlefield: worms, projectiles, crates, mines, graves, explosions. Fixed-step simulation.
import Phaser from 'phaser';
import { GRAVITY, MAP_W, TEAM_INFO, FONT, type TeamId, type WeaponId, type Difficulty, PX_PER_M } from '../core/consts';
import { sfx } from '../core/audio';
import { vibrate } from '../core/platform';
import { stepBall, type Ball } from './physics';
import type { Terrain } from './terrain';
import type { Fx } from './fx';

export interface TeamStats { damage: number; kills: number; longest: number; shots: number }
export interface Team {
  id: TeamId; name: string; human: boolean; diff: Difficulty;
  worms: Worm[]; ammo: Record<WeaponId, number>; next: number; stats: TeamStats; order: number;
  dummy?: boolean; // challenge targets: never take a turn
}

const SLOPE = 4;
let wormMeta: Record<string, Record<string, { ox: number; oy: number }>> = {};
export function setWormMeta(m: typeof wormMeta) { wormMeta = m; }

export type Pose = 'idle' | 'walk1' | 'walk2' | 'jump' | 'aim_bazooka' | 'throw' | 'rope' | 'hurt' | 'fly' | 'drown' | 'celebrate' | 'scared';

export class Worm implements Ball {
  x = 0; y = 0; vx = 0; vy = 0; r = 10;
  state: 'ground' | 'air' | 'rope' | 'drown' | 'gone' = 'air';
  facing: 1 | -1 = 1;
  aim = -0.6; // radians, negative = up
  health: number;
  shown: number;
  maxHealth: number;
  lastHitBy: Team | null = null;
  sprite: Phaser.GameObjects.Image;
  nameT: Phaser.GameObjects.Text;
  hpBg: Phaser.GameObjects.Image;
  hpT: Phaser.GameObjects.Text;
  pose: Pose = 'idle';
  forcePose: Pose | null = null;
  walking = false;
  walkT = 0; squash = 0; hurtT = 0; spin = 0; celebrate = false; t = Math.random() * 10;
  airT = 0; contactT = 0; knocked = false; backflip = false;
  rope: { ax: number; ay: number; len: number } | null = null;
  drownT = 0;
  thinking = false;
  dirty = false; // health changed this turn
  constructor(public world: World, public team: Team, public name: string, health: number) {
    this.health = this.shown = this.maxHealth = health;
    const s = world.scene;
    this.sprite = s.add.image(0, 0, 'worms', `${team.id}_idle`).setDepth(20);
    const info = TEAM_INFO[team.id];
    this.nameT = s.add.text(0, 0, name, { fontFamily: FONT, fontSize: '17px', fontStyle: '800', color: info.css, stroke: '#ffffff', strokeThickness: 4, rtl: true })
      .setOrigin(0.5, 1).setDepth(50);
    this.hpBg = s.add.image(0, 0, `pill_${team.id}`).setDepth(50).setOrigin(0.5, 1);
    this.hpT = s.add.text(0, 0, String(health), { fontFamily: FONT, fontSize: '15px', fontStyle: '800', color: '#ffffff' }).setOrigin(0.5, 1).setDepth(51);
  }

  get alive() { return this.state !== 'gone' && this.state !== 'drown' && this.health > 0; }
  get inPlay() { return this.state !== 'gone' && this.state !== 'drown'; }
  get cx() { return this.x; }
  get cy() { return this.y - 8; }

  // aim direction in world space
  aimVec() { return { x: Math.cos(this.aim) * this.facing, y: Math.sin(this.aim) }; }

  // ---- ground movement ----
  feet() { return Math.round(this.y) + 11; }
  onGroundCheck(): boolean {
    const t = this.world.terrain;
    const fy = this.feet();
    for (const dx of [0, -3, 3]) for (let k = 0; k <= 2; k++) if (t.solid(this.x + dx, fy + k)) return true;
    return false;
  }

  // one pixel of walking; returns false if blocked
  walkStep(dir: 1 | -1): boolean {
    const t = this.world.terrain;
    const nx = Math.round(this.x) + dir;
    const fy = this.feet();
    let s = -1;
    if (t.solid(nx, fy - 1)) {
      for (let k = 1; k <= SLOPE; k++) if (t.solid(nx, fy - k) && !t.solid(nx, fy - k - 1)) { s = fy - k; break; }
      if (s < 0) return false;
    } else if (t.solid(nx, fy)) s = fy;
    else {
      for (let k = 1; k <= SLOPE + 2; k++) if (t.solid(nx, fy + k)) { s = fy + k; break; }
      if (s < 0) {
        // walked off a ledge
        this.x = nx; this.state = 'air'; this.vx = dir * 70; this.vy = 0; this.airT = 0; this.knocked = false;
        return true;
      }
    }
    if (t.circleHit(nx, s - 12, 8.5)) return false;
    this.x = nx; this.y = s - 11;
    return true;
  }

  jump(back: boolean) {
    if (this.state !== 'ground') return;
    this.state = 'air'; this.airT = 0; this.knocked = false; this.backflip = back;
    if (back) { this.vx = -this.facing * 70; this.vy = -500; } else { this.vx = this.facing * 175; this.vy = -330; }
    this.y -= 2;
    this.squash = -0.3;
    sfx.jump();
  }

  // ---- per physics step ----
  step(dt: number) {
    const w = this.world;
    this.t += dt;
    if (this.state === 'gone') return;
    if (this.state === 'drown') {
      this.drownT += dt;
      this.y += 30 * dt;
      if (this.drownT > 2.2) this.setGone();
      return;
    }
    if (this.state === 'ground') {
      if (!this.onGroundCheck()) { this.state = 'air'; this.vx = 0; this.vy = 0; this.airT = 0; }
    }
    if (this.state === 'rope' && this.rope) {
      const r = this.rope;
      this.vy += GRAVITY * dt;
      let nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      let dx = nx - r.ax, dy = ny - r.ay;
      const d = Math.hypot(dx, dy) || 1;
      if (d > r.len) {
        nx = r.ax + (dx / d) * r.len; ny = r.ay + (dy / d) * r.len;
        // remove outward radial velocity
        const ux = dx / d, uy = dy / d;
        const vr = this.vx * ux + this.vy * uy;
        if (vr > 0) { this.vx -= vr * ux; this.vy -= vr * uy; }
      }
      if (w.terrain.circleHit(nx, ny, this.r)) {
        const n = w.terrain.normal(nx, ny, this.r);
        const vn = this.vx * n.x + this.vy * n.y;
        if (vn < 0) { this.vx -= 1.4 * vn * n.x; this.vy -= 1.4 * vn * n.y; }
        this.vx *= 0.8; this.vy *= 0.8;
      } else { this.x = nx; this.y = ny; }
      this.vx *= 0.999; this.vy *= 0.999;
      if (this.y > w.waterY) this.startDrown();
      return;
    }
    if (this.state === 'air') {
      this.airT += dt;
      const before = this.vy;
      const hit = stepBall(this, { bounce: this.knocked ? 0.35 : 0.1, friction: this.knocked ? 0.82 : 0.6, windK: 0 }, w.terrain, 0, dt);
      if (this.knocked) this.spin += this.vx * dt * 0.05;
      else if (this.backflip) this.spin -= this.facing * dt * 9.5;
      if (hit.hit) {
        this.contactT += dt;
        const impact = hit.speed;
        const sp = Math.hypot(this.vx, this.vy);
        if ((hit.ny < -0.5 && sp < 160) || (this.contactT > 0.6 && sp < 260)) {
          this.land(impact || Math.max(0, before));
        } else if (impact > 120) sfx.land();
      } else this.contactT = 0;
      if (this.y > w.waterY || this.x < -80 || this.x > MAP_W + 80) this.startDrown();
    }
  }

  land(impact: number) {
    const t = this.world.terrain;
    this.state = 'ground'; this.vx = 0; this.vy = 0; this.spin = 0; this.backflip = false; this.contactT = 0;
    // snap feet to the surface
    const s = t.groundBelow(this.x, this.y - 6, 30);
    if (s >= 0 && !t.circleHit(this.x, s - 12, 8.5)) this.y = s - 11;
    this.squash = Math.min(0.35, 0.12 + impact / 2000);
    if (impact > 520) {
      const dmg = Math.min(40, Math.round((impact - 520) / 12));
      if (dmg > 0) { this.world.damage(this, dmg, null); }
    }
    if (impact > 160) sfx.land();
    this.knocked = false;
  }

  startDrown() {
    if (this.state === 'drown' || this.state === 'gone') return;
    this.rope = null;
    this.state = 'drown'; this.drownT = 0; this.vx = 0; this.vy = 0;
    this.y = Math.max(this.y, this.world.waterY - 10);
    this.health = 0;
    this.world.fx.splash(this.x, this.world.waterY, 1);
    sfx.splash(); sfx.voice('bye', 1.2);
    this.world.onDrown(this);
  }

  setGone() {
    this.state = 'gone';
    this.sprite.setVisible(false); this.nameT.setVisible(false); this.hpBg.setVisible(false); this.hpT.setVisible(false);
  }

  // ---- visuals ----
  render(dt: number, zoom: number, active: boolean) {
    if (this.state === 'gone') return;
    let pose: Pose = 'idle';
    if (this.state === 'drown') pose = 'drown';
    else if (this.state === 'rope') pose = 'rope';
    else if (this.state === 'air') pose = this.knocked ? 'fly' : 'jump';
    else if (this.walking) pose = Math.floor(this.walkT / 0.13) % 2 ? 'walk2' : 'walk1';
    else if (this.hurtT > 0) pose = 'hurt';
    else if (this.celebrate) pose = 'celebrate';
    else if (this.forcePose) pose = this.forcePose;
    else if (this.world.danger(this)) pose = 'scared';
    this.pose = pose;
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.squash *= Math.pow(0.0008, dt);
    const meta = wormMeta[this.team.id]?.[pose] || { ox: 0.5, oy: 1 };
    const spr = this.sprite;
    spr.setFrame(`${this.team.id}_${pose}`).setOrigin(meta.ox, meta.oy);
    let sx = 0.5, sy = 0.5, ox = 0, oy = 0, rot = 0;
    // procedural animation
    const breath = Math.sin(this.t * 2.6) * 0.025;
    if (pose === 'idle' || pose === 'aim_bazooka' || pose === 'throw' || pose === 'scared') { sy *= 1 + breath; sx *= 1 - breath * 0.6; }
    if (pose === 'walk1' || pose === 'walk2') { oy = -Math.abs(Math.sin(this.walkT * 24)) * 2.5; sy *= 1 + Math.sin(this.walkT * 24) * 0.03; }
    if (pose === 'jump') { const st = Math.min(0.14, Math.abs(this.vy) / 3000); sy *= 1 + st; sx *= 1 - st * 0.6; }
    if (pose === 'fly' || this.backflip) rot = this.spin;
    if (pose === 'hurt') ox = Math.sin(this.t * 60) * 3 * Math.min(1, this.hurtT * 2);
    if (pose === 'celebrate') { oy = -Math.abs(Math.sin(this.t * 7)) * 12; sy *= 1 + Math.sin(this.t * 14) * 0.04; }
    if (pose === 'scared') ox = Math.sin(this.t * 40) * 1.2;
    if (pose === 'drown') { oy = Math.sin(this.t * 6) * 3; }
    if (this.squash > 0.01) { sy *= 1 - this.squash; sx *= 1 + this.squash * 0.7; }
    else if (this.squash < -0.01) { sy *= 1 - this.squash; sx *= 1 + this.squash * 0.5; }
    if (pose === 'rope' && this.rope) rot = Math.atan2(this.x - this.rope.ax, this.rope.ay - this.y) * 0.6;
    spr.setPosition(this.x + ox, this.y + 11 + oy).setScale(sx * this.facing, sy).setRotation(rot);
    if (this.state === 'drown') spr.setAlpha(Math.max(0, 1 - this.drownT / 2.2));
    // labels: constant on-screen size
    const ls = Math.min(1.8, Math.max(0.85, 1 / zoom));
    const top = this.y - 50;
    const showLabels = this.state !== 'drown';
    this.nameT.setVisible(showLabels).setPosition(this.x, top - 22 * ls).setScale(ls).setAlpha(active ? 1 : 0.92);
    this.hpBg.setVisible(showLabels).setPosition(this.x, top).setScale(ls);
    this.hpT.setVisible(showLabels).setPosition(this.x, top - 1 * ls).setScale(ls);
    if (Math.round(this.shown) !== Number(this.hpT.text)) this.hpT.setText(String(Math.max(0, Math.round(this.shown))));
  }

  destroy() { this.sprite.destroy(); this.nameT.destroy(); this.hpBg.destroy(); this.hpT.destroy(); }
}

// ---------------- objects ----------------
export type ObjKind = 'rocket' | 'grenade' | 'cluster' | 'bomblet' | 'banana' | 'piece' | 'bomb' | 'dynamite' | 'mine' | 'sheep' | 'crate' | 'grave' | 'pellet';

export abstract class Obj implements Ball {
  x: number; y: number; vx = 0; vy = 0; r = 6;
  alive = true;
  sprite: Phaser.GameObjects.Image | null = null;
  abstract kind: ObjKind;
  owner: Worm | null = null;
  origin = { x: 0, y: 0 };
  constructor(public world: World, x: number, y: number) { this.x = x; this.y = y; this.origin = { x, y }; }
  abstract step(dt: number): void;
  render(_dt: number) { this.sprite?.setPosition(this.x, this.y); }
  get busy() { return true; } // keeps the turn from ending
  kill() { this.alive = false; this.sprite?.destroy(); this.sprite = null; }
  push(vx: number, vy: number) { this.vx += vx; this.vy += vy; }
  inWater() { return this.y > this.world.waterY || this.x < -100 || this.x > MAP_W + 100; }
}

interface ProjSpec { frame: string; r: number; bounce: number; friction: number; windK: number; fuse?: number; impact: boolean; blast: number; dmg: number; scale: number; spinK: number }
export const PROJ: Record<string, ProjSpec> = {
  rocket: { frame: 'proj_rocket', r: 4, bounce: 0, friction: 0, windK: 1, impact: true, blast: 52, dmg: 50, scale: 0.55, spinK: 0 },
  grenade: { frame: 'proj_grenade', r: 5, bounce: 0.5, friction: 0.88, windK: 0.25, fuse: 3, impact: false, blast: 52, dmg: 50, scale: 0.5, spinK: 0.06 },
  cluster: { frame: 'proj_grenade', r: 5, bounce: 0.5, friction: 0.88, windK: 0.25, fuse: 3, impact: false, blast: 40, dmg: 30, scale: 0.5, spinK: 0.06 },
  bomblet: { frame: 'proj_cluster_bomblet', r: 3, bounce: 0, friction: 0, windK: 0.25, impact: true, blast: 28, dmg: 20, scale: 0.42, spinK: 0.05 },
  banana: { frame: 'proj_banana', r: 6, bounce: 0.5, friction: 0.88, windK: 0.25, fuse: 3, impact: false, blast: 95, dmg: 75, scale: 0.6, spinK: 0.07 },
  piece: { frame: 'proj_banana_piece', r: 4, bounce: 0, friction: 0, windK: 0.2, impact: true, blast: 58, dmg: 45, scale: 0.55, spinK: 0.09 },
  bomb: { frame: 'proj_airstrike_bomb', r: 4, bounce: 0, friction: 0, windK: 0.6, impact: true, blast: 34, dmg: 30, scale: 0.5, spinK: 0 },
  dynamite: { frame: 'proj_dynamite', r: 6, bounce: 0.12, friction: 0.5, windK: 0, fuse: 5, impact: false, blast: 82, dmg: 75, scale: 0.55, spinK: 0.02 },
};

export class Proj extends Obj {
  kind: ObjKind;
  spec: ProjSpec;
  fuse: number;
  t = 0;
  rot = 0;
  ignoreOwnerT = 0.25;
  fuseText: Phaser.GameObjects.Text | null = null;
  constructor(world: World, kind: ObjKind, x: number, y: number, vx: number, vy: number, owner: Worm | null, fuse?: number) {
    super(world, x, y);
    this.kind = kind; this.spec = PROJ[kind]; this.vx = vx; this.vy = vy; this.owner = owner; this.r = this.spec.r;
    this.fuse = fuse ?? this.spec.fuse ?? 99;
    this.sprite = world.scene.add.image(x, y, 'fx', this.spec.frame).setScale(this.spec.scale).setDepth(25);
    if (this.spec.fuse !== undefined) {
      this.fuseText = world.scene.add.text(x, y - 22, '', { fontFamily: FONT, fontSize: '16px', fontStyle: '800', color: '#ffffff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(52);
    }
  }
  step(dt: number) {
    const w = this.world;
    this.t += dt;
    const s = this.spec;
    const hit = stepBall(this, { bounce: s.bounce, friction: s.friction, windK: s.windK }, w.terrain, w.wind, dt);
    if (this.inWater()) { w.fx.splash(this.x, w.waterY, 0.6); sfx.splash(); this.kill(); return; }
    // worm contact (impact weapons)
    if (s.impact) {
      for (const wm of w.worms) {
        if (!wm.inPlay || (wm === this.owner && this.t < this.ignoreOwnerT)) continue;
        if (Math.hypot(wm.x - this.x, wm.y - 6 - this.y) < 16 + this.r) { this.detonate(); return; }
      }
      if (hit.hit) { this.detonate(); return; }
    } else if (hit.hit && hit.speed > 80) sfx.bounce();
    if (this.kind === 'rocket' && Math.random() < 0.8) w.fx.smokePuff(this.x - this.vx * 0.02, this.y - this.vy * 0.02, 0.22, 0.7);
    if (this.kind === 'dynamite' && Math.random() < 0.5) {
      w.fx.spawn('spark_1', this.x + 4, this.y - 12, { vx: (Math.random() - 0.5) * 80, vy: -60 - Math.random() * 60, grav: 300, max: 0.3, s0: 0.12, s1: 0.04, add: true, depth: 30 });
      sfx.fuse();
    }
    if (s.fuse !== undefined) {
      this.fuse -= dt;
      if (this.fuse <= 0) { this.detonate(); return; }
    }
  }
  render(dt: number) {
    if (!this.sprite) return;
    const s = this.spec;
    if (this.kind === 'rocket' || this.kind === 'bomb') this.rot = Math.atan2(this.vy, this.vx) + (this.kind === 'bomb' ? -Math.PI / 2 : 0);
    else this.rot += this.vx * s.spinK * dt;
    this.sprite.setPosition(this.x, this.y).setRotation(this.rot);
    if (this.fuseText) {
      const z = this.world.zoom;
      this.fuseText.setPosition(this.x, this.y - 22).setScale(Math.min(1.8, 1 / z)).setText(String(Math.max(1, Math.ceil(this.fuse))));
    }
  }
  kill() { super.kill(); this.fuseText?.destroy(); this.fuseText = null; }
  detonate() {
    if (!this.alive) return;
    const w = this.world;
    const s = this.spec;
    const x = this.x, y = this.y;
    this.kill();
    w.explode(x, y, s.blast, s.dmg, this.owner, this.origin);
    if (this.kind === 'cluster') {
      for (let i = 0; i < 5; i++) w.add(new Proj(w, 'bomblet', x, y - 6, (i - 2) * 70 + (Math.random() - 0.5) * 40, -320 - Math.random() * 160, this.owner));
    }
    if (this.kind === 'banana') {
      for (let i = 0; i < 5; i++) w.add(new Proj(w, 'piece', x, y - 8, (i - 2) * 120 + (Math.random() - 0.5) * 60, -480 - Math.random() * 220, this.owner));
    }
  }
}

export class Mine extends Obj {
  kind: ObjKind = 'mine';
  armT = 2;
  trig = -1;
  blink = 0;
  settled = false;
  constructor(world: World, x: number, y: number, vx: number, vy: number, owner: Worm | null, armed = false) {
    super(world, x, y);
    this.vx = vx; this.vy = vy; this.owner = owner; this.r = 6;
    if (armed) this.armT = 0;
    this.sprite = world.scene.add.image(x, y, 'fx', 'proj_mine').setScale(0.42).setDepth(24);
  }
  get busy() { return !this.settled || this.trig >= 0 || this.armT > 0; }
  step(dt: number) {
    const w = this.world;
    const hit = stepBall(this, { bounce: 0.2, friction: 0.5, windK: 0 }, w.terrain, 0, dt);
    this.settled = hit.hit && Math.hypot(this.vx, this.vy) < 25;
    if (this.settled) { this.vx = 0; this.vy = 0; }
    if (this.inWater()) { w.fx.splash(this.x, w.waterY, 0.5); sfx.splash(); this.kill(); return; }
    if (this.armT > 0) { this.armT -= dt; return; }
    if (this.trig < 0) {
      for (const wm of w.worms) if (wm.alive && Math.hypot(wm.x - this.x, wm.y - this.y) < 42) { this.trigger(1); break; }
    } else {
      this.trig -= dt;
      this.blink += dt;
      if (this.blink > 0.18) { this.blink = 0; sfx.beep(); }
      if (this.trig <= 0) { const x = this.x, y = this.y; this.kill(); w.explode(x, y, 48, 45, this.owner, this.origin); }
    }
  }
  trigger(t: number) { if (this.trig < 0 || this.trig > t) this.trig = t; this.armT = 0; }
  render() {
    if (!this.sprite) return;
    this.sprite.setPosition(this.x, this.y - 2);
    const on = this.armT <= 0 && (this.trig >= 0 ? Math.floor(this.blink * 10) % 2 === 0 : Math.floor(this.world.time * 1.5) % 2 === 0);
    this.sprite.setTint(on ? 0xffffff : 0xb0b0b0);
  }
}

export class Sheep extends Obj {
  kind: ObjKind = 'sheep';
  dir: 1 | -1;
  t = 0;
  grounded = false;
  stuck = 0;
  turned = 0;
  hop = 0;
  constructor(world: World, x: number, y: number, dir: 1 | -1, owner: Worm) {
    super(world, x, y);
    this.dir = dir; this.owner = owner; this.r = 9;
    this.vx = dir * 90; this.vy = -180;
    this.sprite = world.scene.add.image(x, y, 'fx', 'proj_sheep').setScale(0.55).setDepth(25);
    sfx.baa();
  }
  step(dt: number) {
    const w = this.world, t = w.terrain;
    this.t += dt;
    if (this.inWater()) { w.fx.splash(this.x, w.waterY, 0.7); sfx.splash(); sfx.baa(); this.kill(); return; }
    if (this.t > 12) { this.detonate(); return; }
    if (this.grounded) {
      // walk like a worm, hop over bumps
      let moved = 0;
      for (let i = 0; i < 2; i++) {
        const nx = Math.round(this.x) + this.dir;
        const fy = Math.round(this.y) + 10;
        let s = -1;
        if (t.solid(nx, fy - 1)) { for (let k = 1; k <= 6; k++) if (t.solid(nx, fy - k) && !t.solid(nx, fy - k - 1)) { s = fy - k; break; } }
        else if (t.solid(nx, fy)) s = fy;
        else { for (let k = 1; k <= 8; k++) if (t.solid(nx, fy + k)) { s = fy + k; break; } if (s < 0) { this.grounded = false; this.vx = this.dir * 110; this.vy = 0; break; } }
        if (s < 0 || t.circleHit(nx, s - 11, 7.5)) {
          // blocked: hop; if hopping does not help, turn around
          this.grounded = false; this.vx = this.dir * 130; this.vy = -390; this.stuck++;
          if (this.stuck > 2) { this.dir = (this.dir * -1) as 1 | -1; this.stuck = 0; this.turned++; }
          break;
        }
        this.x = nx; this.y = s - 10; moved++;
      }
      if (moved) this.stuck = Math.max(0, this.stuck - 0.02);
      this.hop += dt;
      if (this.hop > 0.9) { this.hop = 0; this.grounded = false; this.vy = -150; this.vx = this.dir * 110; }
      if (Math.random() < 0.004) sfx.baa();
    } else {
      const hit = stepBall(this, { bounce: 0.05, friction: 0.7, windK: 0 }, t, 0, dt);
      if (hit.hit && hit.ny < -0.5) { this.grounded = true; this.vx = 0; this.vy = 0; }
    }
  }
  render() {
    if (!this.sprite) return;
    const bob = this.grounded ? -Math.abs(Math.sin(this.t * 18)) * 3 : 0;
    this.sprite.setPosition(this.x, this.y + bob).setScale(0.55 * this.dir, 0.55).setRotation(this.grounded ? 0 : this.vy * 0.0006 * this.dir);
  }
  detonate() {
    if (!this.alive) return;
    const x = this.x, y = this.y;
    this.kill();
    this.world.explode(x, y, 78, 70, this.owner, this.origin);
    this.world.banner?.('בום! כבשה מתפוצצת');
  }
}

export class Crate extends Obj {
  kind: ObjKind = 'crate';
  chute: Phaser.GameObjects.Image | null;
  landed = false;
  t = 0;
  hp = 1;
  constructor(world: World, x: number, y: number, public type: 'health' | 'weapon') {
    super(world, x, y);
    this.r = 13;
    this.sprite = world.scene.add.image(x, y, 'fx', type === 'health' ? 'crate_health' : 'crate_weapon').setScale(0.48).setDepth(14);
    this.chute = world.scene.add.image(x, y - 40, 'parachute').setDepth(13).setOrigin(0.5, 1);
  }
  get busy() { return !this.landed; }
  step(dt: number) {
    const w = this.world;
    this.t += dt;
    if (!this.landed) {
      const sway = Math.sin(this.t * 2.2) * 30 + w.wind * 60;
      this.vx = sway; this.vy = 85;
      const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      if (w.terrain.circleHit(nx, ny, this.r)) { this.landed = true; this.vx = 0; this.vy = 0; sfx.thud(); this.dropChute(); }
      else { this.x = nx; this.y = ny; }
    } else {
      const hit = stepBall(this, { bounce: 0.1, friction: 0.5, windK: 0 }, w.terrain, 0, dt);
      if (hit.hit && Math.hypot(this.vx, this.vy) < 20) { this.vx = 0; this.vy = 0; }
    }
    if (this.inWater()) { w.fx.splash(this.x, w.waterY, 0.6); sfx.splash(); this.kill(); return; }
    for (const wm of w.worms) {
      if (wm.alive && Math.hypot(wm.x - this.x, wm.y - this.y) < 26) { w.collect(this, wm); return; }
    }
  }
  dropChute() {
    const c = this.chute; this.chute = null;
    if (c) this.world.scene.tweens.add({ targets: c, alpha: 0, scaleY: 0.2, y: c.y + 20, duration: 400, onComplete: () => c.destroy() });
  }
  render() {
    if (!this.sprite) return;
    const rot = this.landed ? 0 : Math.sin(this.t * 2.2) * 0.12;
    this.sprite.setPosition(this.x, this.y - 2).setRotation(rot);
    this.chute?.setPosition(this.x, this.y - 12).setRotation(rot);
  }
  kill() { super.kill(); this.dropChute(); }
}

export class Grave extends Obj {
  kind: ObjKind = 'grave';
  rest = false;
  constructor(world: World, x: number, y: number, team: TeamId) {
    super(world, x, y);
    this.r = 9;
    this.vy = -200;
    this.sprite = world.scene.add.image(x, y, 'fx', `grave_${team}`).setScale(0.62).setDepth(12).setOrigin(0.5, 0.8);
  }
  get busy() { return !this.rest; }
  step(dt: number) {
    const w = this.world;
    const hit = stepBall(this, { bounce: 0.2, friction: 0.6, windK: 0 }, w.terrain, 0, dt);
    this.rest = hit.hit && Math.hypot(this.vx, this.vy) < 30;
    if (this.rest) { this.vx = 0; this.vy = 0; }
    if (this.inWater()) this.kill();
  }
}

// ---------------- world ----------------
export interface WorldEvents {
  shake(intensity: number): void;
  onExplosion(x: number, y: number, r: number): void;
  onCollect(c: Crate, w: Worm): void;
  onDrown(w: Worm): void;
}

export class World {
  worms: Worm[] = [];
  objs: Obj[] = [];
  teams: Team[] = [];
  wind = 0;
  waterY: number;
  time = 0;
  zoom = 1;
  activeTeam: Team | null = null;
  turnDamage = 0;
  banner?: (text: string) => void;
  constructor(public scene: Phaser.Scene, public terrain: Terrain, public fx: Fx, waterY: number, public ev: WorldEvents) {
    this.waterY = waterY;
  }

  add<T extends Obj>(o: T): T { this.objs.push(o); return o; }

  step(dt: number) {
    this.time += dt;
    for (const w of this.worms) w.step(dt);
    for (let i = 0; i < this.objs.length; i++) { const o = this.objs[i]; if (o.alive) o.step(dt); }
    if (this.objs.some((o) => !o.alive)) this.objs = this.objs.filter((o) => o.alive);
  }

  render(dt: number, active: Worm | null) {
    for (const w of this.worms) w.render(dt, this.zoom, w === active);
    for (const o of this.objs) o.render(dt);
    this.fx.wind = this.wind;
  }

  // something dangerous right next to this worm?
  danger(w: Worm): boolean {
    for (const o of this.objs) {
      if (!o.alive) continue;
      if ((o.kind === 'dynamite' || o.kind === 'grenade' || o.kind === 'banana' || o.kind === 'cluster') && Math.hypot(o.x - w.x, o.y - w.y) < 110) return true;
      if (o instanceof Mine && o.trig >= 0 && Math.hypot(o.x - w.x, o.y - w.y) < 90) return true;
      if (o.kind === 'sheep' && Math.hypot(o.x - w.x, o.y - w.y) < 120 && o.owner?.team !== w.team) return true;
    }
    return false;
  }

  busy(): boolean {
    for (const w of this.worms) if (w.state === 'air' || w.state === 'drown' || w.state === 'rope') return true;
    for (const o of this.objs) if (o.alive && o.busy) return true;
    return false;
  }

  damage(w: Worm, dmg: number, by: Worm | null) {
    if (!w.alive || dmg <= 0) return;
    w.health = Math.max(0, w.health - dmg);
    w.dirty = true;
    w.hurtT = 0.6;
    if (by) w.lastHitBy = by.team;
    this.fx.number(w.x, w.y - 60, `-${dmg}`, dmg >= 40 ? '#ff4a1a' : '#ff8c1a', dmg >= 40);
    sfx.voice(w.health <= 0 ? 'bye' : 'hurt', 1 + Math.random() * 0.2);
    if (by && by.team !== w.team) { by.team.stats.damage += dmg; this.turnDamage += dmg; }
  }

  explode(x: number, y: number, r: number, dmg: number, owner: Worm | null, origin?: { x: number; y: number }) {
    this.terrain.carve(x, y, r);
    this.fx.explosion(x, y, r);
    sfx.explosion(r / 55);
    this.ev.shake(r);
    vibrate(Math.min(120, 20 + r));
    let hitEnemy = false;
    for (const w of this.worms) {
      if (!w.inPlay) continue;
      const dx = w.x - x, dy = w.y - 6 - y;
      const d = Math.hypot(dx, dy);
      const reach = r + 18;
      if (d >= reach) continue;
      const f = 1 - d / reach;
      const amount = Math.max(1, Math.round(dmg * Math.min(1, f * 1.25)));
      if (w.state === 'rope') { w.rope = null; w.state = 'air'; }
      this.damage(w, amount, owner);
      if (owner && owner.team !== w.team) hitEnemy = true;
      const l = Math.hypot(dx, dy - 14) || 1;
      const sp = (110 + dmg * 7) * (0.35 + f * 0.65);
      w.vx += (dx / l) * sp; w.vy += ((dy - 14) / l) * sp - 80 * f;
      w.state = 'air'; w.knocked = true; w.airT = 0; w.contactT = 0; w.y -= 2;
    }
    for (const o of this.objs) {
      if (!o.alive) continue;
      const dx = o.x - x, dy = o.y - y;
      const d = Math.hypot(dx, dy);
      if (d > r + 30) continue;
      if (o instanceof Mine) { o.trigger(0.25 + Math.random() * 0.3); o.push((dx / (d || 1)) * 200, -220); }
      else if (o instanceof Crate) { if (d < r + 10 && o.landed) { const cx = o.x, cy = o.y; o.kill(); this.scene.time.delayedCall(120, () => this.explode(cx, cy, 34, 25, null)); } }
      else if (o instanceof Grave || (o instanceof Proj && !o.spec.impact)) { o.push((dx / (d || 1)) * 260, -260); }
    }
    if (owner && origin && hitEnemy) {
      const m = Math.round(Math.hypot(x - origin.x, y - origin.y) / PX_PER_M);
      if (m > owner.team.stats.longest) owner.team.stats.longest = m;
    }
    this.ev.onExplosion(x, y, r);
  }

  collect(c: Crate, w: Worm) {
    c.kill();
    this.ev.onCollect(c, w);
  }

  onDrown(w: Worm) { this.ev.onDrown(w); }
}
