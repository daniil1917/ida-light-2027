import { RiPlayLine, RiPauseLine } from '@remixicon/react'
import { ToggleIcon } from './ToggleIcon'
import { Button } from '../fluid/button'
import { useGameStore } from '../../game/store'
import { audioManager } from '../../audio/AudioManager'

export function PauseToggle() {
  const paused = useGameStore(s => s.paused)
  const label = paused ? 'Продолжить игру' : 'Приостановить игру'
  return <Button type="button" size="icon" variant="ghost" className="winter-glass glass-toggle" aria-label={label} title={label} aria-pressed={paused}
    onClick={() => { audioManager.userGesture('toggle'); useGameStore.getState().setPaused(!paused) }}>
    <ToggleIcon icon={RiPauseLine} visible={!paused} />
    <ToggleIcon icon={RiPlayLine} visible={paused} />
  </Button>
}
