import * as THREE from 'three'
import type { Body } from './actor.ts'
import type { FountMood } from './demons.ts'
import { withVision } from './materials.ts'
import { Creature, Rig, between, limb, type Joint, type Motion, type Pose } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

type V = [number, number, number]
const ball = new THREE.IcosahedronGeometry(1, 1), gem = new THREE.IcosahedronGeometry(1)
const SIDES = [-1, 1] as const
const HIDE = 0x4a2f3d, SHELL = 0x6e3f58, DARK = 0x241720, BONE = 0xd6c49a, FLESH = 0x8c3044, GLOW = 0x9dff3a, YOLK = 0xffa22e
const blob = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: ball, color, at, scale, glow, rot })

// ——— Грызун: приземистый, на четырёх лапах, над головой занесены два серпа ———
const PAWS = [0.24, -0.26]
const gnawerRig = new Rig((() => {
  const joints: Joint[] = [
    { name: 'body', at: [0, 0.44, 0], parts: [
      blob(HIDE, [0, 0, 0], [0.2, 0.17, 0.44]), blob(SHELL, [0, 0.1, 0.12], [0.19, 0.12, 0.26]), blob(SHELL, [0, 0.09, -0.2], [0.16, 0.11, 0.22]),
      blob(FLESH, [0, -0.08, 0.05], [0.13, 0.1, 0.3]),
      ...[0, 1, 2].map((i) => limb([0, 0.17 - i * 0.03, 0.2 - i * 0.22], [0, 0.4 - i * 0.05, -0.04 - i * 0.24], 0.045, 0.004, BONE, 0, 4)),
      // Недоразвитые крылья.
      ...SIDES.flatMap((s) => [limb([s * 0.1, 0.16, 0], [s * 0.4, 0.42, -0.34], 0.045, 0.004, SHELL, 0, 4), limb([s * 0.1, 0.14, -0.06], [s * 0.36, 0.26, -0.44], 0.04, 0.004, SHELL, 0, 4)]),
    ] },
    { name: 'head', parent: 'body', at: [0, 0.05, 0.4], parts: [
      blob(SHELL, [0, 0.05, 0.08], [0.14, 0.11, 0.2]), blob(DARK, [0, -0.02, 0.2], [0.09, 0.06, 0.12]),
      limb([0, 0.1, 0], [0, 0.24, -0.24], 0.08, 0.01, SHELL, 0, 4),
      ...SIDES.flatMap((s) => [
        { geo: gem, color: GLOW, at: [s * 0.09, 0.09, 0.2] as V, scale: [0.032, 0.026, 0.045] as V, glow: 3 },
        limb([s * 0.08, 0.02, 0.24], [s * 0.03, -0.12, 0.42], 0.03, 0.003, BONE, 0, 4), limb([s * 0.11, 0.08, 0.02], [s * 0.2, 0.2, -0.2], 0.035, 0.004, BONE, 0, 4),
      ]),
    ] },
    { name: 'jaw', parent: 'head', at: [0, -0.04, 0.1], parts: [blob(FLESH, [0, -0.03, 0.1], [0.07, 0.03, 0.13], 0.3), ...SIDES.map((s) => limb([s * 0.05, -0.02, 0.18], [s * 0.03, 0.08, 0.25], 0.018, 0.002, BONE, 0, 4))] },
    { name: 'tail', parent: 'body', at: [0, 0, -0.38], parts: [limb([0, 0, 0], [0, 0.04, -0.34], 0.09, 0.05, HIDE), limb([0, 0.04, -0.34], [0, 0.2, -0.62], 0.05, 0.004, BONE)] },
  ]
  for (const s of SIDES) {
    joints.push({ name: `claw${s}`, parent: 'body', at: [s * 0.13, 0.12, 0.24], parts: [limb([0, 0, 0], [s * 0.12, 0.36, 0.02], 0.055, 0.04, SHELL), limb([s * 0.12, 0.36, 0.02], [s * 0.09, 0.26, 0.4], 0.045, 0.03, BONE, 0, 4), limb([s * 0.09, 0.26, 0.4], [s * 0.05, -0.02, 0.62], 0.03, 0.003, BONE, 0, 4)] })
    PAWS.forEach((z, i) => joints.push({ name: `leg${s}${i}`, parent: 'body', at: [s * 0.15, 0, z], parts: [limb([0, 0, 0], [s * 0.2, 0.08, i ? -0.1 : 0.06], 0.06, 0.04, HIDE), limb([s * 0.2, 0.08, i ? -0.1 : 0.06], [s * 0.24, -0.42, i ? -0.04 : 0.14], 0.04, 0.008, SHELL, 0, 4)] }))
  }
  return joints
})())

