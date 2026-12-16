import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { holographicEffect, preparePostcardCanvas, takePostcardCanvas } from './holographicEffect'

class Element extends EventTarget {
  style = { transform: '' }
  hidden = false
  isConnected = false
  clientWidth = 289
  clientHeight = 410
  context: WebGLRenderingContext | null = null
  contextOptions: WebGLContextAttributes | undefined
  widthWrites = 0
  private widthValue = 0
  height = 0
  get width() { return this.widthValue }
  set width(value: number) { this.widthWrites++; this.widthValue = value }
  getBoundingClientRect() { return { left: 0, top: 0, width: 289, height: 410 } }
  getContext(_type: string, options: WebGLContextAttributes) { this.contextOptions = options; return this.context }
  setPointerCapture = vi.fn()
  focus = vi.fn()
}
const frames = new Map<number, FrameRequestCallback>()
let nextFrame = 0, time = 0, disconnect: ReturnType<typeof vi.fn>
let cleanup: (() => void) | undefined
let resize: () => void
beforeEach(() => {
  frames.clear(); nextFrame = 0; time = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resize = callback } observe() {} disconnect = disconnect })
  vi.stubGlobal('devicePixelRatio', 2)
})
afterEach(() => { cleanup?.(); vi.unstubAllGlobals() })
function flush() {
  for (let i = 0; frames.size && i < 180; i++) {
    const pending = [...frames.values()]; frames.clear(); time += 1000 / 60
    pending.forEach(callback => callback(time))
  }
}
function mount(reduced = false, context: WebGLRenderingContext | null = null) {
  const scene = new Element(), card = new Element(), canvas = new Element()
  canvas.context = context
  const effect = holographicEffect(scene as unknown as HTMLElement, card as unknown as HTMLElement,
    canvas as unknown as HTMLCanvasElement, { complete: true, naturalWidth: 1052 } as HTMLImageElement, reduced)
  cleanup = effect.dispose
  return { scene, card, canvas, effect }
}
function key(target: EventTarget, key: string) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key })
  target.dispatchEvent(event)
  return event
}
it('settles at a stationary hovered corner and resets after leaving', () => {
  const { scene, card, canvas } = mount()
  expect(canvas.hidden).toBe(true) // Static artwork survives missing WebGL.
  scene.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 289, clientY: 0 }))
  flush()
  expect(rotation(card)[0]).toBeCloseTo(9, 2)
  expect(rotation(card)[1]).toBeCloseTo(9, 2)
  expect(frames.size).toBe(0)
  scene.dispatchEvent(new Event('pointerleave')); flush()
  expect(card.style.transform).toContain('scale(1.00000)')
  expect(frames.size).toBe(0)
})
it('supports arrow keys, Escape and touch pointer capture/reset', () => {
  const { card, scene } = mount()
  expect(key(card, 'ArrowRight').defaultPrevented).toBe(true); flush()
  expect(card.style.transform).toContain('rotateY(2.159')
  key(card, 'Escape'); flush()
  expect(card.style.transform).toContain('scale(1.00000)')
  scene.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 4, pointerType: 'touch', clientX: 200, clientY: 300 }))
  expect(scene.setPointerCapture).toHaveBeenCalledWith(4); flush()
  scene.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'touch' })); flush()
  expect(card.style.transform).toContain('scale(1.00000)')
})
it('retains the light through a full pointer path to all corners, including upper left', () => {
  const { scene, card, effect } = mount()
  for (const [clientX, clientY] of [[144, 205], [2, 2], [287, 2], [287, 408], [2, 408], [2, 2]]) {
    scene.dispatchEvent(Object.assign(new Event('pointermove'), { clientX, clientY }))
    flush()
    expect(card.style.transform).toContain('scale(1.02500)')
    expect(frames.size).toBe(0)
  }
  expect(rotation(card)[0]).toBeCloseTo((.5 - 2 / 410) * 18, 2)
  expect(rotation(card)[1]).toBeCloseTo((2 / 289 - .5) * 18, 2)
  effect.setPaused(true)
  expect(frames.size).toBe(0)
  effect.setPaused(false); flush()
  expect(frames.size).toBe(0)
  scene.dispatchEvent(new Event('pointerleave')); flush()
  expect(frames.size).toBe(0)
})
it('does not extinguish the light if a click at the tilted edge blurs the face', () => {
  const { scene, card } = mount()
  scene.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 289, clientY: 0 })); flush()
  card.dispatchEvent(new Event('blur')); flush()
  expect(card.style.transform).toContain('scale(1.02500)')
  scene.dispatchEvent(new Event('pointerleave')); flush()
  expect(card.style.transform).toContain('scale(1.00000)')
})
it('honours pause and removes animation frames, resize observation and input on unmount', () => {
  const { card, effect } = mount()
  key(card, 'ArrowRight'); effect.setPaused(true)
  expect(frames.size).toBe(0)
  key(card, 'ArrowUp'); expect(frames.size).toBe(0)
  effect.setPaused(false); flush()
  expect(card.style.transform).toContain('rotateY(2.159')
  effect.dispose(); cleanup = undefined
  expect(disconnect).toHaveBeenCalledOnce()
  expect(card.style.transform).toBe('')
  key(card, 'ArrowRight'); expect(frames.size).toBe(0)
})
it('keeps the foil usable but disables physical tilt and scale with reduced motion', () => {
  const { card } = mount(true)
  key(card, 'ArrowRight'); flush()
  expect(card.style.transform).toBe('rotateX(0.0000deg) rotateY(0.0000deg) scale(1.00000)')
})
function mockWebGL() {
  const noop = () => {}, resource = () => ({}), draw = vi.fn(), loseContext = vi.fn()
  const context = {
    isContextLost: vi.fn(() => false), createShader: resource, shaderSource: noop, compileShader: noop,
    getShaderParameter: () => true, createProgram: resource, createBuffer: resource, createTexture: resource,
    attachShader: noop, detachShader: noop, linkProgram: vi.fn(), getProgramParameter: () => true, useProgram: noop,
    bindBuffer: noop, bufferData: noop, getAttribLocation: () => 0, enableVertexAttribArray: noop,
    vertexAttribPointer: noop, getUniformLocation: resource, bindTexture: noop, texParameteri: noop,
    uniform1i: noop, texImage2D: vi.fn(), viewport: noop, uniform2f: noop, uniform1f: noop, drawArrays: draw,
    getError: () => 0, NO_ERROR: 0,
    deleteTexture: vi.fn(), deleteBuffer: noop, deleteProgram: noop, deleteShader: noop,
    getExtension: () => ({ loseContext }),
  } as unknown as WebGLRenderingContext
  return { context, draw, loseContext }
}
it.each([[2, false, false], [3, false, false], [3, true, false], [3, false, true]] as const)(
  'preserves DPR %s and releases only detached live canvases (connected %s, lost %s)', async (dpr, connected, lost) => {
  vi.stubGlobal('devicePixelRatio', dpr)
  const { context, draw, loseContext } = mockWebGL()
  const { scene, canvas, effect } = mount(false, context)
  canvas.isConnected = connected
  flush()
  expect(canvas.contextOptions?.preserveDrawingBuffer).toBe(true)
  expect(canvas.hidden).toBe(false)
  expect(canvas.width).toBe(289 * dpr)
  const writes = canvas.widthWrites
  resize(); flush()
  expect(canvas.widthWrites).toBe(writes)
  expect(draw).toHaveBeenCalledTimes(2)
  scene.clientWidth = 300
  resize(); flush()
  expect(canvas.width).toBe(300 * dpr)
  expect(canvas.hidden).toBe(false)
  const detail = { complete: true, naturalWidth: 1052 } as HTMLImageElement
  effect.setArtwork(detail)
  effect.setArtwork(detail)
  expect(context.texImage2D).toHaveBeenCalledTimes(2)
  expect(vi.mocked(context.texImage2D).mock.calls.at(-1)?.at(-1)).toBe(detail)
  flush()
  expect(canvas.width).toBe(300 * dpr)
  const contextLost = new Event('webglcontextlost', { cancelable: true })
  canvas.dispatchEvent(contextLost)
  expect(contextLost.defaultPrevented).toBe(true)
  expect(canvas.hidden).toBe(true)
  canvas.dispatchEvent(new Event('webglcontextrestored')); flush()
  expect(context.deleteTexture).not.toHaveBeenCalled()
  expect(vi.mocked(context.texImage2D).mock.calls.at(-1)?.at(-1)).toBe(detail)
  expect(canvas.hidden).toBe(false)
  vi.mocked(context.isContextLost).mockReturnValue(lost)
  effect.dispose(); cleanup = undefined
  expect(loseContext).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(loseContext).toHaveBeenCalledTimes(connected || lost ? 0 : 1)
})
it('drops superseded image bitmaps and closes them even after replay', async () => {
  const pending: Array<(bitmap: ImageBitmap) => void> = []
  vi.stubGlobal('createImageBitmap', () => new Promise<ImageBitmap>(resolve => pending.push(resolve)))
  const { context } = mockWebGL()
  const { effect } = mount(false, context)
  effect.setArtwork({ complete: true, naturalWidth: 1400 } as HTMLImageElement)
  const preview = { close: vi.fn() } as unknown as ImageBitmap
  const detail = { close: vi.fn() } as unknown as ImageBitmap
  pending[1](detail); pending[0](preview)
  await Promise.resolve()
  expect(context.texImage2D).toHaveBeenCalledTimes(1)
  expect(vi.mocked(context.texImage2D).mock.calls.at(-1)?.at(-1)).toBe(detail)
  expect(detail.close).toHaveBeenCalledOnce()
  expect(preview.close).toHaveBeenCalledOnce()
  effect.setArtwork({ complete: true, naturalWidth: 1500 } as HTMLImageElement)
  effect.dispose(); cleanup = undefined
  const stale = { close: vi.fn() } as unknown as ImageBitmap
  pending[2](stale)
  await Promise.resolve()
  expect(stale.close).toHaveBeenCalledOnce()
  expect(context.texImage2D).toHaveBeenCalledTimes(1)
})
it('can reuse the pipeline warmed on the loading screen after a replay', async () => {
  const { context } = mockWebGL()
  const foil = new Element()
  foil.context = context
  Object.assign(document, { createElement: () => foil })
  preparePostcardCanvas()
  const canvas = takePostcardCanvas()
  const scene = new Element() as unknown as HTMLElement
  const card = new Element() as unknown as HTMLElement
  const image = { complete: true, naturalWidth: 1052 } as HTMLImageElement
  const effect = holographicEffect(scene, card, canvas, image, false, true)
  expect(canvas).toBe(foil)
  expect(context.linkProgram).toHaveBeenCalledOnce()
  effect.dispose()
  await Promise.resolve()
  expect(takePostcardCanvas()).toBe(foil)
})
it('retains the active light position when the tab is hidden and restored', () => {
  const { card } = mount()
  key(card, 'ArrowRight'); flush()
  Object.assign(document, { hidden: true }); document.dispatchEvent(new Event('visibilitychange'))
  expect(frames.size).toBe(0)
  Object.assign(document, { hidden: false }); document.dispatchEvent(new Event('visibilitychange')); flush()
  expect(card.style.transform).toContain('rotateY(2.159')
})

