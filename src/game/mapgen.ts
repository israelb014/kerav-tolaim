// Seeded procedural island generator: several islands, tunnels, overhangs and floating rocks.
import { Rng, Noise2 } from '../core/rng';
import { Terrain } from './terrain';
import type { MapTheme } from '../core/consts';

export const WATER_Y = 1200;

export interface PropSpot { key: string; x: number; y: number; flip: boolean }
export interface GenResult { spots: { x: number; y: number }[]; props: PropSpot[] }

const THEME_PARAMS: Record<MapTheme, { amp: number; rough: number; tunnels: number; step: number; float: number }> = {
  tropical: { amp: 170, rough: 1.0, tunnels: 1.0, step: 0, float: 2 },
  city: { amp: 150, rough: 0.6, tunnels: 0.8, step: 46, float: 2 },
  ice: { amp: 220, rough: 1.25, tunnels: 0.9, step: 0, float: 3 },
  kitchen: { amp: 120, rough: 0.7, tunnels: 0.7, step: 0, float: 2 },
};

export const PROP_KEYS: Record<MapTheme, string[]> = {
  tropical: ['palm', 'bush', 'rock', 'crate', 'shell', 'sign'],
  city: ['car', 'lamp', 'wall', 'sandbags', 'tire', 'cone'],
  kitchen: ['tomato_can', 'salt', 'cheese', 'cherry', 'fork', 'spoon'],
  ice: ['pine', 'igloo', 'snowman', 'penguin', 'crystal', 'ice_rock'],
};

export function generate(t: Terrain, theme: MapTheme, seed: number): void {
  const rng = new Rng(seed);
  const n1 = new Noise2(rng), n2 = new Noise2(rng), n3 = new Noise2(rng);
  const P = THEME_PARAMS[theme];
  const W = t.w, H = t.h;
  // islands
  const count = rng.int(2, 4);
  const margin = 90;
  const gaps: number[] = [];
  for (let i = 0; i < count - 1; i++) gaps.push(rng.range(110, 230));
  const usable = W - margin * 2 - gaps.reduce((a, b) => a + b, 0);
  const weights = Array.from({ length: count }, () => rng.range(0.7, 1.3));
  const ws = weights.reduce((a, b) => a + b, 0);
  const segs: { a: number; b: number; base: number }[] = [];
  let x = margin;
  for (let i = 0; i < count; i++) {
    const len = (usable * weights[i]) / ws;
    segs.push({ a: x, b: x + len, base: rng.range(760, 960) });
    x += len + (gaps[i] || 0);
  }
  const top = new Float32Array(W).fill(H * 2);
  const taper = new Float32Array(W).fill(0);
  for (const s of segs) {
    for (let xx = Math.floor(s.a); xx < Math.ceil(s.b); xx++) {
      if (xx < 0 || xx >= W) continue;
      const u = (xx - s.a) / (s.b - s.a);
      const edge = Math.min(u, 1 - u) * (s.b - s.a); // px from island end
      const tp = Math.min(1, edge / 160);
      let h = s.base - (n1.fbm(xx / 520, seed % 97) - 0.5) * P.amp * 2.2 - Math.sin(u * Math.PI) * 90;
      if (P.step) h = Math.round(h / P.step) * P.step;
      top[xx] = h;
      taper[xx] = tp;
    }
  }
  const mask = t.mask;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let xx = 0; xx < W; xx++) {
      const tp = taper[xx];
      if (tp <= 0) { mask[row + xx] = 0; continue; }
      // density with 2D noise → overhangs and ragged cliffs
      const edgeFall = (1 - tp) * 260; // islands narrow toward their ends
      let d = (y - top[xx] - edgeFall * (1 - (y / H) * 0.4)) / 130 + (n2.fbm(xx / 240, y / 240, 4) - 0.5) * 2.4 * P.rough;
      // bottoms reach into the sea
      if (y > WATER_Y - 120) d += (y - (WATER_Y - 120)) / 70;
      let solid = d > 0;
      if (solid && y > top[xx] + 60 && y < WATER_Y - 30) {
        // ridged noise tunnels
        const r = Math.abs(n3.fbm(xx / 300, y / 200, 3) - 0.5);
        if (r < 0.022 * P.tunnels) solid = false;
        // a few rounder caves
        if (n3.get(xx / 120 + 50, y / 90 + 50) > 0.84) solid = false;
      }
      mask[row + xx] = solid ? 1 : 0;
    }
  }
  // floating rocks
  for (let i = 0; i < P.float; i++) {
    const fx = rng.range(300, W - 300), fy = rng.range(420, 640);
    const rw = rng.range(90, 170), rh = rng.range(36, 60);
    for (let y = Math.floor(fy - rh * 1.6); y < fy + rh; y++) for (let xx = Math.floor(fx - rw); xx < fx + rw; xx++) {
      if (xx < 0 || xx >= W || y < 0) continue;
      const u = (xx - fx) / rw, v = (y - fy) / (y < fy ? rh * 0.45 : rh * 1.6);
      if (u * u + v * v + (n2.get(xx / 40, y / 40) - 0.5) * 0.6 < 1) mask[y * W + xx] = 1;
    }
  }
  removeCrumbs(t, 2200);
  t.markDirty(0, 0, W - 1, H - 1);
}

