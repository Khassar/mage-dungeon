import * as THREE from 'three'
import { visionUniforms } from './vision.ts'

/**
 * world  — пол, мебель: вне поля зрения полностью чёрные;
 * wall   — то же, но стена «срезается», если заслоняет от камеры видимый пол;
 * actor  — враги и частицы: вне поля зрения не рисуются вовсе;
 * player — всегда виден.
 */
export type VisionKind = 'world' | 'wall' | 'actor' | 'player'

/** Высота, на которой остаётся срезанная стена (верх первого ряда кладки). */
export const CUT_HEIGHT = 0.59

export function withVision<T extends THREE.Material>(mat: T, kind: VisionKind): T {
  const lit = !(mat instanceof THREE.MeshBasicMaterial)
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, visionUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWPos = (modelMatrix * wp4).xyz;
        vGlow = glow;`)

    const cut = /* glsl */ `
      if (vWPos.y > ${CUT_HEIGHT.toFixed(2)}) {
        vec3 ray = vWPos - cameraPosition;
        vec2 behind = vWPos.xz - ray.xz * (vWPos.y / ray.y);
        float open = smoothstep(0.4, 0.7, texture2D(uVis, behind / uWorld).g);
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (open > dither * 0.98 + 0.01) discard;
      }`
    const light = /* glsl */ `
      vec3 wn = inverseTransformDirection(normal, viewMatrix);
      vec2 muv = (vWPos.xz + wn.xz * 0.35) / uWorld;
      vec3 lm = texture2D(uLight, muv).rgb;
      vec2 e = 0.7 / uWorld;
      vec3 lum = vec3(0.4, 0.4, 0.2);
      vec2 grad = vec2(
        dot(texture2D(uLight, muv + vec2(e.x, 0.0)).rgb - texture2D(uLight, muv - vec2(e.x, 0.0)).rgb, lum),
        dot(texture2D(uLight, muv + vec2(0.0, e.y)).rgb - texture2D(uLight, muv - vec2(0.0, e.y)).rgb, lum));
      vec3 toLight = normalize(vec3(grad / (dot(lm, lum) + 0.02) * 1.6, 0.75).xzy);
      outgoingLight += diffuseColor.rgb * lm * (0.4 + 0.75 * max(dot(wn, toLight), 0.0)) + diffuseColor.rgb * vGlow;`
    // Вне поля зрения — полная темнота.
    const shade = { world: 'outgoingLight *= seen;', wall: 'outgoingLight *= seen;', player: '', actor: 'if (seen < 0.04) discard;\n outgoingLight *= seen;' }[kind]

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        varying float vGlow;
        uniform sampler2D uVis, uLight;
        uniform vec2 uWorld;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${kind === 'wall' ? cut : ''}`)
      .replace('#include <opaque_fragment>', `
        ${lit ? light : 'vec2 muv = vWPos.xz / uWorld; vec3 wn = vec3(0.0, 1.0, 0.0);'}
        float seen = texture2D(uVis, muv).r;
        ${shade}
        #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => `vision-${kind}-${lit}`
  return mat
}

/** Переводит материалы загруженной модели на наше освещение. */
export function adoptModel(root: THREE.Object3D, kind: VisionKind, shadow = true) {
  const cache = new Map<THREE.Material, THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.material as THREE.MeshStandardMaterial
    let mat = cache.get(src)
    if (!mat) {
      mat = withVision(new THREE.MeshLambertMaterial({
        map: src.map, color: src.color, emissive: src.emissive, emissiveMap: src.emissiveMap, emissiveIntensity: src.emissiveIntensity,
        vertexColors: src.vertexColors, flatShading: src.flatShading, side: src.side,
      }), kind)
      cache.set(src, mat)
    }
    mesh.material = mat
    mesh.castShadow = shadow
    mesh.receiveShadow = true
  })
}
