import * as THREE from 'three'
import type { Reward } from '../sim/level.ts'
import type { FOUND, Learned } from '../sim/spells.ts'
import { withVision } from './materials.ts'
import { EMIT, gridUniforms, lean, snap } from './pixel.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

export const MANA_LIGHT = new THREE.Color(0.25, 0.55, 1)
export const PORTAL_LIGHT = new THREE.Color(0.3, 0.5, 1)

const CRYSTAL = (() => {
  const parts: Part[] = [{ geo: new THREE.CylinderGeometry(0.75, 0.95, 0.24, 7), color: 0x4a4a55, at: [0, 0.08, 0] }]
  const shards: [number, number, number, number, number][] = [[0, 0, 0.3, 1.7, 0], [0.38, 0.14, 0.2, 1.1, 0.35], [-0.34, 0.24, 0.19, 1, 0.4], [-0.1, -0.4, 0.2, 1.15, 0.4], [0.3, -0.32, 0.14, 0.7, 0.55]]
  for (const [x, z, r, h, tilt] of shards) {
    const l = Math.hypot(x, z) || 1, rot: [number, number, number] = [(z / l) * tilt, 0, (-x / l) * tilt]
    const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...rot))
    const at = (d: number): [number, number, number] => [x + up.x * d, 0.1 + up.y * d, z + up.z * d]
    parts.push({ geo: new THREE.CylinderGeometry(r, r * 0.75, h, 6), color: 0x58b4ff, at: at(h / 2), rot },
      { geo: new THREE.ConeGeometry(r, r * 1.9, 6), color: 0xbfe6ff, at: at(h + r * 0.95), rot })
  }
  return sculpt(parts)
})()

/** Кристалл маны; glow(k) меняет яркость вслед за запасом. */
export function makeCrystal() {
  const mat = withVision(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1450ff }), 'world')
  const mesh = new THREE.Mesh(CRYSTAL, mat)
  return { mesh, glow: (k: number) => { mat.emissiveIntensity = 0.08 + k * 0.75; mat.color.setScalar(0.35 + k * 0.65) } }
}

const PILLAR = sculpt([
  { geo: new THREE.CylinderGeometry(1.25, 1.4, 0.22, 8), color: 0x3c3946, at: [0, 0.08, 0] },
  { geo: new THREE.CylinderGeometry(0.86, 1, 0.3, 4), color: 0x55505f, at: [0, 0.32, 0] },
  { geo: new THREE.CylinderGeometry(0.42, 0.68, 2.7, 4), color: 0x474353, at: [0, 1.8, 0] },
  { geo: new THREE.ConeGeometry(0.42, 0.5, 4), color: 0x6b6478, at: [0, 3.4, 0] },
])
/** Руны: чёрточки на каждой из четырёх граней, вдоль её наклона. */
const RUNES = (() => {
  const parts: Part[] = []
  const strokes: [number, number, number, number, number][] = [[0, 0.95, 0.07, 0.42, 0], [0.13, 1.02, 0.06, 0.26, 0.8], [0, 1.6, 0.34, 0.06, 0.35], [0, 1.72, 0.06, 0.4, -0.5], [0, 2.3, 0.06, 0.4, 0], [-0.1, 2.38, 0.05, 0.22, -0.8], [0.1, 2.24, 0.05, 0.22, -0.8], [0, 2.86, 0.2, 0.05, 0.6]]
  for (let f = 0; f < 4; f++) {
    // Грани цилиндра с четырьмя сторонами смотрят по диагоналям.
    const a = Math.PI / 4 + (f * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a)
    for (const [dx, y, w, h, tilt] of strokes) {
      const out = (0.68 - (0.26 * (y - 0.45)) / 2.7) * Math.SQRT1_2 + 0.015
      const g = new THREE.BoxGeometry(w, h, 0.05).rotateZ(tilt).rotateX(-0.068).translate(dx, 0, out).rotateY(a)
      parts.push({ geo: g, color: 0xffffff, at: [0, y, 0] })
    }
    parts.push({ geo: new THREE.BoxGeometry(0.5, 0.05, 0.1), color: 0xffffff, at: [s * 0.95, 0.21, c * 0.95], rot: [0, a, 0] })
  }
  return sculpt(parts)
})()
const HEART = new THREE.OctahedronGeometry(0.3)

