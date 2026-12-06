import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { DoubleSide, Matrix4, Mesh, MeshPhysicalMaterial, type BufferGeometry, type Material, type MeshStandardMaterial } from 'three'
import { bakeGeometry } from '../assets/bakeGeometry'
import { applyReferenceToneMapping } from './referenceToneMapping'
import { applyPastelBakedColor } from './pastelBakedColor'
import { publicAsset } from '../app/publicAsset'
import { WINTER_PROFILE } from '../app/performanceConfig'

export type WinterPart = { geometry: BufferGeometry; material: Material | Material[] }
type WinterModels = Record<string, WinterPart[]>
const Context = createContext<WinterModels | null>(null)
const urls = ['floor', 'snow-cap', 'wreath', 'site', 'crane'].map(name => publicAsset(`winter/${WINTER_PROFILE}/winter-${name}.glb`))

function finishCraneSteel(material: MeshStandardMaterial) {
  material.color.set('#536bed')
  material.roughness = .34
  material.metalness = .28
  material.emissive.set('#9cb0ff')
  material.emissiveIntensity = .075

  applyReferenceToneMapping(material)
  const toneMap = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    toneMap(shader, renderer)
    // The paint is deeper blue on the front and catches a warm reflection along the top.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float coolSide = smoothstep(.45, .96, dot(normal, viewMatrix[2].xyz));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.65, .80, 1.24), coolSide);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float reflectedSky = smoothstep(.46, .97, dot(normal, viewMatrix[1].xyz));
      totalEmissiveRadiance += vec3(.67, .31, .52) * reflectedSky;
    `)
  }
  material.customProgramCacheKey = () => 'ida-relit-crane-steel'
}

function clarifySideGlass(material: Material) {
  const toneMap = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    toneMap(shader, renderer)
    shader.vertexShader = 'varying float sidePane;\n' + shader.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      sidePane = smoothstep(.75, .97, abs(objectNormal.x));
    `)
    // Use the floor's own normal so the tint follows the glass during a collapse.
    shader.fragmentShader = 'varying float sidePane;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      diffuseColor.a *= mix(1., .30, sidePane);
    `)
  }
  material.customProgramCacheKey = () => 'ida-relit-side-glass'
}

export function WinterAssets({ children, pastel, relitAssets }: { children: ReactNode; pastel: boolean; relitAssets?: string[] }) {
  const models = useGLTF(relitAssets ?? urls, false, true)
  const relit = Boolean(relitAssets)
  const renderer = useThree(s => s.gl)
  const parts = useMemo(() => {
    const materialCache = new Map<Material, Material>()
    const configure = (source: Material) => {
      const cached = materialCache.get(source)
      if (cached) return cached
      const glazing = source.name.includes('Windows •')
      const material = glazing
        ? new MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .075, roughness: .12,
          metalness: 0, depthWrite: false, transmission: 0, envMapIntensity: .15, side: DoubleSide })
        : source.clone()
      if (material.transparent) material.forceSinglePass = true
      const standard = material as MeshStandardMaterial
      if (source.name.startsWith('WinterBaked_')) {
        material.toneMapped = false
        if (standard.map) standard.map.anisotropy = renderer.capabilities.getMaxAnisotropy()
        if (pastel && !relit) applyPastelBakedColor(material)
      }
      const crane = source.name.startsWith('WinterRuntime • Crane •')
      if (relit && crane) {
        if (source.name.includes('satin periwinkle steel')) {
          finishCraneSteel(standard)
        } else if (source.name.includes('structural blue')) {
          standard.color.set('#2879ff')
          standard.emissive.set('#122bff')
          standard.emissiveIntensity = .055
        }
      } else if (pastel && crane && !source.name.includes('running light')) {
        standard.color.r *= 1.12
        standard.color.g *= 1.32
        standard.color.b *= 1.62
      }
      if (relit && source.name.includes('Lantern • warm source')) {
        standard.emissive.set('#ffa30c')
        standard.emissiveIntensity *= .25
      }
      if (!pastel || (relit && !crane)) applyReferenceToneMapping(material)
      if (relit && glazing) clarifySideGlass(material)
      materialCache.set(source, material)
      return material
    }
    const result: WinterModels = {}
    for (const { scene } of models) {
      scene.updateMatrixWorld(true)
      for (const root of scene.children) {
        const inverse = new Matrix4().copy(root.matrixWorld).invert()
        const list: WinterPart[] = []
        root.traverse(object => {
          if (!(object instanceof Mesh)) return
          list.push({ geometry: bakeGeometry(object.geometry, new Matrix4().multiplyMatrices(inverse, object.matrixWorld)),
            material: Array.isArray(object.material) ? object.material.map(configure) : configure(object.material) })
        })
        result[root.name] = list
      }
    }
    return result
  }, [models, renderer, pastel, relit])
  useEffect(() => () => {
    const materials = new Set<Material>()
    Object.values(parts).flat().forEach(part => {
      part.geometry.dispose()
      ;(Array.isArray(part.material) ? part.material : [part.material]).forEach(material => materials.add(material))
    })
    materials.forEach(material => material.dispose())
  }, [parts])
  return <Context.Provider value={parts}>{children}</Context.Provider>
}
export function useWinterAssets() {
  const models = useContext(Context)
  if (!models) throw new Error('Winter scene requires its asset provider')
  return models
}
export function WinterModel({ name }: { name: string }) {
  const parts = useWinterAssets()[name]
  if (!parts) throw new Error(`Missing winter model: ${name}`)
  return <>{parts.map((part, i) => <mesh key={i} geometry={part.geometry} material={part.material} dispose={null} />)}</>
}
