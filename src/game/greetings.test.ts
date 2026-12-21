import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const ids = ['wishes-come-true', 'new-heights', 'happy-moments', 'warm-home']
let values: Map<string, string>

beforeEach(() => {
  vi.resetModules()
  values = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
})

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it.each(ids.map((id, index) => ({ id, random: (index + .5) / ids.length })))(
  'can draw $id on a first win',
  async ({ id, random }) => {
    vi.spyOn(Math, 'random').mockReturnValue(random)
    const { GREETINGS, selectGreeting } = await import('./greetings')
    expect(GREETINGS.map(greeting => greeting.id)).toEqual(ids)
    expect(selectGreeting().id).toBe(id)
  },
)

it('ignores the previous collection and avoids an immediate repeat across reloads', async () => {
  values.set('ida-2027:last-greeting', 'new-year-house')
  vi.spyOn(Math, 'random').mockReturnValue(0)
  const { findGreeting, selectGreeting } = await import('./greetings')
  expect(findGreeting('new-year-house')).toBeUndefined()
  expect(selectGreeting().id).toBe(ids[0])
  expect(selectGreeting().id).toBe(ids[1])
  vi.resetModules()
  expect((await import('./greetings')).selectGreeting().id).toBe(ids[0])
})

it('avoids an immediate repeat even with blocked storage', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('blocked') },
    setItem: () => { throw new Error('blocked') },
  })
  vi.spyOn(Math, 'random').mockReturnValue(.99)
  const { selectGreeting } = await import('./greetings')
  expect(selectGreeting().id).toBe(ids[3])
  expect(selectGreeting().id).toBe(ids[2])
})
