import * as THREE from 'three'
import { withVision } from './materials.ts'
import { Creature, Rig, between, limb, type Joint, type Motion, type Pose } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

type V = [number, number, number]
const ball = new THREE.IcosahedronGeometry(1, 1), box = new THREE.BoxGeometry(1, 1, 1)
const SIDES = [-1, 1] as const
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, rot, glow })
const o = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: ball, color, at, scale, rot, glow })
const drum = (r: number, len: number, sides = 10) => new THREE.CylinderGeometry(r, r, len, sides)
const ring = (n: number, f: (s: number, c: number, i: number) => Part[]) => Array.from({ length: n }, (_, i) => f(Math.sin((i / n) * 6.2832), Math.cos((i / n) * 6.2832), i)).flat()

const RED = 0xb3141c, WINE = 0x6e0d14, SNOW = 0xe6ebf2, STEEL = 0x6f7a8a, IRON = 0x353b46, BLACK = 0x15171c, GOLD = 0xf0b429, HOT = 0xff5a1a, EYE = 0xff2412, LIME = 0x5dff6a

/** Механический Санта ростом с дом: паровой котёл в красной броне на гидравлических ногах, мешок с минами за спиной. */
const santaRig = new Rig((() => {
  const joints: Joint[] = [
    { name: 'hips', at: [0, 2.35, 0], parts: [
      b(IRON, [0, -0.05, 0], [1.7, 0.7, 1.2]), { geo: drum(0.34, 2, 8).rotateZ(Math.PI / 2), color: STEEL, at: [0, -0.2, 0] },
      // Низ шубы — стальная юбка с белой оторочкой.
      ...ring(10, (s, c) => [b(RED, [s * 1.25, 0.05, c * 1.1], [0.84, 0.8, 0.16], 0, [0, Math.atan2(s, c), 0]), b(SNOW, [s * 1.32, -0.42, c * 1.17], [0.9, 0.3, 0.26], 0, [0, Math.atan2(s, c), 0])]),
    ] },
    { name: 'chest', parent: 'hips', at: [0, 0.4, 0], parts: [
      // Пузо-котёл и плечи.
      o(RED, [0, 0.85, 0.12], [1.62, 1.2, 1.45]), o(RED, [0, 1.75, -0.02], [1.5, 0.85, 1.15]), ...ring(10, (s, c) => [o(STEEL, [s * 1.57, 0.98, c * 1.4 + 0.12], [0.09, 0.09, 0.09])]),
      // Ремень с горящей пряжкой.
      { geo: drum(1.6, 0.36, 12), color: BLACK, at: [0, 0.3, 0.08], scale: [1, 1, 0.9] }, b(GOLD, [0, 0.3, 1.5], [0.8, 0.6, 0.16]), b(HOT, [0, 0.3, 1.57], [0.5, 0.32, 0.08], 1.6),
      // Белая полоса спереди и топка за решёткой.
      b(SNOW, [0, 1.75, 1.12], [0.4, 0.8, 0.2], 0, [-0.35, 0, 0]), b(HOT, [0, 1.02, 1.5], [0.86, 0.58, 0.12], 2.1, [-0.05, 0, 0]), ...[-0.32, -0.11, 0.11, 0.32].map((x) => b(IRON, [x, 1.02, 1.57], [0.08, 0.68, 0.1])), ...[-1, 1].map((k) => b(IRON, [0, 1.02 + k * 0.34, 1.55], [1.04, 0.1, 0.14])),
      // Ворот.
      ...ring(9, (s, c) => [o(SNOW, [s * 0.78, 2.32, c * 0.68], [0.34, 0.24, 0.3])]),
      // Наплечники.
      ...SIDES.flatMap((s) => [o(RED, [s * 1.62, 1.86, 0], [0.66, 0.6, 0.7]), o(STEEL, [s * 1.6, 1.8, 0], [0.5, 0.7, 0.5]), b(GOLD, [s * 1.98, 2.02, 0], [0.12, 0.5, 0.9], 0, [0, 0, s * 0.5]), limb([s * 1.7, 2.3, 0], [s * 2.05, 2.95, -0.1], 0.13, 0.01, STEEL)]),
      // Мешок с подарками и дымовая труба.
      o(0x5a3a1c, [0.1, 1.5, -1.5], [1.25, 1.35, 0.95]), o(0x4a2e14, [0.1, 2.55, -1.35], [0.72, 0.4, 0.6]), { geo: drum(0.62, 0.16, 9), color: GOLD, at: [0.1, 2.42, -1.35] },
      b(LIME, [-0.35, 2.95, -1.35], [0.6, 0.6, 0.6], 0.25, [0.3, 0.5, 0.2]), b(SNOW, [-0.35, 2.95, -1.35], [0.66, 0.14, 0.66], 0.1, [0.3, 0.5, 0.2]), b(0x2f6bff, [0.5, 2.9, -1.5], [0.5, 0.5, 0.5], 0.3, [-0.2, 0.2, 0.4]), b(GOLD, [0.5, 2.9, -1.5], [0.14, 0.56, 0.56], 0.3, [-0.2, 0.2, 0.4]),
      limb([-1.05, 1.9, -0.9], [-1.15, 3.3, -1.1], 0.24, 0.2, IRON, 0, 8), { geo: drum(0.3, 0.2, 8), color: BLACK, at: [-1.15, 3.3, -1.1] }, { geo: drum(0.2, 0.06, 8), color: HOT, at: [-1.15, 3.42, -1.1], glow: 2 },
    ] },
    { name: 'head', parent: 'chest', at: [0, 2.35, 0.35], parts: [
      o(STEEL, [0, 0.42, 0], [0.62, 0.62, 0.6]), b(IRON, [0, 0.46, 0.44], [0.9, 0.3, 0.26]), o(0xc4574a, [0, 0.36, 0.64], [0.16, 0.14, 0.16], 0.4),
      ...SIDES.flatMap((s) => [
        b(EYE, [s * 0.24, 0.5, 0.58], [0.26, 0.11, 0.08], 4, [0, 0, s * 0.3]), b(SNOW, [s * 0.27, 0.66, 0.58], [0.4, 0.13, 0.16], 0, [0, 0, s * 0.42]),
        // Усы и борода — листовая сталь, выкрашенная в белый.
        limb([s * 0.06, 0.24, 0.66], [s * 0.6, 0.1, 0.5], 0.13, 0.03, SNOW, 0, 5),
      ]),
      ...[-2, -1, 0, 1, 2].map((k) => limb([k * 0.2, 0.18, 0.46 - Math.abs(k) * 0.06], [k * 0.15, -0.95 + Math.abs(k) * 0.24, 0.86 - Math.abs(k) * 0.1], 0.2, 0.03, k % 2 ? 0xc9d0da : SNOW, 0, 4)), b(BLACK, [0, 0.12, 0.7], [0.36, 0.09, 0.08]),
      // Колпак с горящим помпоном.
      ...ring(9, (s, c) => [o(SNOW, [s * 0.58, 0.86, c * 0.56], [0.26, 0.19, 0.24])]), limb([0, 0.85, 0], [0.12, 1.5, -0.12], 0.56, 0.36, RED, 0, 8), limb([0.12, 1.5, -0.12], [0.62, 1.85, -0.34], 0.36, 0.16, RED, 0, 8), limb([0.62, 1.85, -0.34], [1.02, 1.55, -0.42], 0.16, 0.06, WINE, 0, 6), o(EYE, [1.06, 1.36, -0.42], [0.21, 0.21, 0.21], 2.6),
    ] },
    // Левая рука — клешня, которой он бросает подарки.
    { name: 'arm-1', parent: 'chest', at: [-1.72, 1.8, 0], parts: [limb([0, 0, 0], [-0.25, -1.05, 0.1], 0.34, 0.27, IRON, 0, 8), limb([-0.42, 0, -0.1], [-0.5, -0.95, -0.02], 0.1, 0.1, STEEL), { geo: drum(0.42, 0.34, 9), color: SNOW, at: [-0.22, -0.88, 0.08] }] },
    { name: 'fore-1', parent: 'arm-1', at: [-0.25, -1.1, 0.1], parts: [
      o(STEEL, [0, 0, 0], [0.36, 0.36, 0.36]), limb([0, 0, 0], [0.05, -0.5, 0.9], 0.36, 0.42, RED, 0, 8), { geo: drum(0.48, 0.26, 9).rotateX(1.05), color: SNOW, at: [0.05, -0.5, 0.92] },
      ...[0, 2.1, 4.2].flatMap((a) => [limb([0.05 + Math.sin(a) * 0.24, -0.56 + Math.cos(a) * 0.22, 1.04], [0.05 + Math.sin(a) * 0.5, -0.72 + Math.cos(a) * 0.44, 1.5], 0.15, 0.12, IRON), limb([0.05 + Math.sin(a) * 0.5, -0.72 + Math.cos(a) * 0.44, 1.5], [0.05 + Math.sin(a) * 0.14, -0.86 + Math.cos(a) * 0.12, 1.95], 0.12, 0.02, STEEL)]),
    ] },
    // Правая — леденец-пулемёт.
    { name: 'arm1', parent: 'chest', at: [1.72, 1.8, 0], parts: [limb([0, 0, 0], [0.25, -1.05, 0.1], 0.34, 0.27, IRON, 0, 8), limb([0.42, 0, -0.1], [0.5, -0.95, -0.02], 0.1, 0.1, STEEL), { geo: drum(0.42, 0.34, 9), color: SNOW, at: [0.22, -0.88, 0.08] }] },
    { name: 'fore1', parent: 'arm1', at: [0.25, -1.1, 0.1], parts: [
      o(STEEL, [0, 0, 0], [0.38, 0.38, 0.38]), { geo: drum(0.5, 0.7, 10).rotateX(Math.PI / 2), color: IRON, at: [0, -0.18, 0.5] }, b(GOLD, [0, -0.18, 0.82], [0.9, 0.9, 0.1], 0, [0, 0, 0.785]),
      ...[0, 1, 2, 3, 4, 5].map((i): Part => ({ geo: drum(0.34, 0.27, 10).rotateX(Math.PI / 2), color: i % 2 ? SNOW : RED, at: [0, -0.18, 1 + i * 0.25] })),
      { geo: drum(0.42, 0.18, 10).rotateX(Math.PI / 2), color: STEEL, at: [0, -0.18, 2.5] }, ...ring(4, (s, c) => [{ geo: drum(0.1, 0.12, 6).rotateX(Math.PI / 2), color: LIME, at: [s * 0.22, -0.18 + c * 0.22, 2.58], glow: 2.6 }]),
    ] },
  ]
  for (const s of SIDES) joints.push(
    { name: `thigh${s}`, parent: 'hips', at: [s * 0.78, -0.25, 0], parts: [limb([0, 0, 0], [s * 0.12, -0.95, 0.1], 0.42, 0.32, IRON, 0, 8), limb([s * 0.3, 0, -0.2], [s * 0.36, -0.9, -0.12], 0.11, 0.11, STEEL), b(RED, [s * 0.1, -0.45, 0.32], [0.66, 0.74, 0.18], 0, [-0.1, 0, 0])] },
    { name: `shin${s}`, parent: `thigh${s}`, at: [s * 0.12, -0.95, 0.1], parts: [
      o(STEEL, [0, 0, 0], [0.38, 0.38, 0.38]), limb([0, 0, 0], [0, -0.75, -0.1], 0.32, 0.36, IRON, 0, 8), { geo: drum(0.54, 0.28, 10), color: SNOW, at: [0, -0.56, -0.06] },
      // Кованый сапог.
      b(BLACK, [0, -0.84, 0.08], [0.86, 0.5, 1.2]), b(BLACK, [0, -0.98, 0.62], [0.92, 0.3, 0.6]), b(STEEL, [0, -0.96, 0.98], [0.94, 0.3, 0.14]), b(GOLD, [0, -0.72, 0.68], [0.4, 0.12, 0.1]), ...[-0.3, 0, 0.3].map((x) => limb([x, -1, 1], [x, -1.08, 1.34], 0.1, 0.01, STEEL, 0, 4)),
    ] },
  )
  return joints
})())

