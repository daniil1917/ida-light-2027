import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { DoubleSide, Matrix4, Mesh, MeshPhysicalMaterial, type BufferGeometry, type Material, type MeshStandardMaterial, type Texture } from 'three'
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

function finishSatinGlass(material: Material, scatter: Texture, rows: 1 | 4) {
  material.userData.diffuseGlazing = true
  material.userData.glazingRows = rows
  const toneMap = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    toneMap(shader, renderer)
    shader.uniforms.roomScatter = { value: scatter }
    shader.vertexShader = 'attribute float glazingLayout;\nvarying vec4 pane;\nvarying vec2 roomUv;\n' + shader.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      float sidePane = smoothstep(.75, .97, abs(objectNormal.x));
      float alongPane = mix(position.x, position.z, sidePane);
      float insideView = step(0., mix(position.z, position.x, sidePane));
      pane = vec4(position.y, sidePane, alongPane, insideView ${rows === 1 ? '* (1. - step(.5, glazingLayout))' : ''});
      roomUv = vec2(uv.x, (uv.y + glazingLayout) / ${rows.toFixed(1)});
    `)
    // The projected room is valid on the two camera-facing panes. Fade it if the floor turns away.
    shader.fragmentShader = 'uniform sampler2D roomScatter;\nvarying vec4 pane;\nvarying vec2 roomUv;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 eye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
      float facing = clamp(dot(normal, eye), 0., 1.);
      float grazing = 1. - facing;
      float haze = 1. - smoothstep(.06, .53, abs(pane.x - .10));
      float scatterWeight = pane.w * (1. - smoothstep(.10, .31, abs(facing - mix(.648, .558, pane.y))));
      float satin = mix(1., .80, pane.y) * (.90 + .26 * haze + .24 * grazing * grazing);
      diffuseColor.a *= mix(satin, 2.26, scatterWeight);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float roomGlow = 1. - smoothstep(.22, 1.38, abs(pane.z - .67));
      totalEmissiveRadiance += vec3(.90, .37, .13) * roomGlow * (.55 + .45 * haze);
    `).replace('#include <colorspace_fragment>', `
      if (scatterWeight > 0.) {
        vec3 diffusedRoom = texture2D(roomScatter, roomUv).rgb;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, diffusedRoom, scatterWeight);
      }
      #include <colorspace_fragment>
    `)
  }
  material.customProgramCacheKey = () => `ida-satin-window-scatter-${rows}`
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
      const scatter = source.name.endsWith('Windows • satin reading room') && (source as MeshStandardMaterial).emissiveMap
      const material = glazing
        ? new MeshPhysicalMaterial({ color: scatter ? '#eef0fa' : '#ffffff', transparent: true,
          opacity: scatter ? .25 : .075, roughness: scatter ? .58 : .12,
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
      if (scatter) {
        material.name = source.name
        finishSatinGlass(material, scatter, source.userData.glazingRows === 4 ? 4 : 1)
      } else if (relit && glazing) clarifySideGlass(material)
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
