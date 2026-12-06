import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { WINTER_PROFILE } from './performanceConfig'
import { publicAsset } from './publicAsset'
import { ProgressLoader } from '../../stand/loading/ProgressLoader'
import '../styles/global.css'
import '../../stand/palette/palette.css'

const bakes = import.meta.glob<string>('../../stand/palette/assets/*/*.glb', {
  eager: true, import: 'default', query: '?url',
})

export function mountWinterGame(palette?: string | null) {
  const relit = palette !== 'original' && palette !== 'soft'
  const relitAssets = relit ? ['floor', 'snow-cap', 'wreath', 'site', 'crane'].map(name => {
    const file = `winter-${name}.glb`
    return name === 'crane'
      ? publicAsset(`winter/${WINTER_PROFILE}/${file}`)
      : bakes[`../../stand/palette/assets/${WINTER_PROFILE}/${file}`]
  }) : undefined

  if (relit) document.documentElement.dataset.sceneLighting = 'relit'
  createRoot(document.getElementById('root')!).render(<StrictMode>
    <App pastel={palette !== 'original'} relitAssets={relitAssets} LoadingView={ProgressLoader} />
  </StrictMode>)
}
