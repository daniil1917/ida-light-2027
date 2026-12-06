import { useEffect, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { publicAsset } from '../../src/app/publicAsset'
import { useAssetLoading } from '../../src/assets/loadingStore'
import { useGameStore } from '../../src/game/store'
import './progress-loader.css'

const fillMs = 240

export function ProgressLoader({ onReady }: { onReady: () => void }) {
  const ready = useGameStore(s => s.state === 'intro')
  const assets = useAssetLoading(s => s.progress)
  const reduced = useReducedMotion()
  // Keep the last few percent for shader warmup and the scene's ready signal.
  const progress = ready ? 100 : Math.min(94, Math.round(assets * .95))

  useEffect(() => {
    if (!ready) return
    if (reduced) {
      onReady()
      return
    }
    const timer = window.setTimeout(onReady, fillMs + 70)
    return () => window.clearTimeout(timer)
  }, [ready, reduced, onReady])

  const style = { '--loading-offset': `${progress - 100}%`, '--loading-fill-time': `${fillMs}ms` } as CSSProperties
  return <motion.div className="progress-loader" style={style} initial={false}
    exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .22, ease: 'easeOut' }}>
    <div className="progress-loader-content">
      <img className="progress-loader-logo" src={publicAsset('branding/ida-logo.svg')} alt="Ида Лайт" width="132" height="21" />
      <div className="progress-loader-track" role="progressbar" aria-label="Загрузка игры"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <div className="progress-loader-fill" />
      </div>
    </div>
  </motion.div>
}
