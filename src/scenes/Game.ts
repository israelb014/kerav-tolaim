// The battle: map, turns, controls, weapons, camera.
import Phaser from 'phaser';
import {
  W, H, MAP_W, MAP_H, PHYS_DT, TEAM_INFO, WEAPONS, WEAPON_BY_ID, WORM_NAMES, TURN_RETREAT, SUDDEN_DEATH_SEC, THEMES, THEME_WATER,
  type WeaponId, type MapTheme,
} from '../core/consts';
import { settings } from '../core/save';
import { input } from '../core/input';
import { sfx, playMusic } from '../core/audio';
import { debug, vibrate, isTouchDevice } from '../core/platform';
import { Rng } from '../core/rng';
import { Terrain } from '../game/terrain';
import { generate, surfaceSpots, spreadPick, placeProps, WATER_Y, type PropSpot } from '../game/mapgen';
import { Fx } from '../game/fx';
import { World, Worm, Proj, Mine, Sheep, Crate, Grave, Obj, type Team, type ObjKind } from '../game/world';
import type { MatchConfig, MatchResult } from '../game/match';
import { Bot } from '../game/ai';
import { CHALLENGES, type ChallengeDef } from '../game/challenges';
import type { BackdropScene } from './Backdrop';

export type Phase = 'intro' | 'turnStart' | 'play' | 'retreat' | 'settle' | 'post' | 'over';

export interface Control {
  left: boolean; right: boolean; up: boolean; down: boolean;
  fireDown: boolean; firePressed: boolean; fireReleased: boolean;
  jump: boolean; backflip: boolean;
}

class Jet extends Obj {
  kind = 'pellet' as ObjKind;
  t = 0; dropped = 0;
  constructor(world: World, public tx: number, public dir: 1 | -1, owner: Worm) {
    super(world, tx - dir * 1500, 70);
    this.owner = owner;
    this.sprite = world.scene.add.image(this.x, this.y, 'fx', 'jet').setScale(-0.9 * dir, 0.9).setDepth(48);
    sfx.jet();
  }
  step(dt: number) {
    this.t += dt;
    this.x += this.dir * 1100 * dt;
    // drop 5 bombs centred on the target
    const firstX = this.tx - this.dir * 100 - this.dir * 1100 * 0.12; // lead for the bombs' forward speed
    while (this.dropped < 5 && (this.x - (firstX + this.dir * this.dropped * 50)) * this.dir >= 0) {
      const b = new Proj(this.world, 'bomb', this.x, this.y + 20, this.dir * 160, 60, this.owner);
      b.origin = { x: this.owner!.x, y: this.owner!.y };
      this.world.add(b);
      this.dropped++;
    }
    if (this.t > 3.2) this.kill();
  }
  render() { this.sprite?.setPosition(this.x, this.y + Math.sin(this.t * 3) * 4); }
}

export class GameScene extends Phaser.Scene {
  cfg!: MatchConfig;
  theme!: MapTheme;
  rng!: Rng;
  terrain!: Terrain;
  world!: World;
  fx!: Fx;
  phase: Phase = 'intro';
  active: Worm | null = null;
  activeTeam: Team | null = null;
  turnLeft = 45;
  turnTotal = 45;
  retreatLeft = 0;
  matchTime = 0;
  suddenDeath = false;
  weapon: WeaponId = 'bazooka';
  fuse = 3;
  power = 0;
  charging = false;
  fired = false; // this turn's attack has been used
  shotsLeft = 0;
  sheep: Sheep | null = null;
  target: { x: number; y: number } | null = null;
  cursor = { x: 0, y: 0, visible: false };
  bot: Bot | null = null;
  ctl: Control = { left: false, right: false, up: false, down: false, fireDown: false, firePressed: false, fireReleased: false, jump: false, backflip: false };
  walkAcc = 0;
  turnIndex = -1;
  turnCount = 0;
  settleT = 0;
  menuOpen = false;
  paused = false;
  acc = 0;
  camTarget = { x: 0, y: 0 };
  zoomTarget = 1;
  manualCamT = 0;
  focusObj: { x: number; y: number; alive?: boolean } | null = null;
  props: { img: Phaser.GameObjects.Image; spot: PropSpot; falling: boolean }[] = [];
  water: { top: Phaser.GameObjects.TileSprite[]; deep: Phaser.GameObjects.Rectangle } | null = null;
  ropeG!: Phaser.GameObjects.Graphics;
  aimG!: Phaser.GameObjects.Graphics;
  crosshair!: Phaser.GameObjects.Image;
  cursorImg!: Phaser.GameObjects.Image;
  thinkT!: Phaser.GameObjects.Text;
  challenge: ChallengeDef | null = null;
  chState: Record<string, any> = {};
  hudEvents = new Phaser.Events.EventEmitter();
  lastTick = -1;
  ending = false;
  pinch: { d: number; z: number; mx: number; my: number } | null = null;
  dragPan: { x: number; y: number; sx: number; sy: number } | null = null;
  usedShot = false;

  constructor() { super('Game'); }

  init(cfg: MatchConfig) {
    this.cfg = cfg;
    this.phase = 'intro';
    this.active = null; this.activeTeam = null; this.bot = null; this.sheep = null; this.target = null;
    this.turnIndex = -1; this.turnCount = 0; this.matchTime = 0; this.suddenDeath = false;
    this.menuOpen = false; this.paused = false; this.acc = 0; this.ending = false; this.props = [];
    this.challenge = cfg.challenge ? CHALLENGES.find((c) => c.id === cfg.challenge) || null : null;
    this.chState = {};
  }

