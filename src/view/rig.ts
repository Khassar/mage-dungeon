import * as THREE from 'three'
import type { Body, PlayOptions } from './actor.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

export interface Joint { name: string; parent?: string; at: [number, number, number]; rot?: [number, number, number]; parts: Part[] }

/** Отрезок тела между двумя точками, сужающийся от r0 к r1. */
export function limb(a: [number, number, number], b: [number, number, number], r0: number, r1: number, color: number, glow = 0, sides = 5): Part {
  const from = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(from), len = dir.length()
  const geo = new THREE.CylinderGeometry(r1, r0, len, sides).translate(0, len / 2, 0)
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(...a)
  return { geo, color, glow }
}

/** Чертёж существа: жёсткие части на костях, склеенные в одну сетку — одна отрисовка на врага. */
export class Rig {
  readonly joints: Joint[]
  readonly geometry: THREE.BufferGeometry

  constructor(joints: Joint[]) {
    this.joints = joints
    const { list, root } = this.bones()
    root.updateMatrixWorld(true)
    const index: number[] = [], all: Part[] = []
    joints.forEach((j, i) => {
      for (const p of j.parts) {
        // Часть переносится из координат кости в координаты всего тела.
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...(p.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))), new THREE.Vector3(...(p.scale ?? [1, 1, 1])))
        const geo = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()).applyMatrix4(m.premultiply(list[i].matrixWorld))
        all.push({ geo, color: p.color, glow: p.glow ?? 0 })
        for (let k = 0; k < geo.attributes.position.count; k++) index.push(i, 0, 0, 0)
      }
    })
    this.geometry = sculpt(all)
    const weight = new Float32Array(index.length)
    for (let i = 0; i < weight.length; i += 4) weight[i] = 1
    this.geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4))
    this.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  }

  bones() {
    const list: THREE.Bone[] = [], byName = new Map<string, THREE.Bone>(), root = new THREE.Bone()
    for (const j of this.joints) {
      const b = new THREE.Bone()
      b.position.set(...j.at)
      b.rotation.set(...(j.rot ?? [0, 0, 0]))
      const parent = j.parent ? byName.get(j.parent) : root
      if (!parent) throw new Error(`Нет кости ${j.parent}`)
      parent.add(b)
      list.push(b); byName.set(j.name, b)
    }
    return { list, root }
  }
}

export interface Motion { name: string; t: number; speed: number }
/** Поза: сдвиг тела и повороты костей относительно чертежа. */
export class Pose {
  y = 0; z = 0
  readonly turns = new Map<string, [number, number, number]>()
  turn(name: string, x = 0, y = 0, z = 0) {
    const r = this.turns.get(name)
    if (r) { r[0] += x; r[1] += y; r[2] += z } else this.turns.set(name, [x, y, z])
  }
}

/** Существо, которое двигается по формулам, а не по готовым записям; новые позы плавно сменяют старые. */
export abstract class Creature implements Body {
  readonly root = new THREE.Group()
  protected time = Math.random() * 20
  /** Плавная доля бега: 0 — стоит, 1 — бежит. */
  protected moving = 0
  protected jerk = 0
  protected fall = 0
  private bones: { bone: THREE.Bone; name: string; rest: [number, number, number]; now: [number, number, number] }[]
  private hip: THREE.Bone
  private skeleton: THREE.Skeleton
  private motion: Motion = { name: 'idle', t: 0, speed: 1 }

  constructor(rig: Rig) {
    const { list, root } = rig.bones(), mesh = new THREE.SkinnedMesh(rig.geometry, tinted())
    mesh.add(root)
    mesh.updateMatrixWorld(true)
    this.skeleton = new THREE.Skeleton(list)
    mesh.bind(this.skeleton)
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3.2)
    this.root.add(mesh)
    this.hip = root
    this.bones = list.map((bone, i) => ({ bone, name: rig.joints[i].name, rest: rig.joints[i].rot ?? [0, 0, 0], now: [0, 0, 0] }))
  }

  protected abstract pose(p: Pose, m: Motion): void

  duration() { return 1 }

  play(name: string, { speed = 1, restart = false }: PlayOptions = {}) {
    if (name === 'hit') { this.jerk = 1; if (this.motion.name !== 'idle') return }
    if (name === this.motion.name && !restart) { this.motion.speed = speed; return }
    this.motion = { name, t: 0, speed }
  }

  update(dt: number) {
    const m = this.motion
    this.time += dt
    m.t += dt * m.speed
    this.jerk *= Math.exp(-dt * 9)
    if (m.name === 'death') this.fall = Math.min(1, this.fall + dt / 0.45)
    const run = m.name === 'run' ? 1 : m.name === 'walk' ? 0.45 : 0
    this.moving += (run - this.moving) * Math.min(1, dt * 9)
    const p = new Pose(), k = 1 - Math.exp(-dt * 20)
    this.pose(p, m)
    this.hip.position.y += (p.y - this.hip.position.y) * k
    this.hip.position.z += (p.z - this.hip.position.z) * k
    for (const { bone, name, rest, now } of this.bones) {
      const to = p.turns.get(name)
      for (let i = 0; i < 3; i++) now[i] += ((to ? to[i] : 0) - now[i]) * k
      bone.rotation.set(rest[0] + now[0], rest[1] + now[1], rest[2] + now[2])
    }
  }

  dispose() { this.skeleton.dispose() }
}

const ease = (k: number) => k * k * (3 - 2 * k)
export const between = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))))
