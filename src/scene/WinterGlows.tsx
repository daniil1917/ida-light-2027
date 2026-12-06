import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Group } from 'three'
import layout from '../assets/winter-layout.json'
import { useGameStore } from '../game/store'
import { GAME_CONFIG as G } from '../game/gameConfig'
import type { PlacedFloor } from '../game/types'
type Glow = (typeof layout.glow.floor)[number] & { ground?: boolean }
const groundRotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
const relitGlowOpacity = .43
const groundSpills: Glow[] = layout.glow.site.filter(point => point.radius > .2).map(point => {
  const [x, , z] = point.position
  const offset = .48 / Math.hypot(x, z)
  return { position: [x * (1 + offset), -.845, z * (1 + offset)], radius: .72, color: '#ffb879', ground: true }
})

function writeGlows(mesh: InstancedMesh, points: Glow[], rotation: Quaternion, relit: boolean, start = 0, x = 0, y = 0) {
  const matrix = new Matrix4(), position = new Vector3(), scale = new Vector3(), color = new Color()
  mesh.count = start + points.length
  points.forEach((point, i) => {
    const lantern = relit && point.radius > .2 && !point.ground
    const diameter = point.radius * 2 * (lantern ? 2.4 : 1)
    position.set(x + point.position[0], y + point.position[1], point.position[2])
    mesh.setMatrixAt(start + i, matrix.compose(position, point.ground ? groundRotation : rotation, scale.set(diameter, diameter, 1)))
    mesh.setColorAt(start + i, color.set(point.color).multiplyScalar(point.ground ? .72 : lantern ? 1.7 : 1))
  })
  mesh.instanceMatrix.addUpdateRange(start * 16, points.length * 16)
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) {
    mesh.instanceColor.addUpdateRange(start * 3, points.length * 3)
    mesh.instanceColor.needsUpdate = true
  }
}

export function WinterGlows({ pastel, relit, activeFloor }: { pastel: boolean; relit: boolean; activeFloor: RefObject<Group | null> }) {
  const camera = useThree(s => s.camera)
  const floors = useGameStore(s => s.floors)
  const collapse = useGameStore(s => s.collapse)
  const ref = useRef<InstancedMesh>(null)
  const moving = useRef<InstancedMesh>(null)
  const uploaded = useRef<{ mesh: InstancedMesh; floors: PlacedFloor[]; rotation: Quaternion; relit: boolean } | null>(null)
  const capacity = layout.glow.site.length + layout.glow.floor.length * (G.targetFloors + 1) + (relit ? groundSpills.length : 0)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')!, gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,.6)'); gradient.addColorStop(.35, 'rgba(255,255,255,.2)'); gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient; context.fillRect(0, 0, 64, 64)
    return new CanvasTexture(canvas)
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const standing = collapse ? floors.slice(0, collapse.fromFloor) : floors
    const site = relit ? [...layout.glow.site, ...groundSpills] : layout.glow.site
    const rotation = camera.quaternion
    const previous = uploaded.current
    let unchanged = 0
    if (previous?.mesh === mesh && previous.relit === relit && Math.abs(previous.rotation.dot(rotation)) > 1 - 1e-10) {
      while (unchanged < standing.length && previous.floors[unchanged] === standing[unchanged]) unchanged++
    } else {
      writeGlows(mesh, site, rotation, relit)
      writeGlows(mesh, layout.glow.floor, rotation, relit, site.length, 0, G.baseHeight / 2)
    }
    // Keep the site and earlier floors resident on the GPU. Truncating the tower only changes its instance count.
    const stride = layout.glow.floor.length
    for (let i = unchanged; i < standing.length; i++) {
      const { x, y } = standing[i]
      writeGlows(mesh, layout.glow.floor, rotation, relit, site.length + (i + 1) * stride, x, y)
    }
    mesh.count = site.length + (standing.length + 1) * stride
    uploaded.current = { mesh, floors: standing, rotation: rotation.clone(), relit }
  }, [camera, floors, collapse, relit])
  useLayoutEffect(() => {
    if (moving.current) writeGlows(moving.current, layout.glow.floor, camera.quaternion, relit)
  }, [camera, relit])
  useFrame(() => {
    const mesh = moving.current, floor = activeFloor.current
    if (!mesh || !floor) return
    // The tower uses the same carrier visibility to transfer the floor at contact.
    mesh.visible = floor.visible
    if (!mesh.visible) return
    mesh.position.copy(floor.position)
    mesh.quaternion.copy(floor.quaternion)
  }, -6)
  return <>
    <instancedMesh ref={ref} name="Placed floor and site glows" args={[undefined, undefined, capacity]}
      frustumCulled={false}><planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} opacity={relit ? relitGlowOpacity : pastel ? .3 : .2} toneMapped={false} />
    </instancedMesh>
    {relit && <instancedMesh ref={moving} name="Moving floor glows" args={[undefined, undefined, layout.glow.floor.length]}
      frustumCulled={false} visible={false}><planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} opacity={relitGlowOpacity} toneMapped={false} />
    </instancedMesh>}
  </>
}
