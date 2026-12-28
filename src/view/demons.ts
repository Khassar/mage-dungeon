import * as THREE from 'three'
import type { Body } from './actor.ts'
import { withVision } from './materials.ts'
import { repaint, type Hsl } from './repaint.ts'
import { Creature, Rig, between, limb, type Joint, type Motion, type Pose } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

type V = [number, number, number]
const ball = new THREE.IcosahedronGeometry(1, 1), gem = new THREE.IcosahedronGeometry(1), box = new THREE.BoxGeometry(1, 1, 1), spike = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0)
const SIDES = [-1, 1] as const
const EMBER_EYE = 0xff7a18

// ——— Скелет-рыцарь: обугленные кости, рогатый шлем и раскалённый двуручный меч ———
const charred = ({ l }: Hsl): Hsl => l > 0.6 ? { h: 0.09, s: 0.16, l: l * 0.66 } : { h: 0.66, s: 0.13, l: l * 0.42 }

/** Крупные горящие глаза: по ним врага видно и в темноте, и в толпе. */
export function burningEyes(root: THREE.Object3D, color: number) {
  root.traverse((o) => { if (o.name.includes('Eyes')) o.visible = false })
  root.getObjectByName('head')!.add(...SIDES.map((s) => { const m = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 2 })); m.position.set(s * 0.19, 0.37, 0.46); m.scale.setScalar(0.1); return m }))
}

export function makeKnight(root: THREE.Object3D) {
  burningEyes(root, EMBER_EYE)
  const skins = new Map<THREE.Texture, THREE.Texture>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    if (mat.map) {
      if (!skins.has(mat.map)) skins.set(mat.map, repaint(mat.map, charred))
      mat.map = skins.get(mat.map)!
    }
    mesh.material = mat
  })
  const add = (bone: string, parts: Part[]) => {
    const to = root.getObjectByName(bone)
    if (!to) throw new Error(`У рыцаря нет кости ${bone}`)
    to.add(new THREE.Mesh(sculpt(parts), new THREE.MeshStandardMaterial({ vertexColors: true })))
  }
  const iron = 0x26262e, horn = 0x8f8a80
  add('head', SIDES.flatMap((s) => [limb([s * 0.42, 0.62, 0], [s * 0.84, 0.86, 0.06], 0.12, 0.085, horn), limb([s * 0.84, 0.86, 0.06], [s * 0.86, 1.36, 0.16], 0.085, 0.005, horn)]))
  add('chest', SIDES.flatMap((s) => [
    { geo: ball, color: iron, at: [s * 0.46, 0.44, 0] as V, scale: [0.26, 0.2, 0.27] as V },
    ...[-1, 0, 1].map((i) => limb([s * 0.52, 0.52, i * 0.13], [s * 0.76, 0.86, i * 0.22], 0.055, 0.003, horn)),
  ]))
  // Кромки клинка светятся: замах виден даже в тени.
  add('handslotr', [
    limb([0, -0.34, 0], [0, 0.3, 0], 0.05, 0.05, 0x3a1f16), { geo: gem, color: iron, at: [0, -0.4, 0], scale: [0.09, 0.09, 0.09] },
    { geo: box, color: iron, at: [0, 0.32, 0], scale: [0.62, 0.1, 0.12] }, ...SIDES.map((s) => limb([s * 0.28, 0.32, 0], [s * 0.4, 0.56, 0], 0.05, 0.005, iron)),
    { geo: box, color: 0x4a444a, at: [0, 1.12, 0], scale: [0.15, 1.6, 0.05] },
    ...SIDES.map((s): Part => ({ geo: box, color: 0xff5a1a, at: [s * 0.095, 1.12, 0], scale: [0.045, 1.58, 0.035], glow: 1.5 })),
    { geo: spike, color: 0xff5a1a, at: [0, 1.9, 0], scale: [0.115, 0.36, 0.03], glow: 1.5 },
  ])
}