export class Gnawer extends Creature {
  constructor() { super(gnawerRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, gait = time * 21
    const bite = m.name === 'attack' ? between(m.t, 0, 0.35) - 2 * between(m.t, 0.35, 0.5) + between(m.t, 0.6, 1) : 0
    // Бежит скачками: спина то выгибается, то вытягивается.
    p.y = Math.abs(Math.sin(gait / 2)) * 0.16 * moving + Math.sin(time * 4) * 0.015 + 0.12 * Math.max(0, bite) - 0.3 * fall
    p.z = -0.15 * bite - jerk * 0.25
    p.turn('body', Math.sin(gait) * 0.16 * moving - 0.4 * Math.max(0, bite), 0, fall * 2.7)
    p.turn('head', -Math.sin(gait) * 0.14 * moving - 0.2 * bite, Math.sin(time * 2.3) * 0.35 * (1 - moving))
    p.turn('jaw', 0.15 + 0.5 * moving + 0.6 * Math.max(0, bite))
    p.turn('tail', 0.2 * Math.sin(gait) * moving, Math.sin(time * 5) * 0.35)
    for (const s of SIDES) {
      p.turn(`claw${s}`, -0.6 * Math.max(0, bite) - 0.95 * Math.min(0, bite) + Math.sin(time * 3 + s) * 0.08 - 0.3 * moving, 0, s * 0.1)
      PAWS.forEach((_, i) => p.turn(`leg${s}${i}`, Math.sin(gait + (i ? Math.PI * 0.8 : 0) + s * 0.3) * 0.95 * moving + fall * 0.5, 0, -s * fall * 0.9))
    }
  }
}

// ——— Шипострел: змеиное тело, поднятый торс, костяной гребень; пластины на груди раскрываются перед залпом ———
const COIL = 6
const quillRig = new Rig((() => {
  const joints: Joint[] = [
    { name: 'hips', at: [0, 0.42, -0.1], parts: [blob(HIDE, [0, 0, 0], [0.34, 0.32, 0.4]), blob(SHELL, [0, 0.14, -0.1], [0.3, 0.24, 0.34])] },
    { name: 'waist', parent: 'hips', at: [0, 0.18, 0.1], rot: [-0.25, 0, 0], parts: [limb([0, 0, 0], [0, 0.62, 0], 0.29, 0.25, HIDE, 0, 7), ...[0, 1, 2].map((i) => blob(BONE, [0, 0.12 + i * 0.18, 0.2], [0.2 - i * 0.01, 0.07, 0.1])), ...[0, 1].map((i) => limb([0, 0.2 + i * 0.26, -0.2], [0, 0.3 + i * 0.26, -0.56], 0.06, 0.005, BONE, 0, 4))] },
    { name: 'chest', parent: 'waist', at: [0, 0.6, 0], rot: [0.4, 0, 0], parts: [
      blob(HIDE, [0, 0.2, 0], [0.38, 0.34, 0.3]), blob(SHELL, [0, 0.3, -0.14], [0.4, 0.3, 0.24]), blob(FLESH, [0, 0.14, 0.2], [0.24, 0.24, 0.14], 0.25),
      // Три шипа, готовые к выстрелу.
      ...[-1, 0, 1].map((k) => limb([k * 0.13, 0.14, 0.2], [k * 0.2, 0.16, 0.44], 0.045, 0.006, GLOW, 1.6, 4)),
      ...SIDES.flatMap((s) => [limb([s * 0.3, 0.4, -0.1], [s * 0.66, 0.84, -0.4], 0.09, 0.006, BONE), limb([s * 0.2, 0.46, -0.16], [s * 0.36, 0.98, -0.46], 0.07, 0.005, BONE)]),
    ] },
    { name: 'head', parent: 'chest', at: [0, 0.48, 0.1], parts: [
      limb([0, -0.14, -0.06], [0, 0.06, 0.06], 0.15, 0.12, HIDE), blob(SHELL, [0, 0.1, 0.12], [0.17, 0.14, 0.26]),
      // Гребень-капюшон, уходящий назад.
      blob(BONE, [0, 0.3, -0.18], [0.3, 0.11, 0.42], 0, [0.55, 0, 0]), blob(SHELL, [0, 0.35, -0.2], [0.2, 0.1, 0.4], 0, [0.55, 0, 0]),
      ...SIDES.flatMap((s) => [
        { geo: gem, color: GLOW, at: [s * 0.12, 0.13, 0.27] as V, scale: [0.04, 0.03, 0.055] as V, glow: 3 },
        limb([s * 0.22, 0.32, -0.3], [s * 0.38, 0.5, -0.78], 0.07, 0.005, BONE), limb([s * 0.1, 0.02, 0.28], [s * 0.05, -0.18, 0.44], 0.035, 0.003, BONE, 0, 4),
      ]),
    ] },
    { name: 'jaw', parent: 'head', at: [0, -0.02, 0.06], parts: [blob(HIDE, [0, -0.05, 0.16], [0.1, 0.045, 0.2]), blob(FLESH, [0, -0.01, 0.16], [0.07, 0.03, 0.15], 0.3)] },
  ]
  for (const s of SIDES) joints.push(
    { name: `plate${s}`, parent: 'chest', at: [s * 0.3, 0.16, 0.12], parts: [blob(SHELL, [-s * 0.13, 0, 0.13], [0.17, 0.27, 0.07], 0, [0, -s * 0.35, 0])] },
    { name: `arm${s}`, parent: 'chest', at: [s * 0.38, 0.28, 0], parts: [blob(SHELL, [0, 0, 0], [0.15, 0.15, 0.15]), limb([0, 0, 0], [s * 0.24, -0.34, 0.06], 0.1, 0.07, HIDE)] },
    { name: `blade${s}`, parent: `arm${s}`, at: [s * 0.24, -0.34, 0.06], parts: [limb([0, 0, 0], [0, 0.02, 0.36], 0.075, 0.06, SHELL), limb([0, 0.04, 0.34], [-s * 0.06, -0.3, 0.86], 0.065, 0.004, BONE, 0, 4), limb([0, 0, 0], [s * 0.04, 0.18, -0.2], 0.05, 0.004, BONE, 0, 4)] },
  )
  for (let i = 0; i < COIL; i++) {
    const r = 0.31 - i * 0.045
    joints.push({ name: `tail${i}`, parent: i ? `tail${i - 1}` : 'hips', at: [0, i ? -0.02 : -0.12, i ? -0.36 : -0.24], parts: [limb([0, 0, 0], [0, -0.02, -0.4], r, r - 0.045, i % 2 ? SHELL : HIDE, 0, 6), limb([0, r * 0.7, -0.14], [0, r + 0.16, -0.34], 0.05, 0.004, BONE, 0, 4)] })
  }
  return joints
})())

export class Quill extends Creature {
  constructor() { super(quillRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, wave = time * 9
    const load = m.name === 'attack' ? between(m.t, 0, 0.4) * (1 - between(m.t, 0.46, 0.56)) : 0, fire = m.name === 'attack' ? between(m.t, 0.46, 0.54) * (1 - between(m.t, 0.7, 1)) : 0
    p.y = Math.sin(time * 1.9) * 0.03 + 0.12 * load - 0.24 * fall
    p.z = -0.2 * load + 0.25 * fire - 0.15 * jerk
    p.turn('hips', 0, Math.sin(wave) * 0.22 * moving, fall * 1.3)
    p.turn('waist', -0.3 * load + 0.3 * fire + 0.22 * moving - 0.2 * jerk + 0.5 * fall, Math.sin(wave + 1) * 0.16 * moving)
    p.turn('chest', -0.3 * load + 0.25 * fire, Math.sin(time * 1.2) * 0.1 * (1 - moving), Math.sin(wave) * 0.06 * moving)
    p.turn('head', 0.25 * load - 0.35 * fire - 0.18 * moving, Math.sin(time * 0.9) * 0.25 * (1 - moving))
    p.turn('jaw', 0.12 + 0.08 * Math.sin(time * 2) + 0.7 * fire + 0.3 * load)
    for (const s of SIDES) {
      p.turn(`plate${s}`, 0, s * (0.1 + 1.25 * Math.max(load, fire) + 0.6 * fall))
      p.turn(`arm${s}`, Math.sin(time * 2 + s) * 0.08 + 0.55 * load - 0.6 * fire + Math.sin(wave + s) * 0.2 * moving, 0, s * (0.15 + 0.5 * load))
      p.turn(`blade${s}`, -0.4 * load + 0.15 * Math.sin(time * 2.6 + s))
    }
    for (let i = 0; i < COIL; i++) p.turn(`tail${i}`, 0, Math.sin(wave - i * 0.95) * 0.42 * moving + (1 - moving) * (0.42 + 0.06 * Math.sin(time * 1.4 - i)) * (1 - 0.5 * fall))
  }
}

// ——— Яйцо: кожистое, с жилами и светящимся нутром ———
const EGG = sculpt([
  blob(0x5a2c3c, [0, 0.92, 0], [0.7, 0.98, 0.7]),
  ...Array.from({ length: 7 }, (_, i): Part[] => {
    const a = i * 0.898, s = Math.sin(a), c = Math.cos(a), at = (k: number, y: number): V => [s * k, y, c * k]
    return [limb(at(0.62, 0.35), at(0.74, 0.95), 0.05, 0.045, YOLK, 1.3, 4), limb(at(0.74, 0.95), at(0.45, 1.68), 0.045, 0.015, YOLK, 1.3, 4), limb(at(0.98, 0), at(0.55, 0.5), 0.15, 0.03, HIDE, 0, 4)]
  }).flat(),
  blob(YOLK, [0, 1.84, 0], [0.2, 0.12, 0.2], 1.8),
])
const RING = new THREE.RingGeometry(0.94, 1, 48).rotateX(-Math.PI / 2), DISC = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)
const mark = (opacity: number) => withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.9, 0.25), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor')
const RIM = mark(0.3), FILL = mark(0.045)
export const EGG_LIGHT = new THREE.Color(1, 0.62, 0.16), NEST_LIGHT = new THREE.Color(0.75, 1, 0.2)

