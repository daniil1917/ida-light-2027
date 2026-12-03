import { afterEach, expect, test, vi } from 'vitest'
const effects = vi.hoisted(() => ({ cleanups: [] as Array<() => void>, playLanding: vi.fn(), configure: vi.fn() }))
vi.mock('react', () => ({ useEffect: (setup: () => () => void) => effects.cleanups.push(setup()) }))
vi.mock('./AudioManager', () => ({ audioManager: effects }))
vi.mock('../telegram/haptics', () => ({ hapticFeedback: vi.fn() }))
import { AudioProvider } from './AudioProvider'
import { useGameStore as game } from '../game/store'

afterEach(() => { effects.cleanups.splice(0).forEach(cleanup => cleanup()); vi.clearAllMocks() })

test('only a successful physical placement sounds; flight, misses, collapse and finale remain quiet', () => {
  game.setState(game.getInitialState(), true)
  AudioProvider()
  game.getState().ready(); game.getState().start()
  expect(effects.playLanding).not.toHaveBeenCalled()
  game.getState().release(0)
  expect(effects.playLanding).not.toHaveBeenCalled()
  const attempt = game.getState().attemptId
  game.getState().land(attempt, 0)
  expect(effects.playLanding).toHaveBeenCalledExactlyOnceWith(true)
  game.getState().land(attempt, 0)
  expect(effects.playLanding).toHaveBeenCalledTimes(1)
  game.getState().nextFloor(attempt)
  game.getState().release(3); game.getState().land(game.getState().attemptId, 3)
  expect(effects.playLanding).toHaveBeenCalledTimes(1)
  game.getState().start()
  for (const x of [1.1, 2.2, 3.3, 4.4]) {
    game.getState().release(x); game.getState().land(game.getState().attemptId, x)
    game.getState().nextFloor(game.getState().attemptId)
  }
  expect(effects.playLanding).toHaveBeenLastCalledWith(false)
  const successful = effects.playLanding.mock.calls.length
  game.getState().release(5.5); game.getState().land(game.getState().attemptId, 5.5)
  expect(game.getState().phase).toBe('collapse')
  expect(effects.playLanding).toHaveBeenCalledTimes(successful)
  game.setState({ state: 'celebration' }); game.setState({ state: 'greeting' })
  expect(effects.playLanding).toHaveBeenCalledTimes(successful)
})
