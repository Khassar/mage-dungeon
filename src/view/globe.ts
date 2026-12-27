import * as THREE from 'three'

/** Радиус целого шара и высота, на которой он летит. */
export const GLOBE_R = 1.45, GLOBE_Y = 1.6
export const GLOBE_LIGHT = new THREE.Color(0.25, 0.45, 1)

const SHELL = new THREE.IcosahedronGeometry(1, 5)
const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

/** Сгусток энергии: синяя плазма, по которой бегут разряды, белое ядро и сияние вокруг. */
export function makeGlobe() {
  const uniforms = { uTime: { value: Math.random() * 50 } }
  const vertexShader = /* glsl */ `
    uniform float uTime; varying vec3 vP, vN, vV; ${NOISE}
    void main() {
      vP = position;
      // Поверхность кипит, поэтому шар не выглядит гладким мячом.
      vec3 p = position * (1.0 + 0.13 * (noise(position * 2.6 + uTime * 1.7) - 0.5));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vN = normalMatrix * position; vV = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`
  const plasma = new THREE.Mesh(SHELL, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms, vertexShader,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vP, vN, vV; ${NOISE}
      // Тонкая светлая жила там, где шум проходит через середину.
      float vein(vec3 p, float w) { return smoothstep(w, 0.0, abs(noise(p) - 0.5)); }
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV))), rim = pow(1.0 - facing, 2.2);
        vec3 warp = vP * 2.4 + vec3(0.0, uTime * 0.9, 0.0) + noise(vP * 3.0 - uTime * 1.6) * 1.3;
        float v = vein(warp, 0.055) + 0.7 * vein(warp * 1.9 + 7.0 + uTime * 0.7, 0.05);
        v *= 0.65 + 0.35 * sin(uTime * 23.0 + vP.y * 5.0);
        float heart = pow(facing, 5.0);
        vec3 col = mix(vec3(0.05, 0.07, 0.75), vec3(0.3, 0.12, 1.1), noise(vP * 2.0 + uTime * 0.6));
        col += vec3(0.35, 1.05, 2.9) * v + vec3(0.1, 0.4, 2.0) * rim + vec3(0.35, 0.7, 1.8) * heart * 0.6;
        gl_FragColor = vec4(col, clamp(0.5 + rim * 0.4 + v * 0.5 + heart * 0.4, 0.0, 1.0));
      }`,
  }))
  const halo = new THREE.Mesh(SHELL, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms, vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV;
      void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(0.1, 0.28, 1.0) * f * f * 0.3, 1.0); }`,
  }))
  halo.scale.setScalar(1.45)
  plasma.renderOrder = 4
  halo.renderOrder = 3
  const group = new THREE.Group()
  group.add(plasma, halo)
  return {
    group,
    update: (dt: number, size: number) => { uniforms.uTime.value += dt; group.rotation.y += dt * 1.3; group.scale.setScalar(size) },
    dispose: () => { plasma.material.dispose(); halo.material.dispose() },
  }
}
