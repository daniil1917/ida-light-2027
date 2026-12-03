import { playUISound } from './ui-sounds.js'

export class AudioManager {
  private enabled = true
  private active = false
  private unlocked = false

  userGesture(sound: 'tap' | 'toggle') {
    if (!this.enabled) return
    playUISound(sound)
    this.unlocked = true
  }

  configure(enabled: boolean, active: boolean) {
    this.enabled = enabled
    this.active = active
  }

  playLanding(perfect: boolean) {
    if (this.unlocked && this.enabled && this.active) playUISound('tick', perfect ? 1 : .8)
  }
}

export const audioManager = new AudioManager()
