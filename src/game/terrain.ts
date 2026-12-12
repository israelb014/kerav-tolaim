// Destructible pixel terrain: a bitmap mask rendered into canvas chunks.
// Solid pixels use the theme's seamless fill; pixels within BAND px below an air→solid boundary use the
// top strip (grass/asphalt/snow), and air pixels just above a surface get the strip's overhanging blades.
// Only dirty regions are re-rendered after an explosion.
import Phaser from 'phaser';

export const CHUNK = 256;
export const BAND = 26; // rows of the top strip below the surface (strip is generated 26px tall below its surface line)

export interface TerrainLook { fill: ImageData; top: ImageData; blade: number }

export class Terrain {
  readonly w: number;
  readonly h: number;
  mask: Uint8Array;
  burn: Uint8Array;
  private look!: TerrainLook;
  private fill32!: Uint32Array;
  private fw = 0; private fh = 0;
  private top8!: Uint8ClampedArray;
  private tw = 0; private th = 0; private blade = 0;
  private cols = 0; private rows = 0;
  private chunks: (Phaser.Textures.CanvasTexture | null)[] = [];
  private images: (Phaser.GameObjects.Image | null)[] = [];
  private dirty: number[] = []; // x0,y0,x1,y1 quads
  private scene: Phaser.Scene | null = null;
  private keyPrefix = 'terr' + Math.floor(Math.random() * 1e9);
  version = 0; // bumps on every change (AI caches)

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    this.mask = new Uint8Array(w * h);
    this.burn = new Uint8Array(w * h);
  }

  setLook(look: TerrainLook) {
    this.look = look;
    this.fw = look.fill.width; this.fh = look.fill.height;
    this.fill32 = new Uint32Array(look.fill.data.buffer.slice(0));
    this.top8 = look.top.data;
    this.tw = look.top.width; this.th = look.top.height; this.blade = look.blade;
  }

  solid(x: number, y: number): boolean {
    x |= 0; y |= 0;
    if (x < 0 || x >= this.w || y < 0) return false;
    if (y >= this.h) return true;
    return this.mask[y * this.w + x] === 1;
  }

  // ---- display ----
  attach(scene: Phaser.Scene, depth = 10) {
    this.scene = scene;
    this.cols = Math.ceil(this.w / CHUNK); this.rows = Math.ceil(this.h / CHUNK);
    this.chunks = []; this.images = [];
    for (let cy = 0; cy < this.rows; cy++) for (let cx = 0; cx < this.cols; cx++) {
      this.chunks.push(null); this.images.push(null);
    }
    this.renderRegion(0, 0, this.w - 1, this.h - 1, depth);
  }

  destroy() {
    if (!this.scene) return;
    for (let i = 0; i < this.chunks.length; i++) {
      this.images[i]?.destroy();
      if (this.chunks[i]) this.scene.textures.remove(this.chunks[i]!.key);
    }
    this.chunks = []; this.images = []; this.scene = null;
  }

  markDirty(x0: number, y0: number, x1: number, y1: number) {
    this.dirty.push(x0, y0 - this.blade - 3, x1, y1 + BAND + 3);
    this.version++;
  }

  flush() {
    if (!this.dirty.length || !this.scene) return;
    // merge into per-chunk bounds
    const n = this.chunks.length;
    const bx0 = new Int32Array(n).fill(1e9), by0 = new Int32Array(n).fill(1e9), bx1 = new Int32Array(n).fill(-1), by1 = new Int32Array(n).fill(-1);
    for (let i = 0; i < this.dirty.length; i += 4) {
      const x0 = Math.max(0, this.dirty[i] - 2), y0 = Math.max(0, this.dirty[i + 1]);
      const x1 = Math.min(this.w - 1, this.dirty[i + 2] + 2), y1 = Math.min(this.h - 1, this.dirty[i + 3]);
      if (x1 < x0 || y1 < y0) continue;
      // chunks carry a 1px border copied from their neighbours (seamless linear filtering)
      const cx0 = Math.max(0, Math.floor((x0 - 1) / CHUNK)), cx1 = Math.min(this.cols - 1, Math.floor((x1 + 1) / CHUNK));
      const cy0 = Math.max(0, Math.floor((y0 - 1) / CHUNK)), cy1 = Math.min(this.rows - 1, Math.floor((y1 + 1) / CHUNK));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const k = cy * this.cols + cx;
        bx0[k] = Math.min(bx0[k], Math.max(x0, cx * CHUNK - 1)); by0[k] = Math.min(by0[k], Math.max(y0, cy * CHUNK - 1));
        bx1[k] = Math.max(bx1[k], Math.min(x1, cx * CHUNK + CHUNK)); by1[k] = Math.max(by1[k], Math.min(y1, cy * CHUNK + CHUNK));
      }
    }
    this.dirty.length = 0;
    for (let k = 0; k < n; k++) if (bx1[k] >= 0) this.renderChunkRect(k, bx0[k], by0[k], bx1[k], by1[k]);
  }

  private renderRegion(x0: number, y0: number, x1: number, y1: number, depth: number) {
    for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor(y1 / CHUNK); cy++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) {
      const k = cy * this.cols + cx;
      this.renderChunkRect(k, cx * CHUNK, cy * CHUNK, Math.min(this.w - 1, cx * CHUNK + CHUNK - 1), Math.min(this.h - 1, cy * CHUNK + CHUNK - 1), depth);
    }
  }

  private chunkHasStuff(cx: number, cy: number) {
    const y0 = cy * CHUNK, y1 = Math.min(this.h, y0 + CHUNK + BAND), x0 = cx * CHUNK, x1 = Math.min(this.w, x0 + CHUNK);
    for (let y = Math.max(0, y0 - 2); y < y1; y += 2) {
      const row = y * this.w;
      for (let x = x0; x < x1; x += 2) if (this.mask[row + x]) return true;
    }
    return false;
  }

  private renderChunkRect(k: number, x0: number, y0: number, x1: number, y1: number, depth = 10) {
    const cx = k % this.cols, cy = Math.floor(k / this.cols);
    const ox = cx * CHUNK - 1, oy = cy * CHUNK - 1; // canvas origin (1px border)
    const cw = Math.min(CHUNK, this.w - cx * CHUNK), ch = Math.min(CHUNK, this.h - cy * CHUNK);
    let tex = this.chunks[k];
    if (!tex) {
      if (!this.chunkHasStuff(cx, cy)) return; // nothing solid here (yet)
      tex = this.scene!.textures.createCanvas(`${this.keyPrefix}_${k}`, cw + 2, ch + 2)!;
      this.chunks[k] = tex;
      const img = this.scene!.add.image(ox, oy, tex.key).setOrigin(0).setDepth(depth).setCrop(1, 1, cw, ch);
      this.images[k] = img;
      x0 = ox; y0 = oy; x1 = ox + cw + 1; y1 = oy + ch + 1;
    }
    x0 = Math.max(x0, ox, 0); y0 = Math.max(y0, oy, 0);
    x1 = Math.min(x1, ox + cw + 1, this.w - 1); y1 = Math.min(y1, oy + ch + 1, this.h - 1);
    const rw = x1 - x0 + 1, rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return;
    const img = new ImageData(rw, rh);
    const out = new Uint32Array(img.data.buffer);
    this.paint(out, x0, y0, rw, rh);
    tex.context.putImageData(img, x0 - ox, y0 - oy);
    tex.refresh();
  }

  private paint(out: Uint32Array, x0: number, y0: number, rw: number, rh: number) {
    const { w, mask, burn, fill32, fw, fh, top8, tw, blade } = this;
    const H = this.h;
    for (let i = 0; i < rw; i++) {
      const x = x0 + i;
      // solid run length above the region (depth below the surface)
      let run = 0;
      for (let k = 1; k <= BAND + 1; k++) { const yy = y0 - k; if (yy < 0 || !mask[yy * w + x]) break; run++; }
      const fx = x % fw;
      const tx = x % tw;
      for (let j = 0; j < rh; j++) {
        const y = y0 + j;
        const idx = y * w + x;
        const o = j * rw + i;
        if (mask[idx]) {
          run++;
          const d = run - 1;
          let c = fill32[(y % fh) * fw + fx];
          let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
          if (d < BAND) {
            const ti = ((blade + d) * tw + tx) * 4;
            const a = top8[ti + 3] / 255;
            r = r + (top8[ti] - r) * a; g = g + (top8[ti + 1] - g) * a; b = b + (top8[ti + 2] - b) * a;
          }
          // edge shading for sides and ceilings
          const air1 = (x > 0 && !mask[idx - 1]) || (x < w - 1 && !mask[idx + 1]) || (y < H - 1 && !mask[idx + w]);
          let f = 1;
          if (air1) f = 0.5;
          else if ((x > 1 && !mask[idx - 2]) || (x < w - 2 && !mask[idx + 2]) || (y < H - 2 && !mask[idx + 2 * w])) f = 0.74;
          else if ((x > 3 && !mask[idx - 4]) || (x < w - 4 && !mask[idx + 4]) || (y < H - 4 && !mask[idx + 4 * w])) f = 0.88;
          const bu = burn[idx];
          if (bu) {
            f *= 1 - bu * 0.0029;
            // burned rim slightly warm-tinted
            r = r * 0.9 + bu * 0.06; g *= 0.88; b *= 0.85;
          }
          out[o] = (255 << 24) | ((b * f) << 16) | ((g * f) << 8) | (r * f);
        } else {
          run = 0;
          if (blade > 0) {
            // overhanging blades above a surface
            for (let kk = 1; kk <= blade; kk++) {
              const yy = y + kk;
              if (yy >= H) break;
              if (mask[yy * w + x]) {
                const ti = ((blade - kk) * tw + tx) * 4;
                const a = top8[ti + 3];
                if (a > 8 && !burn[yy * w + x]) out[o] = (a << 24) | (top8[ti + 2] << 16) | (top8[ti + 1] << 8) | top8[ti];
                break;
              }
            }
          }
        }
      }
    }
  }

  // ---- edits ----
  carve(cx: number, cy: number, r: number, rim = 7) {
    const { w, h, mask, burn } = this;
    const R = r + rim;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(h - 1, Math.ceil(cy + R));
    const r2 = r * r, R2 = R * R;
    let any = false;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > R2) continue;
        const i = y * w + x;
        if (!mask[i]) continue;
        if (d2 <= r2) { mask[i] = 0; burn[i] = 0; any = true; }
        else {
          const t = 1 - (Math.sqrt(d2) - r) / rim;
          const v = Math.min(240, Math.round(80 + t * 160));
          if (burn[i] < v) burn[i] = v;
          any = true;
        }
      }
    }
    if (any) this.markDirty(x0, y0, x1, y1);
    return any;
  }

  fillCircle(cx: number, cy: number, r: number, v = 1) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r) this.mask[y * this.w + x] = v;
    }
    this.markDirty(x0, y0, x1, y1);
  }

  fillRect(x0: number, y0: number, x1: number, y1: number, v = 1) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(this.w - 1, Math.floor(x1)); y1 = Math.min(this.h - 1, Math.floor(y1));
    for (let y = y0; y <= y1; y++) this.mask.fill(v, y * this.w + x0, y * this.w + x1 + 1);
    this.markDirty(x0, y0, x1, y1);
  }

  // ---- queries ----
  circleHit(x: number, y: number, r: number): boolean {
    if (this.solid(x, y)) return true;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      if (this.solid(x + Math.cos(ang) * r, y + Math.sin(ang) * r)) return true;
    }
    const h = r * 0.55;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2 + 0.2;
      if (this.solid(x + Math.cos(ang) * h, y + Math.sin(ang) * h)) return true;
    }
    return false;
  }

  // outward surface normal near (x,y)
  normal(x: number, y: number, r: number): { x: number; y: number } {
    let sx = 0, sy = 0;
    const R = Math.ceil(r + 3);
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
      if (dx * dx + dy * dy > R * R) continue;
      if (this.solid(x + dx, y + dy)) { sx -= dx; sy -= dy; }
    }
    const l = Math.hypot(sx, sy);
    if (l < 1e-6) return { x: 0, y: -1 };
    return { x: sx / l, y: sy / l };
  }

  // first solid point along a ray (null if none within len)
  ray(x: number, y: number, dx: number, dy: number, len: number): { x: number; y: number; d: number } | null {
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    for (let d = 0; d <= len; d += 1) {
      const px = x + dx * d, py = y + dy * d;
      if (py > this.h + 200 || px < -400 || px > this.w + 400) return null;
      if (this.solid(px, py)) return { x: px, y: py, d };
    }
    return null;
  }

  // y of the first solid pixel at or below (x,y), or -1
  groundBelow(x: number, y: number, maxDist = 2000): number {
    const ix = x | 0;
    if (ix < 0 || ix >= this.w) return -1;
    for (let yy = Math.max(0, y | 0); yy < Math.min(this.h, (y | 0) + maxDist); yy++) if (this.mask[yy * this.w + ix]) return yy;
    return -1;
  }

  // height of the free column above (x, y) — used for spawn/teleport checks
  freeAbove(x: number, y: number, need: number): boolean {
    for (let k = 0; k < need; k++) if (this.solid(x, y - k) || this.solid(x - 7, y - k) || this.solid(x + 7, y - k)) return false;
    return true;
  }
}
