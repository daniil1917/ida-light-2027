import { RiVolumeUpLine, RiVolumeMuteLine } from '@remixicon/react'
import { ToggleIcon } from './ToggleIcon'
import { Button } from '../fluid/button'
import { useGameStore } from '../../game/store'
import { audioManager } from '../../audio/AudioManager'

export function SoundToggle() {
  const enabled = useGameStore(s => s.soundEnabled)
  return <Button size="icon" variant="ghost" className="winter-glass glass-toggle" type="button" aria-label={enabled ? 'Выключить звук' : 'Включить звук'} aria-pressed={enabled}
    onClick={() => { useGameStore.getState().toggleSound(); audioManager.userGesture('toggle') }}>
    <ToggleIcon icon={RiVolumeMuteLine} visible={!enabled} />
    <ToggleIcon icon={RiVolumeUpLine} visible={enabled} />
  </Button>
}
