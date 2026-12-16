import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Group } from 'three'
import layout from '../assets/winter-layout.json'
import { useGameStore } from '../game/store'
import { GAME_CONFIG as G } from '../game/gameConfig'
import type { PlacedFloor } from '../game/types'
import { useWinterAssets } from './WinterAssets'
type Glow = (typeof layout.glow.floor)[number] & { ground?: boolean }
const groundRotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
const relitGlowOpacity = .43
const warmRoomBulbs = layout.glow.floor.filter(point => point.radius <= .1)
  .map(point => ({ ...point, radius: .12, color: '#ffc080' }))

function relitSiteGlows(tint: string): Glow[] {
  // Keep the bright cores of diffuse reflections under the platform on tinted backgrounds.
  const spills = layout.glow.site.filter(point => point.radius > .2).map<Glow>(point => {
    const [x, , z] = point.position
    const offset = tint ? 0 : .48 / Math.hypot(x, z)
    return {
      position: [x * (1 + offset), -.845, z * (1 + offset)],
      radius: tint ? 1.12 : .72, color: tint || '#ffb879', ground: true,
    }
  })
  return [...layout.glow.site, ...spills]
}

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

export function WinterGlows({ pastel, relit, activeFloor, collapseRoot }: {
  pastel: boolean; relit: boolean; activeFloor: RefObject<Group | null>; collapseRoot: RefObject<Group | null>
}) {
  const { FloorBody } = useWinterAssets()
  const roomBulbs = FloorBody.some(part => !Array.isArray(part.material) && part.material.userData.glazingRows === 4)
    ? warmRoomBulbs : layout.glow.floor
  const camera = useThree(s => s.camera)
  const canvas = useThree(s => s.gl.domElement)
  const site = useMemo(() => relit
    ? relitSiteGlows(getComputedStyle(canvas).getPropertyValue('--ground-spill-color').trim())
    : layout.glow.site, [canvas, relit])
  const floors = useGameStore(s => s.floors)
  const collapse = useGameStore(s => s.collapse)
  const ref = useRef<InstancedMesh>(null)
  const moving = useRef<InstancedMesh>(null)
  const falling = useRef<InstancedMesh>(null)
  const uploaded = useRef<{ mesh: InstancedMesh; floors: PlacedFloor[]; rotation: Quaternion; site: Glow[] } | null>(null)
  const capacity = site.length + roomBulbs.length * (G.targetFloors + 1)
  const opacity = relit ? relitGlowOpacity : pastel ? .3 : .2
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
    const rotation = camera.quaternion
    const previous = uploaded.current
    let unchanged = 0
    if (previous?.mesh === mesh && previous.site === site && Math.abs(previous.rotation.dot(rotation)) > 1 - 1e-10) {
      while (unchanged < standing.length && previous.floors[unchanged] === standing[unchanged]) unchanged++
    } else {
      writeGlows(mesh, site, rotation, relit)
      writeGlows(mesh, roomBulbs, rotation, relit, site.length, 0, G.baseHeight / 2)
    }
    // Keep the site and earlier floors resident on the GPU. Truncating the tower only changes its instance count.
    const stride = roomBulbs.length
    for (let i = unchanged; i < standing.length; i++) {
      const { x, y } = standing[i]
      writeGlows(mesh, roomBulbs, rotation, relit, site.length + (i + 1) * stride, x, y)
    }
    mesh.count = site.length + (standing.length + 1) * stride
    uploaded.current = { mesh, floors: standing, rotation: rotation.clone(), site }
  }, [camera, floors, collapse, relit, roomBulbs, site])
  useLayoutEffect(() => {
    if (moving.current) writeGlows(moving.current, roomBulbs, camera.quaternion, relit)
  }, [camera, relit, roomBulbs])
  useLayoutEffect(() => {
    const mesh = falling.current
    if (!mesh) return
    mesh.count = 0
    if (!collapse) return
    floors.slice(collapse.fromFloor).forEach(({ x, y }, i) => {
      writeGlows(mesh, roomBulbs, camera.quaternion, relit, i * roomBulbs.length, x, y)
    })
  }, [camera, collapse, floors, relit, roomBulbs])
  useFrame(() => {
    const mesh = moving.current, floor = activeFloor.current
    if (mesh && floor) {
      // The tower uses the same carrier visibility to transfer the floor at contact.
      mesh.visible = floor.visible
      if (mesh.visible) {
        mesh.position.copy(floor.position)
        mesh.quaternion.copy(floor.quaternion)
      }
    }
    const glows = falling.current, tower = collapseRoot.current
    if (!glows) return
    glows.visible = Boolean(tower && glows.count)
    if (!tower || !glows.parent || !glows.visible) return
    // Both groups are mounted in the same scene. Apply the interpolated physics
    // pose to the whole falling light buffer, without uploading it each frame.
    tower.updateWorldMatrix(true, false)
    glows.matrix.copy(glows.parent.matrixWorld).invert().multiply(tower.matrixWorld)
    glows.matrixWorldNeedsUpdate = true
  }, -6)
  return <>
    <instancedMesh ref={ref} name="Placed floor and site glows" args={[undefined, undefined, capacity]}
      frustumCulled={false}><planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} opacity={opacity} toneMapped={false} />
    </instancedMesh>
    {relit && <instancedMesh ref={moving} name="Moving floor glows" args={[undefined, undefined, roomBulbs.length]}
      frustumCulled={false} visible={false}><planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} opacity={relitGlowOpacity} toneMapped={false} />
    </instancedMesh>}
    <instancedMesh ref={falling} name="Collapsing floor glows" args={[undefined, undefined, roomBulbs.length * G.targetFloors]}
      count={0} frustumCulled={false} matrixAutoUpdate={false} visible={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} opacity={opacity} toneMapped={false} />
    </instancedMesh>
  </>
}
