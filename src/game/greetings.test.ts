import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let values: Map<string, string>
const priorityIds = ['metal-tree', 'winter-wish', 'vintage-rates', 'pixel-achievement']
const priorityKey = 'ida-2027:greeting-priority-v1'
beforeEach(() => {
  vi.resetModules()
  values = new Map()
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('postcard draws per victory', () => {
  it('can draw each new postcard on a first win', async () => {
    const random = vi.spyOn(Math, 'random')
    for (const [index, expected] of priorityIds.entries()) {
      values.clear()
      vi.resetModules()
      random.mockReturnValue((index + .5) / priorityIds.length)
      expect((await import('./greetings')).selectGreeting().id).toBe(expected)
    }
  })
  it('remembers the new cards across reloads before drawing from all six', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(.99)
    for (const expected of [...priorityIds].reverse()) {
      vi.resetModules()
      expect((await import('./greetings')).selectGreeting().id).toBe(expected)
    }
    expect(new Set(values.get(priorityKey)?.split(','))).toEqual(new Set(priorityIds))
    vi.resetModules()
    random.mockReturnValue(0)
    const { selectGreeting } = await import('./greetings')
    expect(selectGreeting().id).toBe('reindeer')
    expect(selectGreeting().id).toBe('paper-tree')
    random.mockReturnValue(.99)
    expect(selectGreeting().id).toBe('pixel-achievement')
    expect(selectGreeting().id).toBe('vintage-rates')
  })
  it.each(['greeting', 'greeting:reindeer,paper-tree', 'last-greeting'])('does not pin a previous visitor to the saved %s card', async key => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    values.set(`ida-2027:${key}`, 'reindeer')
    expect((await import('./greetings')).selectGreeting().id).toBe('metal-tree')
    expect(values.get('ida-2027:last-greeting')).toBe('metal-tree')
    vi.resetModules()
    expect((await import('./greetings')).selectGreeting().id).toBe('winter-wish')
  })
  it('avoids consecutive repeats even with blocked storage and the same random sample', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { GREETINGS, selectGreeting } = await import('./greetings')
    expect(priorityIds.map(() => selectGreeting().id)).toEqual(priorityIds)
    let previous = priorityIds[priorityIds.length - 1]
    for (let win = 0; win < 20; win++) {
      const next = selectGreeting().id
      expect(next).not.toBe(previous)
      expect(GREETINGS.some(greeting => greeting.id === next)).toBe(true)
      previous = next
    }
  })
  it('ignores an unknown saved artwork instead of showing an empty finale', async () => {
    values.set('ida-2027:last-greeting', 'removed-card')
    values.set(priorityKey, 'removed-card')
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect((await import('./greetings')).selectGreeting().id).toBe('metal-tree')
  })
})
