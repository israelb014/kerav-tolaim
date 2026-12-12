// Loads processed assets (atlases, backgrounds, terrain tiles), waits for the bundled font,
// builds shared UI textures, then routes to the menu (or a debug target).
import Phaser from 'phaser';
import { THEMES } from '../core/consts';
import { makeCommonTextures } from '../ui/kit';
import { setWormMeta } from '../game/world';
import { debug } from '../core/platform';
import { settings } from '../core/save';
import type { MatchConfig } from '../game/match';
import { TEAM_IDS, TEAM_INFO } from '../core/consts';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    const bar = document.getElementById('bootbar');
    this.load.on('progress', (p: number) => { if (bar) bar.style.width = `${Math.round(p * 100)}%`; });
    const v = `?v=${__APP_VERSION__}`;
    this.load.atlas('worms', `gen/worms.png${v}`, `gen/worms.json${v}`);
    this.load.atlas('fx', `gen/fx.png${v}`, `gen/fx.json${v}`);
    for (const t of THEMES) {
      this.load.atlas(`props_${t}`, `gen/props_${t}.png${v}`, `gen/props_${t}.json${v}`);
      this.load.image(`bg_${t}`, `gen/bg_${t}.jpg${v}`);
      this.load.image(`thumb_${t}`, `gen/thumb_${t}.jpg${v}`);
      this.load.image(`fill_${t}`, `gen/fill_${t}.png${v}`);
      this.load.image(`top_${t}`, `gen/top_${t}.png${v}`);
    }
    this.load.image('logo', `gen/logo.png${v}`);
    this.load.json('terrainMeta', `gen/terrain.json${v}`);
    this.load.json('wormMeta', `gen/worms-meta.json${v}`);
  }
  async create() {
    setWormMeta(this.cache.json.get('wormMeta'));
    makeCommonTextures(this);
    try {
      await Promise.race([
        Promise.all(['500', '700', '800', '900'].map((w) => document.fonts.load(`${w} 24px Rubik`, 'קרב תולעים 0123'))),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch { /* fall back to system font */ }
    const boot = document.getElementById('boot');
    if (boot) { boot.style.opacity = '0'; setTimeout(() => boot.remove(), 450); }
    if (debug.botmatch) {
      const n = Math.max(2, Math.min(4, debug.teams));
      const cfg: MatchConfig = {
        mode: 'botmatch', seed: debug.seed || Math.floor(Math.random() * 1e9),
        theme: debug.botmatch === 'random' ? 'random' : (debug.botmatch as any),
        teams: TEAM_IDS.slice(0, n).map((id, i) => ({ id, name: TEAM_INFO[id].name, human: false, diff: (2 - (i % 3)) as 0 | 1 | 2, worms: debug.worms })),
      };
      this.scene.start('Game', cfg);
      return;
    }
    if (debug.scene) { this.scene.start(debug.scene, (window as any).__ktSceneData || {}); return; }
    void settings;
    this.scene.start('Menu');
  }
}
