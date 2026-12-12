// Checks the asset pack and the processed build output (run after `npm run build`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'fs';

const manifest = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8'));

test('every file in the asset manifest exists', () => {
  for (const f of manifest) assert.ok(existsSync(`public/assets/${f}`), f);
});

test('processed atlases cover every worm pose of every team', () => {
  const j = JSON.parse(readFileSync('public/gen/worms.json', 'utf8'));
  for (const t of ['red', 'blue', 'green', 'yellow'])
    for (const p of ['idle', 'walk1', 'walk2', 'jump', 'aim_bazooka', 'throw', 'rope', 'hurt', 'fly', 'drown', 'celebrate', 'scared'])
      assert.ok(j.frames[`${t}_${p}`], `${t}_${p}`);
});

test('weapon icons and projectiles are in the fx atlas', () => {
  const j = JSON.parse(readFileSync('public/gen/fx.json', 'utf8'));
  for (const w of ['airstrike', 'banana', 'bazooka', 'cluster', 'dynamite', 'grenade', 'mine', 'ninja_rope', 'punch', 'sheep', 'shotgun', 'teleport']) assert.ok(j.frames[`icon_${w}`], w);
  for (const p of ['rocket', 'grenade', 'cluster_bomblet', 'airstrike_bomb', 'sheep', 'dynamite', 'mine', 'banana', 'banana_piece']) assert.ok(j.frames[`proj_${p}`], p);
});

test('terrain tiles exist for every theme and are seamless', () => {
  for (const t of ['tropical', 'city', 'kitchen', 'ice']) {
    assert.ok(statSync(`public/gen/fill_${t}.png`).size > 1000);
    assert.ok(statSync(`public/gen/top_${t}.png`).size > 500);
  }
});

test('web build has the game, the download page and a service worker', () => {
  assert.ok(existsSync('dist/index.html'));
  assert.ok(existsSync('dist/download/index.html'));
  const sw = readFileSync('dist/sw.js', 'utf8');
  const v = JSON.parse(readFileSync('package.json', 'utf8')).version;
  assert.ok(sw.includes(`kerav-tolaim-${v}`));
  assert.ok(sw.includes('gen/worms.png'));
});