  create() {
    const cfg = this.cfg;
    this.rng = new Rng(cfg.seed || Math.floor(Math.random() * 1e9));
    this.theme = this.challenge?.theme ?? (cfg.theme === 'random' ? this.rng.pick(THEMES) : cfg.theme);
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.time.timeScale = debug.speed;
    this.tweens.timeScale = debug.speed;

    // terrain
    this.terrain = new Terrain(MAP_W, MAP_H);
    const meta = this.cache.json.get('terrainMeta')[this.theme];
    this.terrain.setLook({ fill: imageData(this, `fill_${this.theme}`), top: imageData(this, `top_${this.theme}`), blade: meta.blade });
    if (this.challenge) this.challenge.build(this.terrain, this.rng);
    else generate(this.terrain, this.theme, this.rng.int(1, 1e9));
    this.terrain.attach(this, 10);

    this.fx = new Fx(this);
    this.world = new World(this, this.terrain, this.fx, this.challenge?.waterY ?? WATER_Y, {
      shake: (r) => { if (settings.shake) this.cameras.main.shake(120 + r * 3, Math.min(0.02, 0.0025 + r * 0.00008)); },
      onExplosion: (x, y, r) => this.afterExplosion(x, y, r),
      onCollect: (c, w) => this.collect(c, w),
      onDrown: (w) => this.onDrown(w),
    });
    this.world.banner = (t) => this.hudEvents.emit('banner', t, '#ffb020');

    this.makeWater();
    this.ropeG = this.add.graphics().setDepth(19);
    this.aimG = this.add.graphics().setDepth(55);
    this.crosshair = this.add.image(0, 0, 'fx', 'crosshair').setScale(0.42).setDepth(56).setVisible(false);
    this.cursorImg = this.add.image(0, 0, 'fx', 'crosshair').setScale(0.6).setDepth(57).setVisible(false).setTint(0xffe060);
    this.thinkT = this.add.text(0, 0, '', { fontFamily: 'Rubik', fontSize: '22px', fontStyle: '900', color: '#ffffff', stroke: '#14324f', strokeThickness: 6 }).setOrigin(0.5).setDepth(58);

    this.spawnTeams();
    const avoid = this.world.worms.map((w) => ({ x: w.x, y: w.y }));
    const props = this.challenge?.props ?? placeProps(this.terrain, this.theme, this.rng.int(1, 1e9), this.world.waterY, avoid);
    for (const p of props) {
      const img = this.add.image(p.x, p.y, `props_${this.theme}`, p.key).setOrigin(0.5, 1).setDepth(9).setFlipX(p.flip);
      this.props.push({ img, spot: p, falling: false });
    }
    this.challenge?.setup?.(this);

    // camera
    const cam = this.cameras.main;
    cam.setBounds(-700, -900, MAP_W + 1400, this.world.waterY + 260 + 900);
    this.zoomTarget = 0.62;
    cam.setZoom(0.45);
    cam.centerOn(MAP_W / 2, 820);
    this.camTarget = { x: MAP_W / 2, y: 820 };

    this.scene.launch('Backdrop', { theme: this.theme });
    this.scene.sendToBack('Backdrop');
    const bd = this.scene.get('Backdrop') as BackdropScene;
    bd.follow = cam;
    this.scene.launch('Hud', { game: this });
    this.scene.bringToTop('Hud');

    this.setupPointer();
    playMusic(this.cfg.mode === 'menu' ? 'menu' : 'battle');
    this.events.once('shutdown', () => this.cleanup());
    (window as any).__kt = { scene: this, debug: () => this.debugState() };

    this.time.delayedCall(900, () => this.nextTurn());
  }

  cleanup() {
    this.terrain?.destroy();
    this.hudEvents.removeAllListeners();
    input.clearAll();
  }

  debugState() {
    return {
      phase: this.phase, turn: this.turnCount, team: this.activeTeam?.id, worm: this.active?.name, weapon: this.weapon,
      teams: this.world.teams.map((t) => ({ id: t.id, hp: t.worms.reduce((a, w) => a + (w.alive ? w.health : 0), 0), alive: t.worms.filter((w) => w.alive).length })),
      matchTime: Math.round(this.matchTime), water: this.world.waterY, over: this.phase === 'over',
    };
  }

  // ---------- setup ----------
  makeWater() {
    const c = THEME_WATER[this.theme];
    const key = `wave_${this.theme}`;
    if (!this.textures.exists(key)) {
      const t = this.textures.createCanvas(key, 256, 64)!;
      const g = t.context;
      const col = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
      const grad = g.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, col(c.top)); grad.addColorStop(1, col(c.deep));
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(0, 64);
      for (let x = 0; x <= 256; x += 4) g.lineTo(x, 14 + Math.sin((x / 256) * Math.PI * 4) * 6 + Math.sin((x / 256) * Math.PI * 2) * 2);
      g.lineTo(256, 64); g.closePath(); g.fill();
      g.strokeStyle = col(c.foam); g.lineWidth = 3; g.globalAlpha = 0.85;
      g.beginPath();
      for (let x = 0; x <= 256; x += 4) { const y = 14 + Math.sin((x / 256) * Math.PI * 4) * 6 + Math.sin((x / 256) * Math.PI * 2) * 2; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      t.refresh();
    }
    const y = this.world.waterY;
    const mk = (dy: number, alpha: number, tint: number, depth: number) =>
      this.add.tileSprite(-1400, y + dy, MAP_W + 2800, 64, key).setOrigin(0, 0.22).setAlpha(alpha).setTint(tint).setDepth(depth);
    const top = [mk(-16, 0.55, 0xbfd8e6, 8), mk(-6, 0.8, 0xffffff, 69), mk(6, 0.95, 0xe6f2ff, 71)];
    const deep = this.add.rectangle(-1400, y + 40, MAP_W + 2800, MAP_H + 1200, c.deep).setOrigin(0).setDepth(70);
    this.water = { top, deep };
  }

  positionWater() {
    if (!this.water) return;
    const y = this.world.waterY;
    const offs = [-16, -6, 6];
    this.water.top.forEach((t, i) => { t.y = y + offs[i]; t.tilePositionX += (i === 1 ? -0.35 : i === 0 ? 0.2 : 0.6) * debug.speed; });
    this.water.deep.y = y + 40;
  }

  spawnTeams() {
    const ammoFor = (id: WeaponId) => this.challenge?.ammo?.[id] ?? WEAPON_BY_ID[id].ammo;
    const names = this.rng.shuffle([...WORM_NAMES]);
    let ni = 0;
    const teams: Team[] = this.cfg.teams.map((tc, order) => ({
      id: tc.id, name: tc.name, human: tc.human, diff: tc.diff, worms: [], next: 0, order, dummy: tc.dummy,
      ammo: Object.fromEntries(WEAPONS.map((w) => [w.id, this.challenge && this.challenge.ammo && !(w.id in this.challenge.ammo) ? 0 : ammoFor(w.id)])) as Team['ammo'],
      stats: { damage: 0, kills: 0, longest: 0, shots: 0 },
    }));
    this.world.teams = teams;
    const total = this.cfg.teams.reduce((a, t) => a + t.worms, 0);
    let positions: { x: number; y: number }[];
    if (this.challenge?.spawns) positions = this.challenge.spawns;
    else {
      const spots = surfaceSpots(this.terrain, this.world.waterY - 40);
      positions = spreadPick(spots, total, this.rng);
      // fallback: drop from the sky if the map had too few spots
      while (positions.length < total) positions.push({ x: this.rng.range(200, MAP_W - 200), y: 200 });
    }
    // interleave teams across positions so teams are mixed over the map
    const order = this.rng.shuffle(positions.map((_, i) => i));
    let k = 0;
    const maxW = Math.max(...this.cfg.teams.map((t) => t.worms));
    const slots: { team: Team; tc: MatchConfig["teams"][number] }[] = [];
    if (this.challenge) this.cfg.teams.forEach((tc, ti) => { for (let i = 0; i < tc.worms; i++) slots.push({ team: teams[ti], tc }); });
    else for (let i = 0; i < maxW; i++) this.cfg.teams.forEach((tc, ti) => { if (i < tc.worms) slots.push({ team: teams[ti], tc }); });
    for (const s of slots) {
      const p = this.challenge?.spawns ? positions[k] : positions[order[k]];
      k++;
      const hp = s.tc.health ?? settings.health;
      const name = this.challenge?.names?.[k - 1] ?? names[ni++ % names.length];
      const w = new Worm(this.world, s.team, name, hp);
      w.x = p.x; w.y = p.y - 11; w.state = 'ground';
      if (!w.onGroundCheck()) w.state = 'air';
      w.facing = p.x < MAP_W / 2 ? 1 : -1;
      if (this.challenge?.spawns) w.facing = (p as any).face ?? 1;
      s.team.worms.push(w);
      this.world.worms.push(w);
    }
  }

