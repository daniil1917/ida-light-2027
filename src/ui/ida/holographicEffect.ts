import { fragmentSource, vertexSource } from './holographicShaders'

type FoilPipeline = {
  gl: WebGLRenderingContext
  program: WebGLProgram
  buffer: WebGLBuffer
  position: number
  pointer: WebGLUniformLocation | null
  strength: WebGLUniformLocation | null
}

const pipelines = new WeakMap<HTMLCanvasElement, FoilPipeline>()
let standbyCanvas: HTMLCanvasElement | undefined

function preparePipeline(canvas: HTMLCanvasElement): FoilPipeline | undefined {
  const cached = pipelines.get(canvas)
  if (cached && !cached.gl.isContextLost()) return cached
  // Keep the last foil frame while the browser composites the card's CSS tilt.
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true })
  if (!gl || gl.isContextLost()) return
  const shaders: WebGLShader[] = []
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) return null
    shaders.push(shader)
    gl.shaderSource(shader, source); gl.compileShader(shader)
    return shader
  }
  const vertex = compile(gl.VERTEX_SHADER, vertexSource), fragment = compile(gl.FRAGMENT_SHADER, fragmentSource)
  const program = gl.createProgram(), buffer = gl.createBuffer()
  if (vertex && fragment && program && buffer) {
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program)
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
      shaders.forEach(shader => { gl.detachShader(program, shader); gl.deleteShader(shader) })
      gl.useProgram(program)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
      gl.uniform1i(gl.getUniformLocation(program, 'artwork'), 0)
      const pipeline = {
        gl, program, buffer, position: gl.getAttribLocation(program, 'position'),
        pointer: gl.getUniformLocation(program, 'pointer'), strength: gl.getUniformLocation(program, 'strength'),
      }
      pipelines.set(canvas, pipeline)
      return pipeline
    }
  }
  shaders.forEach(shader => gl.deleteShader(shader))
  gl.deleteProgram(program); gl.deleteBuffer(buffer)
}

export function preparePostcardCanvas() {
  if (standbyCanvas) return
  const canvas = document.createElement('canvas')
  canvas.className = 'holo-foil'
  canvas.width = canvas.height = 1
  // A device can still display postcards as images if a second context fails.
  try { if (preparePipeline(canvas)) standbyCanvas = canvas } catch { /* Optional foil. */ }
}

export function takePostcardCanvas() {
  const prepared = standbyCanvas
  standbyCanvas = undefined
  return prepared && !pipelines.get(prepared)?.gl.isContextLost() ? prepared : document.createElement('canvas')
}

type MotionSource = 'browser' | 'telegram'

