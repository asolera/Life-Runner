export type BiomeId = 'school' | 'forest' | 'home';

export type GamePhase = 'menu' | 'playing' | 'gameover';

export type EasterEggKind = 'binky' | 'hind_shake';

export type CollectibleKind = 'lettuce' | 'carrot' | 'golden_broccoli' | 'shiny_strawberry';

export type ObstacleKind =
  | 'low_log'
  | 'high_branch'
  | 'rock_stump'
  | 'hole'
  | 'car_static'
  | 'car_moving'
  | 'cat_orange'
  | 'cat_tuxedo'
  | 'cat_black';

export type WeatherState = 'clear' | 'light_rain' | 'storm';

export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  biome: BiomeId;
  biomeLabel: string;
  veggiesCollected: number;
  easterEggsDone: number;
  isBoosted: boolean;
  weather: WeatherState;
  timeOfDay: TimeOfDay;
}

export interface FloatingFeedback {
  id: number;
  kind: 'heart' | 'score';
  text?: string;
  color?: string;
  xPercent: number;
  yPercent: number;
}

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFeedback: (feedback: FloatingFeedback) => void;
}
