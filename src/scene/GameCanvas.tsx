import { Suspense } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { MAX_QUALITY, renderDpr } from '../app/performanceConfig'
import { useGameStore } from '../game/store'
import { GameScene } from './GameScene'
import { useEffect } from 'react'
import { DefaultLoadingManager } from 'three'
import { useAssetLoading } from '../assets/loadingStore'
import { useCelebrationStore } from '../effects/celebrationStore'
import { prepareUISound } from '../audio/ui-sounds.js'

function RenderResolution() {
  const mode = useGameStore(s => s.performanceMode)
  const size = useThree(s => s.size)
  const setDpr = useThree(s => s.setDpr)
  const clock = useThree(s => s.clock)
  const paused = useGameStore(s => s.paused)
  useEffect(() => { setDpr(renderDpr(mode, MAX_QUALITY, devicePixelRatio, size.width, size.height)) }, [mode, size.width, size.height, setDpr])
  // A demand-rendered pause must not become a large physics step on resume.
  useEffect(() => { if (!paused) clock.getDelta() }, [paused, clock])
  return null
}

export default function GameCanvas({ pastel, relitAssets, openingCovered }: { pastel: boolean; relitAssets?: string[]; openingCovered: boolean }) {
  const mode = useGameStore(s => s.performanceMode)
  const paused = useGameStore(s => s.paused)
  const greetingSession = useGameStore(s => s.state === 'greeting' ? s.sessionId : null)
  const hiddenSceneSession = useCelebrationStore(s => s.hiddenSceneSession)
  const sceneHidden = greetingSession !== null && greetingSession === hiddenSceneSession
  const initialDpr = renderDpr(mode, MAX_QUALITY, devicePixelRatio, Math.min(innerWidth, 600), innerHeight)
  useEffect(() => {
    const previous = DefaultLoadingManager.onProgress
    DefaultLoadingManager.onProgress = (url, loaded, total) => {
      previous?.(url, loaded, total)
      useAssetLoading.setState(s => ({ progress: Math.max(s.progress, Math.min(99, Math.round(loaded / total * 100))) }))
    }
    // Audio output initialization can block the first tap on a cold browser.
    const audioWarmup = window.setTimeout(() => {
      const { soundEnabled, state } = useGameStore.getState()
      if (soundEnabled && state === 'loading') prepareUISound()
    }, 0)
    return () => {
      window.clearTimeout(audioWarmup)
      DefaultLoadingManager.onProgress = previous
    }
  }, [])
  return <Canvas dpr={initialDpr} shadows={false} frameloop={paused || sceneHidden || openingCovered ? 'demand' : 'always'}
    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
    <RenderResolution />
    <Suspense fallback={null}><GameScene pastel={pastel} relitAssets={relitAssets} /></Suspense>
  </Canvas>
}
