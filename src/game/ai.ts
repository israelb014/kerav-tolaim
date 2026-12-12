// Computer player. Simulates trajectories (angle × power × weapon, with wind) with the same physics as
// the real projectiles, scores expected damage (avoiding self-damage and water), may walk or grab a
// crate first, teleports or ropes out when stuck. Difficulty = aim error + choice quality.
import { PHYS_DT, type WeaponId, type Difficulty, MAP_W } from '../core/consts';
import { stepBall, type Ball } from './physics';
import { PROJ, Worm, Crate } from './world';
import type { GameScene, Control } from '../scenes/Game';
import { surfaceSpots } from './mapgen';

interface Plan {
  weapon: WeaponId; facing: 1 | -1; aim: number; power: number; fuse: number;
  target?: { x: number; y: number }; score: number; victim?: Worm; walkTo?: number;
}

const ERR_A = [0.1, 0.045, 0.016];
const ERR_P = [0.1, 0.045, 0.018];
const WIND_SENSE = [0.25, 0.75, 1];
const THINK = [1.8, 1.4, 1.1];

function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }

export class Bot {
  phase: 'think' | 'walk' | 'select' | 'aim' | 'charge' | 'sheep' | 'after' | 'rope' = 'think';
  t = 0;
  gen: Generator<void, Plan | null>;
  plan: Plan | null = null;
  aimFrom = 0;
  walkT = 0;
  lastX = 0;
  stuckT = 0;
  replans = 0;
  ropeT = 0;
  shots = 0;
  ready = false;
  minThink: number;
  constructor(private g: GameScene, private w: Worm, private diff: Difficulty) {
    this.gen = this.think();
    w.thinking = true;
    this.minThink = THINK[diff] * (0.8 + Math.random() * 0.4);
  }

  private rethink() {
    this.replans++;
    this.phase = 'think'; this.t = 0; this.ready = false; this.minThink = 0.5;
    this.w.thinking = true; this.gen = this.think();
  }

  private enemies() { return this.g.world.worms.filter((o) => o.alive && o.team !== this.w.team); }

  // ---------------- evaluation ----------------
  private scoreBlast(x: number, y: number, blast: number, dmg: number, mult = 1): number {
    let s = 0;
    const water = this.g.world.waterY;
    for (const o of this.g.world.worms) {
      if (!o.alive) continue;
      const d = Math.hypot(o.x - x, o.y - 6 - y);
      const reach = blast + 18;
      if (d >= reach) continue;
      const f = 1 - d / reach;
      const amount = dmg * Math.min(1, f * 1.25) * mult;
      if (o.team === this.w.team) {
        s -= amount * (o === this.w ? 2.2 : 1.4);
        if (o === this.w && amount >= o.health) s -= 250;
      } else {
        s += amount;
        if (amount >= o.health) s += 35;
        if (o.y > water - 160) s += 12 * f; // may be knocked into the sea
      }
    }
    return s;
  }

  // simulate a projectile; returns where it explodes (null = water / off map)
  private simulate(kind: string, x: number, y: number, vx: number, vy: number, fuse: number): { x: number; y: number; t: number } | null {
    const spec = PROJ[kind];
    const b: Ball = { x, y, vx, vy, r: spec.r };
    const world = this.g.world;
    const wind = world.wind * WIND_SENSE[this.diff];
    const maxT = spec.fuse !== undefined ? fuse : 7;
    let t = 0;
    while (t < maxT) {
      const hit = stepBall(b, { bounce: spec.bounce, friction: spec.friction, windK: spec.windK }, this.g.terrain, wind, PHYS_DT);
      t += PHYS_DT;
      if (b.y > world.waterY || b.x < -100 || b.x > MAP_W + 100) return null;
      if (spec.impact) {
        if (hit.hit) return { x: b.x, y: b.y, t };
        for (const o of world.worms) {
          if (!o.alive || (o === this.w && t < 0.25)) continue;
          if (Math.hypot(o.x - b.x, o.y - 6 - b.y) < 16 + b.r) return { x: b.x, y: b.y, t };
        }
      }
    }
    return { x: b.x, y: b.y, t };
  }

