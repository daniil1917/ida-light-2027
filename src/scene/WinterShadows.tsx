import { useLayoutEffect, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Mesh, SRGBColorSpace, TextureLoader } from 'three'
import { useGameStore } from '../game/store'
import { GAME_CONFIG as G } from '../game/gameConfig'
import { swingPosition } from '../game/swing'
import groundMap from './textures/winter-ground.png'
import roofMap from './textures/winter-roof.png'
import pastelMap from './textures/winter-pastel.png'
import originalMap from './textures/winter-original.png'

const groundPlane = { x: -.15, z: .25, width: 13, depth: 11 }

export function WinterShadows({ pastel, relit }: { pastel: boolean; relit: boolean }) {
  const shadow = useRef<Mesh>(null)
  // Baked blur keeps the same penumbra even when a WebView lacks Canvas 2D filter.
  const sharedMap = pastel ? pastelMap : originalMap
  const [roof, ground] = useLoader(TextureLoader, relit ? [roofMap, groundMap] : [sharedMap, sharedMap])
  useLayoutEffect(() => {
    roof.colorSpace = ground.colorSpace = SRGBColorSpace
  }, [roof, ground])
  useFrame(frame => {
    if (!shadow.current) return
    const game = useGameStore.getState(), support = game.floors.at(-1)
    shadow.current.visible = (game.phase === 'swinging' || game.phase === 'falling') && !game.collapse
    if (!shadow.current.visible) return
    const x = game.phase === 'swinging' ? swingPosition(frame.clock.oldTime) : game.releaseX
    // Remains on the current roof and is clipped by its footprint.
    const centre = support?.x ?? 0, half = G.floorWidth / 2
    const left = Math.max(centre - half, x - half), right = Math.min(centre + half, x + half)
    const width = Math.max(0, right - left)
    if (relit) {
      // Crop the projected shadow at the roof edge while retaining its size.
      roof.offset.x = (left - (x - half)) / G.floorWidth
      roof.repeat.x = width / G.floorWidth
    }
    shadow.current.position.set((left + right) / 2, G.baseHeight + game.currentFloor * G.floorHeight + .18, 0)
    shadow.current.scale.set(width, G.floorDepth, 1)
  }, -8)
  return <><mesh name="Ground contact shadow" rotation={[-Math.PI / 2, 0, 0]} position={[relit ? groundPlane.x : -.6, -.86, relit ? groundPlane.z : 0]}>
    <planeGeometry args={[groundPlane.width, groundPlane.depth]} /><meshBasicMaterial map={ground} transparent depthWrite={false} toneMapped={false} opacity={relit ? .7 : .65} />
  </mesh><mesh name="Roof placement shadow" ref={shadow} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
    <planeGeometry args={[1, 1]} /><meshBasicMaterial map={roof} transparent depthWrite={false} toneMapped={false} />
  </mesh></>
}
