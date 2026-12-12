// Shared constants and data tables.
export const W = 1280;
export const H = 720;
export const MAP_W = 3200;
export const MAP_H = 1500;
export const GRAVITY = 900;
export const PHYS_DT = 1 / 60;
export const FONT = 'Rubik, Arial, sans-serif';

export type TeamId = 'red' | 'blue' | 'green' | 'yellow';
export const TEAM_IDS: TeamId[] = ['red', 'blue', 'green', 'yellow'];
export const TEAM_INFO: Record<TeamId, { name: string; color: number; css: string; dark: string; light: string; short: string }> = {
  red: { name: 'האדומים', color: 0xe8413c, css: '#e8413c', dark: '#8e1f1b', light: '#ffd9d3', short: 'האדומה' },
  blue: { name: 'הכחולים', color: 0x3a8ee6, css: '#3a8ee6', dark: '#1a4f8f', light: '#d6e9ff', short: 'הכחולה' },
  green: { name: 'הירוקים', color: 0x46b648, css: '#46b648', dark: '#1f6b22', light: '#d8f5d4', short: 'הירוקה' },
  yellow: { name: 'הצהובים', color: 0xf2c230, css: '#f2c230', dark: '#9a7408', light: '#fff2c4', short: 'הצהובה' },
};

export type Difficulty = 0 | 1 | 2;
export const DIFF_NAMES = ['קל', 'בינוני', 'קשה'];

export type MapTheme = 'tropical' | 'city' | 'ice' | 'kitchen';
export const THEMES: MapTheme[] = ['tropical', 'city', 'ice', 'kitchen'];
export const THEME_NAMES: Record<MapTheme, string> = { tropical: 'אי טרופי', city: 'עיר הרוסה', ice: 'עולם קרח', kitchen: 'מטבח ענק' };
export const THEME_WATER: Record<MapTheme, { top: number; deep: number; foam: number }> = {
  tropical: { top: 0x3fb4d6, deep: 0x13597e, foam: 0xd9f6ff },
  city: { top: 0x5b7f86, deep: 0x22383e, foam: 0xc9d8d6 },
  ice: { top: 0x63b8dd, deep: 0x1d5a86, foam: 0xf2fbff },
  kitchen: { top: 0x8bcbe0, deep: 0x3d7c94, foam: 0xffffff }, // dish water
};

export const WORM_NAMES = [
  'צוציק', 'רמבו', 'משה', 'חיים', 'שוקו', 'פיפו', 'ספידי', 'פטיש', 'גומי', 'בומבה', 'זריז', 'נודניק', 'פלפל', 'קוקי',
  'שרגא', 'ג׳ינג׳י', 'טיל', 'צ׳יקו', 'ביסלי', 'במבה', 'פופקורן', 'זוזו', 'קפיץ', 'נמרוד', 'טוטו', 'בובו', 'גלגל', 'צמיג',
  'זיגי', 'שמוליק', 'פיצי', 'מוקי', 'דודו', 'קשקש', 'סבתא', 'טרקטור', 'מנגו', 'חומוס', 'פלאפל', 'ג׳חנון', 'בורקס', 'שניצל',
];

export type WeaponId = 'bazooka' | 'grenade' | 'cluster' | 'shotgun' | 'airstrike' | 'sheep' | 'dynamite' | 'rope' | 'teleport' | 'punch' | 'mine' | 'banana';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  ammo: number; // -1 = unlimited
  desc: string;
  aim: 'charge' | 'direct' | 'target' | 'drop' | 'none';
}

// Grid order of the weapon panel (RTL: first item is top-right)
export const WEAPONS: WeaponDef[] = [
  { id: 'bazooka', name: 'בזוקה', icon: 'icon_bazooka', ammo: -1, aim: 'charge', desc: 'נשק בסיסי, נזק ישיר והרס שטח. הרוח משפיעה עליו' },
  { id: 'grenade', name: 'רימון', icon: 'icon_grenade', ammo: 5, aim: 'charge', desc: 'קופץ על הקרקע ומתפוצץ אחרי שעון (מקשים 1–5)' },
  { id: 'cluster', name: 'רימון מצרר', icon: 'icon_cluster', ammo: 3, aim: 'charge', desc: 'מתפוצץ ומפזר חמש פצצונים' },
  { id: 'shotgun', name: 'רובה ציד', icon: 'icon_shotgun', ammo: 2, aim: 'direct', desc: 'שתי יריות ישרות בתור אחד' },
  { id: 'airstrike', name: 'מכת אוויר', icon: 'icon_airstrike', ammo: 1, aim: 'target', desc: 'בחרו מטרה במפה — מטוס יטיל חמש פצצות' },
  { id: 'sheep', name: 'כבשה מתפוצצת', icon: 'icon_sheep', ammo: 1, aim: 'direct', desc: 'הולכת וקופצת. לחצו שוב על אש כדי לפוצץ' },
  { id: 'dynamite', name: 'דינמיט', icon: 'icon_dynamite', ammo: 2, aim: 'drop', desc: 'מניחים ובורחים — פיצוץ גדול אחרי 5 שניות' },
  { id: 'rope', name: 'חבל נינג׳ה', icon: 'icon_ninja_rope', ammo: -1, aim: 'direct', desc: 'נתפס בקרקע. חצים להתנדנד ולשנות אורך, אש לשחרר' },
  { id: 'teleport', name: 'טלפורט', icon: 'icon_teleport', ammo: 2, aim: 'target', desc: 'בחרו מקום פנוי במפה ועברו אליו מיד' },
  { id: 'punch', name: 'מכה', icon: 'icon_punch', ammo: -1, aim: 'none', desc: 'אגרוף לתולעת שצמודה אליכם — היא עפה' },
  { id: 'mine', name: 'מוקש', icon: 'icon_mine', ammo: 3, aim: 'drop', desc: 'נדרך אחרי 2 שניות ומתפוצץ כשמישהו מתקרב' },
  { id: 'banana', name: 'בננה מתפוצצת', icon: 'icon_banana', ammo: 1, aim: 'charge', desc: 'פיצוץ ענק וחמש חתיכות בננה שמתפוצצות שוב' },
];
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w])) as Record<WeaponId, WeaponDef>;

export const TURN_RETREAT = 5;
export const SUDDEN_DEATH_SEC = 12 * 60;
export const PX_PER_M = 10;