/** Яйцо и круг, в котором ранит его взрыв; k — сколько уже прошло от падения до взрыва. */
export function makeEgg(blast: number) {
  const mat = withVision(tinted(), 'actor'), body = new THREE.Mesh(EGG, mat), rim = new THREE.Mesh(RING, RIM), fill = new THREE.Mesh(DISC, FILL), group = new THREE.Group()
  body.castShadow = true
  rim.position.y = 0.07; fill.position.y = 0.06
  rim.scale.setScalar(blast)
  group.add(body, rim, fill)
  mat.emissive.set(YOLK)
  return {
    group,
    fly(y: number, spin: number) { body.position.y = y; body.rotation.set(spin, 0, spin * 0.4); rim.visible = fill.visible = false; mat.emissiveIntensity = 0.12 },
    swell(k: number, time: number) {
      const beat = Math.sin(time * (7 + 26 * k)) * 0.5 + 0.5
      body.position.y = 0; body.rotation.set(0, 0, Math.sin(time * 31) * 0.07 * k)
      body.scale.set(1 + 0.28 * k + 0.07 * beat, 1 + 0.12 * k - 0.05 * beat, 1 + 0.28 * k + 0.07 * beat)
      rim.visible = fill.visible = true
      fill.scale.setScalar(Math.max(0.01, blast * k))
      mat.emissiveIntensity = 0.1 + 0.55 * k * beat
    },
    dispose: () => mat.dispose(),
  }
}

