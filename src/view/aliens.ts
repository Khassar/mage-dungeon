import * as THREE from 'three'
import { Creature, Rig, between, limb, type Joint, type Motion, type Pose } from './rig.ts'
import type { Part } from './shapes.ts'

type V = [number, number, number]
const ball = new THREE.IcosahedronGeometry(1, 1), gem = new THREE.IcosahedronGeometry(1), spike = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0)
const SIDES = [-1, 1] as const

// ——— Паук: щетинистый, на длинных ломаных ногах, с гроздью глаз и черепом на брюхе ———
const LEGS = [0.85, 0.3, -0.3, -0.9]
const EYES: [number, number, number, number][] = [[0.06, 0.12, 0.6, 0.05], [0.14, 0.15, 0.53, 0.06], [0.2, 0.08, 0.46, 0.035], [0.08, 0.21, 0.5, 0.035]]
const spiderRig = new Rig((() => {
  const shell = 0x1b161b, dark = 0x0f0c10, leg = 0x2c2224, joint = 0x6b5347, bone = 0xa89c84, red = 0xff1a08
  const hair = (n: number, y: number, z: number, rx: number, ry: number, rz: number): Part[] => Array.from({ length: n }, (_, i) => {
    const a = i * 2.4, k = (i + 0.5) / n, up = Math.acos(1 - k), x = Math.sin(up) * Math.sin(a), h = Math.cos(up), d = Math.sin(up) * Math.cos(a)
    return limb([x * rx * 0.9, y + h * ry * 0.9, z + d * rz * 0.9], [x * (rx + 0.16), y + h * (ry + 0.16), z + d * (rz + 0.16) - 0.06], 0.02, 0.002, joint, 0, 3)
  })
  const joints: Joint[] = [
    { name: 'body', at: [0, 0.6, 0], parts: [
      { geo: ball, color: shell, scale: [0.33, 0.24, 0.42] },
      { geo: ball, color: dark, at: [0, 0.03, 0.38], scale: [0.25, 0.21, 0.24] },
      ...hair(9, 0, 0, 0.33, 0.24, 0.42),
      ...SIDES.flatMap((s) => [
        ...EYES.map(([x, y, z, r]) => ({ geo: gem, color: red, at: [s * x, y, z] as V, scale: [r, r, r] as V, glow: 2.6 })),
        // Хелицеры и длинные клыки в засохшей крови.
        { geo: ball, color: joint, at: [s * 0.09, -0.08, 0.58] as V, scale: [0.08, 0.13, 0.1] as V },
        limb([s * 0.1, -0.16, 0.62], [s * 0.03, -0.5, 0.7], 0.05, 0.006, 0x7a1a12),
        limb([s * 0.2, -0.04, 0.5], [s * 0.26, -0.3, 0.86], 0.035, 0.015, leg, 0, 4),
      ]),
    ] },
    { name: 'tail', parent: 'body', at: [0, 0.06, -0.32], parts: [
      { geo: ball, color: shell, at: [0, 0.14, -0.48], scale: [0.5, 0.45, 0.62] },
      ...hair(16, 0.14, -0.48, 0.5, 0.45, 0.62),
      // Узор в виде черепа.
      { geo: ball, color: bone, at: [0, 0.5, -0.42], scale: [0.22, 0.13, 0.24] },
      { geo: ball, color: bone, at: [0, 0.52, -0.68], scale: [0.12, 0.09, 0.14] },
      ...SIDES.map((s) => ({ geo: gem, color: dark, at: [s * 0.09, 0.6, -0.42] as V, scale: [0.065, 0.06, 0.08] as V })),
      { geo: spike, color: dark, at: [0, 0.02, -1.04], rot: [-1.9, 0, 0], scale: [0.07, 0.3, 0.07] },
    ] },
  ]
  for (const s of SIDES) LEGS.forEach((a, i) => {
    joints.push(
      { name: `leg${s}${i}`, parent: 'body', at: [s * 0.25, 0, 0.18 - i * 0.12], rot: [0, s * (Math.PI / 2 - a), 0], parts: [limb([0, 0, 0], [0, 0.7, 0.56], 0.07, 0.045, leg, 0, 4), { geo: gem, color: joint, at: [0, 0.7, 0.56], scale: [0.065, 0.065, 0.065] }] },
      { name: `foot${s}${i}`, parent: `leg${s}${i}`, at: [0, 0.7, 0.56], parts: [limb([0, 0, 0], [0, -0.62, 0.42], 0.045, 0.035, leg, 0, 4), limb([0, -0.62, 0.42], [0, -1.28, 0.6], 0.035, 0.004, joint, 0, 4)] },
    )
  })
  return joints
})())

