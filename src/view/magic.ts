import * as THREE from 'three'
import type { Reward } from '../sim/level.ts'
import { withVision } from './materials.ts'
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
  mesh.castShadow = true
  return { mesh, glow: (k: number) => { mat.emissiveIntensity = 0.08 + k * 0.75; mat.color.setScalar(0.35 + k * 0.65) } }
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

  constructor() {
    const geo = new THREE.IcosahedronGeometry(1, 5), n = geo.attributes.position.count, bary = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) bary[i * 3 + (i % 3)] = 1
    geo.setAttribute('bary', new THREE.BufferAttribute(bary, 3))
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uHits: { value: this.hits }, uTime: { value: 0 }, uPower: { value: 1 }, uBorn: { value: 1 }, uGone: { value: 1 }, uFlash: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 bary; varying vec3 vDir, vBary, vN, vV;
        void main() {
          vDir = position; vBary = bary;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * position; vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec4 uHits[${MAX_HITS}]; uniform float uTime, uPower, uBorn, uGone, uFlash;
        varying vec3 vDir, vBary, vN, vV;
        void main() {
          vec3 d = normalize(vDir);
          // Соты: граница проходит там, где две ближайшие вершины равноудалены.
          float hi = max(vBary.x, max(vBary.y, vBary.z)), lo = min(vBary.x, min(vBary.y, vBary.z)), mid = 1.0 - hi - lo;
          float cell = 1.0 - smoothstep(0.03, 0.16, hi - mid);
          float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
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
          float idle = rim * (0.5 + 0.12 * sin(uTime * 2.0 + d.y * 6.0)) + cell * 0.035;
          float burst = uGone < 1.0 ? (1.0 - uGone) * (0.06 + cell * 1.1) : 0.0;
          float glow = (idle * (0.45 + 0.55 * uPower) + wave * (0.35 + cell * 1.6) + uFlash * (0.12 + cell * 0.35)) * shown * step(1.0, uGone) + sweep * (0.4 + cell) + burst;
          vec3 col = mix(vec3(0.12, 0.42, 1.5), vec3(0.75, 1.5, 2.8), clamp(wave + sweep + burst, 0.0, 1.0));
          gl_FragColor = vec4(col * glow, 1.0);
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
    this.mesh.position.set(x, 1.2, z)
    this.mesh.scale.set(1.3 * swell, 1.55 * swell, 1.3 * swell)
    const u = this.mesh.material.uniforms
    u.uTime.value = time; u.uPower.value = power; u.uBorn.value = this.born; u.uGone.value = this.gone; u.uFlash.value = this.flash
  }
}

/** Портал: овал с закрученным синим вихрем, развёрнутый к камере. */
export class PortalView {
  readonly group = new THREE.Group()
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 vP;
      void main() {
        float a = atan(vP.y, vP.x), r = length(vP);
        float edge = 0.86 + 0.035 * sin(a * 5.0 + t * 3.0) + 0.025 * sin(a * 9.0 - t * 4.3);
        if (r > 1.0) discard;
        float swirl = sin(a * 3.0 + r * 9.0 - t * 5.0) * 0.5 + 0.5;
        float fine = sin(a * 7.0 - r * 17.0 + t * 7.0) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.01, 0.03, 0.2), vec3(0.1, 0.4, 1.7), swirl * swirl * 0.8 + fine * 0.25) * smoothstep(0.0, 0.5, r);
        float rim = exp(-pow((r - edge) * 15.0, 2.0));
        col += vec3(0.5, 1.3, 3.8) * rim;
        float alpha = max(1.0 - smoothstep(edge - 0.03, edge + 0.03, r), rim);
        gl_FragColor = vec4(col, alpha * 0.95);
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

/** Надевает на мага вещь, полученную за зачистку. */
export function wear(root: THREE.Object3D, item: Reward) {
  const chest = root.getObjectByName('chest')
  if (item.id === 'bone_armor' && chest) {
    const bone = 0xe9dfc0, parts: Part[] = []
    const rib = new THREE.TorusGeometry(0.42, 0.045, 4, 9, Math.PI), spike = new THREE.ConeGeometry(0.07, 0.36, 5), ball = new THREE.IcosahedronGeometry(0.21)
    for (let i = 0; i < 3; i++) parts.push({ geo: rib, color: bone, at: [0, 0.12 + i * 0.13, 0.05], rot: [Math.PI / 2, 0, 0], scale: [1 - i * 0.04, 0.95, 1] })
    for (const s of [-1, 1]) {
      parts.push({ geo: ball, color: bone, at: [s * 0.48, 0.42, 0], scale: [1.1, 0.8, 1.1] })
      for (let i = -1; i <= 1; i++) parts.push({ geo: spike, color: 0xfff6da, at: [s * 0.58, 0.6, i * 0.14], rot: [i * 0.5, 0, -s * 0.55] })
    }
    chest.add(new THREE.Mesh(sculpt(parts), tinted()))
  }
  const cape = root.getObjectByName('Mage_Cape') as THREE.Mesh | undefined
  if (item.id === 'scale_cloak' && cape?.isMesh) {
    cape.material = new THREE.MeshStandardMaterial({ color: 0x2f9c7d, flatShading: true })
  }
}
