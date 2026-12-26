import * as THREE from 'three'
import type { Body, PlayOptions } from './actor.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const NECK = 6, TAIL = 14, RINGS = NECK + TAIL, SIDES = 7
const GAP = 0.25
/** Как выглядит змея: полосы спины, брюхо, голова и толщина тела. */
interface Look { back: THREE.Color[]; belly: THREE.Color; head: THREE.BufferGeometry; thick: number }

const HEAD = (() => {
  const ball = new THREE.IcosahedronGeometry(1, 1), box = new THREE.BoxGeometry(1, 1, 1), spike = new THREE.ConeGeometry(1, 1, 4)
  const parts: Part[] = [
    { geo: ball, color: 0x232027, at: [0, 0.03, 0.12], scale: [0.27, 0.16, 0.36] },
    { geo: ball, color: 0x71644f, at: [0, -0.06, 0.12], scale: [0.22, 0.1, 0.32] },
    { geo: box, color: 0x7a0f18, at: [0, -0.04, 0.6], scale: [0.03, 0.015, 0.34] },
  ]
  for (const s of [-1, 1]) {
    parts.push(
      { geo: ball, color: 0xff3a12, at: [s * 0.17, 0.11, 0.27], rot: [0, 0, s * 0.5], scale: [0.07, 0.04, 0.085], glow: 2.2 },
      { geo: box, color: 0x0d0b0e, at: [s * 0.17, 0.175, 0.26], rot: [0.1, 0, s * 0.55], scale: [0.16, 0.05, 0.22] },
      { geo: spike, color: 0x8d8468, at: [s * 0.17, 0.2, -0.02], rot: [-1.1, 0, -s * 0.4], scale: [0.045, 0.3, 0.045] },
      { geo: spike, color: 0xd8cdb0, at: [s * 0.09, -0.17, 0.38], rot: [Math.PI, 0, 0], scale: [0.035, 0.26, 0.035] },
    )
  }
  return sculpt(parts)
})()

const COBRA: Look = { back: [new THREE.Color(0x232027), new THREE.Color(0x571712)], belly: new THREE.Color(0x71644f), head: HEAD, thick: 1 }

const ease = (k: number) => k * k * (3 - 2 * k)
const between = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))))

/** Кобра: тело пересчитывается каждый кадр — хвост ползёт следом за шеей, а поднятая голова бросается вперёд. */
export class Snake implements Body {
  readonly root = new THREE.Group()
  protected head: THREE.Mesh
  private thick: number
  private body: THREE.Mesh
  private pos: THREE.BufferAttribute
  private chain: THREE.Vector3[] = []
  private line = Array.from({ length: RINGS }, () => new THREE.Vector3())
  protected time = Math.random() * 10
  private moving = 0
  private action = { name: 'idle', t: 0, speed: 1 }
  protected jerk = 0
  private death = 0

  constructor({ back, belly, head, thick }: Look = COBRA) {
    this.head = new THREE.Mesh(head, tinted())
    this.thick = thick
    const g = new THREE.BufferGeometry(), n = RINGS * SIDES
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    // Грани считает шейдер, но теням всё равно нужна хоть какая-то нормаль.
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    const colors = new Float32Array(n * 3), idx: number[] = []
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < SIDES; s++) {
        const below = Math.cos((s / SIDES) * Math.PI * 2) > 0.5
        const c = below ? belly : back[Math.floor(r / 2) % 2]
        colors.set([c.r, c.g, c.b], (r * SIDES + s) * 3)
        if (r === RINGS - 1) continue
        const a = r * SIDES + s, b = r * SIDES + ((s + 1) % SIDES)
        idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.setIndex(idx)
    const mat = tinted()
    mat.flatShading = true
    mat.side = THREE.DoubleSide
    this.body = new THREE.Mesh(g, mat)
    this.body.frustumCulled = false
    this.root.add(this.body, this.head)
  }

  duration() { return 1 }

  play(name: string, { speed = 1, restart = false }: PlayOptions = {}) {
    if (name === 'hit') this.jerk = 1
    if (name === this.action.name && !restart) { this.action.speed = speed; return }
    this.action = { name, t: 0, speed }
  }