// ——— Бес: сутулый, шипастый, с длинными руками и рогами; в замахе у него в ладони растёт огонь ———
const impRig = new Rig((() => {
  const hide = 0x6e2a1c, dark = 0x38150e, bone = 0xc4ab82, glow = 0xffb020
  const joints: Joint[] = [
    { name: 'hips', at: [0, 0.92, 0], parts: [{ geo: ball, color: dark, scale: [0.21, 0.18, 0.18] }] },
    { name: 'chest', parent: 'hips', at: [0, 0.08, 0], rot: [0.35, 0, 0], parts: [
      { geo: ball, color: hide, at: [0, 0.32, 0], scale: [0.32, 0.36, 0.24] },
      { geo: ball, color: 0x9a5236, at: [0, 0.3, 0.1], scale: [0.22, 0.28, 0.17] },
      ...[0, 1, 2, 3].map((i) => limb([0, 0.62 - i * 0.16, -0.16], [0, 0.78 - i * 0.18, -0.46 + i * 0.04], 0.05, 0.003, bone)),
      ...SIDES.flatMap((s) => [
        { geo: ball, color: hide, at: [s * 0.32, 0.5, 0] as V, scale: [0.17, 0.15, 0.16] as V },
        ...[-1, 0, 1].map((i) => limb([s * 0.36, 0.56, i * 0.07], [s * (0.56 - Math.abs(i) * 0.05), 0.84, i * 0.2], 0.045, 0.002, bone)),
      ]),
    ] },
    { name: 'head', parent: 'chest', at: [0, 0.62, 0.14], rot: [-0.3, 0, 0], parts: [
      limb([0, -0.12, -0.1], [0, 0.05, 0], 0.13, 0.11, dark),
      { geo: ball, color: hide, at: [0, 0.14, 0.04], scale: [0.18, 0.19, 0.21] },
      { geo: ball, color: hide, at: [0, 0.06, 0.2], scale: [0.12, 0.09, 0.14] },
      ...SIDES.flatMap((s) => [
        { geo: gem, color: glow, at: [s * 0.085, 0.16, 0.225] as V, rot: [0, 0, s * 0.5] as V, scale: [0.045, 0.028, 0.03] as V, glow: 3 },
        { geo: box, color: dark, at: [s * 0.085, 0.215, 0.2] as V, rot: [0.2, 0, s * 0.5] as V, scale: [0.14, 0.045, 0.12] as V },
        limb([s * 0.12, 0.26, 0], [s * 0.3, 0.42, -0.04], 0.055, 0.04, bone), limb([s * 0.3, 0.42, -0.04], [s * 0.3, 0.66, 0.08], 0.04, 0.003, bone),
        ...[0, 1].map((i) => limb([s * (0.03 + i * 0.045), 0.02, 0.32 - i * 0.05], [s * (0.03 + i * 0.05), -0.07, 0.33 - i * 0.05], 0.016, 0.002, 0xe6dcc0, 0, 4)),
      ]),
    ] },
    { name: 'jaw', parent: 'head', at: [0, 0, 0.08], parts: [{ geo: ball, color: dark, at: [0, -0.04, 0.12], scale: [0.1, 0.035, 0.14] }, { geo: ball, color: 0xff4a10, at: [0, 0, 0.08], scale: [0.07, 0.025, 0.1], glow: 1 }] },
    { name: 'tail0', parent: 'hips', at: [0, 0, -0.14], parts: [limb([0, 0, 0], [0, -0.16, -0.42], 0.08, 0.05, hide)] },
    { name: 'tail1', parent: 'tail0', at: [0, -0.16, -0.42], parts: [limb([0, 0, 0], [0, 0.1, -0.44], 0.05, 0.015, dark), { geo: spike, color: bone, at: [0, 0.09, -0.4], rot: [-1.3, 0, 0], scale: [0.07, 0.22, 0.03] }] },
  ]
  for (const s of SIDES) joints.push(
    { name: `arm${s}`, parent: 'chest', at: [s * 0.34, 0.48, 0], parts: [limb([0, 0, 0], [s * 0.15, -0.42, 0], 0.1, 0.065, hide)] },
    { name: `fore${s}`, parent: `arm${s}`, at: [s * 0.15, -0.42, 0], parts: [limb([0, 0, 0], [0, -0.4, 0.14], 0.065, 0.055, dark), limb([0, 0.02, 0], [s * 0.04, 0.1, -0.2], 0.04, 0.003, bone), ...[-1, 0, 1].map((k) => limb([k * 0.03, -0.38, 0.14], [k * 0.1, -0.6, 0.26], 0.028, 0.002, bone, 0, 4))] },
    { name: `thigh${s}`, parent: 'hips', at: [s * 0.14, -0.04, 0], parts: [limb([0, 0.04, 0], [s * 0.07, -0.36, 0.18], 0.13, 0.08, hide)] },
    { name: `shin${s}`, parent: `thigh${s}`, at: [s * 0.07, -0.36, 0.18], parts: [limb([0, 0, 0], [0, -0.26, -0.2], 0.075, 0.045, dark), limb([0, -0.26, -0.2], [0, -0.5, -0.08], 0.045, 0.05, dark), { geo: box, color: bone, at: [0, -0.485, 0], scale: [0.13, 0.07, 0.24] }] },
  )
  return joints
})())

