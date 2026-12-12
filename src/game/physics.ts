// Shared ball physics used by real projectiles AND by the computer player's trajectory simulation,
// so what the bot predicts is what actually happens.
import { GRAVITY } from '../core/consts';
import type { Terrain } from './terrain';

export interface Ball { x: number; y: number; vx: number; vy: number; r: number }
export interface BallOpts { bounce: number; friction: number; windK: number; gravK?: number; maxFall?: number }
export interface StepHit { hit: boolean; nx: number; ny: number; speed: number }

const OUT: StepHit = { hit: false, nx: 0, ny: 0, speed: 0 };

export const WIND_ACC = 240; // px/s² at wind 1.0

export function stepBall(b: Ball, o: BallOpts, t: Terrain, wind: number, dt: number): StepHit {
  OUT.hit = false;
  b.vy += GRAVITY * (o.gravK ?? 1) * dt;
  b.vx += wind * WIND_ACC * o.windK * dt;
  if (o.maxFall !== undefined && b.vy > o.maxFall) b.vy = o.maxFall;
  const sp = Math.hypot(b.vx, b.vy);
  const n = Math.max(1, Math.ceil((sp * dt) / Math.max(1.5, b.r * 0.5)));
  const sdt = dt / n;
  for (let i = 0; i < n; i++) {
    const nx = b.x + b.vx * sdt, ny = b.y + b.vy * sdt;
    if (!t.circleHit(nx, ny, b.r)) { b.x = nx; b.y = ny; continue; }
    const nrm = t.normal(nx, ny, b.r);
    const vn = b.vx * nrm.x + b.vy * nrm.y;
    OUT.hit = true; OUT.nx = nrm.x; OUT.ny = nrm.y; OUT.speed = Math.max(OUT.speed, -vn);
    if (vn < 0) {
      const tx = b.vx - vn * nrm.x, ty = b.vy - vn * nrm.y;
      b.vx = tx * o.friction - vn * nrm.x * o.bounce;
      b.vy = ty * o.friction - vn * nrm.y * o.bounce;
    }
    // push out of the ground if we are stuck in it
    if (t.circleHit(b.x, b.y, b.r)) {
      for (let k = 1; k <= b.r + 3; k++) {
        if (!t.circleHit(b.x + nrm.x * k, b.y + nrm.y * k, b.r)) { b.x += nrm.x * k; b.y += nrm.y * k; break; }
      }
    }
    break;
  }
  if (!OUT.hit) OUT.speed = 0;
  return OUT;
}