// ——— Громила: гора мяса и хитина на четырёх лапах; на горбу зреют яйца, которые он швыряет обеими руками ———
const hulkRig = new Rig((() => {
  const joints: Joint[] = [
    { name: 'body', at: [0, 1.12, -0.1], parts: [
      blob(HIDE, [0, 0, 0], [0.66, 0.56, 0.78]), blob(FLESH, [0, -0.22, 0.1], [0.5, 0.4, 0.6]),
      blob(SHELL, [0, 0.36, 0.22], [0.68, 0.4, 0.5]), blob(SHELL, [0, 0.3, -0.36], [0.56, 0.38, 0.46]),
      // Яйца в горбу.
      ...([[0, 0.72, -0.1, 0.24], [0.3, 0.6, -0.26, 0.2], [-0.32, 0.6, -0.2, 0.21], [0.12, 0.6, -0.5, 0.2], [-0.16, 0.56, -0.56, 0.17]] as const).flatMap(([x, y, z, r]) => [blob(YOLK, [x, y, z], [r, r * 1.2, r], 0.55), blob(DARK, [x, y - r * 0.55, z], [r * 1.2, r * 0.7, r * 1.2])]),
      ...SIDES.flatMap((s) => [0, 1, 2].map((i) => limb([s * (0.42 - i * 0.05), 0.5 - i * 0.06, 0.3 - i * 0.34], [s * (0.86 - i * 0.08), 1.02 - i * 0.12, 0.08 - i * 0.42], 0.13, 0.008, BONE))),
      ...SIDES.map((s) => blob(HIDE, [s * 0.5, -0.05, -0.4], [0.3, 0.36, 0.36])),
      ...[0, 1, 2].map((i) => blob(BONE, [0, -0.3 + i * 0.06, 0.5 + i * 0.07], [0.36 - i * 0.04, 0.07, 0.16])),
    ] },
    { name: 'head', parent: 'body', at: [0, 0.12, 0.68], parts: [
      limb([0, 0, -0.2], [0, -0.02, 0.1], 0.3, 0.24, HIDE), blob(SHELL, [0, 0.08, 0.16], [0.3, 0.22, 0.32]), blob(BONE, [0, 0.24, 0.08], [0.34, 0.09, 0.3], 0, [-0.3, 0, 0]),
      ...SIDES.flatMap((s) => [
        ...[0, 1].map((i): Part => ({ geo: gem, color: GLOW, at: [s * (0.13 + i * 0.09), 0.1 + i * 0.05, 0.42 - i * 0.07], scale: [0.036, 0.028, 0.03], glow: 3.4 })),
        limb([s * 0.24, 0.22, 0.02], [s * 0.6, 0.4, 0.26], 0.11, 0.07, BONE), limb([s * 0.6, 0.4, 0.26], [s * 0.56, 0.5, 0.62], 0.07, 0.005, BONE),
        limb([s * 0.12, -0.02, 0.4], [s * 0.1, -0.2, 0.52], 0.04, 0.004, BONE, 0, 4),
      ]),
    ] },
    { name: 'jaw', parent: 'head', at: [0, -0.1, 0.08], parts: [blob(HIDE, [0, -0.06, 0.2], [0.23, 0.09, 0.26]), blob(FLESH, [0, 0, 0.2], [0.17, 0.05, 0.2], 0.3), ...[-1.5, -0.5, 0.5, 1.5].map((k) => limb([k * 0.1, -0.02, 0.4], [k * 0.11, 0.17, 0.46], 0.035, 0.003, BONE, 0, 4))] },
    { name: 'tail', parent: 'body', at: [0, -0.1, -0.7], parts: [limb([0, 0, 0], [0, -0.16, -0.5], 0.3, 0.16, HIDE, 0, 6), limb([0, -0.16, -0.5], [0, -0.3, -0.95], 0.16, 0.05, SHELL, 0, 6), ...SIDES.map((s) => limb([0, -0.28, -0.86], [s * 0.3, -0.16, -1.2], 0.08, 0.005, BONE))] },
  ]
  for (const s of SIDES) joints.push(
    { name: `mand${s}`, parent: 'head', at: [s * 0.2, -0.06, 0.28], parts: [limb([0, 0, 0], [s * 0.14, -0.06, 0.24], 0.07, 0.05, SHELL), limb([s * 0.14, -0.06, 0.24], [-s * 0.08, -0.1, 0.5], 0.05, 0.004, BONE)] },
    // Руки длинные и толстые: на них он опирается, ими же бросает.
    { name: `arm${s}`, parent: 'body', at: [s * 0.62, 0.2, 0.34], parts: [blob(SHELL, [s * 0.04, 0.06, 0], [0.3, 0.3, 0.3]), limb([0, 0, 0], [s * 0.3, -0.56, 0.1], 0.21, 0.17, HIDE, 0, 7), limb([s * 0.12, 0.2, 0], [s * 0.5, 0.5, -0.08], 0.1, 0.006, BONE)] },
    { name: `fist${s}`, parent: `arm${s}`, at: [s * 0.3, -0.56, 0.1], parts: [limb([0, 0.04, 0], [-s * 0.02, -0.6, 0.12], 0.17, 0.24, SHELL, 0, 7), blob(HIDE, [-s * 0.02, -0.64, 0.14], [0.24, 0.17, 0.26]), limb([s * 0.08, 0, -0.06], [s * 0.2, 0.2, -0.38], 0.09, 0.006, BONE), ...[-1, 0, 1].map((k) => limb([-s * 0.02 + k * 0.13, -0.66, 0.3], [-s * 0.02 + k * 0.17, -0.76, 0.56], 0.06, 0.005, BONE, 0, 4))] },
    { name: `leg${s}`, parent: 'body', at: [s * 0.44, -0.24, -0.42], parts: [limb([0, 0, 0], [s * 0.16, -0.42, 0.14], 0.25, 0.18, HIDE, 0, 7), limb([s * 0.16, -0.42, 0.14], [s * 0.18, -0.84, 0], 0.17, 0.19, SHELL, 0, 7), ...[-1, 0, 1].map((k) => limb([s * 0.18 + k * 0.1, -0.8, 0.1], [s * 0.18 + k * 0.14, -0.88, 0.32], 0.05, 0.005, BONE, 0, 4))] },
  )
  return joints
})())

