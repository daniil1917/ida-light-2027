import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { QualityGovernor } from '../app/qualityGovernor'
import { useGameStore } from '../game/store'
import { MAX_QUALITY } from '../app/performanceConfig'
import type { PerformanceMode } from '../game/types'

export function AdaptiveQuality() {
  const [governor] = useState(() => new QualityGovernor())
  const pendingMode = useRef<PerformanceMode | null>(null)
  useFrame((_, delta) => {
    if (import.meta.env.DEV || MAX_QUALITY) return
    const game = useGameStore.getState()
    const playing = ['intro', 'tutorial', 'playing'].includes(game.state)
    const eligible = playing && !game.paused && !document.hidden
    if (!eligible) {
      governor.reset()
      return
    }
    if (!pendingMode.current) {
      const mode = governor.observe(delta, true, game.performanceMode)
      if (mode !== game.performanceMode) pendingMode.current = mode
    }
    // A drawing-buffer resize belongs between drops, never in the contact or collapse frame.
    if (pendingMode.current && (game.state === 'intro' || game.phase === 'swinging')) {
      useGameStore.setState({ performanceMode: pendingMode.current })
      pendingMode.current = null
    }
  })
  return null
}