export class Santa extends Creature {
  constructor() {
    super(santaRig)
    // Он вдвое выше остальных: иначе у края экрана его перестанет быть видно раньше времени.
    this.root.traverse((q) => { if ((q as THREE.SkinnedMesh).isSkinnedMesh) (q as THREE.SkinnedMesh).boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 6.5) })
  }

  protected pose(p: Pose, m: Motion) {
    const { time, moving, fall } = this, step = time * 5.2, sleep = m.name === 'sleep' ? 1 : 0
    const lift = m.name === 'attack' ? between(m.t, 0, 0.7) * (1 - between(m.t, 0.9, 1)) : 0, slam = m.name === 'attack' ? between(m.t, 0.9, 1) * (1 - between(m.t, 1.15, 1.6)) : 0
    const toss = m.name === 'throw' ? between(m.t, 0, 0.55) : 0, spray = m.name === 'burst' ? 1 : 0, sway = Math.sin(time * 9) * 0.45 * spray
    p.y = Math.sin(time * 1.7) * 0.05 * (1 - sleep) + Math.abs(Math.sin(step)) * 0.13 * moving + 0.12 * lift - 0.3 * slam - 0.35 * sleep - 1.35 * fall
    p.z = -0.2 * lift + 0.25 * slam - 0.8 * fall
    p.turn('hips', 0.55 * fall + 0.12 * slam - 0.1 * lift, 0, Math.sin(step) * 0.05 * moving + 0.12 * fall)
    p.turn('chest', 0.16 * sleep + 0.35 * fall + 0.05 * moving - 0.14 * toss + 0.16 * slam, 0.5 * toss + sway, -Math.sin(step) * 0.05 * moving)
    p.turn('head', 0.5 * sleep + 0.45 * fall - 0.12 * toss, -0.35 * toss - sway * 0.7 + Math.sin(time * 0.8) * 0.12 * (1 - sleep) * (1 - fall))
    // Клешня уходит назад за подарком и возвращается броском.
    p.turn('arm-1', -2.5 * toss + 0.25 * sleep + Math.sin(step) * 0.35 * moving - 0.5 * spray - 0.7 * lift + 0.5 * fall, 0, -0.35 * toss - 0.5 * spray - 0.5 * lift - 0.35 * fall)
    p.turn('fore-1', -0.7 * toss + 0.6 * sleep - 0.3 * lift)
    p.turn('arm1', -0.35 - 0.75 * spray + 0.6 * sleep - Math.sin(step) * 0.2 * moving - 0.7 * lift + 0.6 * fall, 0, 0.5 * spray + 0.5 * lift + 0.3 * fall)
    p.turn('fore1', 0.35 + 0.4 * spray + 0.2 * sleep)
    for (const s of SIDES) {
      const at = step + (s > 0 ? Math.PI : 0), up = Math.max(0, Math.cos(at)) * moving, kick = s > 0 ? lift : 0
      p.turn(`thigh${s}`, Math.sin(at) * -0.5 * moving - up * 0.25 - 1.05 * kick - 0.45 * sleep - 1.1 * fall, 0, s * 0.05 * fall)
      p.turn(`shin${s}`, up * 0.7 + 0.9 * kick + 0.75 * sleep + 1.7 * fall)
    }
  }
}

