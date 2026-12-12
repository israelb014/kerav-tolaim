// 12 handcrafted challenges. Each builds its own terrain from shapes, places worms/targets,
// limits ammo, and decides when it is over and how many stars it earned (1–3).
import type { Rng } from '../core/rng';
import type { MapTheme, WeaponId } from '../core/consts';
import type { Terrain } from './terrain';
import type { GameScene } from '../scenes/Game';
import type { PropSpot } from './mapgen';
import { removeCrumbs } from './mapgen';

export interface ChallengeDef {
  id: string;
  title: string;
  goal: string;
  theme: MapTheme;
  waterY?: number;
  wind?: number;
  turnTime?: number;
  ammo?: Partial<Record<WeaponId, number>>;
  lockWeapons?: boolean;
  teleportKeepsTurn?: boolean;
  spawns: { x: number; y: number; face?: 1 | -1 }[]; // first team (player) worms first, then the rest in team order
  names?: string[];
  props?: PropSpot[];
  teams: { human: boolean; worms: number; health?: number; dummy?: boolean; diff?: 0 | 1 | 2 }[];
  build(t: Terrain, rng: Rng): void;
  setup?(g: GameScene): void;
  tick?(g: GameScene, dt: number): void;
  onTurnStart?(g: GameScene): void;
  onTurnEnd?(g: GameScene): void;
  check(g: GameScene): { won: boolean; stars: number; text: string } | null;
}

// ---- shape helpers ----
function hill(t: Terrain, x0: number, x1: number, top: number, bumpy = 18, seed = 1) {
  for (let x = Math.max(0, x0); x < Math.min(t.w, x1); x++) {
    const u = (x - x0) / (x1 - x0);
    const edge = Math.min(1, Math.min(u, 1 - u) * 8);
    const h = top + Math.sin(x * 0.013 + seed) * bumpy + Math.sin(x * 0.041 + seed * 2) * bumpy * 0.35 + (1 - edge) * 160;
    for (let y = Math.max(0, Math.floor(h)); y < t.h; y++) t.mask[y * t.w + x] = 1;
  }
}
function block(t: Terrain, x0: number, y0: number, x1: number, y1: number) { t.fillRect(x0, y0, x1, y1, 1); }
function hole(t: Terrain, x: number, y: number, r: number) { t.fillCircle(x, y, r, 0); }
function blob(t: Terrain, x: number, y: number, rx: number, ry: number) {
  for (let yy = Math.floor(y - ry); yy <= y + ry; yy++) for (let xx = Math.floor(x - rx); xx <= x + rx; xx++) {
    const u = (xx - x) / rx, v = (yy - y) / ry;
    if (u * u + v * v <= 1 && xx >= 0 && xx < t.w && yy >= 0 && yy < t.h) t.mask[yy * t.w + xx] = 1;
  }
}
function finish(t: Terrain) { removeCrumbs(t, 300); t.markDirty(0, 0, t.w - 1, t.h - 1); }

// surface y under x (for placing targets); searches from y0 down
function surf(t: Terrain, x: number, y0 = 0) { const s = t.groundBelow(x, y0, 1500); return s < 0 ? 1200 : s; }

const enemiesLeft = (g: GameScene) => g.world.worms.filter((w) => w.alive && w.team !== g.world.teams[0]);
const playerAlive = (g: GameScene) => g.world.teams[0].worms.some((w) => w.alive);
const shotsUsed = (g: GameScene) => g.world.teams[0].stats.shots;

// generic "kill all targets with limited ammo" check; stars by shots used
function targetCheck(maxShots: number, three: number, two: number) {
  return (g: GameScene) => {
    const left = enemiesLeft(g).length;
    const used = shotsUsed(g);
    if (!playerAlive(g)) return { won: false, stars: 0, text: 'התולעת שלכם נפלה' };
    if (left === 0) {
      const stars = used <= three ? 3 : used <= two ? 2 : 1;
      return { won: true, stars, text: `כל המטרות הושמדו ב־${used} יריות` };
    }
    if (used >= maxShots && !g.world.busy()) return { won: false, stars: 0, text: `נגמרה התחמושת — נשארו ${left} מטרות` };
    return null;
  };
}

// place targets on the surface at given x positions (y found at setup)
function spawnsOn(t: Terrain, xs: number[], y0 = 0) { return xs.map((x) => ({ x, y: surf(t, x, y0) })); }

const dummy = (n: number) => ({ human: false, worms: n, dummy: true, health: 50 });