  private allowed(id: WeaponId) {
    if (!this.g.canUse(id)) return false;
    const easy: WeaponId[] = ['bazooka', 'grenade', 'shotgun', 'punch'];
    const med: WeaponId[] = [...easy, 'cluster', 'dynamite', 'airstrike', 'sheep'];
    if (this.diff === 0) return easy.includes(id);
    if (this.diff === 1) return med.includes(id);
    return true;
  }

  private *ballistic(id: WeaponId, fromX: number, fromY: number, out: Plan[]): Generator<void, void> {
    const kind = id === 'bazooka' ? 'rocket' : id;
    const speed = id === 'bazooka' ? 1150 : 900;
    const aStep = [0.16, 0.1, 0.06][this.diff];
    const pStep = [0.13, 0.09, 0.06][this.diff];
    const fuses = id === 'bazooka' ? [3] : this.diff === 2 ? [2, 3, 4] : [3];
    let budget = performance.now();
    for (const facing of [1, -1] as const) for (const fuse of fuses) for (let aim = -1.45; aim <= 0.7; aim += aStep) for (let p = 0.3; p <= 1.001; p += pStep) {
      const ax = Math.cos(aim) * facing, ay = Math.sin(aim);
      const mx = fromX + ax * 18, my = fromY - 8 + ay * 18;
      if (this.g.terrain.solid(mx, my)) continue;
      const r = this.simulate(kind, mx, my, ax * speed * p, ay * speed * p, fuse);
      if (r) {
        const spec = PROJ[kind];
        let s = this.scoreBlast(r.x, r.y, spec.blast, spec.dmg);
        if (id === 'cluster' && s > 0) s *= 1.25;
        if (id === 'banana' && s > 0) s *= 1.45;
        if (s > 2) out.push({ weapon: id, facing, aim, power: p, fuse, score: s });
      }
      if (performance.now() - budget > 5) { yield; budget = performance.now(); }
    }
  }

