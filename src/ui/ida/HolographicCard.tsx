import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Greeting } from '../../game/greetings'
import { useGameStore } from '../../game/store'
import { watchTelegramOrientation } from '../../telegram/orientation'
import { holographicEffect, takePostcardCanvas } from './holographicEffect'

export function HolographicCard({ greeting, preview, detail, visible, prepareDetail }: {
  greeting: Greeting; preview: string; detail?: string; visible: boolean; prepareDetail: boolean
}) {
  const scene = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null), foilHost = useRef<HTMLSpanElement>(null), image = useRef<HTMLImageElement>(null)
  const detailImage = useRef<HTMLImageElement>(null)
  const effect = useRef<ReturnType<typeof holographicEffect> | null>(null)
  const reduced = !!useReducedMotion()
  const paused = useGameStore(s => s.paused)
  const telegram = useGameStore(s => s.telegramStatus === 'connected')
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null)
  const artwork = failedArtwork === greeting.artwork ? detail : preview
  const failed = !artwork
  // Hide the previous foil before the browser paints a replacement image.
  useLayoutEffect(() => {
    if (canvas.current) canvas.current.hidden = true
  }, [artwork, failed])
  useEffect(() => {
    if (!scene.current || !card.current || !foilHost.current || !image.current || failed) return
    const foil = canvas.current ??= takePostcardCanvas()
    foil.className = 'holo-foil'
    foil.setAttribute('aria-hidden', 'true')
    foilHost.current.append(foil)
    const controller = holographicEffect(scene.current, card.current, foil, image.current, reduced, true)
    effect.current = controller
    return () => {
      foil.remove(); controller.dispose(); effect.current = null
      queueMicrotask(() => { if (!foil.isConnected && canvas.current === foil) canvas.current = null })
    }
  }, [artwork, reduced, failed])
  // Motion sensors can follow the phone during the entrance while the controls are inert.
  useEffect(() => { effect.current?.setPaused(paused || !visible) }, [paused, visible, artwork, reduced, failed])
  useEffect(() => {
    if (prepareDetail && detailImage.current) effect.current?.setArtwork(detailImage.current)
  }, [prepareDetail, detail, artwork, reduced, failed])
  useEffect(() => {
    const controller = effect.current
    if (!controller || !visible || !telegram || paused || reduced || document.hidden) return
    const tracker = new AbortController()
    void watchTelegramOrientation(controller.setDeviceOrientation, tracker.signal).catch(() => {
      // Touch and keyboard still work if the host cannot supply motion data.
    })
    return () => tracker.abort()
  }, [artwork, failed, visible, paused, reduced, telegram])
  return <div className="holo-scene" data-artwork-failed={failed || undefined} ref={scene}
    style={{ '--postcard-aspect': greeting.width / greeting.height } as CSSProperties}>
    <article className="holo-card" ref={card} tabIndex={0} aria-label="Новогодняя голографическая открытка" aria-describedby="postcard-instructions">
      <div className="holo-surface">
        {failed ? <div className="postcard-fallback"><p>{greeting.title}</p><p>{greeting.text}</p><button type="button" className="winter-glass glass-action" onClick={() => setFailedArtwork(null)}>Загрузить открытку</button></div>
          : <img key={greeting.id} ref={image} className="holo-artwork" src={artwork} decoding="async" width={greeting.width} height={greeting.height} alt={greeting.alt} draggable={false} onError={() => setFailedArtwork(greeting.artwork)} />}
        {detail && artwork !== detail && <img ref={detailImage} className="holo-detail" src={detail} decoding="async" alt="" draggable={false}
          onLoad={event => { if (prepareDetail) effect.current?.setArtwork(event.currentTarget) }} />}
        <span ref={foilHost} aria-hidden="true" style={{ display: 'contents' }} />
      </div>
    </article>
    {!failed && <div className="holo-hit-area" aria-hidden="true" />}
    <p className="sr-only" id="postcard-instructions">Открытку можно наклонять движением телефона, пальцем, курсором или клавишами со стрелками. Escape возвращает её в исходное положение.</p>
  </div>
}
