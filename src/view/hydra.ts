import * as THREE from 'three'
import type { Hydra } from '../sim/world.ts'
import { withVision } from './materials.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

type V = [number, number, number]
const LINKS = 6, STEP = 0.36
const HIDE = 0x7a1410, BELLY = 0xff8a1e, HORN = 0x2a1210, HOT = 0xffc23a
const ball = new THREE.IcosahedronGeometry(1, 0), box = new THREE.BoxGeometry(1, 1, 1)

/** Звено шеи: тёмная чешуя сзади, раскалённое брюхо спереди и гребень. */
const link = (i: number) => {
  const r = 0.3 - i * 0.025
  return sculpt([
    limb([0, -0.05, 0], [0, STEP + 0.05, 0], r, r - 0.025, HIDE, 0.08, 7),
    { geo: box, color: BELLY, at: [0, STEP / 2, r * 0.86], scale: [r * 0.95, STEP * 0.62, 0.09], glow: 0.75 },
    limb([0, STEP * 0.4, -r * 0.8], [0, STEP * 1.05, -r - 0.24], 0.09, 0.005, HOT, 0.35, 4),
  ])
}
const NECK = Array.from({ length: LINKS }, (_, i) => link(i))
const SKULL = sculpt([
  { geo: ball, color: HIDE, at: [0, 0.12, 0.02], scale: [0.29, 0.23, 0.32], glow: 0.08 },
  { geo: box, color: HIDE, at: [0, 0.12, 0.42], rot: [0.12, 0, 0], scale: [0.34, 0.17, 0.52], glow: 0.08 },
  { geo: box, color: BELLY, at: [0, 0.02, 0.34], scale: [0.24, 0.05, 0.6], glow: 1.1 },
  ...[-1, 1].flatMap((s): Part[] => [
    { geo: box, color: 0xfff0a0, at: [s * 0.2, 0.22, 0.24], rot: [0, 0, s * 0.45], scale: [0.09, 0.07, 0.15], glow: 3 },
    limb([s * 0.17, 0.26, -0.1], [s * 0.34, 0.5, -0.5], 0.09, 0.008, HORN),
    limb([s * 0.25, 0.06, -0.08], [s * 0.52, 0.12, -0.36], 0.08, 0.006, HOT, 1.1, 4),
    limb([s * 0.12, 0.03, 0.62], [s * 0.12, -0.12, 0.64], 0.035, 0.003, 0xfff2d0, 0.4, 4),
  ]),
])
const JAW = sculpt([
  { geo: box, color: HIDE, at: [0, -0.04, 0.28], scale: [0.27, 0.09, 0.56], glow: 0.08 },
  ...[-1, 1].map((s) => limb([s * 0.1, 0, 0.5], [s * 0.1, 0.12, 0.52], 0.03, 0.003, 0xfff2d0, 0.4, 4)),
])
/** Кольцо обломков, из которого гидра вылезает. */
const CRUST = sculpt(Array.from({ length: 9 }, (_, i): Part => {
  const a = (i / 9) * Math.PI * 2, k = 0.8 + ((i * 7) % 5) * 0.11
  return { geo: ball, color: i % 2 ? 0x2b2220 : 0x3a2c27, at: [Math.sin(a) * 1.05, 0.05, Math.cos(a) * 1.05] as V, rot: [i, i * 2, 0], scale: [0.3 * k, 0.24 * k, 0.24 * k] }
}))
const POOL = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2)
const skin = withVision(tinted(), 'actor')
const lava = withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.3, 0.02) }), 'actor')

export const HYDRA_LIGHT = new THREE.Color(1, 0.42, 0.12)
const ease = (k: number) => 1 - (1 - k) ** 3

interface Neck { links: THREE.Group[]; head: THREE.Group; jaw: THREE.Mesh; lean: number; phase: number; bite: number }

/** Огненная гидра: три шеи из лужи лавы. Стреляют по очереди: голова откидывается и бьёт вперёд. */
export class HydraView {
  readonly group = new THREE.Group()
  private body = new THREE.Group()
  private pool = new THREE.Mesh(POOL, lava)
  private necks: Neck[] = []
  private next = 0
  private rot: number
  private gone = 0

  constructor(h: Hydra) {
    this.rot = h.rot
    const mesh = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, skin); m.castShadow = true; return m }
    this.pool.position.y = 0.06
    for (const [i, side] of [0, -1, 1].entries()) {
      const links: THREE.Group[] = [], root = new THREE.Group()
      root.position.set(side * 0.42, 0, i ? -0.12 : 0.22)
      let parent: THREE.Object3D = root
      for (let k = 0; k < LINKS; k++) {
        const g = new THREE.Group()
        g.position.y = k ? STEP : -0.1
        g.add(mesh(NECK[k]))
        parent.add(g)
        links.push(g)
        parent = g
      }
      const head = new THREE.Group(), jaw = mesh(JAW)
      head.position.y = STEP
      head.add(mesh(SKULL), jaw)
      parent.add(head)
      this.body.add(root)
      this.necks.push({ links, head, jaw, lean: side, phase: i * 2.1, bite: 9 })
    }
    this.group.add(this.pool, mesh(CRUST), this.body)
    this.group.position.set(h.x, 0, h.z)
  }

  shoot() {
    this.necks[this.next].bite = 0
    this.next = (this.next + 1) % this.necks.length
  }

  /** h — null, когда срок вышел: гидра уходит обратно. false — её больше нет. */
  update(h: Hydra | null, dt: number, time: number): boolean {
    if (!h) this.gone += dt / 0.6
    if (this.gone >= 1) return false
    const up = h ? ease(Math.min(1, h.t / 0.5)) : 1 - this.gone ** 2
    if (h) this.rot += Math.atan2(Math.sin(h.rot - this.rot), Math.cos(h.rot - this.rot)) * Math.min(1, dt * 12)
    this.body.rotation.y = this.rot
    this.body.position.y = (up - 1) * 2.7
    this.pool.scale.setScalar(Math.max(0.01, up) * (1 + 0.05 * Math.sin(time * 5)))
    this.group.children[1].scale.setScalar(Math.max(0.01, up))
    for (const n of this.necks) {
      n.bite += dt
      // Бросок вперёд за десятую долю секунды и медленный возврат.
      const strike = n.bite < 0.1 ? n.bite / 0.1 : Math.max(0, 1 - (n.bite - 0.1) / 0.45)
      n.links.forEach((g, k) => {
        const low = k < LINKS / 2, wave = Math.sin(time * 2.6 + n.phase - k * 0.7)
        // Шея стоит буквой S: снизу откинута назад, сверху клонится к цели.
        g.rotation.x = (low ? -0.17 : 0.33) + wave * 0.06 + strike * (low ? 0.13 : 0.04)
        g.rotation.z = -n.lean * (low ? 0.24 : -0.1) + Math.sin(time * 1.9 + n.phase + k * 0.6) * 0.07
      })
      n.head.rotation.x = -0.25 + Math.sin(time * 2.6 + n.phase) * 0.08 - strike * 0.35
      n.jaw.rotation.x = 0.22 + 0.1 * Math.sin(time * 3.3 + n.phase) + strike * 0.6
    }
    return true
  }
}