  private *think(): Generator<void, Plan | null> {
    const w = this.w, g = this.g;
    const plans: Plan[] = [];
    const enemies = this.enemies();
    if (!enemies.length) return null;
    // close-range options
    for (const e of enemies) {
      const dx = e.x - w.x, dy = (e.y - 6) - (w.y - 8);
      const dist = Math.hypot(dx, dy);
      if (this.allowed('punch') && Math.abs(dx) < 28 && Math.abs(dy) < 18) {
        plans.push({ weapon: 'punch', facing: dx >= 0 ? 1 : -1, aim: 0, power: 1, fuse: 3, score: 30 + (e.health <= 30 ? 30 : 0) + (e.y > g.world.waterY - 200 ? 25 : 0) });
      }
      if (this.allowed('shotgun') && dist < 700) {
        const ray = g.terrain.ray(w.x, w.y - 8, dx, dy, dist - 10);
        if (!ray) plans.push({ weapon: 'shotgun', facing: dx >= 0 ? 1 : -1, aim: Math.max(-1.5, Math.min(1.5, Math.atan2(dy, Math.abs(dx)))), power: 1, fuse: 3, score: 40 + (e.health <= 50 ? 20 : 0) - dist / 60, victim: e });
      }
      if (this.allowed('dynamite') && Math.abs(dx) < 55 && Math.abs(dy) < 30 && w.health > 40) {
        plans.push({ weapon: 'dynamite', facing: dx >= 0 ? 1 : -1, aim: 0, power: 1, fuse: 5, score: 55 - Math.abs(dx) * 0.3 });
      }
      if (this.allowed('airstrike') && !g.terrain.ray(e.x, e.y - 30, 0, -1, e.y)) {
        let s = 0;
        for (const o of g.world.worms) if (o.alive && Math.abs(o.x - e.x) < 110 && Math.abs(o.y - e.y) < 80) s += o.team === w.team ? -50 : 40;
        if (Math.abs(w.x - e.x) < 130) s -= 60;
        if (s > 0) plans.push({ weapon: 'airstrike', facing: 1, aim: 0, power: 1, fuse: 3, score: s, target: { x: e.x, y: e.y } });
      }
      if (this.allowed('sheep') && Math.abs(dy) < 50 && Math.abs(dx) > 60 && Math.abs(dx) < 520 && this.flatPath(w.x, e.x, w.y)) {
        plans.push({ weapon: 'sheep', facing: dx >= 0 ? 1 : -1, aim: 0, power: 1, fuse: 3, score: 58, victim: e });
      }
    }
    yield;
    for (const id of ['bazooka', 'grenade', 'cluster', 'banana'] as WeaponId[]) {
      if (!this.allowed(id)) continue;
      yield* this.ballistic(id, w.x, w.y, plans);
    }
    plans.sort((a, b) => b.score - a.score);
    let best = plans[0];
    // nothing good: grab a crate or walk to a better spot
    if (!best || best.score < 15) {
      const crate = g.world.objs.find((o) => o instanceof Crate && (o as Crate).landed && Math.abs(o.x - w.x) < 260 && Math.abs(o.y - w.y) < 40) as Crate | undefined;
      if (crate && this.flatPath(w.x, crate.x, w.y)) {
        const p: Plan = { weapon: 'bazooka', facing: crate.x > w.x ? 1 : -1, aim: -0.5, power: 0.6, fuse: 3, score: 20, walkTo: crate.x };
        return p;
      }
      for (const dir of [1, -1] as const) {
        const end = this.walkSim(dir, 140);
        if (!end) continue;
        const sub: Plan[] = [];
        for (const id of ['bazooka', 'grenade'] as WeaponId[]) if (this.allowed(id)) yield* this.ballistic(id, end.x, end.y, sub);
        sub.sort((a, b) => b.score - a.score);
        if (sub[0] && (!best || sub[0].score > best.score + 8)) { best = { ...sub[0], walkTo: end.x }; plans.unshift(best); }
      }
    }
    if ((!best || best.score < 8) && this.diff > 0 && this.allowed('teleport')) {
      const spots = surfaceSpots(g.terrain, g.world.waterY - 60, 14);
      const e = enemies[Math.floor(Math.random() * enemies.length)];
      const near = spots.filter((s) => { const d = Math.hypot(s.x - e.x, s.y - e.y); return d > 160 && d < 420 && s.y < e.y + 40; });
      if (near.length) {
        const s = near[Math.floor(Math.random() * near.length)];
        return { weapon: 'teleport', facing: 1, aim: 0, power: 1, fuse: 3, score: 5, target: { x: s.x, y: s.y - 20 } };
      }
    }
    if ((!best || best.score < 5) && this.replans === 0 && g.canUse('rope') && this.diff > 0 && this.inPit()) {
      return { weapon: 'rope', facing: enemies[0].x > w.x ? 1 : -1, aim: -1.15, power: 1, fuse: 3, score: 1 };
    }
    if (!best) {
      // last resort: lob a rocket toward the nearest enemy
      const e = enemies.reduce((a, b) => (Math.abs(a.x - w.x) < Math.abs(b.x - w.x) ? a : b));
      return { weapon: g.canUse('bazooka') ? 'bazooka' : 'grenade', facing: e.x > w.x ? 1 : -1, aim: -0.8, power: 0.75, fuse: 3, score: 0 };
    }
    // choice quality by difficulty
    const top = plans.filter((p) => p.score > 0).slice(0, this.diff === 0 ? 5 : this.diff === 1 ? 2 : 1);
    if (this.diff === 2 && plans[1] && Math.random() < 0.12) top.push(plans[1]);
    const pick = top[Math.floor(Math.random() * top.length)] || best;
    return pick;
  }

