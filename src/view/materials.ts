import * as THREE from 'three'
import { ACROSS, BAYER, DOWN, ID_ACTOR, ID_FLAT, ID_PROP, gridUniforms } from './pixel.ts'
import { visionUniforms } from './vision.ts'

/**
 * world  — пол, мебель: вне поля зрения полностью чёрные;
 * wall   — то же, но стена «срезается», если заслоняет от камеры видимый пол;
 * actor  — враги и частицы: вне поля зрения не рисуются вовсе;
 * player — всегда виден.
 */
export type VisionKind = 'world' | 'wall' | 'actor' | 'player'

/** Высота, на которой остаётся срезанная стена. */
export const CUT_HEIGHT = 0.59

/**
 * Рисунок по пикселям экрана: floor — узор пола, привязанный к миру; wall — картинка на стене, где столбик равен столбику экрана.
 * В альфе — насколько пиксель светится сам. alt и mix — второй узор и то, где он проступает.
 */
export interface Paint { mode: 'floor' | 'wall'; tex: THREE.Texture; alt?: THREE.Texture; mix?: string }
interface Look { id?: number; paint?: Paint }

/** Общий свет места: небо, земля и ключевой свет слева сверху, как принято в пиксельной графике. */
export const moodUniforms = {
  uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uKey: { value: new THREE.Color() },
  uDusk: { value: new THREE.Color(0.8, 0.85, 1.15) }, uDawn: { value: new THREE.Color(1.06, 1, 0.9) }, uTicks: { value: 0 },
}
const KEY = new THREE.Vector3(-0.55 * Math.SQRT1_2 + 0.3 * Math.SQRT1_2, 0.78, 0.55 * Math.SQRT1_2 + 0.3 * Math.SQRT1_2).normalize()
const f = (n: number) => n.toFixed(5)

/** Плавный шум 0…1 по миру: где трава, а где земля. */
const PATCHES = /* glsl */ `
  float patches(vec2 p) { return 0.5 + 0.25 * sin(p.x * 0.31 + sin(p.y * 0.23) * 1.7) + 0.25 * sin(p.y * 0.37 + sin(p.x * 0.19) * 2.1); }`