export class Hulk extends Creature {
  private egg = new THREE.Mesh(EGG, tinted())
  constructor() {
    super(hulkRig)
    this.egg.scale.setScalar(0.5)
    this.egg.visible = false
    this.root.add(this.egg)
  }

  /** Держит ли он сейчас яйцо над головой. */
  hold(on: boolean) { this.egg.visible = on }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, step = time * 5.5
    const lift = m.name === 'attack' ? between(m.t, 0, 0.62) * (1 - between(m.t, 0.9, 1.02)) : 0, slam = m.name === 'attack' ? between(m.t, 0.9, 1.02) * (1 - between(m.t, 1.25, 1.8)) : 0
    this.egg.position.set(0, 1.75 + 0.35 * lift, 0.35 + 0.15 * lift)
    p.y = Math.sin(time * 1.5) * 0.03 + Math.abs(Math.sin(step)) * 0.06 * moving + 0.12 * lift - 0.16 * slam - 0.5 * fall
    p.z = -0.12 * lift + 0.18 * slam - 0.05 * jerk
    p.turn('body', -0.5 * lift + 0.22 * slam + Math.sin(time * 1.5) * 0.02 + 0.15 * fall, 0, Math.sin(step) * 0.07 * moving + fall * 0.5)
    p.turn('head', 0.35 * lift - 0.2 * slam - 0.1 * jerk + 0.3 * fall, Math.sin(time * 0.8) * 0.18 * (1 - moving), Math.sin(step) * 0.05 * moving)
    p.turn('jaw', 0.12 + 0.06 * Math.sin(time * 1.5) + 0.65 * lift + 0.4 * slam + 0.5 * fall)
    p.turn('tail', 0.1 * lift, Math.sin(time * 1.3) * 0.2 + Math.sin(step) * 0.12 * moving)
    for (const s of SIDES) {
      const swing = Math.sin(step + (s > 0 ? Math.PI : 0))
      p.turn(`mand${s}`, 0, s * (0.15 + 0.1 * Math.sin(time * 2.4) + 0.5 * lift))
      p.turn(`arm${s}`, swing * 0.4 * moving - 2.3 * lift + 0.3 * slam - 0.5 * fall, 0, s * (0.35 * fall - 0.25 * lift))
      p.turn(`fist${s}`, -0.25 * Math.max(0, Math.cos(step + (s > 0 ? Math.PI : 0))) * moving - 0.35 * lift - 0.2 * slam)
      p.turn(`leg${s}`, -swing * 0.42 * moving + 0.45 * lift - 0.15 * slam)
    }
  }
}