/** Обелиск силы; glow(k, time): k от 0 (потрачен) до 1. Над действующим парит камень. */
export function makeObelisk() {
  const mesh = new THREE.Mesh(PILLAR, withVision(tinted(), 'world'))
  const lit = withVision(new THREE.MeshBasicMaterial(), 'actor')
  const heart = new THREE.Mesh(HEART, lit)
  mesh.add(new THREE.Mesh(RUNES, lit), heart)
  return {
    mesh,
    glow: (k: number, time: number) => {
      const p = k * (0.85 + 0.15 * Math.sin(time * 2.4))
      lit.color.setRGB(0.07 + 1.7 * p, 0.06 + 0.75 * p, 0.09 + 3.2 * p)
      heart.visible = k > 0.02
      heart.scale.set(k, k * 1.5, k)
      heart.position.y = 4.25 + Math.sin(time * 1.7) * 0.12
      heart.rotation.y = time * 1.2
    },
  }
}

type Found = (typeof FOUND)[number]
export const SKILL_LIGHT: Record<Learned, THREE.Color> = { globe: new THREE.Color(0.4, 0.5, 1), hydra: new THREE.Color(1, 0.42, 0.1), flame: new THREE.Color(1, 0.5, 0.14), meteor: new THREE.Color(1, 0.26, 0.08), lightning: new THREE.Color(0.35, 0.65, 1) }
const SKILL_RING = new THREE.RingGeometry(1.02, 1.14, 40).rotateX(-Math.PI / 2), SKILL_DISC = new THREE.CircleGeometry(1.02, 40).rotateX(-Math.PI / 2)
/** Язык пламени: капля с острым концом. */
const TONGUE = new THREE.LatheGeometry([[0, -0.62], [0.34, -0.46], [0.46, -0.16], [0.34, 0.2], [0.14, 0.56], [0, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)), 7)
const STONE = new THREE.IcosahedronGeometry(0.42, 0), TAIL = new THREE.ConeGeometry(0.4, 1.3, 7, 1, true).translate(0, 0.72, 0)
const BALL = new THREE.IcosahedronGeometry(0.95, 1)
const ZIGZAG = (() => {
  const s = new THREE.Shape([[0.12, 0.95], [-0.46, -0.1], [-0.08, -0.1], [-0.24, -0.95], [0.48, 0.2], [0.08, 0.2], [0.42, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)))
  return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.1)
})()

/** Навык, который ждёт героя: светящийся знак над кругом на полу. */
export function makeSkill(spell: Found) {
  const lit = (r: number, g: number, b: number, opacity = 1) => withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide }), 'actor')
  const mesh = new THREE.Group(), sign = new THREE.Group(), c = SKILL_LIGHT[spell]
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, scale = 1, y = 0) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(scale); m.position.y = y; sign.add(m); return m }
  if (spell === 'flame') { add(TONGUE, lit(1.5, 0.75, 0.08), 0.55, -0.16); add(TONGUE, lit(0.95, 0.12, 0.01, 0.62)) }
  else if (spell === 'globe') { add(STONE, lit(1.1, 1.7, 3)); add(BALL, lit(0.12, 0.25, 1.5, 0.5), 0.78); add(BALL, lit(0.1, 0.1, 0.9, 0.25)); add(ZIGZAG, lit(0.6, 1.2, 2.6), 0.62) }
  else if (spell === 'lightning') { add(ZIGZAG, lit(0.22, 0.6, 1.7)); add(ZIGZAG, lit(0.05, 0.16, 0.9, 0.35), 1.22) }
  else {
    // Камень летит наискось, хвост тянется за ним.
    add(STONE, lit(0.07, 0.02, 0.012)).rotation.set(0.4, 0.7, 0)
    add(STONE, lit(0.9, 0.09, 0.008, 0.4), 1.25)
    add(TAIL, lit(1.1, 0.28, 0.02, 0.45)); add(TAIL, lit(0.8, 0.05, 0.005, 0.35), 1.3)
    sign.rotation.z = -0.55
  }
  const tilt = sign.rotation.z, spin = new THREE.Group()
  spin.add(sign)
  mesh.add(spin, new THREE.Mesh(SKILL_RING, lit(c.r * 0.8, c.g * 0.55, c.b * 0.8, 0.85)), new THREE.Mesh(SKILL_DISC, lit(c.r * 0.5, c.g * 0.35, c.b * 0.5, 0.22)))
  mesh.children[1].position.y = 0.07
  mesh.children[2].position.y = 0.05
  return {
    mesh,
    update: (time: number, k: number, yaw: number) => {
      // Плоский знак не крутится, а покачивается лицом к камере: так его легче узнать.
      spin.rotation.y = yaw + Math.sin(time * 1.6) * 0.55
      spin.position.y = 1.55 + Math.sin(time * 2.2) * 0.14
      sign.rotation.z = tilt + Math.sin(time * 1.1) * 0.05
      mesh.scale.setScalar(Math.max(0.001, k))
      mesh.children[1].scale.setScalar(1 + 0.06 * Math.sin(time * 3))
    },
  }
}

