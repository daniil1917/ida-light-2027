import { useEffect, useState } from 'react'
import { publicAsset } from '../../app/publicAsset'
import type { Greeting } from '../../game/greetings'

// GreetingCard is loaded before play. Even offline, every win has a complete picture.
const previews = import.meta.glob<string>('./previews/{wishes-come-true,new-heights,happy-moments,warm-home}.webp', {
  eager: true, import: 'default', query: '?inline',
})

async function fetchPostcard(id: string, signal: AbortSignal, retry: boolean) {
  const response = await fetch(publicAsset(`postcards/${id}.webp`), {
    signal, cache: retry ? 'reload' : 'default',
  })
  if (response.status !== 200) throw new Error('Postcard unavailable')
  const blob = await response.blob()
  // Truncated images can still have dimensions and decode partial rows.
  // RIFF stores the complete WebP file size minus its first eight bytes.
  const header = new DataView(await blob.slice(0, 12).arrayBuffer())
  if (header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57454250 ||
      header.getUint32(4, true) + 8 !== blob.size) throw new Error('Incomplete WebP')
  return blob
}

export function usePostcard(greeting: Greeting | undefined) {
  const preview = previews[`./previews/${greeting?.id}.webp`]
  const [detail, setDetail] = useState<{ id: string; src: string }>()
  useEffect(() => {
    if (!greeting) return
    const { id } = greeting
    const { width, height } = greeting.displaySize ?? greeting
    let disposed = false
    let src: string | undefined
    let request: AbortController | undefined
    let retry: number | undefined
    let attempts = 0

    async function load() {
      if (disposed || request || src) return
      window.clearTimeout(retry)
      const controller = new AbortController()
      request = controller
      const timeout = window.setTimeout(() => controller.abort(), 20_000)
      try {
        const blob = await fetchPostcard(id, controller.signal, ++attempts > 1)
        if (disposed) return
        src = URL.createObjectURL(blob)
        const image = new Image()
        image.src = src
        await image.decode()
        if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('Unexpected artwork size')
        if (!disposed) setDetail({ id, src })
      } catch {
        if (src) URL.revokeObjectURL(src)
        src = undefined
        if (!disposed && attempts < 3) retry = window.setTimeout(load, attempts * 1500)
      } finally {
        window.clearTimeout(timeout)
        request = undefined
      }
    }

    // Decode the embedded image during the house finale, independently of the network.
    const thumbnail = new Image()
    thumbnail.src = preview
    void thumbnail.decode().catch(() => {})
    queueMicrotask(load)
    window.addEventListener('online', load)
    return () => {
      disposed = true
      window.removeEventListener('online', load)
      window.clearTimeout(retry)
      request?.abort()
      if (src) URL.revokeObjectURL(src)
    }
  }, [greeting, preview])

  return { preview, detail: detail && detail.id === greeting?.id ? detail.src : undefined }
}