export class Imp extends Creature {
  constructor() { super(impRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, gait = time * 12, still = 1 - moving
    const wind = m.name === 'attack' ? between(m.t, 0, 0.36) * (1 - between(m.t, 0.4, 0.5)) : 0
    const cast = m.name === 'attack' ? between(m.t, 0.4, 0.5) * (1 - between(m.t, 0.62, 1)) : 0
    p.y = Math.sin(time * 2.6) * 0.02 * still + Math.abs(Math.sin(gait)) * 0.09 * moving - 0.74 * fall
    p.z = -0.12 * wind + 0.22 * cast - 0.15 * jerk
    p.turn('hips', -0.1 * wind, -0.5 * wind + 0.5 * cast, fall * 1.5)
    p.turn('chest', 0.2 * moving - 0.35 * wind + 0.35 * cast - 0.3 * jerk, -0.35 * wind + 0.4 * cast)
    p.turn('head', -0.15 * moving + 0.25 * wind + Math.sin(time * 1.7) * 0.08 * still, 0.6 * wind - 0.5 * cast + Math.sin(time * 0.9) * 0.3 * still * (1 - wind))
    p.turn('jaw', 0.15 + 0.35 * wind + 0.5 * cast + 0.4 * fall)
    for (const s of SIDES) {
      const swing = Math.sin(gait + (s > 0 ? Math.PI : 0)), right = s > 0 ? 1 : 0
      p.turn(`thigh${s}`, swing * 0.8 * moving - 0.5 * fall)
      p.turn(`shin${s}`, (0.3 + 0.5 * Math.cos(gait + (s > 0 ? Math.PI : 0))) * moving + 0.6 * fall)
      p.turn(`arm${s}`, -swing * 0.6 * moving - right * (2.7 * wind + 1.1 * cast) - (1 - right) * 0.6 * wind, 0, s * (0.12 + 0.05 * Math.sin(time * 2)))
      p.turn(`fore${s}`, -0.45 - right * (0.5 * wind - 0.3 * cast) - 0.3 * moving)
    }
    p.turn('tail0', 0.1, Math.sin(time * 3) * 0.3)
    p.turn('tail1', 0, Math.sin(time * 3 - 0.8) * 0.4)
  }
}

// ——— Арахнид: живой мозг с лицом, вросший в стальную шестиногую машину с пушкой ———
const GAIT = [0.95, 0, -0.95]
const arachnidRig = new Rig((() => {
  const flesh = 0xa35d55, fold = 0x6d2f33, steel = 0x5d626b, dark = 0x2a2c32, brass = 0x9a6a2c, bone = 0xd8c9a6, plasma = 0xff3ad0, red = 0xff2a10
  const joints: Joint[] = [
    { name: 'body', at: [0, 1.95, 0], parts: [
      { geo: new THREE.CylinderGeometry(1.02, 0.82, 0.42, 10), color: steel, at: [0, -0.28, 0] },
      { geo: new THREE.CylinderGeometry(1.12, 1.12, 0.13, 10), color: brass, at: [0, -0.06, 0] },
      { geo: new THREE.CylinderGeometry(0.72, 0.4, 0.4, 8), color: dark, at: [0, -0.62, 0] },
      { geo: ball, color: flesh, at: [0, 0.42, -0.08], scale: [0.88, 0.76, 0.98] },
      // Извилины: два полушария и борозды между ними.
      ...SIDES.flatMap((s) => [
        { geo: ball, color: flesh, at: [s * 0.36, 0.72, 0.1] as V, scale: [0.42, 0.42, 0.5] as V }, { geo: ball, color: flesh, at: [s * 0.4, 0.68, -0.5] as V, scale: [0.42, 0.4, 0.46] as V },
        ...[0, 1, 2, 3].flatMap((i) => [limb([s * 0.1, 1.14 - Math.abs(i - 1.3) * 0.07, 0.42 - i * 0.36], [s * 0.6, 0.98, 0.32 - i * 0.34], 0.05, 0.045, fold, 0, 4), limb([s * 0.6, 0.98, 0.32 - i * 0.34], [s * 0.86, 0.5, 0.36 - i * 0.32], 0.045, 0.03, fold, 0, 4)]),
        // Стальные скобы держат мозг в машине.
        limb([s * 1.05, -0.1, 0.42], [s * 0.86, 0.72, 0.36], 0.08, 0.05, steel, 0, 4), limb([s * 1.05, -0.1, -0.5], [s * 0.8, 0.76, -0.56], 0.08, 0.05, steel, 0, 4),
        // Глаза исподлобья: большой и два малых.
        { geo: gem, color: red, at: [s * 0.3, 0.46, 0.86] as V, rot: [0, 0, s * 0.5] as V, scale: [0.15, 0.085, 0.09] as V, glow: 2.6 },
        { geo: gem, color: red, at: [s * 0.56, 0.62, 0.68] as V, scale: [0.06, 0.05, 0.05] as V, glow: 2.6 }, { geo: gem, color: red, at: [s * 0.5, 0.3, 0.82] as V, scale: [0.05, 0.04, 0.05] as V, glow: 2.6 },
        { geo: box, color: fold, at: [s * 0.32, 0.61, 0.84] as V, rot: [0.4, 0, s * 0.5] as V, scale: [0.44, 0.13, 0.26] as V },
        // Выхлопные трубы.
        limb([s * 0.4, -0.2, -0.9], [s * 0.62, 0.86, -1.24], 0.12, 0.1, dark, 0, 6), { geo: ball, color: 0xff6a1a, at: [s * 0.62, 0.87, -1.24] as V, scale: [0.08, 0.04, 0.08] as V, glow: 1.6 },
      ]),
      { geo: ball, color: 0x24080a, at: [0, 0.14, 0.82], scale: [0.36, 0.17, 0.16] },
      ...[-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [limb([i * 0.095, 0.29 - Math.abs(i) * 0.015, 0.96 - Math.abs(i) * 0.03], [i * 0.09, 0.1, 1 - Math.abs(i) * 0.03], 0.038, 0.003, bone, 0, 4), limb([i * 0.09 + 0.04, 0 + Math.abs(i) * 0.012, 0.95 - Math.abs(i) * 0.03], [i * 0.09 + 0.04, 0.16, 0.99 - Math.abs(i) * 0.03], 0.034, 0.003, bone, 0, 4)]),
    ] },
    { name: 'gun', parent: 'body', at: [0, -0.52, 0.78], parts: [
      { geo: ball, color: dark, scale: [0.3, 0.27, 0.32] },
      ...[0, 1, 2, 3].map((i) => limb([Math.cos(i * 1.571) * 0.13, Math.sin(i * 1.571) * 0.13, 0.1], [Math.cos(i * 1.571) * 0.12, Math.sin(i * 1.571) * 0.12, 1.02], 0.075, 0.065, steel, 0, 6)),
      { geo: new THREE.CylinderGeometry(0.25, 0.25, 0.11, 8), color: brass, at: [0, 0, 0.84], rot: [Math.PI / 2, 0, 0] },
      { geo: ball, color: plasma, at: [0, 0, 0.34], scale: [0.13, 0.13, 0.3], glow: 1.8 },
    ] },
  ]
  for (const s of SIDES) GAIT.forEach((a, i) => joints.push(
    { name: `leg${s}${i}`, parent: 'body', at: [s * 0.8, -0.3, 0.5 - i * 0.5], rot: [0, s * (Math.PI / 2 - a), 0], parts: [
      { geo: ball, color: dark, scale: [0.24, 0.22, 0.24] }, limb([0, 0, 0], [0, 0.62, 0.92], 0.17, 0.12, steel, 0, 6), limb([0, 0.16, 0.12], [0, 0.72, 0.74], 0.06, 0.06, brass, 0, 5), { geo: ball, color: dark, at: [0, 0.62, 0.92], scale: [0.18, 0.18, 0.18] },
    ] },
    { name: `foot${s}${i}`, parent: `leg${s}${i}`, at: [0, 0.62, 0.92], parts: [
      limb([0, 0, 0], [0, -1.2, 0.5], 0.15, 0.1, steel, 0, 6), limb([0, -0.1, 0.18], [0, -0.95, 0.56], 0.05, 0.05, brass, 0, 5), limb([0, -1.2, 0.5], [0, -2.26, 0.66], 0.11, 0.02, dark, 0, 5), limb([0, -0.1, 0.1], [0, 0.36, 0.4], 0.08, 0.005, bone),
    ] },
  ))
  return joints
})())

export class Arachnid extends Creature {
  constructor() { super(arachnidRig) }
  private spin = 0

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall } = this
    const rear = m.name === 'attack' ? between(m.t, 0, 0.75) * (1 - between(m.t, 0.92, 1)) : 0, slam = m.name === 'attack' ? between(m.t, 0.92, 1) * (1 - between(m.t, 1.1, 1.5)) : 0
    const fire = m.name === 'burst' ? 1 : 0, step = time * 7
    this.spin += 0.02 + rear * 0.12 + fire * 0.55
    p.y = Math.sin(time * 1.7) * 0.05 + 0.25 * rear - 0.4 * slam + Math.abs(Math.sin(step)) * 0.07 * moving - 1.15 * fall + fire * Math.sin(time * 70) * 0.03
    p.z = -0.3 * rear + 0.25 * slam - fire * 0.12
    p.turn('body', -0.16 * rear + 0.14 * slam + fire * 0.04 + 0.2 * fall, Math.sin(time * 0.8) * 0.06 * (1 - fire), Math.sin(step) * 0.04 * moving + 0.3 * fall)
    p.turn('gun', 0.1 * rear, 0, this.spin)
    for (const s of SIDES) GAIT.forEach((_, i) => {
      const at = step + (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0), lift = Math.max(0, Math.cos(at)) * moving, front = i === 0 ? 1 : 0
      p.turn(`leg${s}${i}`, -lift * 0.35 - front * 0.75 * rear + front * 0.12 * slam - 0.35 * fall, Math.sin(at) * 0.3 * moving)
      p.turn(`foot${s}${i}`, lift * 0.3 - front * 0.4 * rear + 0.9 * fall)
    })
  }
}