function mobile(requestPermission?: () => Promise<PermissionState>) {
  const source = Object.assign(class {}, requestPermission ? { requestPermission } : {})
  const device = Object.assign(new EventTarget(), {
    isSecureContext: true, DeviceOrientationEvent: source,
    matchMedia: () => ({ matches: true }), screen: { orientation: { angle: 0 } },
  })
  vi.stubGlobal('window', device)
  return device
}
function orientation(beta: number | null, gamma: number | null) {
  window.dispatchEvent(Object.assign(new Event('deviceorientation'), { beta, gamma })); flush()
}
function rotation(card: Element) {
  return [...card.style.transform.matchAll(/rotate[XY]\((-?[\d.]+)deg\)/g)].map(match => Number(match[1]))
}
function touch(scene: Element, type: string) {
  scene.dispatchEvent(Object.assign(new Event(type), { pointerId: 7, pointerType: 'touch', clientX: 0, clientY: 205 })); flush()
}
it('calibrates mobile tilt, bounds angles, ignores invalid readings and remaps landscape', () => {
  const device = mobile()
  const { card } = mount()
  orientation(40, 5)
  expect(rotation(card)).toEqual([0, 0])
  orientation(55, 35)
  expect(rotation(card)[0]).toBeCloseTo(-4.5, 2)
  expect(rotation(card)[1]).toBeCloseTo(9, 2)
  const previous = card.style.transform
  orientation(null, 0); orientation(Infinity, 0); orientation(45, NaN)
  expect(card.style.transform).toBe(previous)
  device.screen.orientation.angle = 90
  orientation(40, 5)
  expect(rotation(card)[0]).toBeCloseTo(0, 2)
  orientation(70, 5)
  expect(rotation(card)[1]).toBeCloseTo(9, 2)
  orientation(170, -80)
  expect(rotation(card).every(angle => Math.abs(angle) <= 9)).toBe(true)
})
it('unwraps the beta boundary without flipping the card', () => {
  mobile(); const { card } = mount()
  orientation(179, 0); orientation(-179, 0)
  expect(rotation(card)[0]).toBeCloseTo(-.6, 2)
})
it('gives touch priority and returns to the sensor position after release, then cleans up', () => {
  mobile(); const { card, scene, effect } = mount()
  orientation(45, 0); orientation(45, 20)
  expect(rotation(card)[1]).toBeCloseTo(6, 2)
  touch(scene, 'pointerdown')
  orientation(45, 30)
  expect(rotation(card)[1]).toBeCloseTo(-9, 2)
  touch(scene, 'pointerup')
  expect(rotation(card)[1]).toBeCloseTo(9, 2)
  effect.dispose(); cleanup = undefined
  orientation(60, 20)
  expect(card.style.transform).toBe('')
  expect(frames.size).toBe(0)
})
it('stops hidden/paused sensor input and recalibrates on return without a jump', () => {
  mobile(); const { card, effect } = mount()
  orientation(45, 0); orientation(55, 0)
  effect.setPaused(true); const paused = card.style.transform
  orientation(100, 20)
  expect(card.style.transform).toBe(paused)
  effect.setPaused(false); orientation(100, 20)
  expect(rotation(card)[0]).toBeCloseTo(0, 2)
  orientation(115, 20)
  expect(rotation(card)[0]).toBeCloseTo(-4.5, 2)
  Object.assign(document, { hidden: true }); document.dispatchEvent(new Event('visibilitychange'))
  orientation(70, 0)
  expect(frames.size).toBe(0)
  Object.assign(document, { hidden: false }); document.dispatchEvent(new Event('visibilitychange'))
  orientation(70, 0)
  expect(rotation(card)[0]).toBeCloseTo(0, 2)
})
it('uses Telegram tilt without a gesture, ignores competing browser readings and never asks permission', () => {
  const request = vi.fn()
  mobile(request); const { card, effect, scene } = mount()
  effect.setDeviceOrientation(45, 0); flush()
  expect(rotation(card)).toEqual([0, 0])
  effect.setDeviceOrientation(45, 20); flush()
  expect(rotation(card)[1]).toBeCloseTo(6, 2)
  const nativeTilt = card.style.transform
  orientation(0, 0); orientation(30, -30)
  expect(card.style.transform).toBe(nativeTilt)
  touch(scene, 'pointerdown')
  expect(rotation(card)[1]).toBeCloseTo(-9, 2)
  touch(scene, 'pointerup')
  expect(rotation(card)[1]).toBeCloseTo(6, 2)
  expect(request).not.toHaveBeenCalled()
})
it('still responds to touch when the browser only supplies permission-gated sensors', () => {
  const request = vi.fn()
  mobile(request); const { scene, card } = mount()
  key(card, 'Enter')
  touch(scene, 'pointerdown')
  expect(rotation(card)[1]).toBeCloseTo(-9, 2)
  touch(scene, 'pointerup')
  expect(rotation(card)[1]).toBeCloseTo(0, 2)
  expect(request).not.toHaveBeenCalled()
})
it.each(['desktop', 'insecure', 'reduced'])('skips browser sensors for %s', mode => {
  const device = mobile()
  if (mode === 'desktop') device.matchMedia = () => ({ matches: false })
  if (mode === 'insecure') device.isSecureContext = false
  const { card } = mount(mode === 'reduced')
  orientation(45, 0); orientation(45, 20)
  expect(rotation(card)).toEqual([])
})
