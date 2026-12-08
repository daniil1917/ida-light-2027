import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestTelegramDownload } from './telegram'

const sdk = vi.hoisted(() => ({
  ifAvailable: vi.fn(),
  AccessDeniedError: class extends Error {},
}))
vi.mock('@tma.js/sdk', () => ({ downloadFile: sdk, AccessDeniedError: sdk.AccessDeniedError }))

const origin = 'https://example.com'
const artwork = '/ida-light-2027/postcards/vintage-rates.png'
const fileName = 'ida-light-2027-vintage-rates.png'

afterEach(() => { vi.unstubAllGlobals(); sdk.ifAvailable.mockReset() })

describe('Telegram postcard download', () => {
  it('passes the public PNG and filename to Telegram, without launch parameters', async () => {
    vi.stubGlobal('window', { location: new URL(`${origin}/ida-light-2027/#tgWebAppData=private`) })
    sdk.ifAvailable.mockReturnValue({ ok: true, data: Promise.resolve() })
    const { signal } = new AbortController()
    await expect(requestTelegramDownload(artwork, fileName, signal)).resolves.toBe('started')
    expect(sdk.ifAvailable).toHaveBeenCalledWith(origin + artwork, fileName, { abortSignal: signal, timeout: 30_000 })
  })

  it('declines external files and supports clients without the native action', async () => {
    vi.stubGlobal('window', { location: new URL(origin) })
    sdk.ifAvailable.mockReturnValue({ ok: false })
    const { signal } = new AbortController()
    await expect(requestTelegramDownload('https://other.example/postcard.png', fileName, signal)).resolves.toBe('unavailable')
    expect(sdk.ifAvailable).not.toHaveBeenCalled()
    await expect(requestTelegramDownload(artwork, fileName, signal)).resolves.toBe('unavailable')
  })

  it('treats native cancellation as a normal result and skips an aborted request', async () => {
    vi.stubGlobal('window', { location: new URL(origin) })
    sdk.ifAvailable.mockImplementation(() => ({ ok: true, data: Promise.reject(new sdk.AccessDeniedError()) }))
    const controller = new AbortController()
    await expect(requestTelegramDownload(artwork, fileName, controller.signal)).resolves.toBe('cancelled')
    controller.abort()
    await expect(requestTelegramDownload(artwork, fileName, controller.signal)).resolves.toBe('cancelled')
    expect(sdk.ifAvailable).toHaveBeenCalledTimes(1)
  })
})