// ——— Источник: чаша с когтями вокруг, над которой висит сердце. Очищенный, он светится как обелиск ———
const FOUNT = sculpt([
  { geo: new THREE.CylinderGeometry(1.75, 1.95, 0.16, 8), color: 0x3a2c2c, at: [0, 0.07, 0] },
  { geo: new THREE.CylinderGeometry(1.3, 1.05, 0.62, 8), color: 0x4a3836, at: [0, 0.42, 0] },
  { geo: new THREE.TorusGeometry(1.2, 0.13, 5, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), color: 0x2a2024, at: [0, 0.74, 0] },
  ...[0, 1, 2, 3, 4].flatMap((i) => {
    const a = i * 1.2566, s = Math.sin(a), c = Math.cos(a), p = (r: number, y: number): V => [s * r, y, c * r]
    return [limb(p(1.35, 0.3), p(1.62, 1.35), 0.24, 0.19, 0x31262a), limb(p(1.62, 1.35), p(1.22, 2.35), 0.19, 0.12, 0x31262a), limb(p(1.22, 2.35), p(0.62, 2.95), 0.12, 0.01, 0xa3906c), limb(p(1.6, 1.25), p(1.98, 1.62), 0.09, 0.005, 0xa3906c)]
  }),
  // Черепа на чаше.
  ...[0, 1, 2, 3, 4].flatMap((i): Part[] => { const a = i * 1.2566 + 0.63, s = Math.sin(a), c = Math.cos(a); return [{ geo: ball, color: 0xb5a37e, at: [s * 1.2, 0.5, c * 1.2], scale: [0.17, 0.18, 0.17] }, ...SIDES.map((k): Part => ({ geo: ball, color: 0x0a0506, at: [s * 1.33 + c * k * 0.065, 0.51, c * 1.33 - s * k * 0.065], scale: [0.045, 0.05, 0.045] }))] }),
])
/** Круг знаков на полу вокруг источника. */
const CIRCLE = (() => {
  const parts: Part[] = [3.1, 4].map((r) => ({ geo: new THREE.RingGeometry(r - 0.05, r + 0.05, 48).rotateX(-Math.PI / 2), color: 0xffffff, at: [0, 0.05, 0] }))
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, bent = new THREE.Euler(0, a, 0), stroke = (x: number, z: number, w: number, d: number, tilt: number) => {
      const at = new THREE.Vector3(x, 0.05, 3.55 + z).applyEuler(bent)
      parts.push({ geo: box, color: 0xffffff, at: [at.x, at.y, at.z], rot: [0, a + tilt, 0], scale: [w, 0.01, d] })
    }
    stroke(0, 0, 0.07, 0.6, (i % 3) * 0.35 - 0.3)
    stroke(0.12, i % 2 ? 0.14 : -0.12, 0.34, 0.06, (i % 4) * 0.4)
  }
  return sculpt(parts)
})()
const POOL = new THREE.CircleGeometry(1.14, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8), HEART = new THREE.OctahedronGeometry(0.42)
export type FountMood = 'dormant' | 'active' | 'pure' | 'spent'
const GLOW: Record<FountMood, [number, number, number]> = { dormant: [0.5, 0.06, 0.03], active: [3, 0.55, 0.1], pure: [1.7, 0.75, 3.2], spent: [0.08, 0.06, 0.1] }

