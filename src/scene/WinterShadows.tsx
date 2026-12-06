import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Mesh, SRGBColorSpace } from 'three'
import { useGameStore } from '../game/store'
import { GAME_CONFIG as G } from '../game/gameConfig'
import { swingPosition } from '../game/swing'

const groundPlane = { x: -.15, z: .25, width: 13, depth: 11 }

function shadowTexture(paint: (context: CanvasRenderingContext2D) => void, size = 128) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function roundedShadow(context: CanvasRenderingContext2D, rect: [number, number, number, number, number], blur: number, color: string | CanvasGradient) {
  context.filter = `blur(${blur}px)`
  context.fillStyle = color
  context.beginPath()
  context.roundRect(...rect)
  context.fill()
}

function platformShadow(context: CanvasRenderingContext2D) {
  const { x, z, width, depth } = groundPlane
  const scaleX = context.canvas.width / width, scaleZ = context.canvas.height / depth
  const originX = x - width / 2, originZ = z - depth / 2
  // Rounded footprints of the plinth and the raised entry bridge in the game scene.
  const base = [-5.52, -3.72, 9.6, 7.5, .36] as const
  const bridge = [-2.15, 3.39, 2.26, 1.38, .14] as const
  function footprint(shape: typeof base | typeof bridge, dx: number, dz: number, margin: number, blur: number, color: string) {
    const [left, near, span, length, radius] = shape
    roundedShadow(context, [
      (left - originX + dx - margin) * scaleX,
      (near - originZ + dz - margin) * scaleZ,
      (span + 2 * margin) * scaleX,
      (length + 2 * margin) * scaleZ,
      Math.max(1, (radius + margin) * scaleX),
    ], blur, color)
  }

  roundedShadow(context, [66, 44, 154, 156, 36], 20, 'rgba(65,99,180,.27)')
  roundedShadow(context, [46, 56, 168, 140, 26], 10, 'rgba(47,64,145,.23)')
  footprint(base, .025, .025, -.10, 1.85, 'rgba(39,77,166,.40)')
  footprint(bridge, .18, .12, .16, 7.5, 'rgba(72,113,216,.12)')
  footprint(bridge, .07, .07, -.19, 3.5, 'rgba(45,80,172,.30)')

  // The cool contact tint follows the right side and fades before the front corner.
  const rightInset = (3.25 - originX) * scaleX, rightSpan = .741 * scaleX
  const rightTint = context.createLinearGradient(rightInset, 0, rightInset + rightSpan, 0)
  rightTint.addColorStop(0, 'rgba(34,136,241,0)')
  rightTint.addColorStop(.63, 'rgba(34,136,241,.42)')
  roundedShadow(context, [rightInset, (-3.32 - originZ) * scaleZ, rightSpan, 5.99 * scaleZ, .16 * scaleX], 1.9, rightTint)
}

export function WinterShadows({ pastel, relit }: { pastel: boolean; relit: boolean }) {
  const shadow = useRef<Mesh>(null)
  const [roof, ground] = useMemo(() => {
    if (relit) return [
      shadowTexture(context => roundedShadow(context, [25, 28, 78, 72, 10], 1.3, 'rgba(57,90,189,.29)')),
      shadowTexture(platformShadow, 256),
    ]
    const shared = shadowTexture(context => roundedShadow(context, [20, 22, 88, 84, 9], pastel ? 14 : 11,
      pastel ? 'rgba(65,71,143,.22)' : 'rgba(24,43,78,.25)'))
    return [shared, shared]
  }, [pastel, relit])
  useEffect(() => () => { roof.dispose(); if (ground !== roof) ground.dispose() }, [roof, ground])
  useFrame(frame => {
    if (!shadow.current) return
    const game = useGameStore.getState(), support = game.floors.at(-1)
    shadow.current.visible = ['swinging', 'falling'].includes(game.phase) && !game.collapse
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
