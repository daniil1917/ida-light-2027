import { GAME_CONFIG } from './gameConfig'

export const DIFFICULTY_STAGES = [
  { from: 1, to: 3, speed: [GAME_CONFIG.swingSpeed, 1.33], amplitude: [1.8, 1.87] },
  { from: 4, to: 6, speed: [1.37, 1.49], amplitude: [1.89, 1.97] },
  { from: 7, to: 9, speed: [1.54, 1.66], amplitude: [2, 2.08] },
  { from: 10, to: 11, speed: [1.73, 1.79], amplitude: [2.12, 2.16] },
  // The last floor keeps the rhythm of the final stage.
  { from: GAME_CONFIG.targetFloors, to: GAME_CONFIG.targetFloors, speed: [1.79, 1.79], amplitude: [2.16, 2.16] },
] as const

export function getDifficulty(floor: number) {
  const clamped = Number.isFinite(floor) ? Math.min(GAME_CONFIG.targetFloors, Math.max(1, Math.floor(floor))) : 1
  const level = DIFFICULTY_STAGES.findIndex(stage => clamped <= stage.to)
  const stage = DIFFICULTY_STAGES[level]
  const t = stage.to === stage.from ? 0 : (clamped - stage.from) / (stage.to - stage.from)
  return { level: level + 1, speed: stage.speed[0] + t * (stage.speed[1] - stage.speed[0]),
    amplitude: (stage.amplitude[0] + t * (stage.amplitude[1] - stage.amplitude[0])) * (GAME_CONFIG.floorWidth / 3) }
}