// ——— Гнездо: живая плоть, которая затянула обелиск. Когда его убивают, она опадает ———
const FLESHY = sculpt([
  blob(0x6b3a4e, [0, 0.1, 0], [2.1, 0.6, 2.1], 0.05), blob(0xa35a78, [0, 0.8, 0], [1.4, 1, 1.4], 0.08), blob(0x8a4864, [0, 1.8, 0], [1.05, 1, 1.05], 0.08), blob(0xa35a78, [0, 2.75, 0], [0.75, 0.8, 0.75], 0.08),
  // Щупальца обвивают обелиск и расползаются по полу.
  ...Array.from({ length: 7 }, (_, i): Part[] => {
    const a = i * 0.898, at = (r: number, y: number, t: number): V => [Math.sin(a + t) * r, y, Math.cos(a + t) * r]
    return [limb(at(2.9 + (i % 3) * 0.35, 0.02, -0.5), at(1.9, 0.3, -0.2), 0.05, 0.2, FLESH), limb(at(1.9, 0.3, -0.2), at(1.2, 1.2, 0.2), 0.2, 0.19, FLESH), limb(at(1.2, 1.2, 0.2), at(0.85, 2.2, 0.8), 0.19, 0.13, FLESH), limb(at(0.85, 2.2, 0.8), at(0.5, 3.3, 1.5), 0.13, 0.02, FLESH), limb(at(1.5, 0.75, 0), at(2.05, 1.35, 0.05), 0.11, 0.006, BONE)]
  }).flat(),
])
const SACS = sculpt(Array.from({ length: 11 }, (_, i): Part => { const a = i * 2.4, low = i < 6, r = low ? 1.42 : 0.95, k = low ? 0.42 : 0.32; return blob(0xffffff, [Math.sin(a) * r, low ? 0.75 : 1.85 + (i % 2) * 0.4, Math.cos(a) * r], [k, k * 1.25, k]) }))

