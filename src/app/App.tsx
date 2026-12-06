import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { AnimatePresence, MotionConfig } from 'motion/react'
import { TelegramProvider } from '../telegram/TelegramProvider'
import { useGameStore } from '../game/store'
import { releaseDisplayedFloor } from '../game/swing'
import { GAME_CONFIG } from '../game/gameConfig'
import { detectPerformanceMode } from './performanceConfig'
import { IntroScreen } from '../ui/IntroScreen'
import { GameHUD } from '../ui/GameHUD'
import { LoadingScreen } from '../ui/ida/LoadingScreen'
import { ErrorScreen } from '../ui/ida/ErrorScreen'
import { UnsupportedDevice } from '../ui/ida/UnsupportedDevice'
import { SoundToggle } from '../ui/ida/SoundToggle'
import { PauseToggle } from '../ui/ida/PauseToggle'
import { AudioProvider } from '../audio/AudioProvider'
import { useCelebrationStore } from '../effects/celebrationStore'
import { ConfettiLayer } from '../effects/ConfettiLayer'
import { isFinalState } from '../game/types'
import { collapseDurationMs } from '../game/stability'
import { publicAsset } from './publicAsset'

const GameCanvas = lazy(() => import('../scene/GameCanvas'))
const GreetingCard = lazy(() => import('../ui/ida/GreetingCard'))
const DebugPanel = import.meta.env.DEV ? lazy(() => import('../ui/DebugPanel')) : null

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch { return false }
}
const webGLSupported = supportsWebGL()

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) {
    console.error('Ida game failed:', error)
    useGameStore.getState().reportError(import.meta.env.DEV ? `Ошибка сцены: ${error.message}` : 'Не удалось загрузить игру. Проверь соединение и открой её снова.')
  }
  render() { return this.state.failed ? null : this.props.children }
}

function GameLifecycle() {
  const phase = useGameStore(s => s.phase)
  const state = useGameStore(s => s.state)
  const attemptId = useGameStore(s => s.attemptId)
  const paused = useGameStore(s => s.paused)
  const mistakes = useGameStore(s => s.mistakes)
  const collapse = useGameStore(s => s.collapse)
  const floors = useGameStore(s => s.floors)
  const floorDelay = useRef<{ attemptId: number; remaining: number } | null>(null)
  useEffect(() => {
    if (state !== 'loading' || !webGLSupported) return
    const timeout = window.setTimeout(() => {
      const game = useGameStore.getState()
      if (game.state === 'loading') game.reportError('Загрузка заняла слишком много времени. Проверь соединение и открой игру заново.')
    }, 30_000)
    return () => window.clearTimeout(timeout)
  }, [state])
  useEffect(() => {
    if (state !== 'playing' || paused || !['fail', 'success', 'perfect', 'collapse'].includes(phase)) return
    if (floorDelay.current?.attemptId !== attemptId) {
      const retryDelay = mistakes >= GAME_CONFIG.maxLives ? GAME_CONFIG.restartDelayMs : GAME_CONFIG.retryDelayMs
      const remaining = phase === 'collapse' && collapse ? collapseDurationMs(floors, collapse)
        : phase === 'fail' ? retryDelay : GAME_CONFIG.successDelayMs
      floorDelay.current = { attemptId, remaining }
    }
    const delay = floorDelay.current
    const startedAt = performance.now()
    const timer = window.setTimeout(() => useGameStore.getState().nextFloor(attemptId), delay.remaining)
    return () => {
      window.clearTimeout(timer)
      delay.remaining = Math.max(0, delay.remaining - (performance.now() - startedAt))
    }
  }, [phase, state, attemptId, paused, mistakes, floors, collapse])
  useEffect(() => { useGameStore.setState({ performanceMode: detectPerformanceMode() }) }, [])
  return null
}

function Snowfall({ boosted }: { boosted: boolean }) {
  const paused = useGameStore(s => s.paused)
  return <div className="snowfall" aria-hidden="true" data-paused={paused} data-boosted={boosted} />
}

export default function App({ LoadingView = LoadingScreen, skipIntro = false, pastel = false, relitAssets }: {
  LoadingView?: ComponentType<{ onReady: () => void }>
  skipIntro?: boolean
  pastel?: boolean
  relitAssets?: string[]
}) {
  const state = useGameStore(s => s.state)
  const error = useGameStore(s => s.error)
  const sessionId = useGameStore(s => s.sessionId)
  const cinematic = useCelebrationStore()
  const [openingComplete, setOpeningComplete] = useState(false)
  const completeOpening = useCallback(() => {
    const game = useGameStore.getState()
    if (game.state !== 'intro') return
    if (skipIntro) game.start()
    setOpeningComplete(true)
  }, [skipIntro])
  const playing = state === 'playing' || state === 'tutorial'
  const loading = state === 'loading' || (state === 'intro' && LoadingView !== LoadingScreen && !openingComplete)
  const sceneArea = useRef<HTMLDivElement>(null)
  useEffect(() => { if (playing) sceneArea.current?.focus({ preventScroll: true }) }, [playing])
  return <MotionConfig reducedMotion="user"><TelegramProvider /><GameLifecycle /><AudioProvider />
    <main className="game-shell" aria-label="Построй 2027" data-state={state} data-scene-palette={pastel ? 'pastel' : undefined}>
      <div className="winter-backdrop" aria-hidden="true" />
      <div ref={sceneArea} className="scene-area" role={playing ? 'button' : undefined} tabIndex={playing ? 0 : -1}
        aria-label={playing ? 'Установить этаж' : 'Архитектурная 3D-сцена'}
        onPointerDown={playing ? event => { if (event.button === 0) releaseDisplayedFloor() } : undefined}
        onClick={playing ? event => { if (event.detail === 0) releaseDisplayedFloor() } : undefined}
        onKeyDown={e => { if (playing && !e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); releaseDisplayedFloor() } }}>
        {webGLSupported && state !== 'error' && <SceneErrorBoundary><Suspense fallback={null}><GameCanvas pastel={pastel} relitAssets={relitAssets} openingCovered={loading && LoadingView !== LoadingScreen} /></Suspense></SceneErrorBoundary>}
      </div>
      <Snowfall boosted={!cinematic.reduced && ['snow', 'confetti', 'ready'].includes(cinematic.phase)} />
      <header className="brand-header" inert={loading || state === 'error' || !webGLSupported}><img className="brand-logo" src={publicAsset('branding/ida-logo.svg')} alt="Ида Лайт" width="132" height="21" />
        <div className="header-actions"><span className="brand-year">2027</span><PauseToggle /><SoundToggle /></div></header>
      {!webGLSupported ? <UnsupportedDevice /> : <AnimatePresence initial={false} mode="sync">
        {loading && <LoadingView key="loading" onReady={completeOpening} />}
        {state === 'intro' && !loading && <IntroScreen key="intro" />}
        {playing && <GameHUD key="game" />}
        {state === 'greeting' && <SceneErrorBoundary key="greeting"><Suspense fallback={<p className="sr-only" role="status">Готовим пожелание…</p>}><GreetingCard /></Suspense></SceneErrorBoundary>}
        {state === 'error' && <ErrorScreen key="error" message={error ?? 'Открой игру снова.'} />}
      </AnimatePresence>}
      {isFinalState(state) && !cinematic.reduced && <ConfettiLayer key={sessionId} />}
      {DebugPanel && new URLSearchParams(location.search).has('debug') && <Suspense fallback={null}><DebugPanel /></Suspense>}
    </main>
  </MotionConfig>
}