export class Spider extends Creature {
  constructor() { super(spiderRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this
    const bite = m.name === 'attack' ? between(m.t, 0, 0.35) - 1.9 * between(m.t, 0.35, 0.48) + 0.9 * between(m.t, 0.55, 1) : 0
    // Замирает и вздрагивает, как настоящий.
    const twitch = Math.sin(time * 1.3) > 0.86 ? Math.sin(time * 41) * 0.12 : 0
    p.y = Math.sin(time * 3) * 0.02 + 0.16 * Math.max(0, bite) - 0.44 * fall
    p.z = -0.25 * bite - jerk * 0.3
    p.turn('body', -0.65 * Math.max(0, bite) - 0.2 * Math.min(0, bite), twitch * 0.6, fall * 2.8)
    p.turn('tail', Math.sin(time * 2.2) * 0.08 + 0.2 * moving + twitch * 0.5)
    for (const s of SIDES) LEGS.forEach((_, i) => {
      const step = time * (4 + 17 * moving) + (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0)
      const lift = Math.max(0, Math.cos(step)) * moving, rear = i === 0 ? Math.max(0, bite) * 1.1 : 0
      p.turn(`leg${s}${i}`, -lift * 0.45 - fall * 0.7 - rear + (i === 0 ? twitch : 0), Math.sin(step) * 0.4 * moving)
      p.turn(`foot${s}${i}`, lift * 0.35 + fall * 2 - rear * 0.5)
    })
  }
}

// ——— Ксеноморф: чёрный хитин, наружу рёбра, вместо лица — костяная маска, и пасть, раскрывающаяся в стороны ———
const TAIL = 6
const xenoRig = new Rig((() => {
  const hide = 0x14161b, plate = 0x2a2f39, bone = 0xb8ad97, flesh = 0x5e1014, red = 0xff1c0a
  const joints: Joint[] = [
    { name: 'hips', at: [0, 1.12, -0.3], parts: [
      { geo: ball, color: hide, scale: [0.2, 0.2, 0.32] },
      ...[0, 1].map((i) => limb([0, 0.12, 0.1 - i * 0.26], [0, 0.5 - i * 0.08, -0.16 - i * 0.28], 0.05, 0.004, plate)),
    ] },
    { name: 'chest', parent: 'hips', at: [0, 0.06, 0.24], parts: [
      { geo: ball, color: hide, at: [0, 0.06, 0.32], scale: [0.25, 0.25, 0.42] },
      { geo: ball, color: flesh, at: [0, -0.06, 0.26], scale: [0.19, 0.18, 0.34] },
      ...[0, 1, 2, 3].flatMap((i) => [
        limb([0, 0.24, i * 0.17 - 0.02], [0, 0.72 - i * 0.07, i * 0.17 - 0.42], 0.05, 0.003, plate),
        // Рёбра обхватывают грудь снаружи.
        ...SIDES.flatMap((s) => [limb([s * 0.06, 0.25, i * 0.16], [s * 0.3, 0.04, i * 0.16 + 0.05], 0.032, 0.03, bone, 0, 4), limb([s * 0.3, 0.04, i * 0.16 + 0.05], [s * 0.09, -0.24, i * 0.15 + 0.1], 0.03, 0.012, bone, 0, 4)]),
      ]),
      // Трубчатые отростки за плечами.
      ...SIDES.map((s) => limb([s * 0.16, 0.2, 0.42], [s * 0.42, 0.7, -0.12], 0.07, 0.035, plate, 0, 6)),
    ] },
    { name: 'head', parent: 'chest', at: [0, 0.16, 0.68], parts: [
      limb([0, -0.12, -0.14], [0, 0.04, 0.12], 0.12, 0.09, hide),
      // Вытянутый назад череп с гребнями.
      { geo: ball, color: hide, at: [0, 0.2, -0.16], rot: [0.32, 0, 0], scale: [0.17, 0.16, 0.7] },
      ...[0, 1, 2, 3].map((i) => ({ geo: ball, color: plate, at: [0, 0.3 + i * 0.055, 0.12 - i * 0.24] as V, rot: [0.32, 0, 0] as V, scale: [0.13 - i * 0.012, 0.055, 0.1] as V })),
      // Костяная маска: провалы глазниц с тлеющими точками внутри.
      { geo: ball, color: bone, at: [0, 0.14, 0.38], rot: [0.25, 0, 0], scale: [0.165, 0.15, 0.24] },
      { geo: ball, color: bone, at: [0, 0.02, 0.56], scale: [0.09, 0.07, 0.13] },
      ...SIDES.flatMap((s) => [
        { geo: ball, color: 0x050304, at: [s * 0.095, 0.17, 0.53] as V, rot: [0, 0, s * 0.5] as V, scale: [0.075, 0.055, 0.07] as V },
        { geo: gem, color: red, at: [s * 0.095, 0.17, 0.592] as V, scale: [0.03, 0.022, 0.025] as V, glow: 4 },
        { geo: gem, color: 0x050304, at: [s * 0.03, 0.06, 0.675] as V, scale: [0.018, 0.035, 0.02] as V },
        limb([s * 0.15, 0.24, 0.1], [s * 0.36, 0.44, -0.6], 0.045, 0.004, plate),
        ...[0, 1, 2, 3].map((i) => limb([s * (0.025 + i * 0.026), -0.02, 0.66 - i * 0.07], [s * (0.03 + i * 0.03), -0.24 + i * 0.03, 0.7 - i * 0.07], 0.02, 0.002, 0xd8cfb8, 0, 4)),
      ]),
      { geo: ball, color: flesh, at: [0, -0.06, 0.38], scale: [0.11, 0.07, 0.22], glow: 0.35 },
    ] },
    { name: 'jaw', parent: 'head', at: [0, -0.04, 0.2], parts: [
      { geo: ball, color: hide, at: [0, -0.08, 0.2], scale: [0.07, 0.035, 0.26] },
      ...SIDES.flatMap((s) => [0, 1, 2].map((i) => limb([s * (0.02 + i * 0.022), -0.06, 0.44 - i * 0.09], [s * (0.02 + i * 0.03), 0.12 - i * 0.02, 0.5 - i * 0.09], 0.018, 0.002, 0xd8cfb8, 0, 4))),
    ] },
  ]
  // Боковые челюсти: в покое сложены, перед укусом распахиваются.
  for (const s of SIDES) joints.push({ name: `mand${s}`, parent: 'head', at: [s * 0.13, 0, 0.26], parts: [limb([0, 0, 0], [s * 0.1, -0.08, 0.26], 0.05, 0.04, plate), limb([s * 0.1, -0.08, 0.26], [-s * 0.03, -0.12, 0.56], 0.04, 0.004, bone), limb([s * 0.08, -0.06, 0.2], [s * 0.01, -0.1, 0.36], 0.02, 0.002, bone, 0, 4)] })
  for (let i = 0; i < TAIL; i++) {
    const last = i === TAIL - 1, r = 0.1 - i * 0.014
    joints.push({ name: `tail${i}`, parent: i ? `tail${i - 1}` : 'hips', at: [0, i ? 0 : 0.02, i ? -0.4 : -0.24], parts: [
      limb([0, 0, 0], [0, 0, -0.42], r, r - 0.014, i % 2 ? plate : hide),
      { geo: ball, color: bone, at: [0, r * 0.8, -0.05] as V, scale: [r * 0.5, r * 0.6, 0.06] as V },
      last ? { geo: spike, color: bone, at: [0, 0, -0.36] as V, rot: [-Math.PI / 2, 0, 0] as V, scale: [0.03, 0.62, 0.16] as V } : limb([0, r * 0.6, -0.16], [0, r + 0.2, -0.36], 0.03, 0.003, plate, 0, 4),
    ] })
  }
  for (const s of SIDES) joints.push(
    { name: `thigh${s}`, parent: 'hips', at: [s * 0.18, 0, 0], parts: [limb([0, 0.05, 0], [s * 0.16, -0.46, 0.36], 0.12, 0.055, hide), limb([s * 0.04, 0.02, 0.06], [s * 0.2, -0.34, 0.36], 0.05, 0.02, plate)] },
    { name: `shin${s}`, parent: `thigh${s}`, at: [s * 0.16, -0.46, 0.36], parts: [limb([0, 0, 0], [0, -0.34, -0.42], 0.055, 0.035, hide), limb([0, 0.02, 0.02], [0, 0.2, 0.2], 0.045, 0.003, bone, 0, 4), limb([0, -0.34, -0.42], [0, -0.66, -0.22], 0.045, 0.035, plate), ...[-1, 0, 1].map((k) => limb([0, -0.64, -0.24], [k * 0.15, -0.69, 0.1], 0.035, 0.004, bone))] },
    { name: `arm${s}`, parent: 'chest', at: [s * 0.25, 0.04, 0.46], parts: [limb([0, 0, 0], [s * 0.3, -0.34, -0.2], 0.07, 0.045, hide), { geo: ball, color: plate, scale: [0.11, 0.12, 0.13] }, limb([s * 0.08, 0.06, 0], [s * 0.34, 0.26, -0.16], 0.05, 0.004, bone)] },
    // Пальцы — длинные серпы.
    { name: `fore${s}`, parent: `arm${s}`, at: [s * 0.3, -0.34, -0.2], parts: [limb([0, 0, 0], [0, -0.66, 0.34], 0.045, 0.03, hide), limb([0, 0, 0], [0, 0.1, -0.24], 0.04, 0.003, plate, 0, 4), ...[-1, 0, 1].flatMap((k) => [limb([0, -0.64, 0.32], [k * 0.1, -0.66, 0.54], 0.028, 0.02, plate, 0, 4), limb([k * 0.1, -0.66, 0.54], [k * 0.15, -0.88, 0.78], 0.024, 0.002, bone, 0, 4)])] },
  )
  return joints
})())

export class Xeno extends Creature {
  private pace: number
  /** pace — насколько быстро он перебирает лапами: крупный движется тяжелее. */
  constructor(pace = 1) { super(xenoRig); this.pace = pace }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, still = 1 - moving
    const back = m.name === 'attack' ? between(m.t, 0, 0.3) * (1 - between(m.t, 0.3, 0.45)) : 0
    const bite = m.name === 'attack' ? between(m.t, 0.3, 0.45) * (1 - between(m.t, 0.6, 1)) : 0
    const crouch = m.name === 'crouch' ? 1 : 0, leap = m.name === 'leap' ? 1 : 0, gait = time * 15 * this.pace
    // Голова рывком меняет наклон и время от времени мелко дрожит.
    const beat = Math.floor(time * 1.1), tilt = Math.sin(beat * 12.9) * 0.55 * still * (1 - crouch), shiver = Math.sin(time * 1.9) > 0.8 ? Math.sin(time * 60) * 0.1 : 0
    p.y = Math.sin(time * 2.4) * 0.03 * still - 0.5 * crouch - 0.1 * back + Math.abs(Math.sin(gait)) * 0.14 * moving - 0.82 * fall
    p.z = -0.3 * crouch - 0.25 * back + 0.55 * bite - 0.3 * jerk
    p.turn('hips', 0.12 * Math.sin(gait) * moving - 0.25 * leap + 0.2 * crouch, 0, fall * 1.7)
    p.turn('chest', -0.12 * Math.sin(gait) * moving - 0.35 * back + 0.2 * bite - 0.2 * crouch - 0.3 * jerk + Math.sin(time * 2.4) * 0.04 * still, Math.sin(time * 1.3) * 0.1 * still)
    p.turn('head', -0.35 * crouch - 0.45 * back + 0.35 * bite + 0.15 * leap + shiver * 0.5, Math.sin(beat * 7.7) * 0.35 * still * (1 - crouch), tilt + shiver)
    const open = Math.min(1, 0.12 + 0.08 * Math.sin(time * 3) + 0.8 * back + leap + 0.7 * crouch + 0.6 * fall + 0.25 * moving) * (1 - 0.8 * bite)
    p.turn('jaw', open * 0.95)
    for (const s of SIDES) p.turn(`mand${s}`, 0, s * open * 0.85)
    for (let i = 0; i < TAIL; i++) p.turn(`tail${i}`, (i < 2 ? 0.2 : -0.22) + 0.35 * crouch * (i ? 0.4 : 1) - 0.1 * leap - 0.05 * moving, Math.sin(time * (1.8 + 7 * moving) - i * 0.8) * (0.26 - 0.1 * moving) * (1 - fall))
    for (const s of SIDES) {
      const hind = Math.sin(gait + (s > 0 ? 0.5 : 0)), fore = Math.sin(gait + Math.PI * 0.8 + (s > 0 ? 0.5 : 0))
      p.turn(`thigh${s}`, hind * 0.75 * moving - 0.5 * crouch + 1 * leap - 0.4 * fall, 0, s * 0.1 * crouch)
      p.turn(`shin${s}`, (0.4 + 0.5 * Math.cos(gait)) * moving + 0.7 * crouch + 0.4 * leap + fall)
      p.turn(`arm${s}`, fore * 0.85 * moving + 0.45 * crouch - 1.5 * leap - 1.1 * back - 0.5 * bite, 0, s * (0.45 * leap + 0.15 * crouch + 0.4 * back))
      p.turn(`fore${s}`, -0.35 * Math.max(0, Math.cos(gait)) * moving - 0.5 * crouch - 0.2 * leap - 0.7 * back - 0.8 * fall)
    }
  }
}