  // ---------- turn flow ----------
  wait(ms: number) { return new Promise<void>((res) => this.time.delayedCall(ms, () => res())); }

  aliveTeams() { return this.world.teams.filter((t) => !t.dummy && t.worms.some((w) => w.alive)); }

  async nextTurn() {
    if (this.phase === 'over' || !this.scene.isActive()) return;
    // victory?
    if (this.checkEnd()) return;
    const teams = this.world.teams.filter((t) => !t.dummy);
    let team: Team | null = null;
    for (let i = 1; i <= teams.length; i++) {
      const t = teams[(this.turnIndex + i) % teams.length];
      if (t.worms.some((w) => w.alive)) { team = t; this.turnIndex = (this.turnIndex + i) % teams.length; break; }
    }
    if (!team) { this.finish(); return; }
    let worm: Worm | null = null;
    for (let i = 0; i < team.worms.length; i++) {
      const w = team.worms[(team.next + i) % team.worms.length];
      if (w.alive) { worm = w; team.next = (team.next + i + 1) % team.worms.length; break; }
    }
    if (!worm) { this.finish(); return; }
    this.turnCount++;
    this.activeTeam = team; this.active = worm; this.world.activeTeam = team; this.world.turnDamage = 0;
    for (const w of this.world.worms) w.dirty = false;
    // sudden death: water rises each turn
    if (this.suddenDeath) {
      const from = this.world.waterY;
      this.hudEvents.emit('banner', 'המים עולים!', '#5fd0ff');
      await this.tweenValue(from, from - 34, 900, (v) => { this.world.waterY = v; });
    }
    this.world.wind = this.challenge?.wind !== undefined ? this.challenge.wind : Math.round((this.rng.next() * 2 - 1) * Math.pow(this.rng.next(), 0.6) * 100) / 100;
    if (!team.ammo[this.weapon] || team.ammo[this.weapon] === 0) this.weapon = 'bazooka';
    this.weapon = (team as any).lastWeapon && team.ammo[(team as any).lastWeapon as WeaponId] !== 0 ? (team as any).lastWeapon : (team.ammo.bazooka !== 0 ? 'bazooka' : (WEAPONS.find((w) => team!.ammo[w.id] !== 0)?.id ?? 'bazooka'));
    this.fired = false; this.usedShot = false; this.shotsLeft = 0; this.power = 0; this.charging = false; this.target = null; this.sheep = null;
    this.cursor = { x: worm.x, y: worm.y - 120, visible: false };
    this.turnLeft = this.turnTotal = this.challenge?.turnTime ?? settings.turnTime;
    this.retreatLeft = 0;
    this.manualCamT = 0; this.focusObj = null;
    this.zoomTarget = Math.max(this.zoomTarget, 0.8);
    this.phase = 'turnStart';
    worm.forcePose = null;
    sfx.turn();
    this.hudEvents.emit('turn', team);
    const hotseatHumans = this.world.teams.filter((t) => t.human && !t.dummy).length > 1;
    await this.wait(hotseatHumans && team.human ? 1500 : 900);
    if (this.phase !== 'turnStart') return;
    sfx.voice('go', 1 + Math.random() * 0.3);
    this.phase = 'play';
    this.bot = team.human ? null : new Bot(this, worm, team.diff);
    this.challenge?.onTurnStart?.(this);
  }

  tweenValue(from: number, to: number, ms: number, cb: (v: number) => void) {
    return new Promise<void>((res) => {
      const o = { v: from };
      this.tweens.add({ targets: o, v: to, duration: ms, ease: 'Sine.InOut', onUpdate: () => cb(o.v), onComplete: () => res() });
    });
  }

  endTurn() {
    if (this.phase !== 'play' && this.phase !== 'retreat') return;
    if (this.active) {
      this.active.walking = false;
      if (this.active.state === 'rope') { this.active.rope = null; this.active.state = 'air'; }
      this.active.forcePose = null;
    }
    this.charging = false;
    this.bot = null;
    this.phase = 'settle';
    this.settleT = 0;
    this.cursor.visible = false;
    if (this.activeTeam) (this.activeTeam as any).lastWeapon = this.weapon;
  }

  startRetreat(sec = TURN_RETREAT) {
    this.fired = true;
    if (sec <= 0) { this.endTurn(); return; }
    this.phase = 'retreat';
    this.retreatLeft = sec;
  }

  async postTurn() {
    this.phase = 'post';
    // health count-down
    const changed = this.world.worms.filter((w) => Math.round(w.shown) !== w.health);
    if (changed.length) {
      await this.tweenValue(0, 1, 900, (k) => { for (const w of changed) w.shown = w.shown + (w.health - w.shown) * Math.min(1, k * 1.2); });
      for (const w of changed) w.shown = w.health;
    }
    // deaths
    for (const w of this.world.worms) {
      if (w.health > 0 || !(w.state === 'ground' || w.state === 'air')) continue;
      this.focusObj = w;
      await this.wait(450);
      sfx.voice('bye', 0.9);
      w.forcePose = 'scared';
      await this.wait(500);
      this.credit(w);
      const x = w.x, y = w.y;
      w.setGone();
      this.world.explode(x, y, 22, 0, null);
      this.world.add(new Grave(this.world, x, y - 10, w.team.id));
      await this.wait(500);
      while (this.world.busy()) await this.wait(150);
    }
    this.focusObj = null;
    this.challenge?.onTurnEnd?.(this);
    if (this.checkEnd()) return;
    // crates
    const chance = [0, 0.2, 0.38, 0.6][settings.crates];
    if (!this.challenge && this.rng.next() < chance) await this.dropCrate();
    if (!this.suddenDeath && settings.suddenDeath && this.matchTime > SUDDEN_DEATH_SEC && !this.challenge) {
      this.suddenDeath = true;
      this.hudEvents.emit('banner', 'מוות פתאומי!', '#ff5a3a');
      await this.wait(1200);
    }
    this.nextTurn();
  }