const MAX_HITS = 8
const HIT_TIME = 0.7

/** Силовое поле вокруг мага: в покое почти невидимо, а от удара по нему расходится волна из места попадания. */
export class ForceField {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private hits = Array.from({ length: MAX_HITS }, () => new THREE.Vector4(0, 1, 0, 1))
  private next = 0
  private born = 1
  private gone = 1
  private flash = 0
  private size: number

  /** size — во сколько раз поле больше, чем у мага. */
  constructor(size = 1) {
    this.size = size
    const geo = new THREE.IcosahedronGeometry(1, 5), n = geo.attributes.position.count, bary = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) bary[i * 3 + (i % 3)] = 1
    geo.setAttribute('bary', new THREE.BufferAttribute(bary, 3))
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NoBlending,
      uniforms: { ...gridUniforms, uHits: { value: this.hits }, uTime: { value: 0 }, uPower: { value: 1 }, uBorn: { value: 1 }, uGone: { value: 1 }, uFlash: { value: 0 }, uThin: { value: 1 / Math.sqrt(size) } },
      vertexShader: /* glsl */ `
        attribute vec3 bary; varying vec3 vDir, vBary, vN, vV;
        void main() {
          vDir = position; vBary = bary;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * position; vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec4 uHits[${MAX_HITS}]; uniform float uTime, uPower, uBorn, uGone, uFlash, uThin; ${EMIT}
        varying vec3 vDir, vBary, vN, vV;
        void main() {
          vec3 d = normalize(vDir);
          // Соты: граница проходит там, где две ближайшие вершины равноудалены.
          float hi = max(vBary.x, max(vBary.y, vBary.z)), lo = min(vBary.x, min(vBary.y, vBary.z)), mid = 1.0 - hi - lo;
          float cell = step(hi - mid, 0.09);
          float facing = abs(normalize(vN).z), rim = step(facing, 0.33 * uThin);
          float wave = 0.0;
          for (int i = 0; i < ${MAX_HITS}; i++) {
            float age = uHits[i].w;
            if (age >= 1.0) continue;
            float ang = acos(clamp(dot(d, uHits[i].xyz), -1.0, 1.0)), fade = 1.0 - age;
            wave += exp(-pow((ang - age * 3.4) * 4.0, 2.0)) * fade + exp(-ang * 2.6) * fade * fade * 1.7;
          }
          // Много ударов сразу не должны превращать поле в белое пятно.
          wave = wave / (1.0 + wave * 0.75);
          // Появление: светящаяся кромка поднимается снизу вверх.
          float line = uBorn * 2.6 - 1.3, shown = smoothstep(line, line - 0.12, d.y);
          float sweep = uBorn < 1.0 ? exp(-pow((d.y - line) * 7.0, 2.0)) * 2.0 : 0.0;
          // Обод светлый с той стороны, откуда свет, и редеет вместе с прочностью.
          float side = dot(normalize(vN).xy, vec2(-0.6, 0.8)), idle = rim * (0.55 + 0.45 * uPower) * (side > 0.1 ? 1.0 : 0.62) + 0.5 * step(1.0 - 0.03 * uThin * uThin, dot(normalize(vN), vec3(-0.45, 0.6, 0.66))) + 0.07;
          float burst = uGone < 1.0 ? (1.0 - uGone) * (0.06 + cell * 1.1) : 0.0;
          float glow = (idle + wave * (0.25 + cell * 1.6) + uFlash * (0.1 + cell * 0.35)) * shown * step(1.0, uGone) + sweep * (0.4 + cell) + burst;
          float heat = wave + sweep + burst + rim * step(0.55, side);
          emit(heat > 0.7 ? vec3(0.9, 0.98, 1.0) : heat > 0.3 ? vec3(0.5, 0.82, 1.0) : vec3(0.25, 0.52, 0.98), glow);
        }`,
    }))
    this.mesh.visible = false
    this.mesh.renderOrder = 5
  }

  raise() { this.born = 0; this.gone = 1 }

  /** Удар со стороны (dx, dz) в мировых координатах. */
  hit(dx: number, dz: number) {
    const l = Math.hypot(dx, dz) || 1
    this.hits[this.next].set((dx / l) * 0.92, 0.25 + Math.random() * 0.3, (dz / l) * 0.92, 0)
    const h = this.hits[this.next], k = Math.hypot(h.x, h.y, h.z)
    h.x /= k; h.y /= k; h.z /= k
    this.next = (this.next + 1) % MAX_HITS
    this.flash = 1
  }

  shatter() { this.gone = 0 }

  /** power — оставшаяся доля прочности. */
  update(dt: number, time: number, x: number, z: number, power: number) {
    this.born = Math.min(1, this.born + dt / 0.45)
    this.gone = Math.min(1, this.gone + dt / 0.35)
    this.flash *= Math.exp(-dt * 8)
    for (const h of this.hits) h.w = Math.min(1, h.w + dt / HIT_TIME)
    this.mesh.visible = power > 0 || this.gone < 1
    const swell = 1 + (this.gone < 1 ? this.gone * 0.5 : this.flash * 0.05)
    const [sx, sz] = snap(x, z)
    this.mesh.position.set(sx, 1.2 * this.size, sz)
    this.mesh.scale.set(1.3 * swell, (this.size > 1 ? 1.25 : 1.55) * swell, 1.3 * swell).multiplyScalar(this.size)
    lean(this.mesh)
    const u = this.mesh.material.uniforms
    u.uTime.value = time; u.uPower.value = power; u.uBorn.value = this.born; u.uGone.value = this.gone; u.uFlash.value = this.flash
  }
}

