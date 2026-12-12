// Settings and challenge progress in localStorage.
export interface Settings {
  music: number; // 0..1
  sfx: number;
  turnTime: 30 | 45 | 60;
  health: 100 | 150 | 200;
  crates: 0 | 1 | 2 | 3; // none / few / normal / many
  suddenDeath: boolean;
  shake: boolean;
}
const KEY = 'kerav-tolaim-v1';
const DEFAULTS: Settings = { music: 0.6, sfx: 0.8, turnTime: 45, health: 100, crates: 2, suddenDeath: true, shake: true };

interface SaveData { settings: Settings; stars: Record<string, number>; lastSetup?: unknown }

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return { settings: { ...DEFAULTS, ...(d.settings || {}) }, stars: d.stars || {}, lastSetup: d.lastSetup };
    }
  } catch { /* fresh */ }
  return { settings: { ...DEFAULTS }, stars: {} };
}

export const save: SaveData = load();
export const settings = save.settings;

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage full or blocked */ }
}
export function setStars(id: string, n: number) {
  if ((save.stars[id] || 0) < n) { save.stars[id] = n; persist(); }
}
export function resetProgress() {
  save.stars = {};
  persist();
}
