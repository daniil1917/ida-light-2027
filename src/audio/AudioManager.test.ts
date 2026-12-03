import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioManager } from './AudioManager'
import { playUISound } from './ui-sounds.js'

vi.mock('./ui-sounds.js', () => ({ playUISound: vi.fn() }))
beforeEach(() => vi.clearAllMocks())

describe('audio lifecycle', () => {
  it('does not emit landing feedback before a user gesture', () => {
    const audio = new AudioManager()
    audio.configure(true, true)
    audio.playLanding(true)
    expect(playUISound).not.toHaveBeenCalled()
  })

  it('uses the Deslop presets for the main action, toggle and two levels of landing', () => {
    const audio = new AudioManager()
    audio.userGesture('tap')
    audio.configure(true, true)
    audio.playLanding(false)
    audio.playLanding(true)
    audio.userGesture('toggle')
    expect(vi.mocked(playUISound).mock.calls).toEqual([
      ['tap'], ['tick', .8], ['tick', 1], ['toggle'],
    ])
  })

  it('stays silent when muted and resumes only on the next event', () => {
    const audio = new AudioManager()
    audio.configure(false, true)
    audio.userGesture('tap')
    audio.playLanding(false)
    audio.configure(true, true)
    audio.playLanding(true)
    expect(playUISound).not.toHaveBeenCalled()

    audio.userGesture('toggle')
    audio.configure(false, true)
    audio.playLanding(true)
    expect(playUISound).toHaveBeenCalledExactlyOnceWith('toggle')
  })

  it('does not play or queue landing feedback while paused or in the background', () => {
    const audio = new AudioManager()
    audio.userGesture('tap')
    audio.configure(true, false)
    audio.playLanding(true)
    audio.configure(true, true)
    expect(playUISound).toHaveBeenCalledExactlyOnceWith('tap')
    audio.playLanding(true)
    expect(playUISound).toHaveBeenLastCalledWith('tick', 1)
  })
})
