import * as THREE from 'three'
import { withVision } from './materials.ts'
import { Creature, Rig, between, limb, type Joint, type Motion, type Pose } from './rig.ts'
import { type Part } from './shapes.ts'

type V = [number, number, number]
const ball = new THREE.IcosahedronGeometry(1, 1), box = new THREE.BoxGeometry(1, 1, 1)
const SIDES = [-1, 1] as const
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, rot, glow })
const tube = (r0: number, r1: number, len: number, sides = 8) => new THREE.CylinderGeometry(r1, r0, len, sides).rotateX(Math.PI / 2)

// ——— Солдаты корпорации: закрытый шлем с горящей щелью, бронежилет, плазменная винтовка ———
function soldier(): Rig {
  const cloth = 0x2c323e, plate = 0x8d98a8, trim = 0xff5a2a, visor = 0xff4a22, dark = 0x1a1d24, gun = 0x30343e, shot = 0xff3a2a
  const joints: Joint[] = [
    { name: 'hips', at: [0, 0.94, 0], parts: [b(cloth, [0, 0, 0], [0.38, 0.24, 0.26]), b(dark, [0, 0.1, 0], [0.42, 0.09, 0.3]), ...SIDES.map((s) => b(plate, [s * 0.23, -0.04, 0], [0.08, 0.22, 0.2]))] },
    { name: 'chest', parent: 'hips', at: [0, 0.12, 0], parts: [
      b(cloth, [0, 0.12, 0], [0.36, 0.24, 0.24]), b(plate, [0, 0.38, 0.02], [0.52, 0.36, 0.34]), b(plate, [0, 0.36, 0.19], [0.36, 0.26, 0.08], 0, [-0.12, 0, 0]), b(trim, [0, 0.46, 0.225], [0.3, 0.045, 0.05], 1.5),
      b(dark, [0, 0.36, -0.24], [0.36, 0.42, 0.18]), ...SIDES.map((s) => b(trim, [s * 0.1, 0.44, -0.34], [0.04, 0.2, 0.03], 1.3)),
      ...SIDES.flatMap((s) => [b(plate, [s * 0.36, 0.53, 0], [0.24, 0.17, 0.3], 0, [0, 0, -s * 0.25]), b(trim, [s * 0.44, 0.5, 0.0], [0.05, 0.1, 0.2], 1)]),
    ] },
    { name: 'head', parent: 'chest', at: [0, 0.6, 0.02], parts: [
      b(cloth, [0, 0.03, 0], [0.16, 0.12, 0.16]), { geo: ball, color: plate, at: [0, 0.22, 0], scale: [0.18, 0.2, 0.21] }, b(dark, [0, 0.17, 0.13], [0.22, 0.17, 0.16]), b(visor, [0, 0.215, 0.205], [0.24, 0.05, 0.05], 2.8),
      b(plate, [0, 0.36, -0.02], [0.07, 0.07, 0.32]), ...SIDES.map((s) => b(dark, [s * 0.17, 0.2, 0], [0.06, 0.13, 0.12])),
    ] },
    { name: 'arms', parent: 'chest', at: [0, 0.4, 0.05], parts: [
      limb([0.3, 0.06, -0.05], [0.36, -0.22, 0.12], 0.085, 0.07, cloth), limb([0.36, -0.22, 0.12], [0.14, -0.14, 0.34], 0.075, 0.055, plate), limb([-0.3, 0.06, -0.05], [-0.28, -0.18, 0.28], 0.085, 0.07, cloth), limb([-0.28, -0.18, 0.28], [0.06, -0.1, 0.62], 0.075, 0.055, plate),
      // Винтовка.
      b(gun, [0.12, -0.06, 0.42], [0.09, 0.15, 0.56]), b(dark, [0.12, -0.05, 0.06], [0.07, 0.13, 0.24]), b(dark, [0.12, -0.2, 0.36], [0.06, 0.18, 0.1], 0, [0.3, 0, 0]), { geo: tube(0.035, 0.03, 0.5, 6), color: gun, at: [0.12, -0.04, 0.9] }, b(shot, [0.12, 0.0, 0.56], [0.1, 0.035, 0.34], 1.9), b(gun, [0.12, 0.06, 0.3], [0.04, 0.06, 0.18]),
    ] },
  ]
  for (const s of SIDES) joints.push(
    { name: `thigh${s}`, parent: 'hips', at: [s * 0.12, -0.08, 0], parts: [limb([0, 0, 0], [s * 0.02, -0.4, 0.02], 0.11, 0.085, cloth), b(plate, [s * 0.04, -0.2, 0.07], [0.15, 0.24, 0.08])] },
    { name: `shin${s}`, parent: `thigh${s}`, at: [s * 0.02, -0.4, 0.02], parts: [limb([0, 0, 0], [0, -0.38, -0.02], 0.085, 0.07, cloth), b(plate, [0, -0.17, 0.06], [0.13, 0.28, 0.07]), b(plate, [0, 0.0, 0.08], [0.13, 0.12, 0.07]), b(dark, [0, -0.41, 0.04], [0.14, 0.1, 0.28])] },
  )
  return new Rig(joints)
}
const troopRig = soldier()
/** Сержант: штурмовая броня вдвое шире солдатской, рогатый шлем-маска, шипастые наплечники, роторный пулемёт и реактор за спиной. */
const sergeantRig = new Rig((() => {
  const cloth = 0x23242c, plate = 0x4b515e, edge = 0x7a8392, blood = 0xa81c22, dark = 0x14161b, hot = 0xff3a1a, core = 0x3f96ff
  const joints: Joint[] = [
    { name: 'hips', at: [0, 0.96, 0], parts: [
      b(cloth, [0, 0, 0], [0.5, 0.28, 0.32]), b(dark, [0, 0.12, 0], [0.56, 0.1, 0.38]), b(hot, [0, 0.12, 0.2], [0.14, 0.08, 0.03], 1.8),
      // Латная юбка.
      b(blood, [0, -0.18, 0.2], [0.24, 0.4, 0.05], 0, [-0.12, 0, 0]), ...SIDES.flatMap((s) => [b(plate, [s * 0.3, -0.12, 0.02], [0.08, 0.36, 0.34], 0, [0, 0, s * 0.22]), b(blood, [s * 0.17, -0.2, -0.2], [0.22, 0.42, 0.05], 0, [0.14, 0, 0])]),
    ] },
    { name: 'chest', parent: 'hips', at: [0, 0.12, 0], parts: [
      b(cloth, [0, 0.12, 0], [0.46, 0.26, 0.32]), b(plate, [0, 0.42, 0], [0.8, 0.44, 0.48]), b(dark, [0, 0.16, 0.16], [0.36, 0.2, 0.1]),
      // Клиновидный нагрудник с горящими прорезями.
      ...SIDES.flatMap((s) => [b(plate, [s * 0.19, 0.42, 0.25], [0.38, 0.38, 0.16], 0, [-0.1, s * 0.35, 0]), b(blood, [s * 0.21, 0.6, 0.27], [0.36, 0.09, 0.14], 0, [0, s * 0.35, s * 0.18]), b(hot, [s * 0.17, 0.38, 0.35], [0.2, 0.04, 0.03], 2.2, [0, s * 0.35, s * 0.5]), b(hot, [s * 0.15, 0.29, 0.34], [0.14, 0.035, 0.03], 2.2, [0, s * 0.35, s * 0.5])]),
      // Стальной ворот вокруг шлема.
      b(edge, [0, 0.68, -0.14], [0.5, 0.26, 0.1]), ...SIDES.map((s) => b(edge, [s * 0.27, 0.66, 0.04], [0.09, 0.2, 0.34], 0, [0, 0, -s * 0.2])),
      // Реактор силового поля и трубы.
      b(dark, [0, 0.42, -0.36], [0.6, 0.56, 0.26]), { geo: new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10).rotateX(Math.PI / 2), color: core, at: [0, 0.44, -0.5], glow: 2.4 }, ...SIDES.flatMap((s) => [limb([s * 0.24, 0.4, -0.4], [s * 0.36, 1.06, -0.54], 0.08, 0.065, edge, 0, 6), { geo: ball, color: hot, at: [s * 0.36, 1.07, -0.54] as V, scale: [0.055, 0.04, 0.055] as V, glow: 2 }]),
      // Наплечники в два слоя с шипами.
      ...SIDES.flatMap((s) => [
        { geo: ball, color: plate, at: [s * 0.56, 0.56, 0] as V, rot: [0, 0, -s * 0.3] as V, scale: [0.29, 0.24, 0.33] as V }, b(blood, [s * 0.6, 0.72, 0], [0.4, 0.09, 0.5], 0, [0, 0, -s * 0.42]), b(edge, [s * 0.74, 0.5, 0], [0.08, 0.3, 0.46], 0, [0, 0, -s * 0.18]), b(hot, [s * 0.79, 0.5, 0], [0.03, 0.05, 0.36], 2),
        ...[-1, 0, 1].map((k) => limb([s * 0.62, 0.74, k * 0.16], [s * (0.84 - Math.abs(k) * 0.06), 1.06 - Math.abs(k) * 0.1, k * 0.24], 0.06, 0.004, edge, 0, 5)),
      ]),
    ] },
    { name: 'head', parent: 'chest', at: [0, 0.64, 0.06], parts: [
      { geo: ball, color: plate, at: [0, 0.2, -0.02], scale: [0.2, 0.22, 0.23] }, b(dark, [0, 0.16, 0.14], [0.26, 0.24, 0.16]),
      // Маска: сдвинутые брови, злые глаза, клыкастый респиратор.
      ...SIDES.flatMap((s) => [
        b(hot, [s * 0.075, 0.215, 0.225], [0.12, 0.045, 0.04], 3.2, [0, 0, s * 0.42]), b(edge, [s * 0.09, 0.285, 0.215], [0.19, 0.06, 0.1], 0, [0.2, 0, s * 0.42]), b(edge, [s * 0.1, 0.09, 0.19], [0.08, 0.16, 0.12], 0, [0, s * 0.4, -s * 0.25]),
        limb([s * 0.05, 0.08, 0.25], [s * 0.06, -0.03, 0.27], 0.028, 0.004, 0xd8dde6, 0, 4),
        // Рога назад и вверх.
        limb([s * 0.15, 0.28, 0], [s * 0.32, 0.4, -0.06], 0.065, 0.05, blood), limb([s * 0.32, 0.4, -0.06], [s * 0.34, 0.66, -0.02], 0.05, 0.004, blood),
      ]),
      b(blood, [0, 0.42, -0.04], [0.06, 0.14, 0.36], 0, [0.1, 0, 0]),
    ] },
    { name: 'arms', parent: 'chest', at: [0, 0.4, 0.05], parts: [
      limb([0.46, 0.06, -0.05], [0.52, -0.24, 0.12], 0.13, 0.11, cloth, 0, 6), limb([0.52, -0.24, 0.12], [0.26, -0.2, 0.4], 0.12, 0.085, plate, 0, 6), limb([-0.46, 0.06, -0.05], [-0.42, -0.22, 0.28], 0.13, 0.11, cloth, 0, 6), limb([-0.42, -0.22, 0.28], [0.06, -0.12, 0.66], 0.12, 0.085, plate, 0, 6),
      b(blood, [0.44, -0.24, 0.26], [0.16, 0.18, 0.2]), b(blood, [-0.26, -0.18, 0.44], [0.2, 0.18, 0.16]),
      // Роторный плазменный пулемёт с барабаном.
      b(dark, [0.2, -0.1, 0.36], [0.2, 0.26, 0.62]), b(edge, [0.2, 0.05, 0.36], [0.12, 0.07, 0.46]), { geo: tube(0.13, 0.13, 0.16, 10), color: edge, at: [0.2, -0.1, 0.72] }, ...[0, 1, 2, 3, 4].map((k): Part => ({ geo: tube(0.032, 0.03, 0.66, 5), color: k % 2 ? 0x2b2f38 : 0x3c424e, at: [0.2 + Math.cos(k * 1.257) * 0.075, -0.1 + Math.sin(k * 1.257) * 0.075, 1.08] })), { geo: tube(0.12, 0.12, 0.07, 10), color: blood, at: [0.2, -0.1, 1.28] },
      { geo: new THREE.CylinderGeometry(0.19, 0.19, 0.2, 10).rotateZ(Math.PI / 2), color: plate, at: [0.2, -0.32, 0.34] }, b(hot, [0.31, -0.08, 0.38], [0.03, 0.06, 0.44], 2.2), b(hot, [0.2, -0.32, 0.54], [0.12, 0.05, 0.03], 2),
    ] },
  ]
  for (const s of SIDES) joints.push(
    { name: `thigh${s}`, parent: 'hips', at: [s * 0.19, -0.08, 0], parts: [limb([0, 0, 0], [s * 0.05, -0.4, 0.02], 0.16, 0.125, cloth, 0, 6), b(plate, [s * 0.07, -0.2, 0.09], [0.22, 0.3, 0.12]), b(blood, [s * 0.07, -0.08, 0.16], [0.18, 0.06, 0.03])] },
    { name: `shin${s}`, parent: `thigh${s}`, at: [s * 0.05, -0.4, 0.02], parts: [limb([0, 0, 0], [0, -0.38, -0.02], 0.13, 0.12, cloth, 0, 6), b(plate, [0, -0.2, 0.07], [0.23, 0.32, 0.14]), b(edge, [0, 0.0, 0.11], [0.2, 0.16, 0.12]), limb([0, 0.02, 0.15], [0, 0.1, 0.32], 0.05, 0.004, edge, 0, 4), b(dark, [0, -0.42, 0.05], [0.24, 0.12, 0.4]), b(edge, [0, -0.42, 0.25], [0.22, 0.08, 0.06])] },
  )
  return joints
})())