  credit(w: Worm) {
    if (w.lastHitBy && w.lastHitBy !== w.team) w.lastHitBy.stats.kills++;
  }

  onDrown(w: Worm) {
    this.credit(w);
    if (w === this.active && (this.phase === 'play' || this.phase === 'retreat')) this.time.delayedCall(600, () => this.endTurn());
  }

  async dropCrate() {
    const spots = surfaceSpots(this.terrain, this.world.waterY - 40, 16);
    if (!spots.length) return;
    const s = this.rng.pick(spots);
    const c = this.world.add(new Crate(this.world, s.x, -40, this.rng.next() < 0.4 ? 'health' : 'weapon'));
    this.focusObj = c;
    this.hudEvents.emit('banner', 'ארגז אספקה!', '#ffd23c');
    let t = 0;
    while (!c.landed && c.alive && t < 25) { await this.wait(200); t++; }
    await this.wait(400);
    this.focusObj = null;
  }

  collect(c: Crate, w: Worm) {
    if (c.type === 'health') {
      w.health += 25; w.shown = w.health; w.maxHealth = Math.max(w.maxHealth, w.health);
      this.fx.number(w.x, w.y - 60, '+25', '#3ee05a', true);
      sfx.heal();
    } else {
      const pool: WeaponId[] = ['grenade', 'cluster', 'shotgun', 'airstrike', 'sheep', 'dynamite', 'teleport', 'mine', 'banana'];
      const id = this.rng.pick(pool);
      const t = w.team;
      if (t.ammo[id] >= 0) t.ammo[id] += id === 'grenade' ? 2 : 1;
      this.fx.number(w.x, w.y - 60, WEAPON_BY_ID[id].name, '#ffd23c', false);
      sfx.crate();
    }
    sfx.voice('happy', 1.2);
    this.hudEvents.emit('ammo');
  }

  checkEnd(): boolean {
    if (this.challenge) {
      const r = this.challenge.check(this);
      if (r) { this.finish(r); return true; }
      return false;
    }
    const alive = this.aliveTeams();
    if (alive.length <= 1) { this.finish(); return true; }
    return false;
  }

  async finish(chResult?: { won: boolean; stars: number; text: string }) {
    if (this.ending) return;
    this.ending = true;
    this.phase = 'over';
    this.bot = null;
    const alive = this.aliveTeams();
    const winner = chResult ? (chResult.won ? this.world.teams[0] : null) : alive.length === 1 ? alive[0] : null;
    if (winner) {
      for (const w of winner.worms) if (w.alive) w.celebrate = true;
      const best = winner.worms.find((w) => w.alive);
      if (best) this.focusObj = best;
      this.zoomTarget = 1.1;
      sfx.victory();
    }
    await this.wait(2600);
    const tc = winner ? this.cfg.teams.find((t) => t.id === winner.id) ?? null : null;
    const result: MatchResult = {
      winner: tc,
      stats: winner ? { damage: winner.stats.damage, kills: winner.stats.kills, longest: winner.stats.longest } : { damage: 0, kills: 0, longest: 0 },
      config: this.cfg,
      challenge: chResult && this.challenge ? { id: this.challenge.id, ...chResult } : undefined,
    };
    (window as any).__ktResult = result;
    if (this.cfg.mode === 'menu') return;
    this.scene.stop('Hud');
    this.scene.stop('Backdrop');
    this.cameras.main.fadeOut(300, 6, 16, 28);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Victory', result));
  }

  // ---------- weapons ----------
  canUse(id: WeaponId) {
    const t = this.activeTeam;
    if (!t) return false;
    const a = t.ammo[id];
    if (a === 0) return false;
    if (this.challenge?.lockWeapons && !(id in (this.challenge.ammo || {}))) return false;
    return true;
  }

  selectWeapon(id: WeaponId) {
    if (!this.canUse(id) || this.fired || this.usedShot) return false;
    this.weapon = id;
    this.charging = false; this.power = 0;
    this.target = null;
    const def = WEAPON_BY_ID[id];
    this.cursor.visible = def.aim === 'target';
    if (this.cursor.visible && this.active) { this.cursor.x = this.active.x + this.active.facing * 200; this.cursor.y = this.active.y - 100; }
    sfx.select();
    this.hudEvents.emit('weapon', id);
    return true;
  }

  muzzle(w: Worm) {
    const a = w.aimVec();
    return { x: w.x + a.x * 18, y: w.y - 8 + a.y * 18, a };
  }

  useAmmo() {
    const t = this.activeTeam!;
    if (t.ammo[this.weapon] > 0) t.ammo[this.weapon]--;
    t.stats.shots++;
    this.hudEvents.emit('ammo');
  }

