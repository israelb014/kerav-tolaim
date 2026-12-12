// In-battle HUD: turn panel with timer ring and wind, weapon card, team health, banners,
// weapon selection panel, pause menu and touch controls.
import Phaser from 'phaser';
import { W, H, TEAM_INFO, WEAPONS, WEAPON_BY_ID, FONT, type WeaponId } from '../core/consts';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { debug, isTouchDevice } from '../core/platform';
import { panelTex, txt, Button, FocusNav, canvasTex, type Focusable } from '../ui/kit';
import type { GameScene } from './Game';
import type { Team } from '../game/world';

export class HudScene extends Phaser.Scene {
  g!: GameScene;
  ring!: Phaser.GameObjects.Graphics;
  timeT!: Phaser.GameObjects.Text;
  teamT!: Phaser.GameObjects.Text;
  turnLbl!: Phaser.GameObjects.Text;
  windT!: Phaser.GameObjects.Text;
  windG!: Phaser.GameObjects.Graphics;
  sock!: Phaser.GameObjects.Image;
  card!: Phaser.GameObjects.Container;
  cardIcon!: Phaser.GameObjects.Image;
  cardName!: Phaser.GameObjects.Text;
  cardAmmo!: Phaser.GameObjects.Text;
  fuseBtn!: Phaser.GameObjects.Container;
  fuseT!: Phaser.GameObjects.Text;
  healthG!: Phaser.GameObjects.Graphics;
  healthTexts: Phaser.GameObjects.Text[] = [];
  healthPanel!: Phaser.GameObjects.Image;
  thinkT!: Phaser.GameObjects.Text;
  banner!: Phaser.GameObjects.Container;
  bannerT!: Phaser.GameObjects.Text;
  menu: Phaser.GameObjects.Container | null = null;
  menuNav = new FocusNav();
  menuCells: { id: WeaponId; c: Phaser.GameObjects.Container; f: Focusable }[] = [];
  descT!: Phaser.GameObjects.Text;
  descIcon!: Phaser.GameObjects.Image;
  pauseC: Phaser.GameObjects.Container | null = null;
  pauseNav = new FocusNav();
  touch = false;
  joy: { base: Phaser.GameObjects.Image; knob: Phaser.GameObjects.Image; id: number; cx: number; cy: number } | null = null;
  touchBtns: { c: Phaser.GameObjects.Container; act: 'fire' | 'jump' | 'backflip' | 'weapons'; id: number }[] = [];
  lastTeam: Team | null = null;
  teamsSorted: Team[] = [];

  constructor() { super('Hud'); }

