import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Greeting } from '../../game/greetings'
import { useGameStore } from '../../game/store'
import { watchTelegramOrientation } from '../../telegram/orientation'
import { holographicEffect } from './holographicEffect'

export function HolographicCard({ greeting, preview, detail }: { greeting: Greeting; preview: string; detail?: string }) {
  const scene = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null), image = useRef<HTMLImageElement>(null)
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
    if (!scene.current || !card.current || !canvas.current || !image.current || failed) return
    const fullImage = detailImage.current
    const source = fullImage?.complete && fullImage.naturalWidth ? fullImage : image.current
    const controller = holographicEffect(scene.current, card.current, canvas.current, source, reduced)
    effect.current = controller
    controller.setPaused(useGameStore.getState().paused)
    return () => { controller.dispose(); effect.current = null }
  }, [artwork, reduced, failed])
  useEffect(() => { effect.current?.setPaused(paused) }, [paused])
  useEffect(() => {
    const controller = effect.current
    if (!controller || !telegram || paused || reduced || document.hidden) return
    const tracker = new AbortController()
    void watchTelegramOrientation(controller.setDeviceOrientation, tracker.signal).catch(() => {
      // Touch and keyboard still work if the host cannot supply motion data.
    })
    return () => tracker.abort()
  }, [artwork, failed, paused, reduced, telegram])
  return <div className="holo-scene" data-artwork-failed={failed || undefined} ref={scene}
    style={{ '--postcard-aspect': greeting.width / greeting.height } as CSSProperties}>
    <article className="holo-card" ref={card} tabIndex={0} aria-label="Новогодняя голографическая открытка" aria-describedby="postcard-instructions">
      <div className="holo-surface">
        {failed ? <div className="postcard-fallback"><p>{greeting.title}</p><p>{greeting.text}</p><button type="button" className="winter-glass glass-action" onClick={() => setFailedArtwork(null)}>Загрузить открытку</button></div>
          : <img key={greeting.id} ref={image} className="holo-artwork" src={artwork} decoding="sync" width={greeting.width} height={greeting.height} alt={greeting.alt} draggable={false} onError={() => setFailedArtwork(greeting.artwork)} />}
        {detail && artwork !== detail && <img ref={detailImage} className="holo-detail" src={detail} alt="" draggable={false}
          onLoad={event => effect.current?.setArtwork(event.currentTarget)} />}
        {/* Keep one WebGL context when replacing the artwork. */}
        <canvas ref={canvas} className="holo-foil" aria-hidden="true" />
      </div>
    </article>
    {!failed && <div className="holo-hit-area" aria-hidden="true" />}
    <p className="sr-only" id="postcard-instructions">Открытку можно наклонять движением телефона, пальцем, курсором или клавишами со стрелками. Escape возвращает её в исходное положение.</p>
  </div>
}
