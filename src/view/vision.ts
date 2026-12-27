import * as THREE from 'three'
import type { Grid } from '../sim/grid.ts'

/** Пикселей карты на единицу мира. */
const PPU = 12
/** Больше этого карта не нужна: иначе крупный уровень зря нагружает видеокарту. */
const MAX_MAP = 2048
/** На сколько взгляд и свет заходят в толщу стен (верх стен факелы почти не освещают). */
const SIGHT_PEN = 1.9
const LIGHT_PEN = 0.05

export interface LightSpec { x: number; z: number; color: THREE.Color; intensity: number; radius: number; steady?: boolean; blink?: boolean; broken?: boolean }

/** Общие для всех материалов сцены данные о видимости и свете. */
export const visionUniforms = {
  uVis: { value: null as THREE.Texture | null },
  uLight: { value: null as THREE.Texture | null },
  uWorld: { value: new THREE.Vector2(1, 1) },
}

const FAN_VERT = /* glsl */ `
  uniform vec2 uWorld;
  varying vec2 vP;
  void main() {
    vP = position.xz;
    gl_Position = vec4(position.xz / uWorld * 2.0 - 1.0, 0.0, 1.0);
  }`

const additive = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
} as const

/** Веер треугольников, повторяющий многоугольник видимости. */
class Fan {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private pos = new THREE.BufferAttribute(new Float32Array(0), 3)

  constructor(material: THREE.ShaderMaterial) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    this.mesh.frustumCulled = false
  }

  set(x: number, z: number, poly: Float32Array) {
    const n = poly.length / 2
    if (this.pos.count !== n + 1) {
      this.mesh.geometry.dispose()
      const g = new THREE.BufferGeometry()
      this.pos = new THREE.BufferAttribute(new Float32Array((n + 1) * 3), 3)
      this.pos.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('position', this.pos)
      const idx = new Uint16Array(n * 3)
      for (let i = 0; i < n; i++) idx.set([0, i + 1, ((i + 1) % n) + 1], i * 3)
      g.setIndex(new THREE.BufferAttribute(idx, 1))
      this.mesh.geometry = g
    }
    const a = this.pos.array as Float32Array
    a[0] = x; a[2] = z
    for (let i = 0; i < n; i++) { a[i * 3 + 3] = poly[i * 2]; a[i * 3 + 5] = poly[i * 2 + 1] }
    this.pos.needsUpdate = true
  }
}

class LightFan extends Fan {
  constructor() {
    super(new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uWorld: visionUniforms.uWorld, uPos: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color() }, uRadius: { value: 1 } },
      vertexShader: FAN_VERT,
      fragmentShader: /* glsl */ `
        uniform vec2 uPos; uniform vec3 uColor; uniform float uRadius; varying vec2 vP;
        void main() {
          float q = min(distance(vP, uPos) / uRadius, 1.0);
          float w = 1.0 - q * q;
          gl_FragColor = vec4(uColor * w * w / (1.0 + 5.0 * q * q), 1.0);
        }`,
    }))
  }

  place(l: LightSpec, grid: Grid) {
    this.set(l.x, l.z, grid.visibility(l.x, l.z, LIGHT_PEN, l.radius + 2))
    this.shade(l, 1)
  }

  shade(l: LightSpec, k: number) {
    const u = this.mesh.material.uniforms
    u.uPos.value.set(l.x, l.z)
    u.uColor.value.copy(l.color).multiplyScalar(l.intensity * k)
    u.uRadius.value = l.radius
  }
}

/** Яркость неисправной лампы: то долго темно, то судорожная дрожь, то ненадолго ровный свет. */
export function brokenLight(time: number, l: { x: number; z: number }): number {
  const seed = l.x * 1.7 + l.z * 2.3, slow = Math.sin(time * 0.9 + seed) + Math.sin(time * 0.37 + seed * 2)
  if (slow < -0.35) return 0.04
  if (slow > 0.75) return 0.9
  return Math.sin(time * 23 + seed) + Math.sin(time * 37 + seed * 3) > 0.1 ? 0.85 : 0.08
}

/**
 * Каждый кадр рисует сверху две карты уровня:
 *  — видимость (R — видно вместе со стенами, G — только сам пол);
 *  — свет от факелов и заклинаний, честно перекрытый стенами.
 */
export class VisionMap {
  /** Дальность, на которой взгляд растворяется в темноте. */
  sightRadius = 40
  surge = 0
  /** Стены могут меняться (ворота), поэтому карта смотрит на решётку текущего мира. */
  grid: Grid
  private vis: THREE.WebGLRenderTarget
  private soft: THREE.WebGLRenderTarget
  private light: THREE.WebGLRenderTarget
  private camera = new THREE.Camera()
  private visScene = new THREE.Scene()
  private lightScene = new THREE.Scene()
  private wide: Fan
  private exact: Fan
  private blur: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private statics: { fan: LightFan; spec: LightSpec; phase: number }[] = []
  private dynamics: LightFan[] = []

