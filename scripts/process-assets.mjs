// Build-time asset processing. Reads public/assets (never changes it) and writes public/gen:
//  - texture atlases (worms, fx/ui, props per theme) downscaled for 1280x720 play
//  - seamless terrain fill tiles and horizontally seamless terrain top strips
//  - backgrounds, map thumbnails and app icons
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'public/assets');
const OUT = join(ROOT, 'public/gen');
const STAMP = join(OUT, 'stamp.json');
const VERSION = 9; // bump when this script's output changes

mkdirSync(OUT, { recursive: true });

// skip when nothing changed (dev restarts stay fast)
const manifest = JSON.parse(readFileSync(join(SRC, 'manifest.json'), 'utf8'));
const newest = Math.max(...manifest.map((f) => statSync(join(SRC, f)).mtimeMs), statSync(fileURLToPath(import.meta.url)).mtimeMs);
if (existsSync(STAMP)) {
  try {
    const s = JSON.parse(readFileSync(STAMP, 'utf8'));
    if (s.v === VERSION && s.newest === newest && !process.argv.includes('--force')) {
      console.log('assets: up to date');
      process.exit(0);
    }
  } catch { /* rebuild */ }
}

const TEAMS = ['red', 'blue', 'green', 'yellow'];
const POSES = ['idle', 'walk1', 'walk2', 'jump', 'aim_bazooka', 'throw', 'rope', 'hurt', 'fly', 'drown', 'celebrate', 'scared'];
const THEMES = ['tropical', 'city', 'kitchen', 'ice'];