export class Trooper extends Creature {
  constructor(sergeant = false) { super(sergeant ? sergeantRig : troopRig) }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall, jerk } = this, gait = time * 13, still = 1 - moving, fire = m.name === 'burst' ? 1 : 0
    const aim = m.name === 'attack' ? between(m.t, 0, 0.3) : fire, low = (1 - aim) * (0.35 + 0.2 * moving), kick = fire * Math.max(0, Math.sin(time * 52))
    p.y = Math.sin(time * 2) * 0.012 * still + Math.abs(Math.sin(gait)) * 0.07 * moving - 0.06 * aim - 0.76 * fall
    p.z = -0.1 * jerk - 0.05 * kick - 0.3 * fall
    p.turn('hips', -1.45 * fall, -0.25 * aim, 0)
    p.turn('chest', 0.22 * moving + 0.08 * aim - 0.35 * jerk - 0.06 * kick, 0.25 * aim + Math.sin(gait) * 0.12 * moving)
    p.turn('head', -0.18 * moving + 0.35 * fall, Math.sin(time * 0.8) * 0.35 * still * (1 - aim))
    p.turn('arms', low - 0.12 * kick - 0.9 * fall, -0.4 * low)
    for (const s of SIDES) {
      const ph = gait + (s > 0 ? Math.PI : 0)
      p.turn(`thigh${s}`, -Math.sin(ph) * 0.85 * moving - 0.35 * aim * (s > 0 ? -0.6 : 1) + 0.3 * fall * (s > 0 ? 1 : -0.6))
      p.turn(`shin${s}`, (0.45 + 0.6 * Math.cos(ph)) * moving + 0.4 * aim + 0.5 * fall)
    }
  }
}