  constructor(grid: Grid, statics: LightSpec[]) {
    this.grid = grid
    const ppu = Math.min(PPU, MAX_MAP / Math.max(grid.worldW, grid.worldH))
    const w = Math.round(grid.worldW * ppu), h = Math.round(grid.worldH * ppu)
    const rt = (type: THREE.TextureDataType) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false })
    this.vis = rt(THREE.UnsignedByteType)
    this.soft = rt(THREE.UnsignedByteType)
    this.light = rt(THREE.HalfFloatType)
    this.activate()

    const sight = (mask: THREE.Vector3) => new Fan(new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uWorld: visionUniforms.uWorld, uEye: { value: new THREE.Vector2() }, uRadius: { value: 1 }, uMask: { value: mask } },
      vertexShader: FAN_VERT,
      fragmentShader: /* glsl */ `
        uniform vec2 uEye; uniform float uRadius; uniform vec3 uMask; varying vec2 vP;
        void main() { gl_FragColor = vec4(uMask * (1.0 - smoothstep(0.7 * uRadius, uRadius, distance(vP, uEye))), 1.0); }`,
    }))
    this.wide = sight(new THREE.Vector3(1, 0, 0))
    this.exact = sight(new THREE.Vector3(0, 1, 0))
    this.visScene.add(this.wide.mesh, this.exact.mesh)

    const full = new THREE.PlaneGeometry(2, 2)
    const screenVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
    this.blur = new THREE.Mesh(full, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { t: { value: this.vis.texture }, px: { value: new THREE.Vector2(1 / w, 1 / h) } },
      vertexShader: screenVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(t, vUv) * 2.0;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.785398;
            vec2 d = vec2(cos(a), sin(a)) * px;
            c += texture2D(t, vUv + d * 1.5) + texture2D(t, vUv + d * 3.0) * 0.6;
          }
          gl_FragColor = c / 14.8;
        }`,
    }))
    this.blur.frustumCulled = false

    for (const spec of statics) {
      const fan = new LightFan()
      fan.place(spec, grid)
      this.lightScene.add(fan.mesh)
      this.statics.push({ fan, spec, phase: Math.random() * 100 })
    }
  }

  /** Делает карты этого уровня текущими для всех материалов. */
  activate() {
    visionUniforms.uWorld.value.set(this.grid.worldW, this.grid.worldH)
    visionUniforms.uVis.value = this.soft.texture
    visionUniforms.uLight.value = this.light.texture
  }

  update(renderer: THREE.WebGLRenderer, eyeX: number, eyeZ: number, time: number, lights: LightSpec[]) {
    this.wide.set(eyeX, eyeZ, this.grid.visibility(eyeX, eyeZ, SIGHT_PEN, this.sightRadius + 4))
    this.exact.set(eyeX, eyeZ, this.grid.visibility(eyeX, eyeZ, 0, this.sightRadius + 4))
    for (const f of [this.wide, this.exact]) {
      f.mesh.material.uniforms.uEye.value.set(eyeX, eyeZ)
      f.mesh.material.uniforms.uRadius.value = this.sightRadius
    }
    // Скачок напряжения: все лампы на миг проседают.
    const sag = this.surge > 0 ? 1 - Math.min(1, this.surge * 1.6) * (0.55 + 0.45 * Math.sin(time * 47)) : 1
    for (const s of this.statics) {
      if (s.spec.broken) { s.fan.shade(s.spec, brokenLight(time, s.spec) * sag); continue }
      // Аварийная лампа медленно вспыхивает и гаснет.
      if (s.spec.blink) { s.fan.shade(s.spec, (0.5 + 0.5 * Math.sin(time * 2.6 + s.phase)) * sag); continue }
      if (s.spec.steady) { s.fan.shade(s.spec, sag); continue }
      const t = time * 7 + s.phase
      s.fan.shade(s.spec, 0.9 + 0.07 * Math.sin(t) + 0.05 * Math.sin(t * 2.3 + 1) + 0.03 * Math.sin(t * 5.1))
    }
    while (this.dynamics.length < lights.length) {
      const fan = new LightFan()
      this.dynamics.push(fan)
      this.lightScene.add(fan.mesh)
    }
    this.dynamics.forEach((fan, i) => {
      fan.mesh.visible = i < lights.length
      if (i < lights.length) fan.place(lights[i], this.grid)
    })

    const autoClear = renderer.autoClear
    renderer.autoClear = false
    const pass = (target: THREE.WebGLRenderTarget, what: THREE.Object3D) => {
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(what, this.camera)
    }
    pass(this.vis, this.visScene)
    pass(this.soft, this.blur)
    pass(this.light, this.lightScene)
    renderer.setRenderTarget(null)
    renderer.autoClear = autoClear
  }
}
