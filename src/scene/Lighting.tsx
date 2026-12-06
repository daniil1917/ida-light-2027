import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { AgXToneMapping, Color, PMREMGenerator } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
// Linear RGB and studio power ratios from the approved Blender scene.
const winterAmbient = new Color(.28, .43, .72)
const pastelAmbient = new Color(.55, .50, .78)
const relitAmbient = new Color('#aebdff')
export function Lighting({ pastel, relit }: { pastel: boolean; relit: boolean }) {
  const renderer = useThree(s => s.gl)
  const scene = useThree(s => s.scene)
  useEffect(() => {
    const studio = new RoomEnvironment(), generator = new PMREMGenerator(renderer)
    const environment = generator.fromScene(studio, .04)
    const previous = scene.environment, previousTone = renderer.toneMapping
    const previousIntensity = scene.environmentIntensity
    scene.environment = environment.texture; scene.environmentIntensity = pastel && !relit ? .32 : .22
    renderer.toneMapping = AgXToneMapping
    studio.dispose(); generator.dispose()
    return () => {
      scene.environment = previous
      scene.environmentIntensity = previousIntensity
      renderer.toneMapping = previousTone
      environment.dispose()
    }
  }, [renderer, scene, pastel, relit])
  if (relit) return <>
    <ambientLight color={relitAmbient} intensity={.18} />
    <directionalLight position={[-5.65, 7.4, 4.55]} color="#ffebe0" intensity={3.1} />
    <directionalLight position={[6.28, 8.45, -.72]} color="#9aafff" intensity={1.35} />
    <directionalLight position={[-3.72, 9.45, -6.72]} color="#c2c2ff" intensity={1.75} />
  </>
  return <><ambientLight color={pastel ? pastelAmbient : winterAmbient} intensity={pastel ? .36 : .22} />
    <directionalLight position={[-4.72, 10.45, 6.28]} color={pastel ? '#fff1e8' : '#eef3ff'} intensity={pastel ? 2.85 : 2.1} />
    <directionalLight position={[6.28, 8.45, -.72]} color={pastel ? '#d2ddff' : '#bdeeff'} intensity={2.1 * 850 / 950} />
    <directionalLight position={[-3.72, 9.45, -6.72]} color={pastel ? '#dfdcff' : '#c7dcff'} intensity={2.1 * 1100 / 950} /></>
}