export class Nest implements Body {
  readonly root = new THREE.Group()
  private meat = withVision(tinted(), 'world')
  private lit = withVision(new THREE.MeshBasicMaterial(), 'actor')
  private flesh = new THREE.Group()
  private k = 1

  constructor() {
    const mound = new THREE.Mesh(FLESHY, this.meat)
    mound.castShadow = mound.receiveShadow = true
    this.flesh.add(mound, new THREE.Mesh(SACS, this.lit))
    this.root.add(this.flesh)
  }

  glow(mood: FountMood, time: number, dt: number, hurt: number) {
    const dead = mood === 'pure' || mood === 'spent', beat = mood === 'active' ? Math.sin(time * 5) ** 2 : 0.5 + 0.5 * Math.sin(time * 1.4)
    this.k += ((dead ? 0 : 1) - this.k) * (1 - Math.exp(-dt * 5))
    const { k } = this, b = (mood === 'active' ? 0.75 + 0.5 * beat : 0.3 + 0.15 * beat) * k + 0.03 + hurt * 0.8
    this.lit.color.setRGB(1.5 * b, 0.85 * b, 0.12 * b)
    this.meat.emissive.setRGB(0.5, 0.35, 0.08); this.meat.emissiveIntensity = hurt * 0.7
    const swell = mood === 'active' ? 0.045 * beat : 0.015 * beat
    this.flesh.scale.set(0.75 + 0.25 * k + swell, 0.06 + 0.94 * k + swell, 0.75 + 0.25 * k + swell)
  }

  play() {}
  update() {}
  duration() { return 1 }
  dispose() { this.lit.dispose(); this.meat.dispose() }
}
