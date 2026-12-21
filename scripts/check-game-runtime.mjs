import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'

// Uses an existing Playwright installation; no browser library ships with the game.
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || 'chrome', headless: true })
const page = await browser.newPage({ viewport: process.env.CI ? { width: 320, height: 568 } : { width: 390, height: 844 } })
page.setDefaultTimeout(45_000)
const url = process.env.GAME_URL || 'http://127.0.0.1:5173/'
const errors = []
page.on('pageerror', error => errors.push(error.message))
try {
  await page.goto(url)
  await page.getByRole('button', { name: 'Начать строительство' }).waitFor({ timeout: 60000 })
  const textStyle = await page.locator('.intro-copy p').evaluate(element => {
    const style = getComputedStyle(element)
    return [style.color, style.textShadow, style.webkitTextStrokeWidth]
  })
  const softPalette = await page.locator('main.game-shell').evaluate(element =>
    element.dataset.scenePalette === 'pastel' && document.documentElement.dataset.sceneLighting !== 'relit')
  assert.deepEqual(textStyle, [softPalette ? 'rgb(23, 47, 87)' : 'rgb(255, 255, 255)', 'none', '0px'])
  const backdrop = page.locator('.winter-backdrop')
  const introGradient = await backdrop.evaluate(element => getComputedStyle(element).backgroundImage)
  await page.evaluate(async () => {
    window.game = (await import('/src/game/store.ts')).useGameStore
    const { GAME_CONFIG } = await import('/src/game/gameConfig.ts')
    const { floorInterior, floorInteriors } = await import('/src/scene/tower/towerBuffers.ts')
    const source = await (await fetch('/src/scene/GameCanvas.tsx')).text()
    const url = source.match(/from "([^"]*@react-three_fiber[^"]*)"/)[1]
    window.three = (await import(url))._roots.get(document.querySelector('canvas')).store
    window.frames = []; window.motionErrors = []; window.renderErrors = []; window.renderedFrames = 0; window.transitions = []; window.longTasks = []
    window.landings = {}
    window.interiorCoverage = { hanging: [], placed: [], collapse: false }
    const state = window.three.getState(), render = state.gl.render.bind(state.gl)
    const meshIds = state.scene.getObjectByName('StaticTower').children.map(mesh => mesh.uuid)
    const usesInteriors = document.documentElement.dataset.sceneLighting === 'relit'
    const foundation = { x: 0, y: GAME_CONFIG.baseHeight / 2 }
    let lastInteriorState = ''
    const checkInteriors = (tower, floors, firstFloor, active) => {
      for (const interior of floorInteriors) {
        const instances = tower.children.filter(mesh => mesh.name === 'Static_' + interior)
        const poses = floors.filter((_, index) => floorInterior(firstFloor + index) === interior)
        if (active && floorInterior(firstFloor + floors.length) === interior) poses.push(active.position)
        if (instances.length === 0) window.renderErrors.push(`Missing plan: ${interior}`)
        for (const mesh of instances) {
          if (mesh.count !== poses.length) window.renderErrors.push(`Wrong instance count for ${interior}`)
          for (const [index, pose] of poses.entries()) {
            const offset = index * 16
            const matrix = mesh.instanceMatrix.array
            if (Math.abs(matrix[offset + 12] - pose.x) > .0001 || Math.abs(matrix[offset + 13] - pose.y) > .0001) {
              window.renderErrors.push(`Wrong floor position for ${interior}`)
            }
          }
        }
      }
    }
    state.gl.render = (scene, camera) => {
      const game = window.game.getState(), tower = state.scene.getObjectByName('StaticTower'), active = state.scene.getObjectByName('ActiveFloor')
      if (scene === state.scene && usesInteriors && game.state === 'playing') {
        const key = `${game.attemptId}/${game.phase}`
        if (key !== lastInteriorState) {
          if (game.collapse) {
            const fallingTower = scene.getObjectByName('collapsing-tower')?.getObjectByName('StaticTower')
            if (fallingTower) {
              const { fromFloor } = game.collapse
              checkInteriors(tower, [foundation, ...game.floors.slice(0, fromFloor)], 0)
              checkInteriors(fallingTower, game.floors.slice(fromFloor), fromFloor + 1)
              window.interiorCoverage.collapse = true
              lastInteriorState = key
            }
          } else {
            const hanging = game.phase === 'swinging' && active.visible ? active : undefined
            if (hanging || game.phase === 'success' || game.phase === 'perfect') {
              checkInteriors(tower, [foundation, ...game.floors], 0, hanging)
              const layouts = hanging ? window.interiorCoverage.hanging : window.interiorCoverage.placed
              const layout = floorInterior(game.currentFloor + Number(Boolean(hanging)))
              if (!layouts.includes(layout)) layouts.push(layout)
              lastInteriorState = key
            }
          }
        }
      }
      if (scene === state.scene && !game.collapse && ['falling', 'success', 'perfect'].includes(game.phase) && game.state !== 'greeting') {
        window.renderedFrames++
        const movingGlow = scene.getObjectByName('Moving floor glows')
        const placedGlow = scene.getObjectByName('Placed floor and site glows')
        if (movingGlow && (movingGlow.visible !== active.visible || movingGlow.material.opacity !== placedGlow?.material.opacity)) {
          window.renderErrors.push('Floor glow changed visibility or brightness at contact')
        }
        const moving = ['falling', 'fail'].includes(game.phase), expected = game.currentFloor + 1 + Number(moving)
        const wreaths = Array.from({ length: expected }, (_, number) => number).filter(number => number <= 1 || number % 4 === 0).length
        tower.children.forEach((mesh, index) => {
          if (mesh.uuid !== meshIds[index]) window.renderErrors.push('Mesh replaced at contact')
          const interior = mesh.name.startsWith('Static_Interior')
          const interiorCount = interior ? Array.from({ length: expected }, (_, number) => 'Static_' + floorInterior(number))
            .filter(name => name === mesh.name).length : 0
          const expectedCount = interior ? interiorCount : mesh.name === 'Static_Wreath' ? wreaths : expected
          if (mesh.count !== expectedCount) window.renderErrors.push(`Missing or duplicate instance: ${mesh.name} ${mesh.count}/${expectedCount} ${game.phase}`)
          if (moving && active.visible && mesh.name !== 'Static_Wreath' && (!interior || mesh.name === 'Static_' + floorInterior(game.currentFloor + 1))) {
            const offset = (mesh.count - 1) * 16
            if (Math.abs(mesh.instanceMatrix.array[offset + 13] - active.position.y) > .0001) window.renderErrors.push('Moving floor is not rendered at its carrier pose')
          }
        })
        if (active.children.length) window.renderErrors.push('Duplicate non-instanced floor model')
        if (!moving && !window.landings[game.attemptId]) {
          const transition = state.scene.getObjectByName('Finished house to postcard')
          const matrix = tower.children[0].instanceMatrix.array
          window.landings[game.attemptId] = {
            run: game.sessionId, floor: game.currentFloor, phase: game.phase,
            counts: tower.children.filter(mesh => mesh.name !== 'Static_Wreath' && !mesh.name.startsWith('Static_Interior')).map(mesh => mesh.count),
            positions: Array.from({ length: expected }, (_, i) => matrix[i * 16 + 13]),
            scale: transition.scale.x, visible: transition.visible,
          }
        }
      }
      return render(scene, camera)
    }
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.longTasks.push({ duration: entry.duration, phase: window.game.getState().phase })
    }).observe({ entryTypes: ['longtask'] })
    window.game.subscribe((game, previous) => {
      if (game.phase !== previous.phase) window.transitions.push({ at: performance.now(), phase: game.phase, floor: game.currentFloor, session: game.sessionId, attempt: game.attemptId })
    })
    let previous = performance.now()
    function sample(now) {
      const game = window.game.getState(), scene = window.three.getState().scene
      window.frames.push({ duration: now - previous, phase: game.phase, at: now }); previous = now
      const active = scene.getObjectByName('ActiveFloor')
      if (game.phase === 'falling' && active?.visible) {
        const landingY = GAME_CONFIG.baseHeight + (game.currentFloor + .5) * GAME_CONFIG.floorHeight
        if (active.position.y < landingY - .1 || active.position.y > landingY + GAME_CONFIG.dropHeight + .2) {
          window.motionErrors.push({ floor: game.currentFloor, y: active.position.y, landingY })
        }
      }
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  const targetFloors = await page.evaluate(() => window.game.getState().targetFloors)
  assert((await page.locator('.intro-copy p').textContent()).includes(`из\u00a0${targetFloors}\u00a0этажей и\u00a0получи`))
  await page.getByRole('button', { name: 'Начать строительство' }).click()
  assert.equal(await backdrop.evaluate(element => getComputedStyle(element).backgroundImage), introGradient)
  const sceneFocus = await page.locator('.scene-area').evaluate(element => {
    element.focus(); const style = getComputedStyle(element); return [style.outlineStyle, style.boxShadow]
  })
  assert.deepEqual(sceneFocus, ['none', 'none'])
  assert.equal(await page.getByText('Нажми, чтобы сбросить этаж', { exact: true }).count(), 0)
  const pause = page.getByRole('button', { name: 'Приостановить игру' })
  const sound = page.getByRole('button', { name: 'Выключить звук' })
  for (const control of [pause, sound]) {
    const box = await control.boundingBox()
    assert(box && box.width >= 44 && box.height >= 44)
  }
  await pause.press('Space')
  await page.locator('.pause-label').waitFor()
  await sound.press('Enter')
  await page.getByRole('button', { name: 'Включить звук' }).click()
  await page.getByRole('button', { name: 'Продолжить игру' }).click()
  await page.locator('.pause-label').waitFor({ state: 'hidden' })
  const toggles = await page.evaluate(() => {
    const { paused, soundEnabled, phase } = window.game.getState()
    return { paused, soundEnabled, phase }
  })
  assert.deepEqual(toggles, { paused: false, soundEnabled: true, phase: 'swinging' })
  const balanceMeter = page.getByRole('meter', { name: 'Баланс дома' })
  async function checkBalanceBadge(hasArrow) {
    assert.equal(await balanceMeter.locator('svg').count(), Number(hasArrow))
    const layout = await balanceMeter.evaluate(meter => {
      const bounds = meter.getBoundingClientRect()
      const style = getComputedStyle(meter)
      const content = [...meter.querySelector('.balance-reading').children].map(el => el.getBoundingClientRect())
      const panel = meter.closest('.game-metrics')
      const counter = panel.querySelector('.floor-total').getBoundingClientRect()
      const lives = panel.querySelector('.lives').getBoundingClientRect()
      return {
        fits: counter.right < bounds.left && bounds.right < lives.left && panel.scrollWidth <= panel.clientWidth,
        startGap: content[0].left - bounds.left - parseFloat(style.paddingLeft),
        endGap: bounds.right - content.at(-1).right - parseFloat(style.paddingRight),
        singleRow: content.every(rect => Math.abs((rect.top + rect.bottom) - (bounds.top + bounds.bottom)) < 2),
      }
    })
    assert(layout.fits && layout.singleRow && Math.abs(layout.startGap) < 1 && Math.abs(layout.endGap) < 1, JSON.stringify(layout))
  }
  await checkBalanceBadge(false)
  const snapshots = []
  async function drop(offset, expectedPhase) {
    await page.waitForFunction(() => window.game.getState().phase === 'swinging')
    const attempt = await page.evaluate(x => {
      const game = window.game.getState()
      game.release((game.floors.at(-1)?.x ?? 0) + x)
      return game.attemptId
    }, offset)
    await page.waitForFunction(({ phase, attempt }) => window.transitions.some(t => t.phase === phase && t.attempt === attempt), { phase: expectedPhase, attempt })
    return attempt
  }
  async function renderedLanding(attempt) {
    return (await page.waitForFunction(id => window.landings[id], attempt)).jsonValue()
  }
  // Deliver only half the selected WebP on the first attempt, then hold the retry
  // until the complete, embedded version is visible and usable.
  let attempts = 0
  let releaseDetail
  const allowDetail = new Promise(resolve => { releaseDetail = resolve })
  await page.route('**/postcards/*.webp', async route => {
    if (++attempts === 1) {
      const file = await readFile('public' + new URL(route.request().url()).pathname)
      return route.fulfill({ contentType: 'image/webp', body: file.subarray(0, file.length / 2) })
    }
    await allowDetail
    return route.continue()
  })
  // The shared CI runner uses software rendering. Keep a full game plus replay
  // there, and three full games for local regression runs.
  for (let run = 0; run < (process.env.CI ? 1 : 3); run++) {
    for (let floor = 1; floor <= targetFloors; floor++) {
      // An ordinary success as well as perfects; alternate offsets to keep balance.
      const attempt = await drop(floor % 2 ? .3 : -.3, 'success')
      const snapshot = await renderedLanding(attempt)
      assert.equal(snapshot.floor, floor)
      assert(snapshot.counts.length > 0 && snapshot.counts.every(count => count === floor + 1), JSON.stringify(snapshot))
      assert.equal(snapshot.scale, 1)
      assert.equal(snapshot.visible, true)
      snapshot.positions.forEach((y, i) => assert(Math.abs(y - (.675 + i * 1.35)) < .0001))
      snapshots.push(snapshot)
    }
    await page.getByRole('button', { name: 'Построить ещё раз' }).waitFor({ timeout: 30000 })
    await page.waitForFunction(() => document.activeElement?.classList.contains('holo-card'))
    assert.equal(await page.locator('.postcard-controls :is(button, a) svg').count(), 0)
    const sizes = await page.locator('.postcard-controls > :is(button, a)').evaluateAll(controls => controls.map(control => getComputedStyle(control).fontSize))
    assert.deepEqual(sizes, ['16px', '16px'])
    if (run === 0) {
      assert.equal(await page.locator('.holo-detail').count(), 0)
      const preview = await page.locator('.holo-artwork').evaluate(async image => {
        await image.decode()
        return image.src.startsWith('data:image/webp;') && image.naturalWidth >= 400
      })
      assert(preview)
      releaseDetail()
      const dimensions = await page.locator('.holo-detail').evaluate(async image => {
        await image.decode()
        return [image.naturalWidth, image.naturalHeight]
      })
      assert.equal(attempts, 2)
      const save = page.getByRole('link', { name: 'Сохранить открытку' })
      const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
      const artwork = await save.getAttribute('href')
      const original = await readFile(`public${artwork}`)
      assert.deepEqual(await readFile(await download.path()), original)
      const { sourceSize, displaySize } = await page.evaluate(async () => {
        const { findGreeting } = await import('/src/game/greetings.ts')
        const greeting = findGreeting(window.game.getState().greetingId)
        const display = greeting.displaySize ?? greeting
        return { sourceSize: [greeting.width, greeting.height], displaySize: [display.width, display.height] }
      })
      assert.deepEqual([original.readUInt32BE(16), original.readUInt32BE(20)], sourceSize)
      assert.deepEqual(dimensions, displaySize)
      const ratios = await page.locator('.holo-artwork').evaluate(async image => {
        await image.decode()
        return [image.clientWidth / image.clientHeight, image.naturalWidth / image.naturalHeight]
      })
      assert(Math.abs(ratios[0] - ratios[1]) < .01)
      const foil = page.locator('.holo-foil')
      const readFoil = () => foil.evaluate(canvas => {
        const gl = canvas.getContext('webgl')
        const pixels = new Uint8Array(canvas.width * 4)
        gl.readPixels(0, canvas.height >> 1, canvas.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return {
          opaque: pixels.every((value, i) => i % 4 !== 3 || value === 255),
          colors: Array.from(pixels.filter((_, i) => i % 4 !== 3)),
        }
      })
      // The original foil composites the photo in WebGL. Active pixels must be
      // opaque so the browser cannot accidentally brighten a translucent layer.
      const hitArea = page.locator('.holo-hit-area')
      const bounds = await hitArea.boundingBox()
      assert(bounds)
      const sweeps = []
      for (const direction of [-1, 1]) {
        await hitArea.hover({ position: { x: bounds.width * (.5 + direction * .27), y: bounds.height / 2 } })
        await page.waitForFunction(direction => {
          const transform = document.querySelector('.holo-card').style.transform
          const angle = Number(transform.match(/rotateY\(([^)]+)deg\)/)?.[1])
          const scale = Number(transform.match(/scale\(([^)]+)\)/)?.[1])
          return direction * angle > 4 && scale > 1.024
        }, direction)
        const layer = await readFoil()
        assert(layer.opaque)
        sweeps.push(layer.colors)
      }
      const changed = sweeps[0].filter((value, index) => Math.abs(value - sweeps[1][index]) > 12)
      assert(changed.length > sweeps[0].length * .04, 'The foil should move across the artwork')
      await page.mouse.move(0, 0)
      assert.equal(await page.locator('.postcard-status').count(), 0)
      assert.equal(page.url(), url)
      assert.equal(await page.getByText('Открытка сохранена', { exact: false }).count(), 0)
      const viewport = page.viewportSize()
      await page.setViewportSize({ width: 320, height: 256 })
      const compactCard = await page.locator('.holo-scene').boundingBox()
      assert(compactCard && compactCard.height > 100)
      assert.equal(await page.locator('.holo-hit-area').evaluate(el => getComputedStyle(el).touchAction), 'pan-y')
      const replay = page.getByRole('button', { name: 'Построить ещё раз' })
      await replay.scrollIntoViewIfNeeded()
      const replayBounds = await replay.boundingBox()
      assert(replayBounds && replayBounds.y >= 0 && replayBounds.y + replayBounds.height <= 256)
      await page.setViewportSize(viewport)
    }
    const cardFocus = await page.locator('.holo-card').evaluate(element => {
      const shadow = getComputedStyle(element).boxShadow
      element.focus(); const style = getComputedStyle(element)
      return { outline: style.outlineStyle, unchangedShadow: style.boxShadow === shadow, shadow: style.boxShadow }
    })
    assert.equal(cardFocus.outline, 'none')
    assert.equal(cardFocus.unchangedShadow, true)
    assert(!cardFocus.shadow.includes('36, 91, 243'))
    // Reproduce replay after the entire scene has shrunk and become hidden.
    await page.waitForFunction(() => !window.three.getState().scene.getObjectByName('Finished house to postcard').visible)
    await page.waitForFunction(() => window.three.getState().frameloop === 'demand')
    await page.getByRole('button', { name: 'Построить ещё раз' }).click()
    await page.waitForFunction(() => window.three.getState().frameloop === 'always')
    console.log(`Completed physical run ${run + 1}: ${targetFloors} floors and delayed replay`)
  }
  assert.equal((await renderedLanding(await drop(0, 'perfect'))).floor, 1)
  const heartPaths = page.locator('.lives svg path')
  const readHearts = () => heartPaths.evaluateAll(paths => paths.map(path => ({
    shape: path.getAttribute('d'), fill: getComputedStyle(path).fill,
  })))
  const fullHearts = await readHearts()
  assert.equal(fullHearts.length, 3)
  assert(fullHearts.every(heart => heart.shape && heart.fill !== 'none'))
  for (let miss = 1; miss <= 3; miss++) {
    await drop(3, 'fail')
    await page.getByRole('status', { name: `Осталось жизней: ${3 - miss} из 3` }).waitFor()
    assert.deepEqual(await readHearts(), fullHearts.map((heart, index) => ({
      ...heart, fill: index < 3 - miss ? heart.fill : 'none',
    })))
  }
  await page.waitForFunction(() => window.game.getState().currentFloor === 0 && window.game.getState().mistakes === 0 && window.game.getState().phase === 'swinging')
  assert.deepEqual(await readHearts(), fullHearts)
  for (let floor = 0; floor < 5; floor++) {
    await drop(1.116, floor === 4 ? 'collapse' : 'success')
    if (floor === 3) {
      await balanceMeter.locator('svg').waitFor()
      await checkBalanceBadge(true)
    }
  }
  await page.waitForFunction(() => window.game.getState().currentFloor === 0 && window.game.getState().phase === 'swinging', null, { timeout: 15000 })
  assert.equal((await renderedLanding(await drop(0, 'perfect'))).floor, 1)
  const diagnostics = await page.evaluate(() => ({ motionErrors: window.motionErrors, renderErrors: window.renderErrors, renderedFrames: window.renderedFrames, frames: window.frames, transitions: window.transitions, longTasks: window.longTasks, interiors: window.interiorCoverage, error: window.game.getState().error }))
  if (await page.evaluate(() => document.documentElement.dataset.sceneLighting === 'relit')) {
    const layouts = ['InteriorLounge', 'InteriorMeeting', 'InteriorOffice'].sort()
    assert.deepEqual([...diagnostics.interiors.hanging].sort(), layouts)
    assert.deepEqual([...diagnostics.interiors.placed].sort(), layouts)
    assert.equal(diagnostics.interiors.collapse, true)
  }
  assert.deepEqual(diagnostics.motionErrors, [])
  assert.deepEqual(diagnostics.renderErrors, [])
  assert.equal(diagnostics.error, null)
  assert.deepEqual(errors, [])
  const sorted = diagnostics.frames.map(frame => frame.duration).sort((a, b) => a - b)
  const report = { snapshots, ...diagnostics, errors, median: sorted[Math.floor(sorted.length * .5)], p95: sorted[Math.floor(sorted.length * .95)] }
  await writeFile(process.env.GAME_REPORT || '/tmp/ida-runtime-report.json', JSON.stringify(report, null, 2))
  const viewport = page.viewportSize()
  await page.close()
  const stalled = await browser.newPage({ viewport })
  const reloadErrors = []
  stalled.on('pageerror', error => reloadErrors.push(error.message))
  let requests = 0
  await stalled.route(/\/winter-site(?:-[\w-]+)?\.glb(?:\?.*)?$/, route => {
    // Vite imports the URL as a JS module before Three fetches the actual model.
    if (route.request().resourceType() !== 'fetch' || ++requests > 1) return route.continue()
  })
  await stalled.goto(url)
  await stalled.getByText('Загрузка заняла слишком много времени.', { exact: false }).waitFor({ timeout: 40_000 })
  await stalled.getByRole('button', { name: 'Открыть заново' }).click()
  try {
    await stalled.getByRole('button', { name: 'Начать строительство' }).waitFor({ timeout: 40_000 })
  } catch (error) {
    const state = await stalled.locator('.game-shell').getAttribute('data-state', { timeout: 1000 }).catch(() => null)
    console.error(JSON.stringify({ reloadState: state, modelRequests: requests, reloadErrors }))
    throw error
  }
  assert(requests >= 2)
  console.log(JSON.stringify({ placedFloors: snapshots.length, misses: 3, collapses: 1, errors, motionErrors: diagnostics.motionErrors.length, renderErrors: diagnostics.renderErrors.length, renderedFrames: diagnostics.renderedFrames, median: report.median, p95: report.p95 }))
} catch (error) {
  if (!page.isClosed()) {
    const state = await page.evaluate(() => {
      const game = window.game?.getState()
      return game && { state: game.state, phase: game.phase, floor: game.currentFloor, attempt: game.attemptId }
    }).catch(() => null)
    console.error(JSON.stringify({ state, errors }))
  }
  throw error
} finally {
  await browser.close()
}
