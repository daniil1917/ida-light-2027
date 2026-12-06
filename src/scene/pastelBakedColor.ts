import type { Material } from 'three'

// The unlit atlases already contain the original shadows and reflections.
// Grade the sampled color in linear RGB, retaining the detail in the bake.
export function applyPastelBakedColor(material: Material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec3 baked = diffuseColor.rgb;
      float luminance = dot(baked, vec3(.2126, .7152, .0722));
      float warm = smoothstep(.015, .24, baked.r - baked.b);
      float snow = smoothstep(.24, .65, luminance) * (1. - warm);
      vec3 lifted = pow(baked, vec3(.85));
      vec3 winterLight = vec3(.49, .24, .46) * snow;
      vec3 lampLight = vec3(.16, .13, .025) * warm;
      diffuseColor.rgb = lifted + (1. - lifted) * (winterLight + lampLight);
      diffuseColor.rgb *= mix(vec3(1.), vec3(1.05, 1.02, .87), warm);
    `)
  }
  material.customProgramCacheKey = () => 'ida-pastel-baked'
}
