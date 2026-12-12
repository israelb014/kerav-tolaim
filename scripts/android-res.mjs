// Generates Android launcher icons, adaptive icon layers, Android TV banner and splash images from the game art.
import sharp from 'sharp';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'public/assets');
const RES = join(ROOT, 'android/app/src/main/res');
const icon = join(ROOT, 'build/icon.png');

const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const dir = join(RES, `mipmap-${d}`);
  mkdirSync(dir, { recursive: true });
  await sharp(icon).resize(Math.round(48 * k)).png().toFile(join(dir, 'ic_launcher.png'));
  const r = Math.round(48 * k);
  const circle = Buffer.from(`<svg width="${r}" height="${r}"><circle cx="${r / 2}" cy="${r / 2}" r="${r / 2}" fill="#fff"/></svg>`);
  await sharp(icon).resize(r).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(join(dir, 'ic_launcher_round.png'));
  // adaptive foreground: worm centred inside the 66% safe zone of 108dp
  const f = Math.round(108 * k);
  const worm = await sharp(join(SRC, 'worms/red/aim_bazooka.png')).resize(Math.round(f * 0.62), Math.round(f * 0.62), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp({ create: { width: f, height: f, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: worm, gravity: 'center' }]).png().toFile(join(dir, 'ic_launcher_foreground.png'));
}
// TV banner 320x180 (xhdpi)
const bannerBg = await sharp(join(SRC, 'maps/tropical/background.jpg')).resize(320, 180, { fit: 'cover' }).toBuffer();
const logo = await sharp(join(SRC, 'ui/logo.png')).resize({ height: 150 }).png().toBuffer();
mkdirSync(join(RES, 'drawable-xhdpi'), { recursive: true });
await sharp(bannerBg).composite([{ input: logo, gravity: 'center' }]).png().toFile(join(RES, 'drawable-xhdpi/banner.png'));
// splash screens (Capacitor folders)
for (const [d, k] of Object.entries(dens)) {
  for (const o of ['land', 'port']) {
    const w = Math.round((o === 'land' ? 480 : 320) * k), h = Math.round((o === 'land' ? 320 : 480) * k);
    const dir = join(RES, `drawable-${o}-${d}`);
    mkdirSync(dir, { recursive: true });
    const l = await sharp(join(SRC, 'ui/logo.png')).resize({ width: Math.round(Math.min(w, h) * 0.8) }).png().toBuffer();
    await sharp({ create: { width: w, height: h, channels: 3, background: '#0d2236' } }).composite([{ input: l, gravity: 'center' }]).png().toFile(join(dir, 'splash.png'));
  }
}
const l = await sharp(join(SRC, 'ui/logo.png')).resize({ width: 380 }).png().toBuffer();
await sharp({ create: { width: 480, height: 320, channels: 3, background: '#0d2236' } }).composite([{ input: l, gravity: 'center' }]).png().toFile(join(RES, 'drawable/splash.png'));
console.log('android res done');