/** Портал: овал с закрученным синим вихрем, развёрнутый к камере. */
export class PortalView {
  readonly group = new THREE.Group()
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.NoBlending, uniforms: { ...gridUniforms, t: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 vP; ${EMIT}
      void main() {
        float a = atan(vP.y, vP.x), r = length(vP);
        float edge = 0.86 + 0.035 * sin(a * 5.0 + t * 3.0) + 0.025 * sin(a * 9.0 - t * 4.3);
        if (r > 1.0) discard;
        float swirl = sin(a * 3.0 + r * 9.0 - t * 5.0) * 0.5 + 0.5;
        float fine = sin(a * 7.0 - r * 17.0 + t * 7.0) * 0.5 + 0.5;
        // Вихрь из четырёх сплошных тонов и белый обод.
        float k = (swirl * swirl * 0.8 + fine * 0.3) * smoothstep(0.0, 0.5, r) + (bayer(ivec2(gl_FragCoord.xy) + ivec2(uPix)) - 0.5) * 0.12;
        vec3 col = k > 0.75 ? vec3(0.42, 0.78, 1.0) : k > 0.45 ? vec3(0.2, 0.42, 0.95) : k > 0.2 ? vec3(0.17, 0.2, 0.62) : vec3(0.1, 0.07, 0.3);
        if (r > edge) discard;
        if (r > edge - 0.07) col = vec3(0.92, 0.98, 1.0); else if (r > edge - 0.15) col = vec3(0.5, 0.85, 1.0);
        emit(col, 1.0);
      }`,
  })
  private door = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 4.1).translate(0, 2.05, 0), this.mat)
  private floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 30).rotateX(-Math.PI / 2),
    withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.35, 1.3), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor'))

  constructor() {
    // Камера смотрит сверху: чуть отклоняем овал, чтобы он не казался сплюснутым.
    this.door.rotation.x = -0.5
    this.door.position.set(0, 0.05, 0.5)
    this.floor.position.y = 0.09
    this.group.add(this.door, this.floor)
    this.group.visible = false
  }

  update(portal: { x: number; z: number; t: number } | null, time: number, yaw: number, seen: boolean) {
    this.group.visible = !!portal && seen
    if (!portal) return
    // Сначала тонкая светящаяся щель, затем раскрывается во всю ширину.
    const k = Math.min(1, portal.t / 0.9), high = Math.min(1, k * 2.2), wide = Math.max(0.04, Math.min(1, k * 1.8 - 0.8))
    this.group.position.set(portal.x, 0, portal.z)
    this.group.rotation.y = yaw
    this.door.scale.set(wide, high, 1)
    this.floor.scale.setScalar(wide)
    this.mat.uniforms.t.value = time
  }
}

/** Каменный круг с рунами на полу под порталом посреди карты. */
export function makeDais(): THREE.Object3D {
  const parts: Part[] = [{ geo: new THREE.CylinderGeometry(2.3, 2.45, 0.08, 12), color: 0x3d414e, at: [0, 0.04, 0] }], slab = new THREE.BoxGeometry(1, 1, 1)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
    parts.push({ geo: slab, color: i % 2 ? 0x6b7184 : 0x596074, at: [s * 2.3, 0.08, c * 2.3], rot: [0, a, 0], scale: [1.02, 0.16, 0.62] },
      { geo: slab, color: 0x4f9dff, at: [s * 2.3, 0.165, c * 2.3], rot: [0, a + (i % 3) * 0.5, 0], scale: [0.42, 0.02, 0.09], glow: 1.4 })
  }
  const mesh = new THREE.Mesh(sculpt(parts), withVision(tinted(), 'world'))
  return mesh
}

/** Надевает на мага вещь, полученную за зачистку. */
export function wear(root: THREE.Object3D, item: Reward) {
  const chest = root.getObjectByName('chest')
  // Сердце: горит на груди в чёрной оправе.
  if (item.id === 'demon_heart' && chest) {
    const lobe = new THREE.IcosahedronGeometry(0.1, 1), y = 0.3, z = 0.5
    chest.add(new THREE.Mesh(sculpt([
      ...[-1, 1].flatMap((s): Part[] => [
        { geo: lobe, color: 0xff1a22, at: [s * 0.062, y + 0.04, z], glow: 2 },
        { geo: new THREE.ConeGeometry(0.03, 0.2, 4).translate(0, 0.1, 0), color: 0x2a1014, at: [s * 0.13, y + 0.06, z - 0.02], rot: [0.2, 0, -s * 0.9] },
      ]),
      { geo: new THREE.ConeGeometry(0.135, 0.2, 7), color: 0xff1a22, at: [0, y - 0.08, z], rot: [Math.PI, 0, 0], scale: [1, 1, 0.75], glow: 2 },
    ]), tinted()))
  }
  // Плащ истинного мага: глубокий синий с золотым воротом и сияющей застёжкой.
  const cape = root.getObjectByName('Mage_Cape') as THREE.Mesh | undefined
  if (item.id === 'mage_mantle' && cape?.isMesh) {
    cape.material = new THREE.MeshStandardMaterial({ color: 0x2b49d8, emissive: 0x0a1a66, flatShading: true })
    const parts: Part[] = [], gold = 0xf2c14a
    for (let i = 0; i < 7; i++) {
      // Стоячий ворот раскрыт спереди.
      const a = Math.PI + (i - 3) * 0.42, s = Math.sin(a), c = Math.cos(a)
      parts.push({ geo: new THREE.BoxGeometry(0.2, 0.34, 0.04), color: 0x2b49d8, at: [s * 0.42, 0.56, c * 0.42], rot: [c * 0.35, a, -s * 0.35] }, { geo: new THREE.BoxGeometry(0.21, 0.05, 0.06), color: gold, at: [s * 0.48, 0.73, c * 0.48], rot: [c * 0.35, a, -s * 0.35], glow: 0.5 })
    }
    for (const s of [-1, 1]) parts.push({ geo: new THREE.IcosahedronGeometry(0.08), color: 0x6fc4ff, at: [s * 0.3, 0.5, 0.36], glow: 2 }, { geo: new THREE.TorusGeometry(0.1, 0.025, 4, 8), color: gold, at: [s * 0.3, 0.5, 0.36], glow: 0.5 })
    root.getObjectByName('chest')!.add(new THREE.Mesh(sculpt(parts), tinted()))
  }
  // Сапоги с золотыми крыльями. Кость голени смотрит вниз.
  if (item.id === 'swift_boots') for (const side of ['l', 'r']) {
    const shin = root.getObjectByName(`lowerleg${side}`), s = side === 'l' ? 1 : -1
    if (!shin) continue
    const parts: Part[] = [{ geo: new THREE.CylinderGeometry(0.17, 0.15, 0.2, 8), color: 0x7a3d1a, at: [0, 0.1, 0] }, { geo: new THREE.TorusGeometry(0.165, 0.03, 4, 8).rotateX(Math.PI / 2), color: 0xffd24a, at: [0, 0.02, 0], glow: 0.7 }]
    for (let i = 0; i < 3; i++) parts.push({ geo: new THREE.ConeGeometry(0.06, 0.42 - i * 0.08, 4).translate(0, 0.2, 0), color: 0xfff0b8, at: [s * 0.16, 0.12 + i * 0.05, 0], rot: [0, 0, -s * (2.2 - i * 0.4)], scale: [1, 1, 0.5], glow: 0.9 })
    shin.add(new THREE.Mesh(sculpt(parts), tinted()))
  }
}
