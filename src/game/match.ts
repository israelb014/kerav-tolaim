// Match configuration passed from the setup screen / challenges to the game scene.
import type { TeamId, Difficulty, MapTheme, WeaponId } from '../core/consts';

export interface TeamConfig { id: TeamId; name: string; human: boolean; diff: Difficulty; worms: number; health?: number; dummy?: boolean }

export interface MatchConfig {
  teams: TeamConfig[];
  theme: MapTheme | 'random';
  seed: number;
  mode: 'vsbot' | 'hotseat' | 'challenge' | 'botmatch' | 'menu';
  challenge?: string;
}

export interface MatchResult {
  winner: TeamConfig | null;
  stats: { damage: number; kills: number; longest: number };
  config: MatchConfig;
  challenge?: { id: string; stars: number; won: boolean; text: string };
}

export type AmmoTable = Partial<Record<WeaponId, number>>;