  fire(power: number) {
    const w = this.active;
    if (!w || this.phase !== 'play') return;
    const id = this.weapon;
    if (!this.canUse(id) && id !== 'rope') return;
    const { x, y, a } = this.muzzle(w);
    this.manualCamT = 0;
    const sp = (k: number) => Math.max(0.06, power) * k;
    switch (id) {
      case 'bazooka': {
        this.useAmmo();
        const p = this.world.add(new Proj(this.world, 'rocket', x, y, a.x * sp(1150), a.y * sp(1150), w));
        this.focusObj = p; w.forcePose = 'aim_bazooka';
        sfx.launch();
        this.fx.smokePuff(x, y, 0.4);
        this.startRetreat();
        break;
      }
      case 'grenade': case 'cluster': case 'banana': {
        this.useAmmo();
        const p = this.world.add(new Proj(this.world, id, x, y, a.x * sp(900), a.y * sp(900), w, this.fuse));
        this.focusObj = p; w.forcePose = 'throw';
        sfx.throw();
        this.startRetreat();
        break;
      }
      case 'shotgun': {
        if (this.shotsLeft === 0) { this.useAmmo(); this.shotsLeft = 2; this.usedShot = true; }
        this.shotgun(w);
        this.shotsLeft--;
        if (this.shotsLeft <= 0) { this.time.delayedCall(250, () => { if (this.phase === 'play') this.startRetreat(); }); }
        else this.hudEvents.emit('banner', 'ירייה נוספת', '#ffffff');
        break;
      }
      case 'airstrike': case 'teleport': {
        if (!this.target) return;
        this.useAmmo();
        const t = this.target;
        if (id === 'airstrike') {
          const dir: 1 | -1 = t.x >= w.x ? 1 : -1;
          const jet = this.world.add(new Jet(this.world, t.x, dir, w));
          this.focusObj = { get x() { return Math.max(t.x - 600, Math.min(t.x + 600, jet.x)); }, get y() { return Math.max(300, t.y - 100); }, get alive() { return jet.alive; } } as any;
          this.time.delayedCall(1400, () => { this.focusObj = { x: t.x, y: t.y }; });
          this.startRetreat();
        } else {
          sfx.teleport();
          this.fx.spawn('spark_2', w.x, w.y - 10, { max: 0.5, s0: 0.3, s1: 1.2, a0: 1, a1: 0, add: true, tint: 0x80e0ff, depth: 46 });
          w.x = t.x; w.y = t.y; w.state = 'air'; w.vx = 0; w.vy = 0; w.knocked = false; w.rope = null;
          this.fx.spawn('spark_2', t.x, t.y - 10, { max: 0.5, s0: 1.2, s1: 0.2, a0: 0, a1: 1, add: true, tint: 0x80e0ff, depth: 46 });
          this.focusObj = w;
          this.startRetreat(this.challenge?.teleportKeepsTurn ? 0.01 : 0);
          if (this.challenge?.teleportKeepsTurn) { this.phase = 'play'; this.fired = false; this.usedShot = false; }
        }
        this.target = null; this.cursor.visible = false;
        break;
      }
      case 'sheep': {
        if (this.sheep) { this.sheep.detonate(); return; }
        this.useAmmo();
        this.sheep = this.world.add(new Sheep(this.world, w.x + w.facing * 14, w.y - 4, w.facing, w));
        this.focusObj = this.sheep;
        this.fired = true;
        break;
      }
      case 'dynamite': {
        this.useAmmo();
        this.focusObj = this.world.add(new Proj(this.world, 'dynamite', w.x + w.facing * 10, w.y - 2, w.facing * 30, -60, w));
        sfx.fuse();
        this.startRetreat();
        break;
      }
      case 'mine': {
        this.useAmmo();
        this.world.add(new Mine(this.world, w.x + w.facing * 14, w.y - 4, w.facing * 60, -80, w));
        sfx.throw();
        this.startRetreat();
        break;
      }
      case 'punch': {
        this.useAmmo();
        w.forcePose = 'throw';
        sfx.punch();
        const px = w.x + w.facing * 20, py = w.y - 6;
        let hit = false;
        for (const o of this.world.worms) {
          if (o === w || !o.inPlay) continue;
          if (Math.hypot(o.x - px, o.y - 6 - py) < 26) {
            hit = true;
            this.world.damage(o, 30, w);
            o.state = 'air'; o.knocked = true; o.vx = w.facing * 330; o.vy = -560; o.y -= 3; o.rope = null;
            this.focusObj = o;
          }
        }
        this.fx.spawn('spark_2', px, py, { max: 0.25, s0: 0.2, s1: 0.6, a0: 1, a1: 0, add: true, depth: 46 });
        if (hit) { if (settings.shake) this.cameras.main.shake(150, 0.006); vibrate(60); }
        this.startRetreat();
        break;
      }
      case 'rope': {
        if (w.state === 'rope') { this.releaseRope(); return; }
        if (w.state === 'drown') return;
        const hitP = this.terrain.ray(x, y, a.x, a.y, 520);
        sfx.rope();
        if (hitP) {
          w.state = 'rope';
          w.rope = { ax: hitP.x, ay: hitP.y, len: Math.max(30, Math.hypot(hitP.x - w.x, hitP.y - w.y)) };
          w.walking = false;
        } else {
          // missed: show the rope flying out and back
          const ex = x + a.x * 520, ey = y + a.y * 520;
          const g = this.add.graphics().setDepth(19);
          g.lineStyle(3, 0x6b4a2a).lineBetween(x, y, ex, ey);
          this.tweens.add({ targets: g, alpha: 0, duration: 300, onComplete: () => g.destroy() });
        }
        break;
      }
    }
  }

  releaseRope() {
    const w = this.active;
    if (!w || w.state !== 'rope') return;
    w.rope = null; w.state = 'air'; w.knocked = false; w.airT = 0;
    w.vy -= 60;
    sfx.rope();
  }

  shotgun(w: Worm) {
    const { x, y, a } = this.muzzle(w);
    sfx.shotgun();
    w.forcePose = 'aim_bazooka';
    this.fx.spawn('spark_2', x + a.x * 8, y + a.y * 8, { max: 0.12, s0: 0.25, s1: 0.5, a0: 1, a1: 0, add: true, depth: 46, rot: Math.atan2(a.y, a.x) });
    this.fx.smokePuff(x + a.x * 10, y + a.y * 10, 0.3);
    let hx = x, hy = y;
    let victim: Worm | null = null;
    for (let d = 0; d < 760; d += 2) {
      hx = x + a.x * d; hy = y + a.y * d;
      if (this.terrain.solid(hx, hy)) break;
      for (const o of this.world.worms) {
        if (o === w || !o.inPlay) continue;
        if (Math.hypot(o.x - hx, o.y - 6 - hy) < 13) { victim = o; break; }
      }
      if (victim) break;
    }
    const g = this.add.graphics().setDepth(46);
    g.lineStyle(2, 0xfff2b0, 0.9).lineBetween(x, y, hx, hy);
    this.tweens.add({ targets: g, alpha: 0, duration: 160, onComplete: () => g.destroy() });
    if (victim) {
      this.world.damage(victim, 25, w);
      victim.state = 'air'; victim.knocked = true; victim.vx += a.x * 260; victim.vy += a.y * 200 - 180; victim.y -= 2; victim.rope = null;
      const m = Math.round(Math.hypot(hx - x, hy - y) / 10);
      if (m > w.team.stats.longest) w.team.stats.longest = m;
    }
    this.terrain.carve(hx, hy, 12, 5);
    this.fx.spawn('spark_1', hx, hy, { max: 0.2, s0: 0.3, s1: 0.5, a0: 1, a1: 0, add: true, depth: 46 });
    for (let i = 0; i < 4; i++) this.fx.spawn(`debris_${1 + i}`, hx, hy, { vx: (Math.random() - 0.5) * 300, vy: -100 - Math.random() * 200, grav: 1000, max: 0.8, s0: 0.3, s1: 0.25, a0: 1, a1: 1, depth: 44, vr: 8 });
    for (const o of this.world.objs) if (o instanceof Mine && Math.hypot(o.x - hx, o.y - hy) < 20) o.trigger(0.3);
    this.afterExplosion(hx, hy, 12);
  }