// remove small disconnected bits (they would float in the air)
export function removeCrumbs(t: Terrain, minSize: number) {
  const W = t.w, H = t.h, mask = t.mask;
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const comp: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!mask[i] || seen[i]) continue;
    let sp = 0; stack[sp++] = i; seen[i] = 1; comp.length = 0;
    let touchesBottom = false;
    while (sp) {
      const p = stack[--sp];
      if (comp.length <= minSize) comp.push(p);
      const y = (p / W) | 0, x = p - y * W;
      if (y >= H - 2) touchesBottom = true;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < W - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[sp++] = p - W; }
      if (y < H - 1 && mask[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[sp++] = p + W; }
    }
    if (!touchesBottom && comp.length <= minSize) for (const p of comp) mask[p] = 0;
  }
}

// standable flat surface points with head room, above the water
export function surfaceSpots(t: Terrain, waterY: number, step = 6): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let x = 30; x < t.w - 30; x += step) {
    for (let y = 40; y < waterY - 30; y++) {
      if (t.solid(x, y) && !t.solid(x, y - 1)) {
        if (t.freeAbove(x, y - 1, 46)) {
          const l = surfaceNear(t, x - 9, y), r = surfaceNear(t, x + 9, y);
          if (l >= 0 && r >= 0 && Math.abs(l - y) <= 5 && Math.abs(r - y) <= 5) out.push({ x, y });
        }
      }
    }
  }
  return out;
}

function surfaceNear(t: Terrain, x: number, y: number) {
  for (let d = -8; d <= 8; d++) if (t.solid(x, y + d) && !t.solid(x, y + d - 1)) return y + d;
  return -1;
}

// pick n points spread out as far as possible (greedy farthest-point)
export function spreadPick(spots: { x: number; y: number }[], n: number, rng: Rng, avoid: { x: number; y: number }[] = []): { x: number; y: number }[] {
  if (!spots.length) return [];
  const chosen: { x: number; y: number }[] = [];
  const all = [...avoid];
  for (let i = 0; i < n; i++) {
    let best = spots[rng.int(0, spots.length - 1)], bestD = -1;
    for (let k = 0; k < 220; k++) {
      const s = spots[rng.int(0, spots.length - 1)];
      let md = 1e9;
      for (const c of all) md = Math.min(md, Math.hypot(c.x - s.x, (c.y - s.y) * 1.5));
      if (!all.length) md = rng.next();
      if (md > bestD) { bestD = md; best = s; }
    }
    chosen.push(best); all.push(best);
  }
  return chosen;
}

export function placeProps(t: Terrain, theme: MapTheme, seed: number, waterY: number, avoid: { x: number; y: number }[]): PropSpot[] {
  const rng = new Rng(seed * 7 + 3);
  const spots = surfaceSpots(t, waterY, 10).filter((s) => avoid.every((a) => Math.hypot(a.x - s.x, a.y - s.y) > 60));
  const n = rng.int(6, 12);
  const pick = spreadPick(spots, n, rng);
  const keys = PROP_KEYS[theme];
  return pick.map((p, i) => ({ key: keys[i % keys.length], x: p.x, y: p.y + 4, flip: rng.next() < 0.5 }));
}