  update(dt: number) {
    const { root, action, line, chain } = this
    this.time += dt
    action.t += dt * action.speed
    this.jerk *= Math.exp(-dt * 9)
    // Звенья хвоста лежат в мире, а рисуются в масштабе тела.
    const size = root.scale.x, gap = GAP * size
    const x = root.position.x, z = root.position.z, sin = Math.sin(root.rotation.y), cos = Math.cos(root.rotation.y)
    const dead = action.name === 'death'
    if (dead) this.death = Math.min(1, this.death + dt / 0.5)
    const run = dead ? 0 : action.name === 'run' ? 1 : action.name === 'walk' ? 0.6 : 0
    this.moving += (run - this.moving) * Math.min(1, dt * 8)

    // Хвост: каждое звено держится на своём расстоянии от предыдущего.
    if (!chain.length) for (let i = 0; i < TAIL; i++) chain.push(new THREE.Vector3(x - sin * gap * i, 0, z - cos * gap * i))
    chain[0].set(x, 0, z)
    // Начало хвоста само заворачивает за спину: иначе при резком развороте тело вывернулось бы брюхом вверх.
    const swing = dead ? 0 : 1 - Math.exp(-dt * 6)
    for (let i = 1; i < 5; i++) { chain[i].x += (x - sin * gap * i - chain[i].x) * swing; chain[i].z += (z - cos * gap * i - chain[i].z) * swing }
    for (let i = 1; i < TAIL; i++) {
      const p = chain[i], q = chain[i - 1], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1
      if (d > gap) { p.x = q.x + (dx / d) * gap; p.z = q.z + (dz / d) * gap }
    }

    // Голова: в покое покачивается, при укусе отклоняется назад и бьёт.
    let hy = 1.15 - this.moving * 0.3 + Math.sin(this.time * 2.3) * 0.05, hz = 0.35 + this.moving * 0.25, strike = 0
    if (action.name === 'attack') {
      const back = between(action.t, 0, 0.36), hit = between(action.t, 0.36, 0.5), home = between(action.t, 0.56, 1)
      strike = hit * (1 - home) - 0.6 * back * (1 - hit)
      hz += -0.55 * back * (1 - hit) + 1.35 * hit * (1 - home)
      hy += 0.3 * back * (1 - hit) - 0.35 * hit * (1 - home)
    }
    hz -= this.jerk * 0.45
    const fall = ease(this.death)
    hy += (0.14 - hy) * fall
    hz += (0.95 - hz) * fall
    const hx = Math.sin(this.time * 1.7) * 0.14 * (1 - fall) + fall * 0.35
    for (let i = 0; i < NECK; i++) {
      const k = i / NECK, a = (1 - k) ** 2, b = 2 * k * (1 - k), c = k * k
      line[i].set(hx * a, hy * a + (hy * 0.85 + 0.05) * b + 0.2 * c, hz * a + (-0.25 + 0.7 * fall) * b)
    }
    for (let i = 0; i < TAIL; i++) {
      const p = chain[i], dx = (p.x - x) / size, dz = (p.z - z) / size
      const n = chain[Math.min(i + 1, TAIL - 1)], m = chain[Math.max(i - 1, 0)], l = Math.hypot(n.x - m.x, n.z - m.z) || 1
      const wave = Math.sin(this.time * (2 + this.moving * 9) - i * 0.8) * (0.1 + this.moving * 0.16) * Math.min(1, i / 3) * (1 - fall)
      const wx = dx + ((n.z - m.z) / l) * wave, wz = dz - ((n.x - m.x) / l) * wave
      line[NECK + i].set(wx * cos - wz * sin, 0.2 - 0.17 * (i / TAIL), wx * sin + wz * cos)
    }

    const side = new THREE.Vector3(1, 0, 0), t = new THREE.Vector3(), up = new THREE.Vector3(), a = this.pos.array as Float32Array
    for (let r = 0; r < RINGS; r++) {
      t.subVectors(line[Math.min(r + 1, RINGS - 1)], line[Math.max(r - 1, 0)]).normalize()
      side.addScaledVector(t, -side.dot(t)).normalize()
      up.crossVectors(side, t).negate()
      const tail = Math.max(0, r - NECK) / (TAIL - 1), hood = Math.max(0, 1 - Math.abs(r - 1.6) / 2.2) * (1 - fall * 0.6)
      const w = this.thick * (0.2 + 0.05 * Math.sin(Math.min(1, r / NECK) * 1.6)) * (1 - tail ** 1.7 * 0.92)
      for (let s = 0; s < SIDES; s++) {
        const an = (s / SIDES) * Math.PI * 2, sx = Math.sin(an) * w * (1 + hood * 1.5), sy = Math.cos(an) * w * (1 - hood * 0.35), o = (r * SIDES + s) * 3
        a[o] = line[r].x + side.x * sx + up.x * sy
        a[o + 1] = Math.max(0.02, line[r].y + side.y * sx + up.y * sy)
        a[o + 2] = line[r].z + side.z * sx + up.z * sy
      }
    }
    this.pos.needsUpdate = true
    this.head.position.copy(line[0])
    this.head.rotation.set(0.15 * (1 - fall), 0, fall * 2.4)
    this.adorn(strike, fall)
  }

  /** strike — бросок: меньше нуля — замах, 1 — удар; fall — насколько тело упало. */
  protected adorn(_strike: number, _fall: number) {}

  dispose() { this.body.geometry.dispose() }
}