  afterExplosion(x: number, y: number, r: number) {
    // props lose their footing
    for (const p of this.props) {
      if (p.falling) continue;
      if (Math.abs(p.spot.x - x) > r + p.img.displayWidth) continue;
      const bx = p.spot.x, by = p.spot.y - 4;
      const pts = [bx, bx - p.img.displayWidth * 0.25, bx + p.img.displayWidth * 0.25];
      let support = 0;
      for (const px of pts) for (let k = -2; k <= 6; k++) if (this.terrain.solid(px, by + k)) { support++; break; }
      if (support < 2) {
        p.falling = true;
        this.fx.smokePuff(bx, by, 0.6, 1.2);
        this.tweens.add({ targets: p.img, y: p.img.y + 60, alpha: 0, angle: (Math.random() - 0.5) * 60, duration: 600, onComplete: () => p.img.destroy() });
      }
    }
    // if the active worm got hurt during its own turn, the turn ends
    const w = this.active;
    if (w && (this.phase === 'play' || this.phase === 'retreat') && w.dirty && w.health < w.shown) {
      this.time.delayedCall(300, () => this.endTurn());
    }
    if (this.sheep && !this.sheep.alive) { this.sheep = null; if (this.phase === 'play') this.startRetreat(); }
  }

  // ---------- input ----------
  readHumanControl() {
    const c = this.ctl;
    const ax = input.padAxes;
    c.left = input.isDown('left') || ax.lx < -0.35;
    c.right = input.isDown('right') || ax.lx > 0.35;
    c.up = input.isDown('up') || ax.ly < -0.35;
    c.down = input.isDown('down') || ax.ly > 0.35;
    c.firePressed = input.justDown('fire');
    c.fireDown = input.isDown('fire');
    c.fireReleased = input.justUp('fire');
    c.jump = input.justDown('jump') || (input.doubleTap !== null && input.tvMode);
    c.backflip = input.justDown('backflip');
    if (input.doubleTap && input.tvMode && this.active) this.active.facing = input.doubleTap === 'left' ? -1 : 1;
  }