// ——— Жирный: раздутая мёртвая плоть, вертикальная пасть поперёк брюха и вросшая маленькая голова ———
const MAW = [0.4, 0.22, 0.02, -0.18, -0.36]
const spitterRig = new Rig((() => {
  const hide = 0x64544c, pale = 0x85746a, vein = 0x3d1a22, flesh = 0x5a0c12, acid = 0x8ee01e, bone = 0xc2b79c, black = 0x070405
  const joints: Joint[] = [
    { name: 'belly', at: [0, 1.05, 0], parts: [
      { geo: ball, color: hide, at: [0, 0, -0.06], scale: [0.86, 0.82, 0.84] },
      ...SIDES.flatMap((s) => [
        { geo: ball, color: pale, at: [s * 0.42, -0.2, 0.28] as V, scale: [0.46, 0.52, 0.5] as V },
        { geo: ball, color: hide, at: [s * 0.46, 0.4, 0.08] as V, scale: [0.42, 0.34, 0.44] as V },
        // Вздувшиеся вены и язвы.
        limb([s * 0.8, 0.1, 0.24], [s * 0.6, -0.3, 0.66], 0.035, 0.02, vein, 0, 4), limb([s * 0.72, 0.42, 0.2], [s * 0.82, 0, 0.3], 0.03, 0.03, vein, 0, 4), limb([s * 0.5, 0.62, 0.2], [s * 0.74, 0.38, 0.26], 0.02, 0.03, vein, 0, 4),
        { geo: gem, color: acid, at: [s * 0.72, -0.12, 0.56] as V, scale: [0.07, 0.07, 0.07] as V, glow: 0.8 },
        { geo: gem, color: acid, at: [s * 0.62, 0.34, 0.46] as V, scale: [0.05, 0.05, 0.05] as V, glow: 0.8 },
      ]),
      // Глотка в животе.
      { geo: ball, color: flesh, at: [0, 0, 0.6], scale: [0.2, 0.5, 0.2] },
      { geo: ball, color: black, at: [0, 0, 0.7], scale: [0.13, 0.42, 0.14] },
      { geo: ball, color: acid, at: [0, -0.06, 0.76], scale: [0.06, 0.24, 0.09], glow: 1.1 },
    ] },
    { name: 'sac', parent: 'belly', at: [0, 0.62, -0.3], parts: [
      ...([[0.34, 0.1, 0, 0.27], [-0.32, 0.06, 0.06, 0.25], [0.02, 0.16, -0.32, 0.26], [0.3, -0.16, -0.38, 0.2], [-0.34, -0.12, -0.34, 0.22]] as const).flatMap(([x, y, z, r]) => [
        { geo: ball, color: acid, at: [x, y, z] as V, scale: [r, r * 1.15, r] as V, glow: 0.42 }, { geo: ball, color: vein, at: [x, y - r * 0.5, z] as V, scale: [r * 1.12, r * 0.75, r * 1.12] as V },
      ]),
    ] },
    { name: 'head', parent: 'belly', at: [0, 0.56, 0.52], parts: [
      { geo: ball, color: pale, at: [0, 0.1, 0.12], scale: [0.25, 0.27, 0.27] },
      { geo: ball, color: hide, at: [0, -0.06, 0], scale: [0.4, 0.2, 0.34] },
      ...SIDES.flatMap((s) => [
        { geo: ball, color: black, at: [s * 0.11, 0.14, 0.32] as V, scale: [0.085, 0.1, 0.07] as V },
        { geo: gem, color: acid, at: [s * 0.11, 0.13, 0.385] as V, scale: [0.028, 0.028, 0.02] as V, glow: 3.4 },
        limb([s * 0.2, 0.26, 0.04], [s * 0.44, 0.56, -0.2], 0.06, 0.006, bone),
        limb([s * 0.16, -0.02, 0.32], [s * 0.2, -0.26, 0.42], 0.035, 0.012, pale, 0, 4),
        limb([s * 0.06, -0.02, 0.36], [s * 0.07, -0.32, 0.46], 0.035, 0.01, pale, 0, 4),
      ]),
    ] },
    { name: 'jaw', parent: 'head', at: [0, -0.02, 0.1], parts: [{ geo: ball, color: flesh, at: [0, -0.06, 0.2], scale: [0.14, 0.05, 0.16] }] },
    { name: 'tail', parent: 'belly', at: [0, -0.3, -0.7], parts: [limb([0, 0, 0], [0, -0.35, -0.5], 0.3, 0.14, hide), limb([0, -0.35, -0.5], [0, -0.6, -1], 0.14, 0.02, vein)] },
  ]
  for (const s of SIDES) joints.push(
    // Губы брюшной пасти с рядом клыков.
    { name: `maw${s}`, parent: 'belly', at: [s * 0.24, 0, 0.58], parts: [
      { geo: ball, color: vein, at: [-s * 0.04, 0, 0.16], scale: [0.1, 0.52, 0.12] },
      ...MAW.map((y, i) => limb([-s * 0.06, y, 0.22], [-s * (0.3 - Math.abs(i - 2) * 0.03), y - 0.03, 0.3], 0.04, 0.003, bone, 0, 4)),
    ] },
    { name: `leg${s}`, parent: 'belly', at: [s * 0.46, -0.46, -0.16], parts: [limb([0, 0.1, 0], [s * 0.12, -0.52, 0.02], 0.3, 0.19, hide, 0, 6), ...[-1, 0, 1].map((k) => limb([s * 0.12, -0.5, 0.05], [s * 0.12 + k * 0.17, -0.57, 0.38], 0.08, 0.01, bone))] },
    { name: `arm${s}`, parent: 'belly', at: [s * 0.72, 0.24, 0.24], parts: [limb([0, 0, 0], [s * 0.36, -0.5, 0.16], 0.17, 0.09, hide, 0, 6), limb([s * 0.36, -0.5, 0.16], [s * 0.26, -1.08, 0.5], 0.1, 0.06, pale, 0, 6), limb([s * 0.36, -0.46, 0.14], [s * 0.6, -0.36, -0.08], 0.05, 0.004, bone, 0, 4), ...[-1, 0, 1].map((k) => limb([s * 0.26, -1.06, 0.5], [s * 0.26 + k * 0.17, -1.24, 0.82], 0.045, 0.003, bone, 0, 4))] },
  )
  return joints
})())

