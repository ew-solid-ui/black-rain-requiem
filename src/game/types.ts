export type QualityLevel = 'adaptive' | 'ultra' | 'high' | 'performance'

export interface GameSettings {
  sensitivity: number
  quality: QualityLevel
  volume: number
  reducedLightning: boolean
}

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 90,
  quality: 'adaptive',
  volume: 60,
  reducedLightning: false,
}

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover'

export interface HudState {
  phase: GamePhase
  wave: number
  enemiesLeft: number
  health: number
  heals: number
  mag: number
  reserve: number
  reloading: boolean
  healing: boolean
  /** 治疗进度，0–100 的整数百分比。 */
  healProgress: number
  kills: number
  intermission: number
  hudHidden: boolean
  flashlight: boolean
}

export interface GameOverStats {
  wave: number
  kills: number
  score: number
  time: number
  best: number
  newBest: boolean
}

export interface GameCallbacks {
  onState(patch: Partial<HudState>): void
  onCompass(headingDeg: number): void
  onHitMarker(headshot: boolean): void
  onDamaged(): void
  onToast(text: string): void
  onMessage(text: string): void
  onGameOver(stats: GameOverStats): void
  onPaused(): void
}

export const INITIAL_HUD: HudState = {
  phase: 'menu',
  wave: 1,
  enemiesLeft: 0,
  health: 100,
  heals: 2,
  mag: 30,
  reserve: 150,
  reloading: false,
  healing: false,
  healProgress: 0,
  kills: 0,
  intermission: 0,
  hudHidden: false,
  flashlight: true,
}

export interface Collider {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** 碰撞体高度；射线在其上方通过时不应被遮挡。 */
  height?: number
}