export class Fount implements Body {
  readonly root = new THREE.Group()
  private lit = withVision(new THREE.MeshBasicMaterial(), 'actor')
  private heart = new THREE.Mesh(HEART, this.lit)
  private color = new THREE.Vector3(...GLOW.dormant)

  constructor() {
    const stone = new THREE.Mesh(FOUNT, withVision(tinted(), 'world')), pool = new THREE.Mesh(POOL, this.lit)
    pool.position.y = 0.7
    this.root.add(stone, pool, new THREE.Mesh(CIRCLE, this.lit), this.heart)
  }

  /** hurt — вспышка от удара 0…1. */
  glow(mood: FountMood, time: number, dt: number, hurt: number) {
    this.color.lerp(new THREE.Vector3(...GLOW[mood]), 1 - Math.exp(-dt * 3))
    const beat = mood === 'active' ? 0.8 + 0.25 * Math.sin(time * 6) ** 2 : 0.9 + 0.1 * Math.sin(time * 2.2)
    this.lit.color.setRGB(this.color.x * beat + hurt * 1.5, this.color.y * beat + hurt, this.color.z * beat + hurt * 0.6)
    const size = mood === 'spent' ? 0.001 : mood === 'active' ? 1.1 + 0.25 * Math.sin(time * 6) ** 2 : 1
    this.heart.scale.lerp(new THREE.Vector3(size, size * 1.4, size), 1 - Math.exp(-dt * 6))
    this.heart.position.y = 1.95 + Math.sin(time * 1.7) * 0.12
    this.heart.rotation.y += dt * (mood === 'active' ? 3.5 : 0.8)
  }

  play() {}
  update() {}
  duration() { return 1 }
  dispose() { this.lit.dispose() }
}