export class Spitter extends Creature {
  constructor() { super(spitterRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, step = time * 6.5
    const load = m.name === 'attack' ? between(m.t, 0, 0.42) * (1 - between(m.t, 0.45, 0.56)) : 0
    const spit = m.name === 'attack' ? between(m.t, 0.45, 0.56) * (1 - between(m.t, 0.66, 1)) : 0
    const spasm = Math.sin(time * 0.8) > 0.7 ? Math.sin(time * 33) * 0.08 : 0
    p.y = Math.sin(time * 1.8) * 0.04 + Math.abs(Math.sin(step)) * 0.08 * moving - 0.4 * fall
    p.z = -0.25 * load + 0.3 * spit - 0.12 * jerk
    p.turn('belly', -0.35 * load + 0.24 * spit, 0, Math.sin(step) * 0.11 * moving + fall * 1.2)
    p.turn('sac', Math.sin(time * 2.6) * 0.06 - 0.35 * load + 0.2 * spit)
    p.turn('head', -0.35 * load + 0.25 * spit - 0.2 * jerk + spasm, Math.sin(time * 0.9) * 0.2 * (1 - load), Math.sin(Math.floor(time * 0.8) * 9.1) * 0.35 + spasm)
    p.turn('jaw', 0.2 + 0.5 * spit)
    // Брюшная пасть дышит, а перед плевком распахивается во всю ширину.
    const open = 0.18 + 0.12 * Math.sin(time * 2) + 0.45 * load + 0.9 * spit + 0.5 * fall
    for (const s of SIDES) {
      p.turn(`maw${s}`, 0, s * open)
      p.turn(`leg${s}`, Math.sin(step) * s * 0.5 * moving)
      p.turn(`arm${s}`, -Math.sin(step) * s * 0.4 * moving - 0.5 * load + 0.3 * spit, 0, s * 0.3 * load)
    }
    p.turn('tail', 0, Math.sin(time * 1.6) * 0.25)
  }
}