async function raw(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

// Shelf-pack frames {name, buf(png), w, h} into one atlas; writes png + Phaser JSON hash.
async function atlas(name, frames, maxW = 2048) {
  frames.sort((a, b) => b.h - a.h);
  let x = 0, y = 0, rowH = 0, W = 0;
  const PAD = 2;
  for (const f of frames) {
    if (x + f.w + PAD > maxW) { x = 0; y += rowH + PAD; rowH = 0; }
    f.x = x; f.y = y; x += f.w + PAD; rowH = Math.max(rowH, f.h); W = Math.max(W, x);
  }
  const H = y + rowH;
  const pot = (n) => { let p = 1; while (p < n) p *= 2; return p; };
  const AW = pot(W), AH = pot(H);
  const img = sharp({ create: { width: AW, height: AH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(frames.map((f) => ({ input: f.buf, left: f.x, top: f.y })));
  await img.png({ compressionLevel: 9, palette: false }).toFile(join(OUT, `${name}.png`));
  const json = { frames: {}, meta: { image: `${name}.png`, size: { w: AW, h: AH }, scale: 1 } };
  for (const f of frames) {
    json.frames[f.name] = {
      frame: { x: f.x, y: f.y, w: f.w, h: f.h }, rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h }, sourceSize: { w: f.w, h: f.h },
    };
  }
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(json));
  console.log(`assets: atlas ${name} ${AW}x${AH} (${frames.length} frames)`);
}

async function frame(file, name, scale, maxSide) {
  const m = await sharp(file).metadata();
  let s = scale;
  if (maxSide) s = Math.min(1, maxSide / Math.max(m.width, m.height));
  const w = Math.max(1, Math.round(m.width * s)), h = Math.max(1, Math.round(m.height * s));
  const buf = await sharp(file).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
  return { name, buf, w, h };
}

// ---------- worms: idle is 112px tall (2x of the 56px on-screen height) ----------
const wormFrames = [];
const wormMeta = {};
for (const t of TEAMS) {
  const idle = await sharp(join(SRC, `worms/${t}/idle.png`)).metadata();
  const s = 112 / idle.height;
  wormMeta[t] = {};
  for (const p of POSES) {
    const f = await frame(join(SRC, `worms/${t}/${p}.png`), `${t}_${p}`, s);
    // foot anchor: lowest row with solid pixels, centre of mass of that body in x
    const r = await raw(f.buf);
    let bottom = r.h - 1;
    outer: for (let yy = r.h - 1; yy >= 0; yy--) for (let xx = 0; xx < r.w; xx++) if (r.data[(yy * r.w + xx) * 4 + 3] > 140) { bottom = yy; break outer; }
    let sx = 0, n = 0;
    for (let yy = Math.floor(r.h * 0.55); yy <= bottom; yy++) for (let xx = 0; xx < r.w; xx++) if (r.data[(yy * r.w + xx) * 4 + 3] > 140) { sx += xx; n++; }
    wormMeta[t][p] = { ox: n ? sx / n / r.w : 0.5, oy: (bottom + 1) / r.h };
    wormFrames.push(f);
  }
}
await atlas('worms', wormFrames);
writeFileSync(join(OUT, 'worms-meta.json'), JSON.stringify(wormMeta));

// ---------- fx + ui + weapons atlas ----------
const fx = [];
const add = async (path, name, maxSide) => fx.push(await frame(join(SRC, path), name, 1, maxSide));
for (let i = 1; i <= 6; i++) await add(`effects/explosion_${i}.png`, `explosion_${i}`, 200);
for (const s of ['small', 'medium', 'large']) await add(`effects/smoke_${s}.png`, `smoke_${s}`, 128);
for (let i = 1; i <= 5; i++) await add(`effects/debris_${i}.png`, `debris_${i}`, 40);
await add('effects/water_splash.png', 'water_splash', 200);
await add('effects/spark_1.png', 'spark_1', 64);
await add('effects/spark_2.png', 'spark_2', 64);
await add('effects/spark_trail.png', 'spark_trail', 64);
for (const w of ['airstrike', 'banana', 'bazooka', 'cluster', 'dynamite', 'grenade', 'mine', 'ninja_rope', 'punch', 'sheep', 'shotgun', 'teleport']) await add(`weapons/icon_${w}.png`, `icon_${w}`, 112);
for (const p of ['rocket', 'grenade', 'cluster_bomblet', 'airstrike_bomb', 'sheep', 'dynamite', 'mine', 'banana', 'banana_piece']) await add(`weapons/proj_${p}.png`, `proj_${p}`, p === 'rocket' ? 80 : p === 'sheep' ? 72 : 52);
await add('weapons/icon_airstrike.png', 'jet', 220);
await add('ui/crate_weapon.png', 'crate_weapon', 64);
await add('ui/crate_health.png', 'crate_health', 64);
await add('ui/windsock.png', 'windsock', 96);
for (const t of TEAMS) await add(`ui/grave_${t}.png`, `grave_${t}`, 56);
await add('ui/crosshair.png', 'crosshair', 72);
await add('ui/aim_arc.png', 'aim_arc', 160);
await add('ui/trophy.png', 'trophy', 200);
await add('ui/flag_blue.png', 'flag_blue', 160);
await atlas('fx', fx);

// ---------- props + terrain + backgrounds per theme ----------
const PROPS = {
  tropical: ['bush', 'crate', 'palm', 'rock', 'shell', 'sign'],
  city: ['car', 'cone', 'lamp', 'sandbags', 'tire', 'wall'],
  kitchen: ['cheese', 'cherry', 'fork', 'salt', 'spoon', 'tomato_can'],
  ice: ['crystal', 'ice_rock', 'igloo', 'penguin', 'pine', 'snowman'],
};
// on-screen heights (world px) for each prop
const PROP_H = { palm: 190, lamp: 170, pine: 170, car: 90, wall: 110, igloo: 100, snowman: 120, penguin: 80, crystal: 100, ice_rock: 70, bush: 70, crate: 56, rock: 60, shell: 40, sign: 90, cone: 50, sandbags: 56, tire: 50, cheese: 80, cherry: 80, fork: 70, salt: 100, spoon: 60, tomato_can: 100 };
const terrainMeta = {};
for (const th of THEMES) {
  const pf = [];
  for (const p of PROPS[th]) {
    const m = await sharp(join(SRC, `maps/${th}/prop_${p}.png`)).metadata();
    pf.push(await frame(join(SRC, `maps/${th}/prop_${p}.png`), p, PROP_H[p] / m.height));
  }
  await atlas(`props_${th}`, pf, 1024);

  // seamless fill: trim the transparent margin, then offset by half + feathered blend of the edges,
  // done as two passes (x then y) so the offset copy's own seam never shows
  const fill = await raw(join(SRC, `maps/${th}/terrain_fill.png`));
  let fx0 = 0, fy0 = 0, fx1 = fill.w - 1, fy1 = fill.h - 1;
  const opaqueRow = (y) => { for (let x = Math.floor(fill.w * 0.25); x < fill.w * 0.75; x++) if (fill.data[(y * fill.w + x) * 4 + 3] < 250) return false; return true; };
  const opaqueCol = (x) => { for (let y = Math.floor(fill.h * 0.25); y < fill.h * 0.75; y++) if (fill.data[(y * fill.w + x) * 4 + 3] < 250) return false; return true; };
  while (!opaqueRow(fy0)) fy0++; while (!opaqueRow(fy1)) fy1--; while (!opaqueCol(fx0)) fx0++; while (!opaqueCol(fx1)) fx1--;
  fx0 += 3; fy0 += 3; fx1 -= 3; fy1 -= 3;
  const N = 320;
  const fr = await raw(await sharp(fill.data, { raw: { width: fill.w, height: fill.h, channels: 4 } })
    .extract({ left: fx0, top: fy0, width: fx1 - fx0 + 1, height: fy1 - fy0 + 1 }).resize(N, N, { kernel: 'lanczos3' }).png().toBuffer());
  const F = N / 4;
  const pass = (src, axis) => {
    const dst = Buffer.alloc(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = axis === 0 ? Math.min(x, N - 1 - x) : Math.min(y, N - 1 - y);
      const w = Math.min(1, Math.max(0, d / F));
      const ww = w * w * (3 - 2 * w);
      const i = (y * N + x) * 4;
      const j = axis === 0 ? (y * N + ((x + N / 2) % N)) * 4 : ((((y + N / 2) % N) * N) + x) * 4;
      for (let c = 0; c < 3; c++) dst[i + c] = Math.round(src[i + c] * ww + src[j + c] * (1 - ww));
      dst[i + 3] = 255;
    }
    return dst;
  };
  const seam = pass(pass(fr.data, 0), 1);
  await sharp(seam, { raw: { width: N, height: N, channels: 4 } }).png().toFile(join(OUT, `fill_${th}.png`));

  // top strip: find the surface row (first mostly-opaque row), scale so the part below it is ~26px
  const top = await raw(join(SRC, `maps/${th}/terrain_top.png`));
  let surf = 0;
  for (let y = 0; y < top.h; y++) {
    let op = 0;
    for (let x = 0; x < top.w; x++) if (top.data[(y * top.w + x) * 4 + 3] > 200) op++;
    if (op / top.w > 0.92) { surf = y; break; }
  }
  let firstAny = 0;
  for (let y = 0; y < top.h; y++) {
    let op = 0;
    for (let x = 0; x < top.w; x++) if (top.data[(y * top.w + x) * 4 + 3] > 60) op++;
    if (op / top.w > 0.02) { firstAny = y; break; }
  }
  const BAND = 26;
  const s = BAND / (top.h - surf);
  const TW = Math.round((top.w - 18) * s / 2) * 2;
  const TH = Math.round((top.h - firstAny) * s);
  const cropped = await sharp(top.data, { raw: { width: top.w, height: top.h, channels: 4 } })
    .extract({ left: 9, top: firstAny, width: top.w - 18, height: top.h - firstAny }) // edges are transparent
    .resize(TW, TH, { kernel: 'lanczos3' }).raw().toBuffer();
  const tseam = Buffer.alloc(TW * TH * 4);
  const TF = TW / 4;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const d = Math.min(x, TW - 1 - x);
    const w = Math.min(1, Math.max(0, (d - 2) / TF));
    const ww = w * w * (3 - 2 * w);
    const i = (y * TW + x) * 4;
    const j = (y * TW + ((x + TW / 2) % TW)) * 4;
    for (let c = 0; c < 4; c++) tseam[i + c] = Math.round(cropped[i + c] * ww + cropped[j + c] * (1 - ww));
  }
  await sharp(tseam, { raw: { width: TW, height: TH, channels: 4 } }).png().toFile(join(OUT, `top_${th}.png`));
  terrainMeta[th] = { w: TW, h: TH, blade: TH - BAND };

  // background + thumbnail
  await sharp(join(SRC, `maps/${th}/background.jpg`)).jpeg({ quality: 86 }).toFile(join(OUT, `bg_${th}.jpg`));
  await sharp(join(SRC, `maps/${th}/background.jpg`)).resize(400, 225).jpeg({ quality: 84 }).toFile(join(OUT, `thumb_${th}.jpg`));
  // average colours (water tint and fog)
  const st = await sharp(join(SRC, `maps/${th}/background.jpg`)).extract({ left: 0, top: 560, width: 1344, height: 196 }).stats();
  terrainMeta[th].water = st.channels.slice(0, 3).map((c) => Math.round(c.mean));
}
writeFileSync(join(OUT, 'terrain.json'), JSON.stringify(terrainMeta));

// ---------- logo + mockups (download page) + app icons ----------
await sharp(join(SRC, 'ui/logo.png')).png().toFile(join(OUT, 'logo.png'));
for (const m of ['1_main_menu', '3_gameplay', '5_action', '6_victory']) {
  await sharp(join(SRC, `mockups/${m}.jpg`)).resize(960).jpeg({ quality: 80 }).toFile(join(OUT, `shot_${m}.jpg`));
}
async function icon(size, file) {
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><radialGradient id="g" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#ffcf6b"/><stop offset="0.55" stop-color="#f08a3c"/><stop offset="1" stop-color="#9c3418"/></radialGradient></defs>
    <rect width="${size}" height="${size}" rx="${size * 0.2}" fill="url(#g)"/></svg>`);
  const worm = await sharp(join(SRC, 'worms/red/aim_bazooka.png')).resize(Math.round(size * 0.86), Math.round(size * 0.86), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  mkdirSync(dirname(file), { recursive: true });
  await sharp(bg).composite([{ input: worm, left: Math.round(size * 0.07), top: Math.round(size * 0.1) }]).png().toFile(file);
}
await icon(192, join(ROOT, 'public/icon-192.png'));
await icon(512, join(ROOT, 'public/icon-512.png'));
await icon(512, join(ROOT, 'build/icon.png'));

writeFileSync(STAMP, JSON.stringify({ v: VERSION, newest }));
console.log('assets: done');
