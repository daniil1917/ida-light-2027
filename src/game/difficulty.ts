import { GAME_CONFIG } from './gameConfig'

export const DIFFICULTY_STAGES = [
  { from: 1, to: 3, speed: [GAME_CONFIG.swingSpeed, 1.33], amplitude: [1.8, 1.87] },
  { from: 4, to: 6, speed: [1.4, 1.54], amplitude: [1.9, 1.99] },
  { from: 7, to: 9, speed: [1.61, 1.77], amplitude: [2.02, 2.13] },
  { from: 10, to: GAME_CONFIG.targetFloors - 1, speed: [1.87, 1.99], amplitude: [2.19, 2.25] },
  // The last floor keeps the rhythm of the final stage.
  { from: GAME_CONFIG.targetFloors, to: GAME_CONFIG.targetFloors, speed: [1.99, 1.99], amplitude: [2.25, 2.25] },
] as const

export function getDifficulty(floor: number) {
  const clamped = Number.isFinite(floor) ? Math.min(GAME_CONFIG.targetFloors, Math.max(1, Math.floor(floor))) : 1
  const level = DIFFICULTY_STAGES.findIndex(stage => clamped <= stage.to)
  const stage = DIFFICULTY_STAGES[level]
  const t = stage.to === stage.from ? 0 : (clamped - stage.from) / (stage.to - stage.from)
  return { level: level + 1, speed: stage.speed[0] + t * (stage.speed[1] - stage.speed[0]),
    amplitude: (stage.amplitude[0] + t * (stage.amplitude[1] - stage.amplitude[0])) * (GAME_CONFIG.floorWidth / 3) }
}