  private flatPath(x0: number, x1: number, y: number) {
    const t = this.g.terrain;
    const dir = x1 > x0 ? 1 : -1;
    let gy = y + 11;
    for (let x = x0; dir > 0 ? x < x1 : x > x1; x += dir * 12) {
      const s = t.groundBelow(x, gy - 40, 100);
      if (s < 0 || s > this.g.world.waterY - 30) return false;
      if (Math.abs(s - gy) > 36) return false;
      gy = s;
    }
    return true;
  }

  private inPit() {
    const t = this.g.terrain, w = this.w;
    return !!t.ray(w.x, w.y - 20, 0, -1, 120) || (!!t.ray(w.x, w.y - 10, 1, 0, 50) && !!t.ray(w.x, w.y - 10, -1, 0, 50));
  }

  // walk simulation with the same step rules as the worm
  private walkSim(dir: 1 | -1, px: number): { x: number; y: number } | null {
    const w = this.w;
    const ghost = Object.create(Object.getPrototypeOf(w)) as Worm;
    Object.assign(ghost, { x: w.x, y: w.y, world: w.world, state: 'ground', r: w.r });
    for (let i = 0; i < px; i++) {
      if (!ghost.walkStep(dir)) break;
      if (ghost.state !== 'ground') return null;
    }
    if (Math.abs(ghost.x - w.x) < 30) return null;
    return { x: ghost.x, y: ghost.y };
  }

