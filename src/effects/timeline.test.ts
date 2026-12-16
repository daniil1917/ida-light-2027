import { describe, expect, it } from 'vitest'
import { CELEBRATION as C } from './celebrationConfig'
import { CelebrationClock, celebrationPhase, windowHasTurnedOn } from './timeline'
describe('celebration timeline', () => {
  it('reveals architecture before the card and lights windows from the bottom', () => {
    expect(celebrationPhase(C.roof, false)).toBe('roof')
    expect(windowHasTurnedOn(C.windows, 1, false)).toBe(true)
    expect(windowHasTurnedOn(C.windows, 12, false)).toBe(false)
    expect(windowHasTurnedOn(C.year, 12, false)).toBe(true)
    expect(celebrationPhase(C.year, false)).toBe('year')
    expect(celebrationPhase(C.confetti, false)).toBe('confetti')
    expect(celebrationPhase(C.ready, false)).toBe('ready')
  })
  it('pauses elapsed animation time and limits jumps after long stalls', () => {
    const clock = new CelebrationClock(); clock.begin(1, false)
    clock.advance(.02, false); clock.advance(20, true)
    expect(clock.elapsed).toBe(.02)
    clock.advance(20, false)
    expect(clock.elapsed).toBeCloseTo(1.02)
  })
  it('leaves time for the confetti before revealing the postcard', () => {
    expect(C.ready - C.confetti).toBeCloseTo(1.27)
    const clock = new CelebrationClock(); clock.begin(1, false)
    for (let frame = 0; frame < 5; frame++) clock.advance(.5, false)
    expect(celebrationPhase(clock.elapsed, false)).toBe('confetti')
    clock.advance(.5, false)
    expect(celebrationPhase(clock.elapsed, false)).toBe('ready')
  })
  it('preserves a session on re-render, resets on replay, and clears at exit', () => {
    const clock = new CelebrationClock(); clock.begin(1, false); clock.advance(.04, false)
    clock.begin(1, false); expect(clock.elapsed).toBe(.04)
    clock.begin(2, false); expect(clock.elapsed).toBe(0)
    clock.reset(); clock.advance(1, false); expect(clock.elapsed).toBe(0)
  })
  it('shows the static completed scene without waiting or particle stages in reduced motion', () => {
    expect(windowHasTurnedOn(0, 20, true)).toBe(true)
    expect(celebrationPhase(.2, true)).toBe('build')
    expect(celebrationPhase(.5, true)).toBe('ready')
  })
})
