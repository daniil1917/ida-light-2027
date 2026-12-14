import { motion, useReducedMotion } from 'motion/react'
import { FloorCounter } from './ida/FloorCounter'
import { FeedbackBadge } from './ida/FeedbackBadge'
import { useGameStore } from '../game/store'
import { GAME_CONFIG } from '../game/gameConfig'
import { TowerBalance } from './ida/TowerBalance'

export function GameHUD() {
  const reduced = useReducedMotion()
  const paused = useGameStore(s => s.paused)
  const mistakes = useGameStore(s => s.mistakes)
  const lives = Math.max(0, GAME_CONFIG.maxLives - mistakes)
  return <motion.div className="game-hud" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .15, ease: 'easeOut' }}>
    <h1 className="sr-only">Строительство дома</h1>
    <div className="game-metrics winter-glass">
      <FloorCounter /><TowerBalance />
      <div className="lives" role="status" aria-live="polite" aria-label={`Осталось жизней: ${lives} из ${GAME_CONFIG.maxLives}`}>
        <span className="sr-only">{lives} из {GAME_CONFIG.maxLives}</span>
        {Array.from({ length: GAME_CONFIG.maxLives }, (_, i) =>
          <svg key={i} aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
            <path
              d="M10.0008 3.77417C11.9583 2.01667 14.9833 2.075 16.8692 3.96417C18.7542 5.85417 18.8192 8.86417 17.0658 10.8275L9.99917 17.9042L2.93417 10.8275C1.18083 8.86417 1.24667 5.84917 3.13083 3.96417C5.01833 2.0775 8.0375 2.01417 10.0008 3.77417V3.77417Z"
              fill={i < lives ? 'var(--ida-blue)' : 'none'} stroke="#1D49C2"
            />
          </svg>)}
      </div>
    </div>
    <FeedbackBadge />
    {paused && <div className="pause-label winter-glass" role="status">Строительство на паузе</div>}
    {!paused && lives === 0 && <div className="restart-label winter-glass" role="alert"><strong>Жизни закончились</strong><span>Начинаем новый раунд…</span></div>}
  </motion.div>
}