  // ---------------- execution ----------------
  update(dt: number, c: Control) {
    const g = this.g, w = this.w;
    c.left = c.right = c.up = c.down = c.fireDown = c.firePressed = c.fireReleased = c.jump = c.backflip = false;
    this.t += dt;
    if (g.phase === 'retreat') { w.thinking = false; this.retreat(c); return; }
    if (g.phase !== 'play') return;
    switch (this.phase) {
      case 'think': {
        if (!this.ready) {
          const t0 = performance.now();
          let r = this.gen.next();
          while (!r.done && performance.now() - t0 < 6) r = this.gen.next();
          if (r.done) { this.plan = r.value; this.ready = true; }
        }
        // look around while thinking
        w.aim = -0.4 + Math.sin(this.t * 2.2) * 0.5;
        if (this.ready && this.t >= this.minThink) {
          w.thinking = false;
          if (!this.plan) { g.endTurn(); return; }
          this.phase = this.plan.walkTo !== undefined ? 'walk' : 'select';
          this.walkT = 0; this.lastX = w.x; this.stuckT = 0;
        }
        break;
      }
      case 'walk': {
        const p = this.plan!;
        const dx = p.walkTo! - w.x;
        this.walkT += dt;
        if (Math.abs(dx) < 3 || this.walkT > 4 || g.turnLeft < 6) {
          if (this.replans >= 2) { this.phase = 'select'; break; }
          this.rethink();
          break;
        }
        if (dx > 0) c.right = true; else c.left = true;
        if (Math.abs(w.x - this.lastX) < 0.5) { this.stuckT += dt; if (this.stuckT > 0.5 && w.state === 'ground') { c.jump = true; this.stuckT = 0; } }
        else this.stuckT = 0;
        this.lastX = w.x;
        break;
      }
      case 'select': {
        const p = this.plan!;
        if (g.weapon !== p.weapon) g.selectWeapon(p.weapon);
        if (p.weapon === 'grenade' || p.weapon === 'cluster' || p.weapon === 'banana') g.fuse = p.fuse;
        w.facing = p.facing;
        this.aimFrom = w.aim;
        // aim error by difficulty
        p.aim += gauss() * ERR_A[this.diff];
        p.power = Math.max(0.15, Math.min(1, p.power + gauss() * ERR_P[this.diff]));
        if (p.target) p.target.x += gauss() * [70, 30, 10][this.diff];
        this.phase = 'aim'; this.t = 0;
        break;
      }
      case 'aim': {
        const p = this.plan!;
        const k = Math.min(1, this.t / 0.9);
        const e = k * k * (3 - 2 * k);
        w.aim = this.aimFrom + (p.aim - this.aimFrom) * e;
        if (p.target) {
          g.cursor.visible = true;
          g.cursor.x = w.x + (p.target.x - w.x) * e; g.cursor.y = (w.y - 100) + (p.target.y - (w.y - 100)) * e;
          g.focusObj = g.cursor;
        }
        if (k >= 1 && this.t > 1.1) { this.phase = 'charge'; this.t = 0; }
        break;
      }
      case 'charge': {
        const p = this.plan!;
        if (p.target) {
          g.cursor.x = p.target.x; g.cursor.y = p.target.y;
          if (p.weapon === 'teleport' && (g.terrain.circleHit(p.target.x, p.target.y, 13))) p.target.y -= 20;
          g.tryTarget();
          if (g.phase === 'play' && !g.fired) { g.endTurn(); }
          this.phase = 'after';
          break;
        }
        if (p.weapon === 'grenade' || p.weapon === 'cluster' || p.weapon === 'banana' || p.weapon === 'bazooka') {
          if (!g.charging && this.t < 0.1) { c.firePressed = true; c.fireDown = true; }
          else if (g.charging) { c.fireDown = g.power < p.power - 0.01; if (!c.fireDown) c.fireReleased = true; }
          else this.phase = 'after';
          break;
        }
        if (p.weapon === 'rope') {
          c.firePressed = true; this.phase = 'rope'; this.ropeT = 0; break;
        }
        c.firePressed = true;
        this.shots++;
        this.phase = p.weapon === 'sheep' ? 'sheep' : p.weapon === 'shotgun' ? 'charge' : 'after';
        if (p.weapon === 'shotgun') {
          if (this.shots >= 2 || g.phase !== 'play') this.phase = 'after';
          else {
            // second shot: re-aim at the same victim
            this.t = -0.7;
            if (p.victim && p.victim.alive) {
              const dx = p.victim.x - w.x, dy = (p.victim.y - 6) - (w.y - 8);
              w.facing = dx >= 0 ? 1 : -1;
              w.aim = Math.max(-1.5, Math.min(1.5, Math.atan2(dy, Math.abs(dx)))) + gauss() * ERR_A[this.diff] * 0.6;
            }
            this.phase = 'aim'; this.aimFrom = w.aim; p.aim = w.aim;
          }
        }
        break;
      }
      case 'sheep': {
        const s = g.sheep;
        const v = this.plan?.victim;
        if (!s) { this.phase = 'after'; break; }
        if ((v && Math.hypot(s.x - v.x, s.y - v.y) < 30) || s.t > 9 || (s.turned > 0 && v && Math.abs(s.x - v.x) < 60) || Math.hypot(s.x - w.x, s.y - w.y) > 40 && s.turned > 1) c.firePressed = true;
        break;
      }
      case 'rope': {
        this.ropeT += dt;
        if (w.state === 'rope') {
          if (this.plan!.facing > 0) c.right = true; else c.left = true;
          c.up = this.ropeT < 0.6;
          if (this.ropeT > 1.4) { c.firePressed = true; }
        } else if (this.ropeT > 0.3 && w.state === 'ground') {
          // landed somewhere new: think again
          this.rethink();
        } else if (this.ropeT > 3) { g.endTurn(); }
        break;
      }
      case 'after': break;
    }
  }

  private retreat(c: Control) {
    const g = this.g, w = this.w;
    if (w.state !== 'ground') return;
    // walk away from anything about to blow up
    for (const o of g.world.objs) {
      if (!o.alive) continue;
      if ((o.kind === 'dynamite' || o.kind === 'mine' || o.kind === 'grenade' || o.kind === 'banana' || o.kind === 'cluster') && Math.hypot(o.x - w.x, o.y - w.y) < 140) {
        const dir = w.x >= o.x ? 1 : -1;
        if (this.walkSim(dir as 1 | -1, 20)) { if (dir > 0) c.right = true; else c.left = true; }
        return;
      }
    }
  }
}
