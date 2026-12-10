export async function watchTelegramOrientation(onTilt: (beta: number, gamma: number) => void, signal: AbortSignal) {
  const { on, postEvent, retrieveLaunchParams, supports } = await import('@tma.js/sdk')
  if (signal.aborted) return
  const { tgWebAppPlatform, tgWebAppVersion } = retrieveLaunchParams()
  // Telegram Web uses browser permission. Only ask the mobile app's own motion bridge.
  if (!['ios', 'android', 'android_x'].includes(tgWebAppPlatform) ||
    !supports('web_app_start_device_orientation', tgWebAppVersion)) return

  const toDegrees = 180 / Math.PI
  const unsubscribe = on('device_orientation_changed', ({ beta, gamma }) => {
    if (!signal.aborted) onTilt(beta * toDegrees, gamma * toDegrees)
  })
  try {
    postEvent('web_app_start_device_orientation', { refresh_rate: 33, need_absolute: false })
  } catch (error) {
    unsubscribe()
    throw error
  }
  signal.addEventListener('abort', () => {
    unsubscribe()
    try { postEvent('web_app_stop_device_orientation') } catch { /* The host may already be closing. */ }
  }, { once: true })
}