  setupPointer() {
    this.input.addPointer(2);
    this.input.mouse?.disableContextMenu();
    this.input.on('wheel', (_p: any, _o: any, _dx: number, dy: number) => { this.zoomTarget = Phaser.Math.Clamp(this.zoomTarget * (dy > 0 ? 0.88 : 1.13), 0.4, 1.7); });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.menuOpen || this.paused) return;
      if (p.rightButtonDown()) {
        this.dragPan = { x: p.x, y: p.y, sx: this.cameras.main.scrollX, sy: this.cameras.main.scrollY };
        (this as any).rightDownAt = { x: p.x, y: p.y, t: this.time.now };
        return;
      }
      const ps = [this.input.pointer1, this.input.pointer2].filter((q) => q.isDown);
      if (ps.length === 2) {
        const d = Phaser.Math.Distance.Between(ps[0].x, ps[0].y, ps[1].x, ps[1].y);
        this.pinch = { d, z: this.zoomTarget, mx: (ps[0].x + ps[1].x) / 2, my: (ps[0].y + ps[1].y) / 2 };
        this.dragPan = null;
        return;
      }
      (this as any).tapStart = { x: p.x, y: p.y, t: this.time.now };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const cam = this.cameras.main;
      if (this.pinch) {
        const ps = [this.input.pointer1, this.input.pointer2];
        if (ps[0].isDown && ps[1].isDown) {
          const d = Phaser.Math.Distance.Between(ps[0].x, ps[0].y, ps[1].x, ps[1].y);
          this.zoomTarget = Phaser.Math.Clamp(this.pinch.z * (d / this.pinch.d), 0.4, 1.7);
          cam.setZoom(this.zoomTarget);
          const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2;
          cam.scrollX -= (mx - this.pinch.mx) / cam.zoom; cam.scrollY -= (my - this.pinch.my) / cam.zoom;
          this.pinch.mx = mx; this.pinch.my = my;
          this.manualCamT = 3;
        }
        return;
      }
      if (this.dragPan && p.rightButtonDown()) {
        cam.scrollX = this.dragPan.sx - (p.x - this.dragPan.x) / cam.zoom;
        cam.scrollY = this.dragPan.sy - (p.y - this.dragPan.y) / cam.zoom;
        this.manualCamT = 3;
        return;
      }
      // one-finger drag on empty world pans (touch)
      const ts = (this as any).tapStart;
      if (p.isDown && ts && p.wasTouch && Math.hypot(p.x - ts.x, p.y - ts.y) > 14 && !WEAPON_BY_ID[this.weapon] .aim.includes('target')) {
        cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
        cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
        this.manualCamT = 3;
        ts.moved = true;
      }
      if (!p.wasTouch && this.cursor.visible) { const wp = cam.getWorldPoint(p.x, p.y); this.cursor.x = wp.x; this.cursor.y = wp.y; }
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.pinch) { if (!this.input.pointer1.isDown || !this.input.pointer2.isDown) this.pinch = null; return; }
      const rd = (this as any).rightDownAt;
      if (this.dragPan) {
        this.dragPan = null;
        if (rd && Math.hypot(p.x - rd.x, p.y - rd.y) < 6 && this.time.now - rd.t < 350 && p.button === 2) this.hudEvents.emit('toggleMenu');
        return;
      }
      const ts = (this as any).tapStart;
      (this as any).tapStart = null;
      if (!ts || ts.moved || this.menuOpen || this.paused) return;
      // tap / click on the world: pick a target
      if (this.cursor.visible && this.isHumanTurn() && this.phase === 'play') {
        const wp = this.cameras.main.getWorldPoint(p.x, p.y);
        this.cursor.x = wp.x; this.cursor.y = wp.y;
        this.tryTarget();
      }
    });
  }

  isHumanTurn() { return !!this.activeTeam?.human && !!this.active; }

  tryTarget() {
    const { x, y } = this.cursor;
    if (this.weapon === 'teleport') {
      if (y > this.world.waterY - 20 || y < 20 || x < 20 || x > MAP_W - 20 || this.terrain.circleHit(x, y, 13) || this.terrain.circleHit(x, y - 12, 10)) {
        this.hudEvents.emit('banner', 'אי אפשר לעבור לשם', '#ff8a7a');
        sfx.back();
        return;
      }
    }
    this.target = { x, y };
    this.fire(1);
  }

  // ---------- main loop ----------
  update(_t: number, dms: number) {
    const dt = Math.min(0.05, dms / 1000);
    if (!this.paused) {
      if (input.justDown('pause') && this.cfg.mode !== 'menu') { input.consume('pause'); input.consume('back'); this.hudEvents.emit('pause'); }
      else if (input.justDown('weapons') && this.isHumanTurn() && (this.phase === 'play')) { this.hudEvents.emit('toggleMenu'); }
    }
    const frozen = this.paused;
    if (!frozen) {
      this.acc += dt * debug.speed;
      let steps = 0;
      while (this.acc >= PHYS_DT && steps < 8 * debug.speed) {
        this.acc -= PHYS_DT; steps++;
        this.tick(PHYS_DT);
      }
      if (steps >= 8 * debug.speed) this.acc = 0;
    }
    this.terrain.flush();
    this.fx.update(frozen ? 0 : dt * debug.speed);
    this.world.zoom = this.cameras.main.zoom;
    this.world.render(frozen ? 0 : dt * debug.speed, this.active);
    this.positionWater();
    this.updateCamera(dt);
    this.drawAim();
    const bd = this.scene.get('Backdrop') as BackdropScene;
    if (bd) bd.wind = this.world.wind;
  }

  tick(dt: number) {
    if (this.phase !== 'over' && this.phase !== 'intro') this.matchTime += dt;
    const w = this.active;
    // controls
    if ((this.phase === 'play' || this.phase === 'retreat') && w && w.alive) {
      if (this.bot) this.bot.update(dt, this.ctl);
      else if (this.activeTeam?.human && !this.menuOpen) this.readHumanControl();
      else this.clearCtl();
      this.applyControl(dt, w);
    } else if (w) { w.walking = false; }
    // timers
    if (this.phase === 'play') {
      const freeze = this.fired || this.charging || this.sheep;
      if (!freeze) {
        this.turnLeft -= dt;
        const s = Math.ceil(this.turnLeft);
        if (s !== this.lastTick && s <= 5 && s > 0) { this.lastTick = s; sfx.tick(true); }
        if (this.turnLeft <= 0) { this.turnLeft = 0; this.endTurn(); }
      }
      if (this.fired && !this.sheep && this.weapon !== 'sheep') { /* waiting in retreat */ }
    } else if (this.phase === 'retreat') {
      this.retreatLeft -= dt;
      if (this.retreatLeft <= 0) this.endTurn();
    } else if (this.phase === 'settle') {
      this.settleT += dt;
      if ((!this.world.busy() && this.settleT > 0.5) || this.settleT > 16) {
        if (this.settleT > 16) this.forceSettle();
        this.postTurn();
      }
    }
    if (this.sheep && !this.sheep.alive) { this.sheep = null; if (this.phase === 'play') this.startRetreat(); }
    this.world.step(dt);
    this.challenge?.tick?.(this, dt);
  }

  forceSettle() {
    for (const o of this.world.objs) {
      if (o instanceof Proj) o.detonate();
      else if (o instanceof Mine && o.trig >= 0) o.trig = 0;
    }
    for (const w of this.world.worms) {
      if (w.state === 'air' || w.state === 'rope') { w.rope = null; w.vx = 0; w.vy = 0; w.state = 'air'; }
    }
  }

  clearCtl() {
    const c = this.ctl;
    c.left = c.right = c.up = c.down = c.fireDown = c.firePressed = c.fireReleased = c.jump = c.backflip = false;
  }

  applyControl(dt: number, w: Worm) {
    const c = this.ctl;
    const def = WEAPON_BY_ID[this.weapon];
    const canAct = this.phase === 'play' && !this.fired;
    // targeting cursor moves with directions (keyboard / pad / TV)
    const targeting = canAct && def.aim === 'target' && this.cursor.visible;
    if (targeting && this.isHumanTurn()) {
      const sp = 520 * dt / Math.max(0.5, this.cameras.main.zoom);
      const ax = input.padAxes;
      if (c.left) this.cursor.x -= sp; if (c.right) this.cursor.x += sp;
      if (c.up) this.cursor.y -= sp; if (c.down) this.cursor.y += sp;
      this.cursor.x += ax.rx * sp; this.cursor.y += ax.ry * sp;
      this.cursor.x = Phaser.Math.Clamp(this.cursor.x, 10, MAP_W - 10);
      this.cursor.y = Phaser.Math.Clamp(this.cursor.y, 10, MAP_H - 10);
      if (c.left || c.right || c.up || c.down) { this.focusObj = this.cursor; this.manualCamT = 0; }
      if (c.firePressed) this.tryTarget();
      w.walking = false;
      return;
    }
    // rope
    if (w.state === 'rope' && w.rope) {
      if (c.left) w.vx -= 330 * dt;
      if (c.right) w.vx += 330 * dt;
      if (c.up) w.rope.len = Math.max(26, w.rope.len - 170 * dt);
      if (c.down) w.rope.len = Math.min(560, w.rope.len + 170 * dt);
      if (c.firePressed || c.jump) this.releaseRope();
      return;
    }
    // walking
    w.walking = false;
    if (w.state === 'ground' && !this.charging) {
      const dir = c.left && !c.right ? -1 : c.right && !c.left ? 1 : 0;
      if (dir) {
        if (w.facing !== dir) { w.facing = dir as 1 | -1; this.walkAcc = -3; }
        else {
          this.walkAcc += dt * 72;
          let moved = false;
          while (this.walkAcc >= 1) { this.walkAcc -= 1; if (w.walkStep(dir as 1 | -1)) moved = true; else { this.walkAcc = 0; break; } if (w.state !== 'ground') break; }
          w.walking = moved || this.walkAcc > 0;
          if (moved) w.walkT += dt;
        }
        w.forcePose = null;
      } else this.walkAcc = 0;
      if (c.jump) { w.jump(false); }
      else if (c.backflip) { w.jump(true); }
    }
    // aiming
    if (c.up) w.aim = Math.max(-1.5, w.aim - 1.5 * dt);
    if (c.down) w.aim = Math.min(1.5, w.aim + 1.5 * dt);
    if (!canAct && !(this.weapon === 'rope') && !(this.sheep && c.firePressed)) {
      if (this.sheep && c.firePressed) this.sheep.detonate();
      return;
    }
    if (this.sheep) { if (c.firePressed) this.sheep.detonate(); return; }
    if (def.aim === 'charge') {
      if (!this.fired && w.state !== 'rope') {
        if (c.firePressed && !this.charging) { this.charging = true; this.power = 0; }
        if (this.charging) {
          this.power = Math.min(1, this.power + dt / 1.5);
          sfx.charge(this.power);
          if (c.fireReleased || !c.fireDown || this.power >= 1) { this.charging = false; this.fire(this.power); }
        }
      }
    } else if (c.firePressed) {
      if (this.weapon === 'rope') {
        if (w.state === 'rope') this.releaseRope();
        else if (this.phase === 'play' || this.phase === 'retreat') this.fire(1);
      } else if (canAct) this.fire(1);
    }
  }

  // ---------- camera ----------
  updateCamera(dt: number) {
    const cam = this.cameras.main;
    // gamepad right stick pans, L2/R2 zoom; keyboard +/-
    const ax = input.padAxes;
    if (!this.cursor.visible && (Math.abs(ax.rx) > 0 || Math.abs(ax.ry) > 0)) {
      cam.scrollX += ax.rx * 900 * dt / cam.zoom; cam.scrollY += ax.ry * 900 * dt / cam.zoom; this.manualCamT = 2.5;
    }
    if (input.isDown('zoomIn')) this.zoomTarget = Math.min(1.7, this.zoomTarget * (1 + dt * 1.5));
    if (input.isDown('zoomOut')) this.zoomTarget = Math.max(0.4, this.zoomTarget * (1 - dt * 1.5));
    if (!this.pinch) cam.setZoom(cam.zoom + (this.zoomTarget - cam.zoom) * (1 - Math.exp(-dt * 6)));
    this.manualCamT -= dt;
    if (this.manualCamT > 0) return;
    let tx = this.camTarget.x, ty = this.camTarget.y;
    const fo = this.focusObj;
    if (fo && (fo.alive === undefined || fo.alive)) { tx = fo.x; ty = fo.y - 40; }
    else {
      this.focusObj = null;
      // follow the newest moving projectile, else the active worm
      const p = [...this.world.objs].reverse().find((o) => o instanceof Proj || o instanceof Sheep);
      if (p) { tx = p.x; ty = p.y; }
      else if (this.active && this.phase !== 'intro') { tx = this.active.x; ty = this.active.y - 60; }
    }
    this.camTarget.x += (tx - this.camTarget.x) * (1 - Math.exp(-dt * 5));
    this.camTarget.y += (ty - this.camTarget.y) * (1 - Math.exp(-dt * 5));
    cam.centerOn(this.camTarget.x, this.camTarget.y);
  }

  // aim crosshair, power gauge, rope, targeting cursor, bot "thinking" bubble
  drawAim() {
    const g = this.aimG; g.clear();
    const rg = this.ropeG; rg.clear();
    const w = this.active;
    const z = this.cameras.main.zoom;
    const ls = Math.min(1.8, 1 / z);
    this.crosshair.setVisible(false);
    this.thinkT.setVisible(false);
    for (const wm of this.world.worms) {
      if (wm.state === 'rope' && wm.rope) {
        rg.lineStyle(3, 0x5a3b1e, 1).lineBetween(wm.x, wm.y - 10, wm.rope.ax, wm.rope.ay);
        rg.fillStyle(0x9aa6ad).fillCircle(wm.rope.ax, wm.rope.ay, 4);
      }
    }
    this.cursorImg.setVisible(false);
    if (!w || !w.alive || (this.phase !== 'play' && this.phase !== 'retreat')) return;
    const def = WEAPON_BY_ID[this.weapon];
    // active marker: bouncing arrow over the worm before it moves
    if (this.phase === 'play' && !this.fired && this.turnLeft > (this.challenge?.turnTime ?? settings.turnTime) - 2.2) {
      const by = w.y - 132 * ls - Math.abs(Math.sin(this.time.now / 150)) * 12 * ls;
      const col = TEAM_INFO[w.team.id].color, k = ls;
      const pts = [
        { x: w.x - 7 * k, y: by }, { x: w.x + 7 * k, y: by }, { x: w.x + 7 * k, y: by + 16 * k },
        { x: w.x + 17 * k, y: by + 16 * k }, { x: w.x, y: by + 34 * k }, { x: w.x - 17 * k, y: by + 16 * k },
        { x: w.x - 7 * k, y: by + 16 * k },
      ];
      g.fillStyle(0x000000, 0.35).fillPoints(pts.map((p) => ({ x: p.x + 2 * k, y: p.y + 3 * k })), true);
      g.fillStyle(col, 1).fillPoints(pts, true);
      g.lineStyle(3 * k, 0xffffff, 1).strokePoints(pts, true);
    }
    if (this.fired && this.weapon !== 'rope') return;
    if (def.aim === 'target') {
      if (this.cursor.visible) {
        const s = (0.5 + Math.sin(this.time.now / 160) * 0.06) * ls;
        this.cursorImg.setVisible(true).setPosition(this.cursor.x, this.cursor.y).setScale(s).setRotation(this.time.now / 900);
      }
      return;
    }
    if (def.aim === 'none' || def.aim === 'drop' || w.state === 'rope') return;
    const a = w.aimVec();
    const cx = w.x + a.x * 72, cy = w.y - 8 + a.y * 72;
    this.crosshair.setVisible(true).setPosition(cx, cy).setScale(0.36 * Math.min(1.4, ls));
    // dotted guide
    for (let i = 1; i <= 3; i++) {
      const d = 26 + i * 12;
      g.fillStyle(0xffffff, 0.75 - i * 0.15).fillCircle(w.x + a.x * d, w.y - 8 + a.y * d, 2.6 * Math.min(1.4, ls));
    }
    if (this.charging) {
      // power gauge: curved meter next to the worm + bar under it
      const p = this.power;
      const n = 18;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        if (k > p) break;
        const col = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(0xffe24a), Phaser.Display.Color.ValueToColor(0xff2a14), n, i);
        const ang = Math.atan2(a.y, a.x);
        const d = 30 + k * 52;
        g.fillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b), 0.95).fillCircle(w.x + Math.cos(ang) * d, w.y - 8 + Math.sin(ang) * d, (3 + k * 7) * Math.min(1.3, ls));
      }
      const bw = 70 * ls, bh = 9 * ls, bx = w.x - bw / 2, byy = w.y + 22 * ls;
      g.fillStyle(0x0d2236, 0.85).fillRoundedRect(bx - 3, byy - 3, bw + 6, bh + 6, 5);
      g.fillStyle(0xffb020, 1).fillRoundedRect(bx, byy, Math.max(2, bw * p), bh, 3);
    }
  }
}

function imageData(scene: Phaser.Scene, key: string): ImageData {
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

export { isTouchDevice, W, H };
