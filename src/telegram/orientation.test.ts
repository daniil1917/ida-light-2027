import { beforeEach, expect, it, vi } from 'vitest'
import { watchTelegramOrientation } from './orientation'

const sdk = vi.hoisted(() => ({
  on: vi.fn(), postEvent: vi.fn(), retrieveLaunchParams: vi.fn(), supports: vi.fn(),
}))
vi.mock('@tma.js/sdk', () => sdk)

beforeEach(() => {
  vi.resetAllMocks()
  sdk.retrieveLaunchParams.mockReturnValue({ tgWebAppPlatform: 'ios', tgWebAppVersion: '8.0' })
  sdk.supports.mockReturnValue(true)
})

it('starts immediately, converts radians and stops when the postcard closes', async () => {
  const unsubscribe = vi.fn()
  sdk.on.mockReturnValue(unsubscribe)
  const tracker = new AbortController(), tilt = vi.fn()
  await watchTelegramOrientation(tilt, tracker.signal)
  expect(sdk.supports).toHaveBeenCalledWith('web_app_start_device_orientation', '8.0')
  expect(sdk.postEvent).toHaveBeenCalledWith('web_app_start_device_orientation', { refresh_rate: 33, need_absolute: false })
  const listener = sdk.on.mock.calls[0][1]
  listener({ beta: Math.PI / 2, gamma: -Math.PI / 4 })
  expect(tilt).toHaveBeenCalledWith(90, -45)
  tracker.abort()
  listener({ beta: 0, gamma: 0 })
  expect(tilt).toHaveBeenCalledOnce()
  expect(unsubscribe).toHaveBeenCalledOnce()
  expect(sdk.postEvent).toHaveBeenLastCalledWith('web_app_stop_device_orientation')
})

it.each(['web', 'old', 'aborted'])('skips the native bridge when %s', async mode => {
  if (mode === 'web') sdk.retrieveLaunchParams.mockReturnValue({ tgWebAppPlatform: 'weba', tgWebAppVersion: '8.0' })
  if (mode === 'old') sdk.supports.mockReturnValue(false)
  const tracker = new AbortController()
  const subscription = watchTelegramOrientation(vi.fn(), tracker.signal)
  if (mode === 'aborted') tracker.abort()
  await subscription
  expect(sdk.on).not.toHaveBeenCalled()
  expect(sdk.postEvent).not.toHaveBeenCalled()
})