// ——— Турель из люка: поворотная башенка со спаренными стволами ———
const turretRig = new Rig((() => {
  const steel = 0x68707e, dark = 0x23262e, red = 0xff3322, yellow = 0xe0a22a
  return [
    { name: 'post', at: [0, 0, 0], parts: [{ geo: new THREE.CylinderGeometry(0.62, 0.7, 0.2, 12), color: dark, at: [0, 0.1, 0] }, { geo: new THREE.CylinderGeometry(0.3, 0.38, 0.9, 8), color: steel, at: [0, 0.6, 0] }, ...[0, 1, 2, 3].map((i) => limb([Math.cos(i * 1.571) * 0.5, 0.15, Math.sin(i * 1.571) * 0.5], [Math.cos(i * 1.571) * 0.24, 0.85, Math.sin(i * 1.571) * 0.24], 0.06, 0.05, yellow, 0, 4)), { geo: new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), color: red, at: [0, 1.06, 0], glow: 1.4 }] },
    { name: 'gun', parent: 'post', at: [0, 1.32, 0], parts: [
      b(steel, [0, 0.02, -0.08], [0.78, 0.5, 0.9]), b(steel, [0, 0.12, 0.42], [0.6, 0.3, 0.2], 0, [0.4, 0, 0]), b(yellow, [0, 0.285, -0.1], [0.8, 0.05, 0.3]), b(red, [0, 0.16, 0.5], [0.3, 0.08, 0.08], 2.8), b(dark, [0, 0, -0.6], [0.5, 0.36, 0.24]),
      ...SIDES.flatMap((s) => [b(dark, [s * 0.47, -0.04, 0.02], [0.2, 0.32, 0.6]), { geo: tube(0.075, 0.065, 1.0), color: dark, at: [s * 0.47, -0.02, 0.76] as V }, { geo: tube(0.1, 0.1, 0.16), color: steel, at: [s * 0.47, -0.02, 1.2] as V }, b(red, [s * 0.58, 0.02, 0.05], [0.03, 0.06, 0.4], 1.6)]),
    ] },
  ]
})())
export class Turret extends Creature {
  constructor() { super(turretRig) }
  protected pose(p: Pose, m: Motion) {
    const { time, fall, jerk } = this, fire = m.name === 'burst' ? Math.max(0, Math.sin(time * 58)) : 0
    p.y = -0.35 * fall
    p.turn('post', 0.14 * fall, 0, 0.2 * fall)
    p.turn('gun', 0.55 * fall - 0.1 * jerk - 0.05 * fire, (m.name === 'idle' ? Math.sin(time * 1.1) * 0.12 : 0) + 0.5 * fall)
  }
}