const GIFT_COLORS = [[0xc4161f, GOLD], [0x1f9a4a, SNOW], [0x2b52d8, GOLD], [0xe8ecf4, RED]] as const
const GIFTS = GIFT_COLORS.map(([paper, bow]) => sculpt([
  b(paper, [0, 0.5, 0], [1, 1, 1], 0.12), b(bow, [0, 0.5, 0], [0.24, 1.04, 1.04], 0.3), b(bow, [0, 0.5, 0], [1.04, 1.04, 0.24], 0.3),
  ...SIDES.map((s) => o(bow, [s * 0.24, 1.14, 0], [0.26, 0.13, 0.13], 0.3, [0, 0, s * 0.45])), o(EYE, [0, 1.12, 0], [0.11, 0.11, 0.11], 3),
]))
const MARK = (opacity: number) => withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.25), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor')
const RIM = MARK(0.85), FILL = MARK(0.2)
const CIRCLE = new THREE.RingGeometry(0.95, 1, 48).rotateX(-Math.PI / 2), DISC = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)

/** Подарок с миной внутри: летит, падает и дрожит, пока не взорвётся; круг на полу показывает, куда достанет взрыв. */
export function makeGift(blast: number, id: number) {
  const mat = withVision(tinted(), 'actor'), body = new THREE.Mesh(GIFTS[id % GIFTS.length], mat), rim = new THREE.Mesh(CIRCLE, RIM), fill = new THREE.Mesh(DISC, FILL), group = new THREE.Group()
  body.castShadow = true
  rim.position.y = 0.07; fill.position.y = 0.06
  rim.scale.setScalar(blast)
  group.add(body, rim, fill)
  mat.emissive.set(0xff3a10)
  mat.emissiveIntensity = 0
  return {
    group,
    fly(y: number, spin: number) { body.position.y = y; body.rotation.set(spin * 1.4, spin * 0.6, 0); rim.visible = fill.visible = true; fill.scale.setScalar(0.01) },
    swell(k: number, time: number) {
      const beat = Math.sin(time * (12 + 30 * k)) * 0.5 + 0.5
      body.position.y = 0; body.rotation.set(0, id, Math.sin(time * 37) * 0.09 * k)
      body.scale.setScalar(1 + 0.2 * k + 0.08 * beat)
      fill.scale.setScalar(Math.max(0.01, blast * k))
      mat.emissiveIntensity = 0.7 * k * beat
    },
    dispose: () => mat.dispose(),
  }
}
