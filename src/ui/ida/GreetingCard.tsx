import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useGameStore } from '../../game/store'
import { findGreeting } from '../../game/greetings'
import { audioManager } from '../../audio/AudioManager'
import { requestTelegramDownload } from '../../telegram/telegram'
import { IdaButton } from './IdaButton'
import { usePostcard } from './usePostcard'
import { HolographicCard } from './HolographicCard'

export default function GreetingCard() {
  const id = useGameStore(s => s.greetingId)
  const telegram = useGameStore(s => s.telegramStatus === 'connected')
  const reduced = !!useReducedMotion()
  const greeting = findGreeting(id)
  const visible = useGameStore(s => s.state === 'greeting')
  const postcard = usePostcard(greeting)
  const [ready, setReady] = useState(reduced)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const saveRequest = useRef<AbortController | null>(null)
  const fallbackFile = useRef<File | null>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (visible && ready) panel.current?.querySelector<HTMLElement>('.holo-card')?.focus({ preventScroll: true })
  }, [ready, visible])
  useEffect(() => () => saveRequest.current?.abort(), [])
  if (!visible || !greeting) return null
  const fileName = `ida-light-2027-${greeting.id}.png`
  const artwork = greeting.artwork

  async function saveInTelegram() {
    if (saveRequest.current) return
    const controller = new AbortController()
    const { signal } = controller
    saveRequest.current = controller
    setSaving(true)
    setSaveError(false)
    try {
      if (!fallbackFile.current) {
        const result = await requestTelegramDownload(artwork, fileName, signal)
        if (result !== 'unavailable' || signal.aborted) return
        const response = await fetch(artwork, { signal })
        if (!response.ok) throw new Error('Postcard unavailable')
        fallbackFile.current = new File([await response.blob()], fileName, { type: 'image/png' })
      }
      if (signal.aborted) return
      const file = fallbackFile.current
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        // A blob download keeps older clients from navigating to the PNG's web URL.
        const href = URL.createObjectURL(file)
        const link = document.createElement('a')
        link.href = href
        link.download = fileName
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(href), 30_000)
      }
    } catch (error) {
      if (!signal.aborted && !(error instanceof Error && error.name === 'AbortError')) setSaveError(true)
    } finally {
      saveRequest.current = null
      if (!signal.aborted) setSaving(false)
    }
  }

  return <motion.section ref={panel} className="postcard-overlay" aria-labelledby="greeting-heading"
    initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduced ? 0 : .35 }}>
    <h1 className="sr-only" id="greeting-heading">Твоя новогодняя открытка</h1>
    <div className="postcard-layout">
      <div className="postcard-display">
        <motion.div className="postcard-entrance" inert={!ready} initial={{ opacity: 0, y: reduced ? 0 : 28, scale: reduced ? 1 : .88, rotate: reduced ? 0 : -3 }}
          animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
          transition={{ delay: reduced ? 0 : .22, duration: reduced ? 0 : .78, ease: [.16, 1, .3, 1] }}
          onAnimationComplete={() => setReady(true)}>
          <HolographicCard greeting={greeting} {...postcard} />
        </motion.div>
      </div>
      <motion.div className="postcard-controls" inert={!ready} initial={{ opacity: 0, y: reduced ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : .65, duration: reduced ? 0 : .35 }}>
        {telegram
          ? <IdaButton aria-busy={saving} disabled={saving} onClick={saveInTelegram}>Сохранить открытку</IdaButton>
          : <IdaButton type={undefined} asChild><a href={artwork} download={fileName}>Сохранить открытку</a></IdaButton>}
        <IdaButton variant="secondary" className="postcard-replay" onClick={() => { audioManager.userGesture('tap'); useGameStore.getState().start() }}>Построить ещё раз</IdaButton>
        {saveError && <p className="postcard-status winter-glass" role="status">Не&nbsp;удалось скачать. Попробуй&nbsp;ещё&nbsp;раз.</p>}
      </motion.div>
    </div>
  </motion.section>
}