// ——— Горгона: огромная змея, у которой вместо волос — живые змеи ———
const GORGON: Look = (() => {
  const ball = new THREE.IcosahedronGeometry(1, 1), spike = new THREE.ConeGeometry(1, 1, 4)
  const scale = 0x1f3a2c, gold = 0xb08a3c, pale = 0x9a9468, fang = 0xe6dcc0, dark = 0x0b120d
  const parts: Part[] = [
    { geo: ball, color: scale, at: [0, 0.06, 0.08], scale: [0.31, 0.23, 0.38] },
    { geo: ball, color: scale, at: [0, 0.02, 0.36], scale: [0.2, 0.14, 0.22] },
    { geo: ball, color: pale, at: [0, -0.08, 0.2], scale: [0.23, 0.1, 0.34] },
    { geo: ball, color: 0x5a0c12, at: [0, -0.03, 0.44], scale: [0.14, 0.05, 0.14], glow: 0.3 },
    // Золотой гребень над бровями.
    { geo: spike, color: gold, at: [0, 0.32, 0.26], rot: [0.35, 0, 0], scale: [0.07, 0.3, 0.05] },
  ]
  for (const s of [-1, 1]) parts.push(
    { geo: ball, color: 0xc8ff2a, at: [s * 0.2, 0.13, 0.3], rot: [0, 0, s * 0.5], scale: [0.085, 0.05, 0.09], glow: 2.6 },
    { geo: ball, color: dark, at: [s * 0.225, 0.135, 0.365], scale: [0.018, 0.045, 0.03] },
    limb([s * 0.03, 0.2, 0.42], [s * 0.33, 0.27, 0.16], 0.055, 0.03, gold),
    { geo: spike, color: gold, at: [s * 0.18, 0.31, 0.18], rot: [0.2, 0, -s * 0.3], scale: [0.05, 0.2, 0.04] },
    limb([s * 0.1, -0.06, 0.48], [s * 0.09, -0.36, 0.5], 0.035, 0.003, fang, 0, 4),
  )
  return { back: [new THREE.Color(0x1c3628), new THREE.Color(0x6b5a22)], belly: new THREE.Color(0x56643a), head: sculpt(parts), thick: 1.35 }
})()
/** Змея-волос из двух колен: корень и шея с головой. */
const LOCK = (() => {
  const ball = new THREE.IcosahedronGeometry(1), skin = 0x35603c, dark = 0x24452e
  return {
    root: sculpt([limb([0, 0, 0], [0, 0.17, -0.07], 0.06, 0.055, dark), limb([0, 0.17, -0.07], [0, 0.34, -0.05], 0.055, 0.048, skin)]),
    tip: sculpt([
      limb([0, 0, 0], [0, 0.13, 0.08], 0.048, 0.042, dark), limb([0, 0.13, 0.08], [0, 0.17, 0.22], 0.042, 0.036, skin),
      { geo: ball, color: skin, at: [0, 0.17, 0.29], scale: [0.068, 0.045, 0.1] },
      { geo: ball, color: 0x8a1420, at: [0, 0.145, 0.37], scale: [0.02, 0.01, 0.07] },
      ...[-1, 1].map((s) => ({ geo: ball, color: 0xffc21a, at: [s * 0.045, 0.2, 0.32] as [number, number, number], scale: [0.02, 0.016, 0.024] as [number, number, number], glow: 2.4 })),
    ]),
  }
})()
/** Где растут змеи-волосы: наклон вбок и назад. */
const LOCKS: [number, number][] = [
  [0, -0.1], [-0.55, -0.05], [0.55, -0.05], [-1.05, -0.2], [1.05, -0.2],
  [-0.28, -0.6], [0.28, -0.6], [-0.8, -0.75], [0.8, -0.75], [-1.35, -0.7], [1.35, -0.7], [-0.45, -1.2], [0.45, -1.2],
]

export class Gorgon extends Snake {
  private locks: { root: THREE.Mesh; tip: THREE.Mesh; side: number; back: number }[]

  constructor() {
    super(GORGON)
    const skin = tinted()
    this.locks = LOCKS.map(([side, back]) => {
      const root = new THREE.Mesh(LOCK.root, skin), tip = new THREE.Mesh(LOCK.tip, skin)
      root.position.set(Math.sin(side) * 0.24, 0.08 + Math.cos(side) * 0.16, 0.12 + back * 0.24)
      root.rotation.order = 'ZXY'
      tip.position.set(0, 0.33, -0.05)
      root.add(tip)
      this.head.add(root)
      return { root, tip, side, back }
    })
  }

  protected adorn(strike: number, fall: number) {
    const t = this.time
    this.locks.forEach(({ root, tip, side, back }, i) => {
      // Каждая извивается сама по себе, а при выстреле все разом бросаются вперёд.
      const live = 1 - fall, a = t * (2.1 + (i % 3) * 0.5) + i * 1.9
      root.rotation.set((back * 0.75 + Math.sin(a) * 0.2 + strike * 0.75 - this.jerk * 0.4) * live - fall * 0.9, 0, -side * 0.85 + Math.cos(a * 0.8) * 0.18 * live)
      tip.rotation.set((Math.sin(a - 1.1) * 0.35 + strike * 0.5) * live + fall * 0.6, Math.sin(a * 0.7) * 0.5 * live, 0)
    })
  }
}
