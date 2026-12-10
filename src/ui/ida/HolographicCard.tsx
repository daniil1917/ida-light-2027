import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Greeting } from '../../game/greetings'
import { useGameStore } from '../../game/store'
import { watchTelegramOrientation } from '../../telegram/orientation'
import { holographicEffect } from './holographicEffect'

export function HolographicCard({ greeting }: { greeting: Greeting }) {
  const scene = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null), image = useRef<HTMLImageElement>(null)
  const effect = useRef<ReturnType<typeof holographicEffect> | null>(null)
  const reduced = !!useReducedMotion()
  const paused = useGameStore(s => s.paused)
  const telegram = useGameStore(s => s.telegramStatus === 'connected')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!scene.current || !card.current || !canvas.current || !image.current || failed) return
    const controller = holographicEffect(scene.current, card.current, canvas.current, image.current, reduced)
    effect.current = controller
    controller.setPaused(useGameStore.getState().paused)
    return () => { controller.dispose(); effect.current = null }
  }, [greeting.artwork, reduced, failed])
  useEffect(() => { effect.current?.setPaused(paused) }, [paused])
  useEffect(() => {
    const controller = effect.current
    if (!controller || !telegram || paused || reduced || document.hidden) return
    const tracker = new AbortController()
    void watchTelegramOrientation(controller.setDeviceOrientation, tracker.signal).catch(() => {
      // Touch and keyboard still work if the host cannot supply motion data.
    })
    return () => tracker.abort()
  }, [greeting.artwork, failed, paused, reduced, telegram])
  return <div className="holo-scene" data-artwork-failed={failed || undefined} ref={scene}
    style={{ '--postcard-aspect': greeting.width / greeting.height } as CSSProperties}>
    <article className="holo-card" ref={card} tabIndex={0} aria-label="Новогодняя голографическая открытка" aria-describedby="postcard-instructions">
      <div className="holo-surface">
        {failed ? <div className="postcard-fallback"><p>{greeting.title}</p><p>{greeting.text}</p><button type="button" onClick={() => setFailed(false)}>Загрузить открытку</button></div>
          : <img ref={image} className="holo-artwork" src={greeting.artwork} width={greeting.width} height={greeting.height} alt={greeting.alt} draggable={false} onError={() => setFailed(true)} />}
        <canvas ref={canvas} className="holo-foil" aria-hidden="true" />
      </div>
    </article>
    {!failed && <div className="holo-hit-area" aria-hidden="true" />}
    <p className="sr-only" id="postcard-instructions">Открытку можно наклонять движением телефона, пальцем, курсором или клавишами со стрелками. Escape возвращает её в исходное положение.</p>
  </div>
}