  create(data: { game: GameScene }) {
    this.g = data.game;
    this.menu = null; this.pauseC = null; this.menuCells = []; this.healthTexts = []; this.touchBtns = []; this.joy = null;
    this.touch = isTouchDevice() || debug.touch;
    this.buildTopPanel();
    this.buildCard();
    this.buildHealth();
    this.buildBanner();
    this.buildButtons();
    if (this.touch) this.buildTouch();
    const ev = this.g.hudEvents;
    ev.on('banner', (t: string, color: string) => this.showBanner(t, color));
    ev.on('turn', (team: Team) => this.onTurn(team));
    ev.on('toggleMenu', () => (this.menu ? this.closeMenu() : this.openMenu()));
    ev.on('pause', () => (this.pauseC ? this.closePause() : this.openPause()));
    ev.on('weapon', () => this.refreshCard());
    ev.on('ammo', () => this.refreshCard());
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 5) this.setFuse(n);
    });
    this.scale.on('resize', () => {});
    if (this.g.cfg.mode === 'menu') this.cameras.main.setVisible(false);
  }

  // ---------- top: turn / timer / wind ----------
  buildTopPanel() {
    const cx = W / 2, cy = 62;
    this.add.image(cx, cy + 4, canvasTex(this, 'turnpanel', 560, 96, (c) => {
      const r = 38;
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.roundRect(14, 20, 532, 70, r); c.fill();
      c.fillStyle = '#0d2236'; c.beginPath(); c.roundRect(10, 12, 540, 70, r); c.fill();
      const g = c.createLinearGradient(0, 12, 0, 82); g.addColorStop(0, '#2e5f88'); g.addColorStop(1, '#173652');
      c.fillStyle = g; c.beginPath(); c.roundRect(14, 16, 532, 62, r - 4); c.fill();
      c.strokeStyle = '#6fd0f5'; c.lineWidth = 2; c.beginPath(); c.roundRect(16, 18, 528, 58, r - 6); c.stroke();
    }));
    this.ring = this.add.graphics();
    this.timeT = this.add.text(cx, cy, '0:45', { fontFamily: FONT, fontSize: '28px', fontStyle: '900', color: '#ffffff' }).setOrigin(0.5);
    // team (right side, RTL)
    this.turnLbl = txt(this, cx + 170, cy - 15, 'תור:', 18, '#cfe9ff', { weight: '700' });
    this.teamT = txt(this, cx + 170, cy + 12, '', 28, '#ff5a4a', { weight: '900', stroke: '#0a1a2b', sw: 5 });
    // wind (left side)
    this.sock = this.add.image(cx - 225, cy, 'fx', 'windsock').setScale(0.42);
    this.windG = this.add.graphics();
    this.windT = this.add.text(cx - 140, cy - 12, '', { fontFamily: FONT, fontSize: '24px', fontStyle: '900', color: '#ffffff' }).setOrigin(0.5);
    txt(this, cx - 140, cy + 20, 'רוח', 15, '#a9d6f2', { weight: '700' });
    this.thinkT = txt(this, cx, cy + 66, '', 18, '#ffffff', { weight: '800', stroke: '#0a1a2b', sw: 5 });
  }

  buildButtons() {
    const mk = (x: number, y: number, icon: 'pause' | 'cam', cb: () => void) => {
      const c = this.add.container(x, y);
      const bg = this.add.image(0, 0, panelTex(this, 'navy', 56, 56, 14)).setScale(1);
      const g = this.add.graphics();
      g.fillStyle(0xffffff);
      if (icon === 'pause') { g.fillRoundedRect(-11, -14, 8, 28, 2); g.fillRoundedRect(3, -14, 8, 28, 2); }
      else { g.fillRoundedRect(-15, -9, 22, 19, 4); g.fillTriangle(7, 0, 16, -8, 16, 8); g.fillStyle(0x24557d).fillCircle(-4, 0, 5); }
      c.add([bg, g]);
      c.setSize(60, 60).setInteractive({ useHandCursor: true });
      c.on('pointerdown', () => { this.tweens.add({ targets: c, scale: 0.9, duration: 60, yoyo: true }); sfx.click(); cb(); });
      return c;
    };
    mk(48, 46, 'pause', () => this.openPause());
    mk(118, 46, 'cam', () => { this.g.manualCamT = 0; this.g.focusObj = null; this.g.zoomTarget = 1; });
  }

  // ---------- weapon card ----------
  buildCard() {
    const x = this.touch ? 205 : 90, y = this.touch ? 150 : H - 92;
    this.card = this.add.container(x, y);
    const bg = this.add.image(0, 0, canvasTex(this, 'wcard', 150, 168, (c) => {
      c.fillStyle = '#e5a933'; c.beginPath(); c.roundRect(4, 4, 142, 160, 16); c.fill();
      const g = c.createLinearGradient(0, 8, 0, 160); g.addColorStop(0, '#2f6a96'); g.addColorStop(1, '#163552');
      c.fillStyle = g; c.beginPath(); c.roundRect(9, 9, 132, 150, 12); c.fill();
      c.fillStyle = '#0d2236'; c.beginPath(); c.roundRect(9, 9, 132, 32, [12, 12, 0, 0]); c.fill();
      c.strokeStyle = '#6fd0f5'; c.lineWidth = 2; c.beginPath(); c.roundRect(11, 11, 128, 146, 10); c.stroke();
    }));
    this.cardName = txt(this, 0, -60, '', 18, '#ffffff', { weight: '800' });
    this.cardIcon = this.add.image(0, 8, 'fx', 'icon_bazooka').setScale(0.82);
    this.cardAmmo = this.add.text(48, 56, '∞', { fontFamily: FONT, fontSize: '24px', fontStyle: '900', color: '#ffffff', stroke: '#0a1a2b', strokeThickness: 4 }).setOrigin(0.5);
    this.card.add([bg, this.cardName, this.cardIcon, this.cardAmmo]);
    this.card.setScale(this.touch ? 0.62 : 0.84);
    this.card.setSize(150, 168).setInteractive({ useHandCursor: true });
    this.card.on('pointerdown', () => { if (this.g.isHumanTurn() && this.g.phase === 'play') this.openMenu(); });
    // fuse
    this.fuseBtn = this.add.container(x + (this.touch ? 70 : 92), y + (this.touch ? 30 : 40));
    const fb = this.add.image(0, 0, panelTex(this, 'navy', 70, 40, 12));
    this.fuseT = txt(this, 0, 0, '', 17, '#ffe08a', { weight: '800' });
    this.fuseBtn.add([fb, this.fuseT]).setSize(74, 44).setInteractive({ useHandCursor: true });
    this.fuseBtn.on('pointerdown', () => { this.setFuse((this.g.fuse % 5) + 1); });
    this.refreshCard();
  }

  setFuse(n: number) {
    const def = WEAPON_BY_ID[this.g.weapon];
    if (!['grenade', 'cluster', 'banana'].includes(def.id) || !this.g.isHumanTurn()) return;
    this.g.fuse = n;
    sfx.tick();
    this.refreshCard();
    this.tweens.add({ targets: this.fuseBtn, scale: { from: 1.2, to: 1 }, duration: 200 });
  }

  refreshCard() {
    const id = this.g.weapon;
    const def = WEAPON_BY_ID[id];
    this.cardName.setText(def.name);
    this.cardIcon.setFrame(def.icon);
    const a = this.g.activeTeam?.ammo[id] ?? def.ammo;
    this.cardAmmo.setText(a < 0 ? '∞' : String(a));
    const fuseW = ['grenade', 'cluster', 'banana'].includes(id);
    this.fuseBtn.setVisible(fuseW);
    this.fuseT.setText(`שעון ${this.g.fuse}`);
  }

  // ---------- team health ----------
  buildHealth() {
    const teams = this.g.world.teams.filter((t) => !t.dummy);
    const n = teams.length;
    const h = 22 + n * 46;
    const x = W - 140, y = this.touch ? 140 + h / 2 - 40 : H - 18 - h / 2;
    this.healthPanel = this.add.image(x, y, panelTex(this, 'navy', 250, h, 16));
    this.healthG = this.add.graphics();
    this.healthTexts = teams.map(() => txt(this, x, 0, '', 16, '#ffffff', { weight: '800' }));
    (this.healthPanel as any).meta = { x, top: y - h / 2 };
  }

  updateHealth() {
    const teams = this.g.world.teams.filter((t) => !t.dummy);
    const { x, top } = (this.healthPanel as any).meta;
    const g = this.healthG; g.clear();
    const maxTotal = Math.max(1, ...teams.map((t) => t.worms.reduce((a, w) => a + w.maxHealth, 0)));
    teams.forEach((t, i) => {
      const alive = t.worms.filter((w) => w.inPlay && w.shown > 0);
      const hp = Math.max(0, Math.round(alive.reduce((a, w) => a + Math.max(0, w.shown), 0)));
      const y = top + 26 + i * 46;
      const info = TEAM_INFO[t.id];
      const label = `${t.name} (${alive.length}): ${hp}`;
      const tt = this.healthTexts[i];
      if (tt.text !== label) tt.setText(label);
      tt.setPosition(x, y).setColor(t === this.g.activeTeam ? '#ffe9a0' : '#ffffff');
      g.fillStyle(0x07121d, 1).fillRoundedRect(x - 105, y + 12, 210, 12, 6);
      g.fillStyle(info.color, 1).fillRoundedRect(x - 105, y + 12, Math.max(4, 210 * (hp / maxTotal)), 12, 6);
      g.fillStyle(0xffffff, 0.25).fillRoundedRect(x - 103, y + 13, Math.max(2, 206 * (hp / maxTotal)), 4, 2);
    });
  }

  // ---------- banner ----------
  buildBanner() {
    this.banner = this.add.container(W / 2, 200).setVisible(false).setDepth(50);
    const bg = this.add.image(0, 0, canvasTex(this, 'bannerbg', 620, 90, (c) => {
      const g = c.createLinearGradient(0, 0, 620, 0);
      g.addColorStop(0, 'rgba(13,34,54,0)'); g.addColorStop(0.18, 'rgba(13,34,54,0.82)'); g.addColorStop(0.82, 'rgba(13,34,54,0.82)'); g.addColorStop(1, 'rgba(13,34,54,0)');
      c.fillStyle = g; c.fillRect(0, 10, 620, 70);
      c.fillStyle = 'rgba(255,210,60,0.8)'; c.fillRect(110, 10, 400, 2); c.fillRect(110, 78, 400, 2);
    }));
    this.bannerT = txt(this, 0, 0, '', 40, '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 7 });
    this.banner.add([bg, this.bannerT]);
  }

  showBanner(text: string, color = '#ffffff') {
    if (this.g.cfg.mode === 'menu') return;
    this.bannerT.setText(text).setColor(color);
    this.tweens.killTweensOf(this.banner);
    this.banner.setVisible(true).setAlpha(0).setScale(0.6);
    this.tweens.add({ targets: this.banner, alpha: 1, scale: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: this.banner, alpha: 0, delay: 1300, duration: 350, onComplete: () => this.banner.setVisible(false) });
  }

  onTurn(team: Team) {
    this.closeMenu();
    const info = TEAM_INFO[team.id];
    this.teamT.setText(team.name).setColor(info.css);
    this.tweens.add({ targets: this.teamT, scale: { from: 1.4, to: 1 }, duration: 300, ease: 'Back.Out' });
    const humans = this.g.world.teams.filter((t) => t.human && !t.dummy).length;
    if (team.human && humans > 1) this.showBanner(`התור של ${team.name}`, info.css);
    else if (!team.human) this.showBanner(`התור של ${team.name}`, info.css);
    else this.showBanner(`התור שלך — ${this.g.active?.name ?? ''}`, info.css);
    this.refreshCard();
  }

  // ---------- weapon menu ----------
  openMenu() {
    if (this.menu || this.pauseC || !this.g.isHumanTurn() || this.g.phase !== 'play' || this.g.fired || this.g.usedShot) return;
    sfx.click();
    this.g.menuOpen = true;
    input.clearAll();
    const c = this.add.container(W / 2, H / 2 + 10).setDepth(100);
    this.menu = c;
    const shade = this.add.rectangle(0, -10, W, H, 0x06101a, 0.55).setInteractive();
    shade.on('pointerdown', () => this.closeMenu());
    const pw = 720, ph = 470;
    const panel = this.add.image(0, 0, panelTex(this, 'navy', pw, ph, 26)).setInteractive();
    // title ribbon
    const rib = this.add.image(0, -ph / 2 + 2, canvasTex(this, 'ribbon', 340, 70, (g) => {
      g.fillStyle = '#c98f22'; g.beginPath(); g.roundRect(4, 6, 332, 58, 14); g.fill();
      const gr = g.createLinearGradient(0, 10, 0, 60); gr.addColorStop(0, '#2f78a8'); gr.addColorStop(1, '#174a72');
      g.fillStyle = gr; g.beginPath(); g.roundRect(10, 11, 320, 48, 10); g.fill();
      g.strokeStyle = '#ffe08a'; g.lineWidth = 2; g.beginPath(); g.roundRect(13, 14, 314, 42, 8); g.stroke();
    }));
    const title = txt(this, 0, -ph / 2 + 2, 'בחירת נשק', 30, '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 5 });
    const close = txt(this, -pw / 2 + 70, -ph / 2 + 44, 'סגור ⓧ', 18, '#cfe9ff', { weight: '700' }).setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => this.closeMenu());
    c.add([shade, panel, rib, title, close]);
    this.menuNav = new FocusNav();
    this.menuNav.onBack = () => this.closeMenu();
    this.menuCells = [];
    const cw = 150, ch = 112, gap = 14;
    WEAPONS.forEach((def, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = (1.5 - col) * (cw + gap); // RTL: first column on the right
      const y = -ph / 2 + 112 + row * (ch + gap);
      const cell = this.add.container(x, y);
      const ammo = this.g.activeTeam!.ammo[def.id];
      const usable = this.g.canUse(def.id);
      const bg = this.add.image(0, 0, canvasTex(this, 'wcell', cw + 8, ch + 8, (g) => {
        g.fillStyle = '#0d2236'; g.beginPath(); g.roundRect(4, 4, cw, ch, 12); g.fill();
        const gr = g.createLinearGradient(0, 4, 0, ch); gr.addColorStop(0, '#3a86b8'); gr.addColorStop(1, '#1f5480');
        g.fillStyle = gr; g.beginPath(); g.roundRect(6, 6, cw - 4, ch - 4, 10); g.fill();
        g.fillStyle = 'rgba(8,24,40,0.55)'; g.beginPath(); g.roundRect(6, ch - 26, cw - 4, 24, [0, 0, 10, 10]); g.fill();
      }));
      const glow = this.add.image(0, 0, canvasTex(this, 'wcellsel', cw + 30, ch + 30, (g) => {
        g.shadowColor = '#ffd23c'; g.shadowBlur = 14; g.strokeStyle = '#ffd23c'; g.lineWidth = 5;
        g.beginPath(); g.roundRect(15, 15, cw, ch, 12); g.stroke();
      })).setVisible(false);
      const icon = this.add.image(0, -12, 'fx', def.icon).setScale(0.62);
      const name = txt(this, 0, ch / 2 - 16, def.name, 17, '#ffffff', { weight: '800' });
      const am = this.add.text(-cw / 2 + 26, -ch / 2 + 20, ammo < 0 ? '∞' : String(ammo), { fontFamily: FONT, fontSize: '20px', fontStyle: '900', color: '#ffffff', stroke: '#0a1a2b', strokeThickness: 4 }).setOrigin(0.5);
      const bul = this.add.image(-cw / 2 + 44, -ch / 2 + 20, 'bullet').setScale(0.75).setVisible(ammo >= 0);
      const tag = this.add.container(cw / 2 - 30, -ch / 2 + 6).setVisible(false);
      tag.add([this.add.rectangle(0, 0, 56, 22, 0xe5a933).setStrokeStyle(2, 0xfff0b0), txt(this, 0, 0, 'נבחר', 14, '#3a2410', { weight: '800' })]);
      cell.add([glow, bg, icon, name, am, bul, tag]);
      if (!usable) { icon.setTint(0x6a7a88); name.setColor('#8fa3b4'); cell.setAlpha(0.6); }
      if (def.id === this.g.weapon) { tag.setVisible(true); glow.setVisible(true); }
      cell.setSize(cw, ch).setInteractive({ useHandCursor: usable });
      const f: Focusable = {
        x: W / 2 + x, y: H / 2 + 10 + y, w: cw, h: ch,
        setFocus: (on) => {
          glow.setVisible(on || def.id === this.g.weapon);
          this.tweens.add({ targets: cell, scale: on ? 1.06 : 1, duration: 120 });
          if (on) this.describe(def.id);
        },
        activate: () => { if (usable) { this.g.selectWeapon(def.id); this.closeMenu(); } else sfx.back(); },
      };
      cell.on('pointerover', () => this.menuNav.focusItem(f));
      cell.on('pointerdown', () => f.activate());
      this.menuNav.add(f);
      this.menuCells.push({ id: def.id, c: cell, f });
      c.add(cell);
    });
    // description strip
    const desc = this.add.image(0, ph / 2 + 30, panelTex(this, 'navy', 520, 62, 16));
    this.descIcon = this.add.image(220, ph / 2 + 30, 'fx', 'icon_bazooka').setScale(0.42);
    this.descT = txt(this, -20, ph / 2 + 30, '', 18, '#ffffff', { weight: '700', wordWrap: { width: 400 }, align: 'center' });
    c.add([desc, this.descIcon, this.descT]);
    const cur = this.menuCells.findIndex((m) => m.id === this.g.weapon);
    this.menuNav.focus(Math.max(0, cur), false);
    this.describe(this.g.weapon);
    c.setAlpha(0).setScale(0.92);
    this.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 180, ease: 'Back.Out' });
  }

  describe(id: WeaponId) {
    const def = WEAPON_BY_ID[id];
    this.descT?.setText(`${def.name} — ${def.desc}`);
    this.descIcon?.setFrame(def.icon);
  }

  closeMenu() {
    if (!this.menu) return;
    const m = this.menu; this.menu = null;
    this.g.menuOpen = false;
    input.clearAll();
    this.tweens.add({ targets: m, alpha: 0, scale: 0.94, duration: 120, onComplete: () => m.destroy() });
  }

  // ---------- pause ----------
  openPause() {
    if (this.pauseC || this.g.phase === 'over') return;
    this.closeMenu();
    this.g.paused = true;
    this.g.time.paused = true; this.g.tweens.pauseAll();
    input.clearAll();
    const c = this.add.container(W / 2, H / 2).setDepth(120);
    this.pauseC = c;
    const shade = this.add.rectangle(0, 0, W, H, 0x06101a, 0.62).setInteractive();
    const panel = this.add.image(0, 0, panelTex(this, 'navy', 440, 420, 26));
    const title = txt(this, 0, -160, 'הפסקה', 36, '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 6 });
    c.add([shade, panel, title]);
    this.pauseNav = new FocusNav();
    this.pauseNav.onBack = () => this.closePause();
    const items: [string, () => void, boolean][] = [
      ['המשך', () => this.closePause(), true],
      ['בחירת נשק', () => { this.closePause(); this.openMenu(); }, this.g.isHumanTurn() && this.g.phase === 'play' && !this.g.fired],
      ['הגדרות', () => { this.scene.launch('Settings', { overlay: true }); this.scene.bringToTop('Settings'); this.pauseNav.active = false; this.events.once('resume-pause', () => { this.pauseNav.active = true; }); }, true],
      ['יציאה לתפריט', () => this.quit(), true],
    ];
    let y = -85;
    for (const [label, cb, ok] of items) {
      if (!ok) continue;
      const b = new Button(this, 0, y, 320, 62, label, cb, { style: label === 'יציאה לתפריט' ? 'red' : label === 'המשך' ? 'orange' : 'blue', nav: this.pauseNav, size: 26 });
      this.pauseNav.add(b);
      c.add(b);
      y += 78;
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 150 });
  }

  closePause() {
    if (!this.pauseC) return;
    this.pauseC.destroy(); this.pauseC = null;
    this.g.paused = false;
    this.g.time.paused = false; this.g.tweens.resumeAll();
    input.clearAll();
  }

  quit() {
    this.g.time.paused = false; this.g.tweens.resumeAll();
    this.g.paused = false;
    this.cameras.main.fadeOut(220, 6, 16, 28);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.stop('Backdrop');
      this.scene.stop('Game');
      this.scene.start('Menu');
    });
  }

  // ---------- touch controls ----------
  buildTouch() {
    this.input.addPointer(3);
    const jb = this.add.image(150, H - 140, canvasTex(this, 'joybase', 200, 200, (c) => {
      c.fillStyle = 'rgba(10,30,50,0.45)'; c.beginPath(); c.arc(100, 100, 92, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(160,220,255,0.7)'; c.lineWidth = 4; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.7)';
      for (const [x, y, r] of [[100, 24, 0], [176, 100, 1], [100, 176, 2], [24, 100, 3]] as const) {
        c.save(); c.translate(x, y); c.rotate((r * Math.PI) / 2); c.beginPath(); c.moveTo(0, -8); c.lineTo(9, 6); c.lineTo(-9, 6); c.closePath(); c.fill(); c.restore();
      }
    })).setAlpha(0.9);
    const knob = this.add.image(150, H - 140, canvasTex(this, 'joyknob', 90, 90, (c) => {
      const g = c.createRadialGradient(38, 34, 6, 45, 45, 42); g.addColorStop(0, '#9fe0ff'); g.addColorStop(1, '#1f6fae');
      c.fillStyle = g; c.beginPath(); c.arc(45, 45, 40, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.stroke();
    }));
    this.joy = { base: jb, knob, id: -1, cx: 150, cy: H - 140 };
    const round = (x: number, y: number, r: number, color: string, label: string, act: 'fire' | 'jump' | 'backflip' | 'weapons', iconFrame?: string) => {
      const c = this.add.container(x, y);
      const key = canvasTex(this, `tbtn_${act}`, r * 2 + 12, r * 2 + 12, (g) => {
        const gr = g.createRadialGradient(r * 0.8, r * 0.7, 4, r + 6, r + 6, r);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, color); gr.addColorStop(1, color);
        g.globalAlpha = 0.88; g.fillStyle = gr; g.beginPath(); g.arc(r + 6, r + 6, r, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1; g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke();
      });
      c.add(this.add.image(0, 0, key));
      if (iconFrame) c.add(this.add.image(0, -6, 'fx', iconFrame).setScale(r / 90));
      c.add(txt(this, 0, iconFrame ? r * 0.55 : 0, label, Math.round(r * 0.36), '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 4 }));
      this.touchBtns.push({ c, act, id: -1 });
      return c;
    };
    round(W - 120, H - 130, 78, '#f07a16', 'אש', 'fire');
    round(W - 265, H - 70, 46, '#2f9a3a', 'קפיצה', 'jump');
    round(W - 245, H - 190, 38, '#1c6aab', 'סלטה', 'backflip');
    round(W - 70, H - 285, 40, '#5a3fa0', 'נשק', 'weapons');
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.touchDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.touchMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.touchUp(p));
  }

  touchDown(p: Phaser.Input.Pointer) {
    if (this.menu || this.pauseC || !this.joy) return;
    if (Math.hypot(p.x - this.joy.cx, p.y - this.joy.cy) < 120 && this.joy.id < 0) { this.joy.id = p.id; this.touchMove(p); return; }
    for (const b of this.touchBtns) {
      const r = (b.c.list[0] as Phaser.GameObjects.Image).width / 2;
      if (Math.hypot(p.x - b.c.x, p.y - b.c.y) < r + 8) {
        b.id = p.id;
        this.tweens.add({ targets: b.c, scale: 0.88, duration: 60 });
        if (b.act === 'weapons') this.openMenu();
        else input.setTouch(b.act, true);
        return;
      }
    }
  }
  touchMove(p: Phaser.Input.Pointer) {
    const j = this.joy;
    if (!j || p.id !== j.id) return;
    let dx = p.x - j.cx, dy = p.y - j.cy;
    const d = Math.hypot(dx, dy);
    if (d > 70) { dx *= 70 / d; dy *= 70 / d; }
    j.knob.setPosition(j.cx + dx, j.cy + dy);
    input.setTouch('left', dx < -22); input.setTouch('right', dx > 22);
    input.setTouch('up', dy < -26); input.setTouch('down', dy > 26);
  }
  touchUp(p: Phaser.Input.Pointer) {
    const j = this.joy;
    if (j && p.id === j.id) {
      j.id = -1; j.knob.setPosition(j.cx, j.cy);
      for (const a of ['left', 'right', 'up', 'down'] as const) input.setTouch(a, false);
    }
    for (const b of this.touchBtns) if (b.id === p.id) {
      b.id = -1;
      this.tweens.add({ targets: b.c, scale: 1, duration: 90 });
      if (b.act !== 'weapons') input.setTouch(b.act, false);
    }
  }

  // ---------- per frame ----------
  update() {
    const g = this.g;
    if (this.menu) {
      this.menuNav.update();
      if (input.justDown('weapons') || input.justDown('pause')) this.closeMenu();
    } else if (this.pauseC && this.pauseNav.active) {
      this.pauseNav.update();
      if (input.justDown('pause')) { input.consume('pause'); this.closePause(); }
    }
    // timer ring
    const cx = W / 2, cy = 62;
    const r = this.ring; r.clear();
    const total = g.turnTotal;
    const left = g.phase === 'retreat' ? g.retreatLeft : g.turnLeft;
    const frac = g.phase === 'retreat' ? g.retreatLeft / 5 : Math.max(0, Math.min(1, g.turnLeft / Math.max(1, total)));
    r.fillStyle(0x0b1d30, 1).fillCircle(cx, cy, 50);
    r.lineStyle(9, 0x24435f, 1).strokeCircle(cx, cy, 40);
    const col = g.phase === 'retreat' ? 0xff6a4a : frac > 0.5 ? 0x46d66a : frac > 0.22 ? 0xf2c230 : 0xff4a3a;
    r.lineStyle(9, col, 1).beginPath().arc(cx, cy, 40, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false).strokePath();
    r.lineStyle(3, 0x6fd0f5, 1).strokeCircle(cx, cy, 50);
    const s = Math.max(0, Math.ceil(left));
    const tt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (this.timeT.text !== tt) this.timeT.setText(tt);
    this.timeT.setColor(g.phase === 'retreat' ? '#ffb4a0' : s <= 5 && g.phase === 'play' ? '#ff6a5a' : '#ffffff');
    // wind
    const wv = g.world.wind;
    const wn = Math.round(Math.abs(wv) * 100);
    if (this.windT.text !== String(wn)) this.windT.setText(String(wn));
    this.sock.setScale(0.42 * (wv < 0 ? -1 : 1), 0.42).setRotation(Math.sin(this.time.now / 300) * 0.05 * (1 + Math.abs(wv)));
    const wg = this.windG; wg.clear();
    const ax = cx - 140, ay = cy - 12;
    if (wn > 0) {
      const dir = wv > 0 ? 1 : -1;
      const len = 14 + Math.abs(wv) * 30;
      const bx = ax - dir * (26 + len / 2);
      wg.fillStyle(0xffd23c, 1);
      wg.fillRect(Math.min(bx - (len / 2) * dir, bx + (len / 2) * dir), ay - 2.5, len, 5);
      const tip = bx + dir * (len / 2 + 8);
      wg.fillTriangle(tip, ay, tip - dir * 11, ay - 8, tip - dir * 11, ay + 8);
    }
    // thinking label
    const think = g.active?.thinking ? 'המחשב חושב...' : '';
    if (this.thinkT.text !== think) this.thinkT.setText(think);
    this.updateHealth();
    if (g.activeTeam && g.activeTeam !== this.lastTeam) { this.lastTeam = g.activeTeam; this.refreshCard(); }
    // card ammo stays fresh
    const a = g.activeTeam?.ammo[g.weapon];
    const at = a === undefined ? '' : a < 0 ? '∞' : String(a);
    if (this.cardAmmo.text !== at) this.cardAmmo.setText(at);
    if (WEAPON_BY_ID[g.weapon].name !== this.cardName.text) this.refreshCard();
    const show = g.cfg.mode !== 'menu';
    this.card.setAlpha(g.isHumanTurn() ? 1 : 0.7).setVisible(show);
    if (this.touch) {
      const humanTurn = g.isHumanTurn() && (g.phase === 'play' || g.phase === 'retreat');
      for (const b of this.touchBtns) b.c.setAlpha(humanTurn ? 1 : 0.35);
      this.joy?.base.setAlpha(humanTurn ? 0.9 : 0.35); this.joy?.knob.setAlpha(humanTurn ? 1 : 0.35);
    }
  }
}
