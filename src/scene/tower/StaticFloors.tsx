import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, InstancedBufferAttribute, InstancedMesh, type Material, type Matrix4 } from 'three'
import type { PlacedFloor } from '../../game/types'
import { GAME_CONFIG as G } from '../../game/gameConfig'
import { useWinterAssets, type WinterPart } from '../WinterAssets'
import { floorInterior, floorInteriors, towerBuffers } from './towerBuffers'

function writeMatrix(mesh: InstancedMesh, index: number, matrix: Matrix4) {
  const { array } = mesh.instanceMatrix
  const offset = index * 16
  if (matrix.elements.every((value, i) => Math.fround(value) === array[offset + i])) return false
  mesh.setMatrixAt(index, matrix)
  mesh.instanceMatrix.addUpdateRange(offset, 16)
  return true
}

function PartInstances({ part, buffers, name, activeFloor, activeLayout = 0 }: {
  part: WinterPart; buffers: ReturnType<typeof towerBuffers>; name: string; activeFloor?: RefObject<Group | null>
  activeLayout?: number
}) {
  const snow = name === 'SnowCap'
  const diffuseGlazing = !Array.isArray(part.material) && part.material.userData.diffuseGlazing === true
  const ref = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => {
    if (!snow && !diffuseGlazing) return part.geometry
    const clone = part.geometry.clone()
    if (snow) {
      // Snow is compressed only beneath the actual footprint of the next module.
      clone.setAttribute('snowCover', new InstancedBufferAttribute(new Float32Array((G.targetFloors + 1) * 2), 2))
    }
    if (diffuseGlazing) clone.setAttribute('glazingLayout', new InstancedBufferAttribute(new Float32Array(G.targetFloors + 1), 1))
    return clone
  }, [part, snow, diffuseGlazing])
  const material = useMemo(() => {
    if (!snow) return part.material
    const source = part.material as Material
    const clone = source.clone()
    clone.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer)
      shader.vertexShader = 'attribute vec2 snowCover;\n' + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        if (snowCover.y > .5 && abs(transformed.x - snowCover.x) < ${(G.floorWidth / 2).toFixed(4)} && abs(transformed.z) < ${(G.floorDepth / 2).toFixed(4)}) {
          transformed.y = min(transformed.y, ${(G.floorHeight / 2 - .003).toFixed(4)});
        }`)
    }
    clone.customProgramCacheKey = () => `winter-compressed-snow-v1:${source.customProgramCacheKey()}`
    return clone
  }, [part, snow])
  useEffect(() => () => { if (geometry !== part.geometry) geometry.dispose() }, [geometry, part.geometry])
  useEffect(() => () => { if (snow) (material as Material).dispose() }, [material, snow])
  useLayoutEffect(() => {
    const mesh = ref.current!
    const cover = geometry.getAttribute('snowCover') as InstancedBufferAttribute | undefined
    const frosting = geometry.getAttribute('glazingLayout') as InstancedBufferAttribute | undefined
    let matrixChanged = false
    buffers.forEach((buffer, index) => {
      if (writeMatrix(mesh, index, buffer.matrix)) matrixChanged = true
      cover?.setXY(index, ...buffer.snowCover)
      frosting?.setX(index, floorInteriors.indexOf(buffer.interior))
    })
    if (matrixChanged) mesh.instanceMatrix.needsUpdate = true
    if (cover) {
      const slots = Math.min(buffers.length + 1, G.targetFloors + 1)
      if (buffers.length < slots) cover.setXY(buffers.length, 0, 0)
      cover.addUpdateRange(0, slots * 2)
      cover.needsUpdate = true
    }
    if (frosting) {
      if (activeFloor && buffers.length < frosting.count) frosting.setX(buffers.length, activeLayout)
      frosting.needsUpdate = true
    }
  }, [buffers, geometry, activeFloor, activeLayout])
  useFrame(() => {
    const mesh = ref.current, active = activeFloor?.current
    if (!mesh) return
    mesh.count = buffers.length
    if (!active?.visible) return
    // This slot becomes a placed floor in the same mesh/material at contact.
    // No second model, removal frame or non-instanced shader swap is involved.
    if (writeMatrix(mesh, buffers.length, active.matrix)) mesh.instanceMatrix.needsUpdate = true
    mesh.count++
  }, -7)
  return <instancedMesh ref={ref} name={`Static_${snow ? 'Snow' : name === 'FloorBody' ? 'Body' : name}`}
    args={[geometry, material, G.targetFloors + 1]} count={buffers.length} frustumCulled={false} dispose={null} />
}
export function StaticFloors({ floors, firstFloor = 1, activeFloor }: { floors: PlacedFloor[]; firstFloor?: number; activeFloor?: RefObject<Group | null> }) {
  const models = useWinterAssets()
  const buffers = useMemo(() => towerBuffers(floors, firstFloor), [floors, firstFloor])
  const wreaths = useMemo(() => buffers.filter(buffer => buffer.wreath), [buffers])
  const interiors = useMemo(() => floorInteriors.map(name => buffers.filter(buffer => buffer.interior === name)), [buffers])
  const number = firstFloor + floors.length
  const activeInterior = floorInterior(number)
  const activeWreath = number <= 1 || number % 4 === 0
  return <group name="StaticTower">
    {['FloorBody', 'SnowCap', 'Wreath'].flatMap(name => models[name].map((part, i) =>
      <PartInstances key={`${name}_${i}`} name={name} part={part} buffers={name === 'Wreath' ? wreaths : buffers}
        activeLayout={floorInteriors.indexOf(activeInterior)}
        activeFloor={name !== 'Wreath' || activeWreath ? activeFloor : undefined} />))}
    {floorInteriors.flatMap((name, index) => models[name]?.map((part, i) =>
      <PartInstances key={`${name}_${i}`} name={name} part={part} buffers={interiors[index]}
        activeFloor={activeInterior === name ? activeFloor : undefined} />) ?? [])}
  </group>
}