function make(def: Omit<ChallengeDef, 'spawns'> & { spawnXs: number[]; spawnY0?: number[] }): ChallengeDef {
  const d = def as ChallengeDef & { spawnXs: number[]; spawnY0?: number[] };
  const build = def.build;
  d.spawns = [];
  d.build = (t, rng) => {
    build(t, rng);
    finish(t);
    d.spawns = d.spawnXs.map((x, i) => ({ x, y: surf(t, x, d.spawnY0?.[i] ?? 0), face: (i === 0 ? 1 : -1) as 1 | -1 }));
  };
  return d;
}

export const CHALLENGES: ChallengeDef[] = [
  make({
    id: 'c1', title: 'מטווח בזוקה', goal: 'השמידו 3 מטרות עם 5 רקטות. בלי רוח.', theme: 'tropical', wind: 0,
    ammo: { bazooka: 5 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, dummy(3)],
    spawnXs: [700, 1150, 1500, 1900],
    build(t) { hill(t, 450, 2200, 980, 30, 2); },
    check: targetCheck(5, 3, 4),
  }),
  make({
    id: 'c2', title: 'רימון מעבר לחומה', goal: 'הקפיצו רימונים מעל החומה ופגעו ב־2 מטרות. יש לכם 4.', theme: 'city', wind: 0.2,
    ammo: { grenade: 4 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, dummy(2)],
    spawnXs: [800, 1350, 1480],
    build(t) { hill(t, 500, 1900, 1000, 6, 1); block(t, 1100, 760, 1170, 1000); },
    check: targetCheck(4, 2, 3),
  }),
  make({
    id: 'c3', title: 'מטר מצרר', goal: 'קבוצת מטרות צפופה בעמק. 2 רימוני מצרר.', theme: 'ice', wind: -0.15,
    ammo: { cluster: 2 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, dummy(4)],
    spawnXs: [650, 1380, 1440, 1500, 1560],
    build(t) {
      hill(t, 400, 2000, 900, 10, 3);
      for (let x = 1200; x < 1750; x++) { const d = Math.sin(((x - 1200) / 550) * Math.PI) * 170; for (let y = 880; y < 900 + d; y++) t.mask[y * t.w + x] = 0; }
    },
    check: targetCheck(2, 1, 2),
  }),
  make({
    id: 'c4', title: 'צלף רובה ציד', goal: '4 מטרות במרחקים שונים. 2 רובי ציד = 4 יריות.', theme: 'tropical', wind: 0,
    ammo: { shotgun: 2 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(4), health: 25 }],
    spawnXs: [600, 900, 1100, 1300, 1600],
    build(t) { hill(t, 400, 1900, 1000, 4, 4); block(t, 1050, 940, 1150, 1000); block(t, 1250, 900, 1350, 1000); },
    check: (g) => {
      const left = enemiesLeft(g).length;
      const used = g.world.teams[0].stats.shots * 2 - (g.shotsLeft > 0 ? g.shotsLeft : 0);
      if (left === 0) return { won: true, stars: used <= 4 ? 3 : 2, text: 'צלף אמיתי!' };
      if (g.world.teams[0].ammo.shotgun === 0 && g.shotsLeft <= 0 && !g.world.busy() && g.phase !== 'play') return { won: left <= 1, stars: left <= 1 ? 1 : 0, text: `נשארו ${left} מטרות` };
      return null;
    },
  }),
  make({
    id: 'c5', title: 'מכת אוויר', goal: '5 מטרות מסתתרות בתעלה. מכת אוויר אחת.', theme: 'city', wind: 0.3,
    ammo: { airstrike: 1 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(5), health: 40 }],
    spawnXs: [500, 1500, 1545, 1590, 1635, 1680],
    build(t) { hill(t, 300, 2100, 980, 8, 5); block(t, 1400, 930, 1460, 1000); block(t, 1720, 930, 1780, 1000); },
    check: (g) => {
      const killed = 5 - enemiesLeft(g).length;
      if (g.world.teams[0].stats.shots >= 1 && !g.world.busy() && g.phase !== 'play') {
        if (killed === 0) return { won: false, stars: 0, text: 'אף מטרה לא נפגעה' };
        return { won: true, stars: killed >= 5 ? 3 : killed >= 3 ? 2 : 1, text: `${killed} מתוך 5 מטרות` };
      }
      return null;
    },
  }),
  make({
    id: 'c6', title: 'משלוח כבשה', goal: 'שלחו כבשה דרך המנהרה אל המטרה הגדולה.', theme: 'tropical', wind: 0,
    ammo: { sheep: 2 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(1), health: 70 }],
    spawnXs: [620, 1720], spawnY0: [0, 900],
    build(t) {
      hill(t, 400, 2000, 800, 4, 6);
      // tunnel at y≈960 from x 900 to 1800, with a few bumps
      for (let x = 860; x < 1850; x++) for (let y = 900; y < 968; y++) t.mask[y * t.w + x] = 0;
      for (const bx of [1100, 1350, 1580]) block(t, bx, 955, bx + 18, 968);
      for (let x = 600; x < 860; x++) { const k = (x - 600) / 260; for (let y = Math.floor(800 + k * 100); y < 900 + k * 68; y++) t.mask[y * t.w + x] = 0; }
    },
    check: (g) => {
      const left = enemiesLeft(g).length;
      const used = shotsUsed(g);
      if (left === 0) return { won: true, stars: used <= 1 ? 3 : 2, text: 'משלוח הגיע!' };
      if (g.world.teams[0].ammo.sheep === 0 && !g.sheep && !g.world.busy() && g.phase !== 'play') return { won: false, stars: 0, text: 'הכבשה לא הגיעה' };
      return null;
    },
  }),
  make({
    id: 'c7', title: 'מסלול חבל', goal: 'עברו בכל 5 הטבעות עם חבל הנינג׳ה. כמה שיותר מהר!', theme: 'ice', wind: 0, turnTime: 90,
    ammo: { rope: -1 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }],
    spawnXs: [460],
    build(t) {
      hill(t, 300, 620, 1000, 4, 7);
      block(t, 300, 300, 2600, 360);
      hill(t, 2300, 2700, 1000, 4, 8);
      for (const [x, y] of [[900, 760], [1400, 900], [1900, 700]]) blob(t, x, y, 60, 40);
    },
    setup(g) {
      const rings = [[760, 620], [1120, 760], [1450, 560], [1800, 820], [2350, 860]];
      g.chState.rings = rings.map(([x, y]) => ({ x, y, got: false, img: g.add.image(x, y, 'ring').setTint(0xffd23c).setDepth(30).setScale(1.3) }));
      g.chState.time = 0;
    },
    tick(g, dt) {
      const w = g.world.teams[0].worms[0];
      if (!w) return;
      if (g.phase === 'play' || g.phase === 'retreat') g.chState.time += dt;
      for (const r of g.chState.rings) {
        if (!r.got && Math.hypot(w.x - r.x, w.y - 8 - r.y) < 42) {
          r.got = true; r.img.setTint(0x55ff77);
          g.tweens.add({ targets: r.img, scale: 2.2, alpha: 0, duration: 500 });
          g.fx.number(r.x, r.y - 30, '✓', '#55ff77', true);
        }
      }
      if (g.chState.rings.every((r: any) => r.got) && g.phase === 'play') g.endTurn();
    },
    onTurnEnd(g) { g.chState.done = true; },
    check: (g) => {
      if (!g.chState.done) return null;
      const got = g.chState.rings.filter((r: any) => r.got).length;
      const t = Math.round(g.chState.time);
      if (got < 5) return { won: false, stars: 0, text: `עברתם ב־${got} מתוך 5 טבעות` };
      return { won: true, stars: t <= 40 ? 3 : t <= 65 ? 2 : 1, text: `כל הטבעות ב־${t} שניות` };
    },
  }),
  make({
    id: 'c8', title: 'טלפורט ומכה', goal: 'עברו לצוק ממול והפילו את 2 התולעים למים באגרוף.', theme: 'tropical', wind: 0,
    ammo: { teleport: 2, punch: -1 }, lockWeapons: true, teleportKeepsTurn: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(2), health: 100 }],
    spawnXs: [500, 1960, 2020],
    build(t) { hill(t, 300, 800, 1000, 4, 9); hill(t, 1700, 2070, 900, 3, 10); },
    check: (g) => {
      const left = enemiesLeft(g).length;
      const turns = g.turnCount;
      if (left === 0) return { won: true, stars: turns <= 2 ? 3 : turns <= 3 ? 2 : 1, text: `הצלחתם ב־${turns} תורות` };
      if (turns >= 5 && g.phase !== 'play') return { won: false, stars: 0, text: 'נגמרו התורות' };
      return null;
    },
  }),
  make({
    id: 'c9', title: 'דינמיט במערה', goal: 'שלוש מטרות במערה. 2 דינמיטים, והחבל יעזור לברוח.', theme: 'kitchen', wind: 0,
    ammo: { dynamite: 2, rope: -1 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(3), health: 60 }],
    spawnXs: [700, 1240, 1290, 1340], spawnY0: [0, 980, 980, 980],
    build(t) {
      hill(t, 400, 1900, 800, 5, 11);
      for (let x = 1100; x < 1500; x++) for (let y = 960; y < 1040; y++) t.mask[y * t.w + x] = 0;
      for (let x = 1080; x < 1120; x++) for (let y = 780; y < 1040; y++) t.mask[y * t.w + x] = 0;
    },
    check: (g) => {
      const left = enemiesLeft(g).length;
      if (!playerAlive(g)) return { won: false, stars: 0, text: 'נשארתם קרובים מדי לפיצוץ' };
      if (left === 0) { const hp = g.world.teams[0].worms[0].health; return { won: true, stars: hp >= 100 ? 3 : hp >= 60 ? 2 : 1, text: `נשארו לכם ${hp} נקודות חיים` }; }
      if (g.world.teams[0].ammo.dynamite === 0 && !g.world.busy() && g.phase !== 'play' && g.phase !== 'retreat') return { won: false, stars: 0, text: `נשארו ${left} מטרות` };
      return null;
    },
  }),
  make({
    id: 'c10', title: 'בננה אחת', goal: 'שש מטרות על אי קטן. בננה מתפוצצת אחת.', theme: 'kitchen', wind: 0.1,
    ammo: { banana: 1 }, lockWeapons: true,
    teams: [{ human: true, worms: 1, health: 100 }, { ...dummy(6), health: 60 }],
    spawnXs: [600, 1440, 1500, 1560, 1620, 1680, 1740],
    build(t) { hill(t, 400, 1000, 980, 4, 12); hill(t, 1350, 1850, 1000, 14, 13); },
    check: (g) => {
      const killed = 6 - enemiesLeft(g).length;
      if (shotsUsed(g) >= 1 && !g.world.busy() && g.phase !== 'play' && g.phase !== 'retreat') {
        if (killed === 0) return { won: false, stars: 0, text: 'פספוס!' };
        return { won: true, stars: killed >= 6 ? 3 : killed >= 4 ? 2 : 1, text: `${killed} מתוך 6 מטרות` };
      }
      return null;
    },
  }),
  make({
    id: 'c11', title: 'תולעת אחת נגד כולם', goal: 'תולעת אחת עם 200 חיים נגד 2 קבוצות מחשב.', theme: 'city',
    teams: [{ human: true, worms: 1, health: 200 }, { human: false, worms: 2, diff: 1, health: 80 }, { human: false, worms: 2, diff: 0, health: 80 }],
    spawnXs: [1600, 700, 2500, 1000, 2200],
    build(t) { hill(t, 300, 1350, 900, 40, 14); hill(t, 1450, 1750, 820, 20, 15); hill(t, 1850, 2900, 920, 40, 16); },
    check: (g) => {
      if (!playerAlive(g)) return { won: false, stars: 0, text: 'הובסתם' };
      if (enemiesLeft(g).length === 0) { const hp = g.world.teams[0].worms[0].health; return { won: true, stars: hp >= 120 ? 3 : hp >= 60 ? 2 : 1, text: `ניצחתם עם ${hp} חיים` }; }
      return null;
    },
  }),
  make({
    id: 'c12', title: 'הדו־קרב הגדול', goal: '2 תולעים מול 3 תולעי מחשב ברמה קשה.', theme: 'ice',
    teams: [{ human: true, worms: 2, health: 120 }, { human: false, worms: 3, diff: 2, health: 100 }],
    spawnXs: [600, 900, 2100, 2400, 2700],
    build(t) { hill(t, 350, 1300, 920, 50, 17); hill(t, 1500, 1800, 760, 25, 18); hill(t, 1950, 2950, 920, 50, 19); },
    check: (g) => {
      if (!playerAlive(g)) return { won: false, stars: 0, text: 'המחשב ניצח הפעם' };
      if (enemiesLeft(g).length === 0) {
        const alive = g.world.teams[0].worms.filter((w) => w.alive).length;
        const turns = g.turnCount;
        return { won: true, stars: alive === 2 && turns <= 14 ? 3 : alive === 2 || turns <= 14 ? 2 : 1, text: `ניצחון אחרי ${turns} תורות` };
      }
      return null;
    },
  }),
];
