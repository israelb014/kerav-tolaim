// Challenge list: 12 cards with stars; the focused card's goal is shown at the bottom.
import Phaser from 'phaser';
import { W, H, TEAM_IDS, TEAM_INFO, THEME_NAMES } from '../core/consts';
import { input } from '../core/input';
import { playMusic, sfx } from '../core/audio';
import { save } from '../core/save';
import { Button, FocusNav, panelTex, txt, fadeTo, fadeIn, canvasTex } from '../ui/kit';
import { CHALLENGES, type ChallengeDef } from '../game/challenges';
import type { MatchConfig } from '../game/match';

export function drawStar(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, fill: number, line = 0x7a4a00) {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
  }
  g.fillStyle(fill, 1).fillPoints(pts, true);
  g.lineStyle(Math.max(1.5, r / 7), line, 1).strokePoints(pts, true);
}

export function challengeConfig(c: ChallengeDef): MatchConfig {
  return {
    mode: 'challenge', challenge: c.id, theme: c.theme, seed: 12345,
    teams: c.teams.map((t, i) => ({
      id: TEAM_IDS[i], name: i === 0 ? TEAM_INFO.red.name : t.dummy ? 'מטרות' : TEAM_INFO[TEAM_IDS[i]].name,
      human: t.human, diff: t.diff ?? 1, worms: t.worms, health: t.health, dummy: t.dummy,
    })),
  };
}

export class ChallengesScene extends Phaser.Scene {
  nav = new FocusNav();
  goalT!: Phaser.GameObjects.Text;
  titleT!: Phaser.GameObjects.Text;
  constructor() { super('Challenges'); }
  create() {
    fadeIn(this);
    input.clearAll();
    playMusic('menu');
    const bg = this.add.image(W / 2, H / 2, 'bg_city');
    bg.setScale(Math.max(W / bg.width, H / bg.height)).setTint(0x9aa8b8);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0b1d30, 0.35);
    txt(this, W / 2, 56, 'אתגרים', 42, '#ffffff', { weight: '900', stroke: '#0a1a2b', sw: 7 });
    const total = CHALLENGES.reduce((a, c) => a + (save.stars[c.id] || 0), 0);
    const sg = this.add.graphics();
    drawStar(sg, 140, 56, 18, 0xffd23c);
    txt(this, 200, 56, `${total}/36`, 26, '#ffe08a', { weight: '900', stroke: '#0a1a2b', sw: 5 });
    this.nav = new FocusNav();
    this.nav.onBack = () => fadeTo(this, 'Menu');
    const back = new Button(this, W - 100, 56, 140, 54, 'חזרה ›', () => fadeTo(this, 'Menu'), { style: 'cream', size: 22, nav: this.nav });
    this.add.image(W / 2, H - 66, panelTex(this, 'navy', 900, 84, 20));
    this.titleT = txt(this, W / 2, H - 84, '', 22, '#ffe08a', { weight: '900' });
    this.goalT = txt(this, W / 2, H - 52, '', 20, '#ffffff', { weight: '700' });
    const cw = 270, ch = 130;
    CHALLENGES.forEach((c, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = W / 2 + (1.5 - col) * (cw + 16), y = 175 + row * (ch + 16);
      const cont = this.add.container(x, y);
      const stars = save.stars[c.id] || 0;
      const card = this.add.image(0, 0, canvasTex(this, `chcard_${stars > 0}`, cw + 10, ch + 12, (g) => {
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.roundRect(5, 9, cw, ch, 16); g.fill();
        g.fillStyle = stars > 0 ? '#c98f22' : '#0d2236'; g.beginPath(); g.roundRect(5, 3, cw, ch, 16); g.fill();
        const gr = g.createLinearGradient(0, 6, 0, ch); gr.addColorStop(0, '#2f6a96'); gr.addColorStop(1, '#163552');
        g.fillStyle = gr; g.beginPath(); g.roundRect(9, 7, cw - 8, ch - 8, 13); g.fill();
      }));
      const num = this.add.circle(cw / 2 - 26, -ch / 2 + 26, 18, 0xf2c14a).setStrokeStyle(3, 0x7a4a00);
      const numT = txt(this, cw / 2 - 26, -ch / 2 + 26, String(i + 1), 20, '#3a2410', { weight: '900' });
      const title = txt(this, -10, -ch / 2 + 28, c.title, 22, '#ffffff', { weight: '900' });
      const theme = txt(this, 0, 2, THEME_NAMES[c.theme], 15, '#a9d6f2', { weight: '700' });
      const g = this.add.graphics();
      for (let k = 0; k < 3; k++) drawStar(g, 40 - k * 40, ch / 2 - 30, 15, k < stars ? 0xffd23c : 0x3a5670, k < stars ? 0x7a4a00 : 0x1d3348);
      const ring = this.add.image(0, 0, canvasTex(this, 'chfocus', cw + 24, ch + 24, (q) => { q.shadowColor = '#ffd23c'; q.shadowBlur = 12; q.strokeStyle = '#ffd23c'; q.lineWidth = 5; q.beginPath(); q.roundRect(12, 12, cw, ch, 16); q.stroke(); })).setVisible(false);
      cont.add([ring, card, num, numT, title, theme, g]);
      cont.setSize(cw, ch).setInteractive({ useHandCursor: true });
      const f = {
        x, y, w: cw, h: ch,
        setFocus: (on: boolean) => { ring.setVisible(on); this.tweens.add({ targets: cont, scale: on ? 1.05 : 1, duration: 120 }); if (on) this.show(c); },
        activate: () => { sfx.select(); fadeTo(this, 'Game', challengeConfig(c)); },
      };
      cont.on('pointerover', () => this.nav.focusItem(f));
      cont.on('pointerdown', () => f.activate());
      this.nav.add(f);
      cont.setAlpha(0); cont.y += 20;
      this.tweens.add({ targets: cont, alpha: 1, y, duration: 300, delay: i * 30, ease: 'Back.Out' });
    });
    this.nav.add(back);
    const firstOpen = CHALLENGES.findIndex((c) => !(save.stars[c.id] >= 3));
    this.nav.focus(Math.max(0, firstOpen), false);
    this.show(CHALLENGES[Math.max(0, firstOpen)]);
  }
  show(c: ChallengeDef) { this.titleT.setText(c.title); this.goalT.setText(c.goal); }
  update() { this.nav.update(); }
}
