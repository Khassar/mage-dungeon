import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { BAYER, PITCH, PPM, YAW, gridUniforms, snap, snapY } from './pixel.ts'
import { visionUniforms } from './vision.ts'

/** Поворот плоскости лицом к камере: на ней пиксель картинки равен пикселю кадра. */
export const FACE = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PITCH, YAW, 0, 'YXZ'))

const FRAMES = 9, FPS = 15, MOST = 48
/** От белого жара к дыму; дальше последнего — пусто. */
const TONES = { fire: [0xfffbe0, 0xffe066, 0xff9a22, 0xe04a16, 0x8a2016, 0x3a2028], acid: [0xf4ffd0, 0xd0f860, 0x86d030, 0x3f8f28, 0x20502a, 0x142a20] }

/** Взрыв, нарисованный по кадрам: клубы раздуваются, темнеют и рассыпаются. Кадры стоят в ряд на одном холсте. */
function sheet(size: number, tones: number[], seed: number) {
  const data = new Uint8Array(size * FRAMES * size * 4), rand = rng(seed), mid = size / 2
  const puffs = Array.from({ length: Math.round(size / 3.4) }, () => ({ a: rand() * 6.283, far: Math.sqrt(rand()), r: 0.55 + rand() * 0.6, late: rand() * 0.25 }))
  for (let f = 0; f < FRAMES; f++) {
    const t = (f + 0.6) / FRAMES, heat = new Float32Array(size * size).fill(-1)
    for (const p of puffs) {
      const k = Math.max(0, t - p.late * 0.4), out = (1 - (1 - k) ** 3) * mid * 0.68 * p.far, x = mid + Math.sin(p.a) * out, y = mid + Math.cos(p.a) * out * 0.86 + k * size * 0.08
      const r = mid * 0.42 * p.r * Math.sin(Math.PI * Math.min(1, 0.22 + k * 0.62)), hollow = Math.max(0, (k - 0.5) * 1.9) * r
      for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(size, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(size, x + r); i++) {
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - y)
        // Дырка в остывающем клубе смещена вниз: сверху остаётся серпик дыма.
        if (d > r || Math.hypot(i + 0.5 - x, j + 0.5 - y + hollow * 0.5) < hollow) continue
        const lit = 1 - d / r + (j - y) / r * 0.25, h = 1.15 - t * 1.25 - p.late + lit * 0.5
        heat[j * size + i] = Math.max(heat[j * size + i], h)
      }
    }
    heat.forEach((h, n) => {
      if (h < 0) return
      const c = tones[Math.max(0, Math.min(tones.length - 1, Math.floor((1.18 - h) * 5)))], o = (Math.floor(n / size) * size * FRAMES + f * size + (n % size)) * 4
      data[o] = c >> 16; data[o + 1] = (c >> 8) & 255; data[o + 2] = c & 255; data[o + 3] = 255
    })
  }
  const tex = new THREE.DataTexture(data, size * FRAMES, size)
  tex.needsUpdate = true
  return tex
}

const VERT = /* glsl */ `
  attribute float frame; varying vec2 vPx; varying vec2 vAt; uniform float uSize;
  void main() {
    vPx = vec2(position.x * ${PPM.toFixed(4)} + uSize * 0.5 + frame * uSize, position.y * ${PPM.toFixed(4)} + uSize * 0.5);
    vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vAt = o.xz;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }`
const FRAG = /* glsl */ `
  uniform sampler2D uArt, uVis; uniform vec2 uWorld, uPix; varying vec2 vPx, vAt; ${BAYER}
  void main() {
    vec4 c = texelFetch(uArt, ivec2(floor(vPx)), 0);
    if (c.a < 0.5 || texture2D(uVis, vAt / uWorld).r < 0.4) discard;
    gl_FragColor = vec4(c.rgb, 127.0 / 255.0);
  }`

/** Все взрывы одного размера и цвета: одна отрисовка. */
class Sheet {
  readonly mesh: THREE.InstancedMesh
  private frame = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1)
  private live: { t: number; x: number; y: number; z: number }[] = []
  private m = new THREE.Matrix4()
  constructor(size: number, tones: number[], seed: number) {
    const geo = new THREE.PlaneGeometry(size / PPM, size / PPM)
    geo.setAttribute('frame', this.frame)
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ uniforms: { ...gridUniforms, uVis: visionUniforms.uVis, uWorld: visionUniforms.uWorld, uArt: { value: sheet(size, tones, seed) }, uSize: { value: size } }, vertexShader: VERT, fragmentShader: FRAG, blending: THREE.NoBlending, transparent: true, depthWrite: false }), MOST)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
  }
  add(x: number, y: number, z: number) { if (this.live.length < MOST) { const [sx, sz] = snap(x, z); this.live.push({ t: 0, x: sx, y: snapY(y), z: sz }) } }
  clear() { this.live = [] }
  update(dt: number) {
    this.live = this.live.filter((b) => (b.t += dt) < FRAMES / FPS)
    this.live.forEach((b, i) => {
      // Чуть ближе к камере: взрыв не должен наполовину уходить в пол.
      this.mesh.setMatrixAt(i, this.m.makeRotationFromQuaternion(FACE).setPosition(b.x + 1.1, b.y + 1.36, b.z + 1.1))
      this.frame.setX(i, Math.floor(b.t * FPS))
    })
    this.mesh.count = this.live.length
    this.mesh.instanceMatrix.needsUpdate = this.frame.needsUpdate = true
  }
}

type Size = 'small' | 'middle' | 'huge' | 'acid'
export class Blasts {
  readonly group = new THREE.Group()
  private sheets: Record<Size, Sheet> = { small: new Sheet(44, TONES.fire, 3), middle: new Sheet(72, TONES.fire, 8), huge: new Sheet(132, TONES.fire, 5), acid: new Sheet(72, TONES.acid, 6) }
  constructor() { for (const s of Object.values(this.sheets)) this.group.add(s.mesh) }
  add(size: Size, x: number, y: number, z: number) { this.sheets[size].add(x, y, z) }
  clear() { for (const s of Object.values(this.sheets)) s.clear() }
  update(dt: number) { for (const s of Object.values(this.sheets)) s.update(dt) }
}