/** Original tilt/foil interaction, with lifecycle cleanup for React and pause support. */
export function holographicEffect(scene: HTMLElement, card: HTMLElement, canvas: HTMLCanvasElement,
  artwork: HTMLImageElement, reducedMotion: boolean, recycle = false) {
  const state = { x: .5, y: .5, light: 0 }, target = { ...state }
  const motionTarget = { ...state }
  const events = new AbortController()
  const on = { signal: events.signal }
  let frame = 0, paused = false, previousTime = 0, pointerInside = false
  let motionSource: MotionSource | undefined
  let neutral: { beta: number; gamma: number; angle: number } | undefined
  const browserMotion = typeof window !== 'undefined' && window.isSecureContext &&
    window.matchMedia('(any-pointer: coarse)').matches && !reducedMotion && !!window.DeviceOrientationEvent
  let draw: (() => void) | undefined
  let resizeGL: (() => void) | undefined
  let disposeGL: (() => void) | undefined
  let releaseContext: (() => void) | undefined
  let artworkSource = artwork
  let artworkVersion = 0
  let uploadArtwork: (() => void) | undefined

  function render(time: number) {
    frame = 0
    // Keep the source's 60 Hz response on high-refresh and throttled screens.
    const step = previousTime ? Math.min((time - previousTime) / (1000 / 60), 3) : 1
    previousTime = time
    const easing = reducedMotion ? 1 : 1 - Math.pow(.88, step)
    state.x += (target.x - state.x) * easing
    state.y += (target.y - state.y) * easing
    state.light += (target.light - state.light) * (reducedMotion ? 1 : 1 - Math.pow(.85, step))
    const rotateX = reducedMotion ? 0 : (.5 - state.y) * 18
    const rotateY = reducedMotion ? 0 : (state.x - .5) * 18
    const scale = reducedMotion ? 1 : 1 + state.light * .025
    card.style.transform = `rotateX(${rotateX.toFixed(4)}deg) rotateY(${rotateY.toFixed(4)}deg) scale(${scale.toFixed(5)})`
    draw?.()
    // The preserved drawing buffer keeps the last foil frame after settling.
    if (Math.abs(target.x - state.x) + Math.abs(target.y - state.y) + Math.abs(target.light - state.light) > .0001) wake()
    else previousTime = 0
  }
  function wake() { if (!frame && !paused && !document.hidden) frame = requestAnimationFrame(render) }
  function reset() { Object.assign(target, motionTarget); wake() }
  function calibrate() {
    neutral = undefined
    Object.assign(motionTarget, { x: .5, y: .5, light: 0 })
    if (!pointerInside) reset()
  }
  function tilt(beta: number | null, gamma: number | null, source: MotionSource) {
    if (reducedMotion || paused || document.hidden || beta === null || gamma === null ||
      !Number.isFinite(beta) || !Number.isFinite(gamma) || (source === 'browser' && motionSource === 'telegram')) return
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0
    if (!neutral || neutral.angle !== angle || source !== motionSource) {
      calibrate()
      neutral = { beta, gamma, angle }
      motionSource = source
    }
    const pitch = (beta - neutral.beta + 540) % 360 - 180
    const roll = (gamma - neutral.gamma + 540) % 360 - 180
    const radians = angle * Math.PI / 180
    const x = roll * Math.cos(radians) + pitch * Math.sin(radians)
    const y = pitch * Math.cos(radians) - roll * Math.sin(radians)
    const nextX = Math.max(0, Math.min(1, .5 + x / 60))
    const nextY = Math.max(0, Math.min(1, .5 + y / 60))
    const light = Math.min(1, Math.hypot(x, y) / 15)
    // Ignore sensor noise; the existing animation loop smooths actual movement.
    if (Math.abs(nextX - motionTarget.x) + Math.abs(nextY - motionTarget.y) + Math.abs(light - motionTarget.light) < .002) return
    Object.assign(motionTarget, { x: nextX, y: nextY, light })
    if (!pointerInside) reset()
  }
  if (browserMotion) window.addEventListener('deviceorientation', event => tilt(event.beta, event.gamma, 'browser'), on)
  function aim(event: PointerEvent) {
    if (paused) return
    pointerInside = true
    const rect = scene.getBoundingClientRect()
    target.x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
    target.y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    target.light = 1
    wake()
  }

  function initGL() {
    artworkVersion++
    disposeGL?.()
    draw = undefined; resizeGL = undefined; disposeGL = undefined; uploadArtwork = undefined
    canvas.hidden = true
    const pipeline = preparePipeline(canvas)
    if (!pipeline) return
    const { gl, program, buffer, position, pointer, strength } = pipeline
    releaseContext = () => {
      if (gl.isContextLost()) return
      if (recycle && !standbyCanvas) {
        canvas.width = canvas.height = 1
        standbyCanvas = canvas
      } else gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    const texture = gl.createTexture()
    if (!texture) return
    disposeGL = () => gl.deleteTexture(texture)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    let ready = false
    resizeGL = () => {
      const dpr = Math.min(devicePixelRatio || 1, 3)
      const width = Math.max(1, Math.round(scene.clientWidth * dpr))
      const height = Math.max(1, Math.round(scene.clientHeight * dpr))
      // Assigning even the same dimensions clears a WebGL drawing buffer.
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    uploadArtwork = () => {
      if (!artworkSource.complete || !artworkSource.naturalWidth || gl.isContextLost()) return
      const source = artworkSource
      const version = ++artworkVersion
      const upload = (pixels: TexImageSource) => {
        if (artworkVersion !== version || gl.isContextLost()) return
        ready = false
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          if (gl.getError() !== gl.NO_ERROR) { canvas.hidden = true; return }
          ready = true; resizeGL?.(); wake()
        } catch { canvas.hidden = true }
      }
      // Prepare pixels asynchronously when supported. Uploads from an old
      // image or a lost context can finish after replay or a detail upgrade.
      if (typeof createImageBitmap !== 'function') upload(source)
      else void createImageBitmap(source, { premultiplyAlpha: 'none' }).then(bitmap => {
        try { upload(bitmap) } finally { bitmap.close() }
      }, () => upload(source))
    }
    draw = () => {
      if (!ready || gl.isContextLost()) return
      gl.uniform2f(pointer, state.x, state.y); gl.uniform1f(strength, state.light)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      canvas.hidden = false
    }
    uploadArtwork()
  }
  initGL()
  if (!artwork.complete) artwork.addEventListener('load', () => uploadArtwork?.(), { ...on, once: true })
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    canvas.hidden = true
    artworkVersion++
    pipelines.delete(canvas)
    // The lost context already discarded these handles. Rebuild them on restore.
    draw = undefined; resizeGL = undefined; disposeGL = undefined; uploadArtwork = undefined
  }, on)
  canvas.addEventListener('webglcontextrestored', initGL, on)
  const observer = new ResizeObserver(() => { resizeGL?.(); wake() })
  observer.observe(scene)
  scene.addEventListener('pointermove', aim, on)
  scene.addEventListener('pointerenter', aim, on)
  scene.addEventListener('pointerleave', () => { pointerInside = false; reset() }, on)
  // Listen on the stable hit area, including the margin around the tilted face.
  scene.addEventListener('pointerdown', event => {
    if (paused) return
    event.preventDefault()
    card.focus({ preventScroll: true })
    if (event.pointerType !== 'mouse') scene.setPointerCapture(event.pointerId)
    aim(event)
  }, on)
  scene.addEventListener('pointerup', event => {
    if (event.pointerType !== 'mouse') {
      pointerInside = false; reset()
    }
  }, on)
  scene.addEventListener('pointercancel', () => { pointerInside = false; reset() }, on)
  card.addEventListener('blur', () => { if (!pointerInside) reset() }, on)
  card.addEventListener('keydown', event => {
    const directions: Record<string, number[]> = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }
    if (event.key === 'Escape') { event.preventDefault(); calibrate(); reset(); return }
    if (!directions[event.key] || paused) return
    event.preventDefault()
    const [x, y] = directions[event.key]
    target.x = Math.max(0, Math.min(1, target.x + x)); target.y = Math.max(0, Math.min(1, target.y + y))
    target.light = 1; wake()
  }, on)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame); frame = 0; previousTime = 0
    } else {
      if (motionSource) { motionSource = undefined; calibrate() }
      wake()
    }
  }, on)
  return {
    setArtwork(image: HTMLImageElement) {
      if (image === artworkSource || !image.complete || !image.naturalWidth) return
      artworkSource = image
      uploadArtwork?.()
    },
    setDeviceOrientation(beta: number, gamma: number) {
      tilt(beta, gamma, 'telegram')
    },
    setPaused(value: boolean) {
      const resumed = paused && !value
      paused = value; previousTime = 0
      if (paused) { cancelAnimationFrame(frame); frame = 0 }
      else {
        if (resumed && motionSource) { motionSource = undefined; calibrate() }
        wake()
      }
    },
    dispose() {
      artworkVersion++
      events.abort(); observer.disconnect(); cancelAnimationFrame(frame)
      disposeGL?.()
      // React StrictMode and preference changes reuse a connected canvas.
      // Release the extra context only after a real DOM unmount, on replay.
      queueMicrotask(() => { if (!canvas.isConnected) releaseContext?.() })
      card.style.transform = ''; canvas.hidden = true
    },
  }
}