// ——— Робот-танк: приземистый корпус на шести лапах, башня с длинной пушкой и гроздью глаз ———
const GAIT = [0.8, 0, -0.85]
const tankRig = new Rig((() => {
  const hull = 0x59616e, light = 0x8f9aa8, dark = 0x1c1f26, joint = 0x343a44, blood = 0x9c1c22, red = 0xff2410, amber = 0xffa52a
  const wedge = new THREE.CylinderGeometry(0.62, 1, 1, 4).rotateY(Math.PI / 4)
  const joints: Joint[] = [
    { name: 'body', at: [0, 1.75, 0], parts: [
      // Широкий гранёный корпус: нижний короб, скошенный верх и красные бронеплиты по бортам.
      b(dark, [0, -0.34, -0.1], [2.5, 0.42, 3]), { geo: wedge, color: hull, at: [0, 0.16, -0.1], scale: [2.35, 0.72, 2.35] }, b(light, [0, 0.42, 0.95], [2.1, 0.14, 1], 0, [0.3, 0, 0]),
      ...SIDES.flatMap((s) => [
        b(blood, [s * 1.62, 0.2, 0.1], [0.72, 0.2, 2.5], 0, [0, 0, -s * 0.5]), b(hull, [s * 1.78, -0.08, 0.1], [0.4, 0.36, 2.2], 0, [0, 0, -s * 0.15]), b(red, [s * 2.0, -0.06, 0.1], [0.05, 0.08, 1.9], 2),
        // Шипы по краю плит.
        ...[-0.8, 0, 0.8].map((z) => limb([s * 1.75, 0.22, z + 0.1], [s * 2.35, 0.62, z - 0.12], 0.13, 0.008, light, 0, 5)),
      ]),
      // Морда: скошенный лоб, хмурые глаза, решётка пасти и бивни-тараны.
      b(hull, [0, 0.02, 1.7], [1.9, 0.5, 0.6], 0, [0.35, 0, 0]), b(dark, [0, -0.28, 1.72], [1.5, 0.34, 0.46]), ...[-0.5, -0.25, 0, 0.25, 0.5].map((x) => b(red, [x, -0.28, 1.96], [0.1, 0.22, 0.03], 1.7)),
      ...SIDES.flatMap((s) => [
        b(red, [s * 0.55, 0.06, 2.0], [0.62, 0.13, 0.1], 3, [0.3, 0, s * 0.32]), b(dark, [s * 0.56, 0.22, 1.98], [0.8, 0.16, 0.3], 0, [0.35, 0, s * 0.32]), b(red, [s * 1.05, -0.12, 1.86], [0.14, 0.1, 0.08], 3),
        limb([s * 0.95, -0.4, 1.6], [s * 1.3, -0.72, 2.4], 0.24, 0.17, joint, 0, 6), limb([s * 1.3, -0.72, 2.4], [s * 0.8, -0.62, 3.25], 0.17, 0.012, light, 0, 5), limb([s * 1.22, -0.66, 2.2], [s * 1.6, -0.8, 2.75], 0.1, 0.008, light, 0, 5),
      ]),
      // Задний отсек с хребтом из лезвий и соплами.
      { geo: wedge, color: hull, at: [0, 0.42, -2.15], rot: [-0.12, 0, 0], scale: [1.9, 1.1, 1.75] }, b(blood, [0, 1.0, -2.25], [1.3, 0.14, 1.7], 0, [-0.12, 0, 0]), b(dark, [0, 0.0, -2.2], [2.1, 0.5, 1.9]),
      ...[0, 1, 2].map((i) => limb([0, 1.0, -1.65 - i * 0.55], [0, 1.72 - i * 0.12, -2.0 - i * 0.62], 0.16, 0.008, light, 0, 4)),
      ...SIDES.flatMap((s) => [{ geo: tube(0.3, 0.38, 0.6), color: dark, at: [s * 0.62, 0.2, -3.2] as V }, { geo: tube(0.24, 0.24, 0.06), color: amber, at: [s * 0.62, 0.2, -3.5] as V, glow: 2 }, b(red, [s * 1.0, 0.72, -2.2], [0.07, 0.09, 1.3], 1.8, [-0.12, 0, 0]), limb([s * 0.95, 0.5, -2.6], [s * 1.75, 1.05, -3.05], 0.15, 0.008, light, 0, 5)]),
    ] },
    { name: 'gun', parent: 'body', at: [0, 0.62, 0.1], parts: [
      { geo: new THREE.CylinderGeometry(1.15, 1.3, 0.3, 12), color: joint, at: [0, 0.05, -0.1] }, { geo: wedge, color: hull, at: [0, 0.5, -0.2], scale: [1.55, 0.72, 1.5] }, b(blood, [0, 0.9, -0.25], [1.2, 0.12, 1.3]), b(light, [0, 0.62, 0.72], [1.5, 0.12, 0.5], 0, [0.6, 0, 0]),
      // Главное орудие с тяжёлым дульным тормозом.
      { geo: tube(0.5, 0.38, 0.9, 8), color: joint, at: [0, 0.48, 1.15] }, { geo: tube(0.26, 0.22, 2.2, 10), color: dark, at: [0, 0.48, 2.35] }, b(joint, [0, 0.48, 3.42], [0.72, 0.5, 0.62]), b(red, [0, 0.48, 3.42], [0.76, 0.14, 0.34], 2.2), ...[0, 1, 2].map((i): Part => ({ geo: tube(0.3, 0.3, 0.1, 10), color: red, at: [0, 0.48, 1.8 + i * 0.45], glow: 1.8 })), ...SIDES.map((s) => b(light, [s * 0.26, 0.6, 1.9], [0.1, 0.14, 1.5])),
      // Ракетные блоки по бокам башни.
      ...SIDES.flatMap((s) => [b(joint, [s * 1.3, 0.6, -0.25], [0.7, 0.68, 1.2], 0, [0, 0, -s * 0.12]), b(blood, [s * 1.34, 0.98, -0.25], [0.78, 0.1, 1.28], 0, [0, 0, -s * 0.12]), ...[0, 1].flatMap((i) => [0, 1].map((k): Part => ({ geo: tube(0.12, 0.12, 0.06), color: red, at: [s * (1.14 + i * 0.32), 0.46 + k * 0.28, 0.37], glow: 1.7 })))]),
      // Главный объектив и малые глаза по сторонам.
      { geo: ball, color: dark, at: [0, 0.96, 0.42], scale: [0.36, 0.28, 0.34] }, { geo: ball, color: red, at: [0, 0.98, 0.68], scale: [0.24, 0.17, 0.13], glow: 3.2 }, ...SIDES.map((s): Part => ({ geo: ball, color: red, at: [s * 0.5, 0.86, 0.6], scale: [0.11, 0.09, 0.08], glow: 3 })),
      ...SIDES.map((s) => limb([s * 0.6, 0.95, -0.7], [s * 1.05, 1.95, -1.15], 0.1, 0.006, light, 0, 5)),
    ] },
  ]
  for (const s of SIDES) GAIT.forEach((a, i) => joints.push(
    { name: `leg${s}${i}`, parent: 'body', at: [s * 1.5, -0.1, 1.15 - i * 1.15], rot: [0, s * (Math.PI / 2 - a), 0], parts: [
      { geo: ball, color: joint, scale: [0.46, 0.42, 0.46] }, limb([0, 0, 0], [0, 1.1, 1.6], 0.32, 0.25, hull, 0, 6), b(blood, [0, 0.86, 0.86], [0.62, 0.16, 1.5], 0, [-0.6, 0, 0]), b(red, [0, 0.98, 0.9], [0.1, 0.05, 1.1], 1.8, [-0.6, 0, 0]), { geo: ball, color: joint, at: [0, 1.1, 1.6], scale: [0.36, 0.36, 0.36] },
      // Шип над коленом.
      limb([0, 1.2, 1.6], [0, 1.95, 1.95], 0.17, 0.008, light, 0, 5),
    ] },
    { name: `foot${s}${i}`, parent: `leg${s}${i}`, at: [0, 1.1, 1.6], parts: [
      limb([0, 0, 0], [0, -1.5, 0.7], 0.3, 0.2, hull, 0, 6), b(blood, [0, -0.62, 0.52], [0.5, 1.25, 0.14], 0, [-0.44, 0, 0]), limb([0, -1.4, 0.65], [0, -2.72, 0.82], 0.22, 0.05, light, 0, 5), limb([0, -1.7, 0.6], [0, -2.7, 0.2], 0.11, 0.02, joint, 0, 5), ...SIDES.map((k) => limb([0, -1.9, 0.72], [k * 0.36, -2.7, 0.98], 0.09, 0.015, joint, 0, 5)),
    ] },
  ))
  return joints
})())
export class Tank extends Creature {
  constructor() { super(tankRig) }
  private recoil = 0
  /** Отдача пушки. */
  kick() { this.recoil = 1 }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall } = this, step = time * 6, still = m.name === 'sleep' ? 1 : 0
    const rear = m.name === 'attack' ? between(m.t, 0, 0.75) * (1 - between(m.t, 0.92, 1)) : 0, slam = m.name === 'attack' ? between(m.t, 0.92, 1) * (1 - between(m.t, 1.1, 1.5)) : 0
    const aim = m.name === 'burst' ? 1 : 0
    this.recoil *= 0.88
    p.y = Math.sin(time * 1.5) * 0.04 * (1 - still) + Math.abs(Math.sin(step)) * 0.08 * moving + 0.35 * rear - 0.45 * slam - 0.18 * aim - 0.85 * still - 1.05 * fall
    p.z = -0.35 * rear + 0.3 * slam - 0.35 * this.recoil
    p.turn('body', -0.2 * rear + 0.15 * slam + 0.16 * fall - 0.07 * this.recoil, 0, Math.sin(step) * 0.03 * moving + 0.22 * fall)
    p.turn('gun', 0.12 * still + 0.25 * fall - 0.12 * this.recoil, (1 - aim) * (1 - still) * Math.sin(time * 0.9) * 0.07 + 0.4 * fall)
    for (const s of SIDES) GAIT.forEach((_, i) => {
      const at = step + (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0), lift = Math.max(0, Math.cos(at)) * moving, front = i === 0 ? 1 : 0
      p.turn(`leg${s}${i}`, -lift * 0.35 - front * 0.8 * rear - 0.32 * still - 0.35 * fall, Math.sin(at) * 0.28 * moving)
      p.turn(`foot${s}${i}`, lift * 0.3 - front * 0.4 * rear + 0.3 * still + 0.8 * fall)
    })
  }
}

/** Лазер наведения: тонкий луч и пятно на цели; k — насколько близок выстрел (0…1). */
export class AimLaser {
  readonly group = new THREE.Group()
  private mats = [0.95, 0.28].map((opacity) => withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.25, 0.18), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }), 'player'))
  private core = new THREE.Mesh(box, this.mats[0])
  private halo = new THREE.Mesh(box, this.mats[1])
  private dot = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), this.mats[0])
  constructor() { this.group.add(this.core, this.halo, this.dot); this.group.visible = false }

  show(from: THREE.Vector3, to: THREE.Vector3, k: number, time: number) {
    const len = from.distanceTo(to), pulse = 1 + 0.35 * Math.sin(time * (18 + 60 * k))
    this.group.visible = true
    for (const [m, w] of [[this.core, 0.02 + 0.045 * k], [this.halo, (0.08 + 0.2 * k * k) * pulse]] as const) {
      m.position.copy(from).lerp(to, 0.5)
      m.lookAt(to)
      m.scale.set(w, w, len)
    }
    this.dot.position.copy(to)
    this.dot.scale.setScalar((0.1 + 0.14 * k) * pulse)
  }
  hide() { this.group.visible = false }
}
