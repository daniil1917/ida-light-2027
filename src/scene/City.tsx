import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Box3, BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, Mesh, Vector3 } from 'three'
import { useGameStore } from '../game/store'
import { useWinterAssets, type WinterPart } from './WinterAssets'

// Partition only the draw indices. Every tile retains the source positions,
// normals and texture coordinates, including triangles crossing a tile edge.
function splitSite(part: WinterPart): WinterPart[] {
  const { geometry, material } = part
  const source = geometry.index
  if (!source || source.count < 150_000 || Array.isArray(material) || material.transparent) return []
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const position = geometry.getAttribute('position')
  const width = (max.x - min.x) / 3, depth = (max.z - min.z) / 3
  const tiles = Array.from({ length: 9 }, () => ({ indices: [] as number[], bounds: new Box3() }))
  const point = new Vector3()
  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i), b = source.getX(i + 1), c = source.getX(i + 2)
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3
    const column = Math.max(0, Math.min(2, Math.floor((x - min.x) / width)))
    const row = Math.max(0, Math.min(2, Math.floor((z - min.z) / depth)))
    const tile = tiles[row * 3 + column]
    tile.indices.push(a, b, c)
    tile.bounds.expandByPoint(point.fromBufferAttribute(position, a))
    tile.bounds.expandByPoint(point.fromBufferAttribute(position, b))
    tile.bounds.expandByPoint(point.fromBufferAttribute(position, c))
  }
  return tiles.filter(tile => tile.indices.length).map(({ indices, bounds }) => {
    const chunk = new BufferGeometry()
    for (const [name, attribute] of Object.entries(geometry.attributes)) chunk.setAttribute(name, attribute)
    chunk.setIndex(new BufferAttribute(source.array instanceof Uint32Array ? new Uint32Array(indices) : new Uint16Array(indices), 1))
    chunk.boundingBox = bounds
    return { geometry: chunk, material }
  })
}

function SitePart({ part }: { part: WinterPart }) {
  const tiles = useMemo(() => splitSite(part), [part])
  const group = useRef<Group>(null)
  const whole = useRef<Mesh>(null)
  const chunks = useRef<(Mesh | null)[]>([])
  const warmed = useRef(false)
  const vote = useMemo(() => ({ frustum: new Frustum(), matrix: new Matrix4() }), [])
  useEffect(() => () => tiles.forEach(tile => tile.geometry.dispose()), [tiles])
  useFrame(({ camera }) => {
    if (!tiles.length || !group.current || !whole.current) return
    camera.updateWorldMatrix(true, false)
    group.current.updateWorldMatrix(true, false)
    vote.frustum.setFromProjectionMatrix(vote.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(group.current.matrixWorld))
    const warm = !warmed.current && useGameStore.getState().state === 'loading'
    warmed.current = true
    let skippedIndices = 0
    for (const chunk of chunks.current) {
      if (!chunk) continue
      chunk.visible = warm || vote.frustum.intersectsBox(chunk.geometry.boundingBox!)
      if (!chunk.visible) skippedIndices += chunk.geometry.index!.count
    }
    // Keep the entire platform in one draw until the camera has cropped enough
    // geometry to pay for drawing separate tiles.
    const useTiles = warm || skippedIndices >= part.geometry.index!.count * .15
    whole.current.visible = !useTiles
    if (!useTiles) for (const chunk of chunks.current) if (chunk) chunk.visible = false
  })
  return <group ref={group}>
    <mesh ref={whole} geometry={part.geometry} material={part.material} dispose={null} />
    {tiles.map((tile, index) => <mesh key={index} ref={mesh => { chunks.current[index] = mesh }}
      geometry={tile.geometry} material={tile.material} frustumCulled={false} visible={false} dispose={null} />)}
  </group>
}

export function City() {
  const { Site } = useWinterAssets()
  return <>{Site.map((part, index) => <SitePart key={index} part={part} />)}</>
}