export function withVision<T extends THREE.Material>(mat: T, kind: VisionKind, { id, paint }: Look = {}): T {
  const lit = mat instanceof THREE.MeshLambertMaterial, figure = kind === 'actor' || kind === 'player'
  const uId = { value: (id ?? (figure ? (lit ? ID_ACTOR : ID_FLAT) : lit && !paint && kind === 'world' ? ID_PROP : 0)) / 255 }
  // Смешивать нечего: полупрозрачное рисуется через пиксель, а альфа занята номером предмета для обводки.
  mat.blending = THREE.NoBlending
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, visionUniforms, gridUniforms, moodUniforms, { uId }, paint ? { uPaint: { value: paint.tex }, uAlt: { value: paint.alt ?? paint.tex } } : {})
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nattribute float glow;\nvarying float vGlow;${paint ? '\nattribute float tile;\nflat varying float vTile;' : ''}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWPos = (modelMatrix * wp4).xyz;
        vGlow = glow;${paint ? '\nvTile = tile;' : ''}`)

    const cut = /* glsl */ `
      if (vWPos.y > ${CUT_HEIGHT.toFixed(2)}) {
        vec3 ray = vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
        if (texture2D(uVis, (vWPos.xz - ray.xz * (vWPos.y / ray.y)) / uWorld).g > 0.42 + 0.16 * bayer(ivec2(gl_FragCoord.xy) + ivec2(uPix))) discard;
      }`
    const drawing = !paint ? '' : paint.mode === 'floor' ? /* glsl */ `
      ivec2 size = textureSize(uPaint, 0), cell = ((grid % size) + size) % size;
      vec4 art = texelFetch(uPaint, cell, 0);
      ${paint.alt ? `if (${paint.mix ?? 'patches(vWPos.xz)'} + (texelFetch(uAlt, cell, 0).a - 0.5) * 0.3 > 0.5) art = vec4(texelFetch(uAlt, cell, 0).rgb, 0.0);` : ''}
      diffuseColor.rgb *= pow(art.rgb, vec3(2.2)); shine = art.a;` : /* glsl */ `
      // Стена, смотрящая на +z, тянется вправо вдоль x, а смотрящая на +x — вдоль −z.
      ivec2 size = textureSize(uPaint, 0);
      bool side = abs(vWall.x) > 0.5;
      int along = side ? grid.x - int(round(vWPos.x * ${f(ACROSS)})) : grid.x + int(round(vWPos.z * ${f(ACROSS)}));
      float fixedAxis = side ? round(vWPos.x * ${f(ACROSS)}) / ${f(ACROSS)} : round(vWPos.z * ${f(ACROSS)}) / ${f(ACROSS)};
      float foot = -${f(DOWN)} * (2.0 * fixedAxis + (side ? -1.0 : 1.0) * (float(grid.x) + 0.5) / ${f(ACROSS)});
      int up = grid.y - int(floor(foot + 0.001)), wide = ${ACROSS * 2};
      ivec2 cell = ivec2(((along % wide) + wide) % wide + int(vTile + 0.5) * wide, clamp(up, 0, size.y - 1));
      vec4 art = texelFetch(uPaint, cell, 0);
      diffuseColor.rgb *= pow(art.rgb, vec3(2.2)); shine = art.a;`
    const light = /* glsl */ `
      ${kind === 'player' ? '// Краски героя гуще, чем у всех: его ищут глазами в толпе.\n      diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))), diffuseColor.rgb, 1.7), 0.0) * 1.25;' : ''}
      ${figure ? '// Тёмные фигуры светлее, чем на самом деле: форма должна читаться.\n      diffuseColor.rgb *= 1.0 + 1.8 * exp(-9.0 * dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)));' : ''}
      vec3 wn = inverseTransformDirection(normal, viewMatrix);
      vec2 muv = (vWPos.xz + wn.xz * 0.35) / uWorld;
      vec3 lm = texture2D(uLight, muv).rgb;
      vec2 e = 0.7 / uWorld;
      vec3 lum = vec3(0.4, 0.4, 0.2);
      vec2 grad = vec2(
        dot(texture2D(uLight, muv + vec2(e.x, 0.0)).rgb - texture2D(uLight, muv - vec2(e.x, 0.0)).rgb, lum),
        dot(texture2D(uLight, muv + vec2(0.0, e.y)).rgb - texture2D(uLight, muv - vec2(0.0, e.y)).rgb, lum));
      vec3 toLight = normalize(vec3(grad / (dot(lm, lum) + 0.02) * 1.6, 0.75).xzy);
      float form = dot(wn, vec3(${f(KEY.x)}, ${f(KEY.y)}, ${f(KEY.z)}));
      vec3 full = mix(uGround, uSky, 0.5 + 0.5 * wn.y) + uKey * max(form, 0.0) + lm * (0.4 + 0.75 * max(dot(wn, toLight), 0.0)) * (0.86 + 0.2 * form);
      ${figure ? 'full = full * (0.75 + 0.45 * form) + 0.16 + 0.12 * form;' : ''}
      ${paint?.mode === 'wall' ? 'full *= 1.0 - 0.13 * max(vWPos.y - 0.8, 0.0);' : ''}
      // Свет ложится ступенями; на полу и стенах границы ступеней размыты узором, на фигурах — чистые.
      float strong = max(full.r, max(full.g, full.b)), level = 1.0 - exp(-strong * 1.05), steps = ${figure ? '5.0' : '7.0'};
      level = floor(level * steps + ${figure ? '0.5' : '0.5 + (threshold - 0.5) * 0.36'}) / steps;
      vec3 hue = full / max(strong, 0.001);
      outgoingLight = diffuseColor.rgb * mix(vec3(1.0), hue, ${figure ? '0.6' : '0.62'}) * mix(uDusk, uDawn, level) * (0.03 + 1.22 * level * level + 0.12 * level);
      outgoingLight += diffuseColor.rgb * max(vGlow, shine) + totalEmissiveRadiance;`
    // Вне поля зрения — полная темнота; край обзора рассыпается на пиксели.
    const shade = { world: 'if (seen < edge) outgoingLight = vec3(0.0);', wall: 'if (seen < edge) outgoingLight = vec3(0.0);', player: '', actor: 'if (seen < edge) discard;' }[kind]

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        varying float vGlow;
        uniform sampler2D uVis, uLight;
        uniform vec2 uWorld, uPix;
        uniform vec3 uSky, uGround, uKey, uDusk, uDawn;
        uniform float uId, uTicks;
        ${paint ? 'uniform sampler2D uPaint, uAlt; flat varying float vTile;' : ''}
        ${BAYER}
        ${PATCHES}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${kind === 'wall' ? cut : ''}`)
      .replace('#include <opaque_fragment>', `
        ivec2 grid = ivec2(floor(gl_FragCoord.xy)) + ivec2(uPix);
        float threshold = bayer(grid), shine = 0.0;
        ${mat.transparent ? 'if (diffuseColor.a < threshold) discard;' : ''}
        ${paint?.mode === 'wall' ? 'vec3 vWall = inverseTransformDirection(normal, viewMatrix);' : ''}
        ${drawing}
        ${lit ? light : 'vec2 muv = vWPos.xz / uWorld;'}
        float seen = texture2D(uVis, muv).r, edge = 0.1 + 0.8 * threshold;
        ${shade}
        gl_FragColor = vec4(outgoingLight, uId);`)
      .replace('#include <tonemapping_fragment>', '')
      // Кадр хранится сразу так, как выглядит: дальше его читает только палитра.
      .replace('#include <colorspace_fragment>', `
        // Слишком яркое сжимается с сохранением тона: красное остаётся красным, а не желтеет.
        float peak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
        if (peak > 1.0) gl_FragColor.rgb = mix(min(gl_FragColor.rgb, 1.0), gl_FragColor.rgb / peak, 0.8);
        gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(1.0 / 2.2));`)
      .replace('#include <fog_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '')
  }
  mat.customProgramCacheKey = () => `vision-${kind}-${lit}-${mat.transparent}-${paint ? paint.mode + !!paint.alt + (paint.mix ?? '') : ''}`
  return mat
}

/** Переводит материалы загруженной модели на наше освещение; id разделяет обводкой соседей. */
export function adoptModel(root: THREE.Object3D, kind: VisionKind, id?: number) {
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
      }), kind, { id })
      cache.set(src, mat)
    }
    mesh.material = mat
  })
}
