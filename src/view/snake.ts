import * as THREE from 'three'
import type { Body, PlayOptions } from './actor.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const NECK = 6, TAIL = 14, RINGS = NECK + TAIL, SIDES = 7
const GAP = 0.25
const BACK = [new THREE.Color(0x232027), new THREE.Color(0x571712)], BELLY = new THREE.Color(0x71644f)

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

const ease = (k: number) => k * k * (3 - 2 * k)
const between = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))))

/** Кобра: тело пересчитывается каждый кадр — хвост ползёт следом за шеей, а поднятая голова бросается вперёд. */
export class Snake implements Body {
  readonly root = new THREE.Group()
  private head = new THREE.Mesh(HEAD, tinted())
  private body: THREE.Mesh
  private pos: THREE.BufferAttribute
  private chain: THREE.Vector3[] = []
  private line = Array.from({ length: RINGS }, () => new THREE.Vector3())
  private time = Math.random() * 10
  private moving = 0
  private action = { name: 'idle', t: 0, speed: 1 }
  private jerk = 0
  private death = 0

  constructor() {
    const g = new THREE.BufferGeometry(), n = RINGS * SIDES
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    // Грани считает шейдер, но теням всё равно нужна хоть какая-то нормаль.
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    const colors = new Float32Array(n * 3), idx: number[] = []
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < SIDES; s++) {
        const below = Math.cos((s / SIDES) * Math.PI * 2) > 0.5
        const c = below ? BELLY : BACK[Math.floor(r / 2) % 2]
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
    const x = root.position.x, z = root.position.z, sin = Math.sin(root.rotation.y), cos = Math.cos(root.rotation.y)
    const dead = action.name === 'death'
    if (dead) this.death = Math.min(1, this.death + dt / 0.5)
    const run = dead ? 0 : action.name === 'run' ? 1 : action.name === 'walk' ? 0.6 : 0
    this.moving += (run - this.moving) * Math.min(1, dt * 8)

    // Хвост: каждое звено держится на своём расстоянии от предыдущего.
    if (!chain.length) for (let i = 0; i < TAIL; i++) chain.push(new THREE.Vector3(x - sin * GAP * i, 0, z - cos * GAP * i))
    chain[0].set(x, 0, z)
    for (let i = 1; i < TAIL; i++) {
      const p = chain[i], q = chain[i - 1], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1
      if (d > GAP) { p.x = q.x + (dx / d) * GAP; p.z = q.z + (dz / d) * GAP }
    }

    // Голова: в покое покачивается, при укусе отклоняется назад и бьёт.
    let hy = 1.15 - this.moving * 0.3 + Math.sin(this.time * 2.3) * 0.05, hz = 0.35 + this.moving * 0.25
    if (action.name === 'attack') {
      const back = between(action.t, 0, 0.36), hit = between(action.t, 0.36, 0.5), home = between(action.t, 0.56, 1)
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
      const p = chain[i], dx = p.x - x, dz = p.z - z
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
      const w = (0.2 + 0.05 * Math.sin(Math.min(1, r / NECK) * 1.6)) * (1 - tail ** 1.7 * 0.92)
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
  }

  dispose() { this.body.geometry.dispose() }
}
