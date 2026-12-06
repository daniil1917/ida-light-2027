import { StrictMode, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../../src/app/App'
import { audioManager } from '../../src/audio/AudioManager'
import '../../src/styles/global.css'
import { ProgressLoader } from '../loading/ProgressLoader'

function LoadingStand() {
  const firstDrop = useRef(true)
  const unlockOnDrop = (target: EventTarget) => {
    if (firstDrop.current && target instanceof Element && target.closest('.scene-area[role="button"]')) {
      firstDrop.current = false
      audioManager.userGesture('tap')
    }
  }
  return <div onPointerDownCapture={event => { if (!event.button) unlockOnDrop(event.target) }}
    onKeyDownCapture={event => { if (event.key === ' ' || event.key === 'Enter') unlockOnDrop(event.target) }}>
    <App LoadingView={ProgressLoader} skipIntro />
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><LoadingStand /></StrictMode>)
