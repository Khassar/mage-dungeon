import * as THREE from 'three'
import { CELL } from '../sim/grid.ts'
import type { Lamp, Level } from '../sim/level.ts'
import { rng } from '../sim/crowd.ts'
import { withVision } from './materials.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const HEIGHT = 3
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1, 1), can = new THREE.CylinderGeometry(1, 1, 1, 10)
const STEEL = 0x5b626c, DARK = 0x23272e, RUST = 0x5a3524, GORE = 0x3a0608, FLESH = 0x33171a, CYAN = 0x3f9fb4, AMBER = 0xffa52e, GREEN = 0x5dff7a, RED = 0xff4a38
type V = [number, number, number]
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, rot, glow })

/** Стеновые панели: лежат в плоскости стены, лицом к +z. */
const PANELS: Part[][] = [
  [b(STEEL, [0, 1.62, 0.03], [1.86, 1.5, 0.1]), b(DARK, [0, 1.62, 0.09], [1.3, 0.1, 0.05]), b(STEEL, [0, 2.7, 0.07], [2, 0.36, 0.2])],
  [b(STEEL, [-0.48, 1.62, 0.04], [0.86, 1.5, 0.12]), b(STEEL, [0.48, 1.62, 0.04], [0.86, 1.5, 0.12]), b(RUST, [0, 1.62, 0.02], [0.05, 1.3, 0.04]), b(STEEL, [0, 2.7, 0.07], [2, 0.36, 0.2])],
  [b(DARK, [0, 1.6, 0.02], [1.9, 1.5, 0.06]), limb([-1, 1.25, 0.14], [1, 1.25, 0.14], 0.1, 0.1, 0xb06a3a, 0, 6), limb([-1, 1.62, 0.12], [1, 1.62, 0.12], 0.08, 0.08, STEEL, 0, 6), limb([-1, 1.95, 0.14], [1, 1.95, 0.14], 0.11, 0.11, 0x3c5058, 0, 6), b(STEEL, [0, 2.7, 0.07], [2, 0.36, 0.2])],
  // Панель, распоротая когтями.
  [b(STEEL, [0, 1.62, 0.03], [1.86, 1.5, 0.1]), b(STEEL, [0, 2.7, 0.07], [2, 0.36, 0.2]), ...[-0.34, -0.06, 0.22, 0.48].flatMap((x, i) => [b(0x07080a, [x, 1.6 + (i % 2) * 0.1, 0.085], [0.07, 1.15 - i * 0.12, 0.02], 0, [0, 0, -0.42]), b(GORE, [x + 0.05, 1.42 + (i % 2) * 0.1, 0.09], [0.03, 0.7, 0.02], 0, [0, 0, -0.42])])],
  // Вырванная панель: наружу торчат провода.
  [b(0x08090c, [0, 1.62, 0.01], [1.86, 1.5, 0.05]), b(STEEL, [-0.5, 1.2, 0.2], [0.9, 1.2, 0.06], 0, [0.25, 0.35, 0.3]), b(RUST, [0, 2.7, 0.07], [2, 0.36, 0.2]), ...[-0.1, 0.18, 0.42, 0.66].flatMap((x, i) => [limb([x, 2.4, 0.08], [x + 0.1, 1.7 - i * 0.13, 0.26 + (i % 2) * 0.12], 0.03, 0.03, [0x5e1a14, 0x1c1e22, 0x57481c, 0x1c1e22][i], 0, 4), limb([x + 0.1, 1.7 - i * 0.13, 0.26 + (i % 2) * 0.12], [x + 0.02, 1.3 - i * 0.12, 0.2], 0.03, 0.015, [0x5e1a14, 0x1c1e22, 0x57481c, 0x1c1e22][i], 0, 4)])],
]
/** Нижний пояс остаётся на месте, даже когда стена срезана ради обзора. */
const PLINTH: Part[] = [b(DARK, [0, 0.28, 0.05], [2, 0.56, 0.16]), b(RUST, [0, 0.5, 0.08], [2, 0.1, 0.18])]

const TILES: Part[][] = [
  [b(0xffffff, [0, -0.05, 0], [1.93, 0.1, 1.93])],
  [b(0xffffff, [-0.49, -0.05, 0], [0.94, 0.1, 1.93]), b(0xe2e2e2, [0.49, -0.05, 0], [0.94, 0.1, 1.93])],
  // Решётчатый настил.
  [b(0x606468, [0, -0.09, 0], [1.93, 0.04, 1.93]), ...[-0.8, -0.48, -0.16, 0.16, 0.48, 0.8].map((x) => b(0xf0f0f0, [x, -0.045, 0], [0.12, 0.09, 1.93])), ...[-0.9, 0, 0.9].map((z) => b(0xf0f0f0, [0, -0.04, z], [1.93, 0.08, 0.12]))],
]

function furniture(): Record<string, THREE.BufferGeometry> {
  const screens = (n: number, y: number, z: number, tilt: number): Part[] => Array.from({ length: n }, (_, i) => b([CYAN, GREEN, AMBER][i % 3], [(i - (n - 1) / 2) * 0.66, y, z], [0.52, 0.34, 0.03], 0.9, [tilt, 0, 0]))
  const eggs: Part[] = []
  for (const [x, z, s, t] of [[-0.45, 0.1, 1, 0.1], [0.4, 0.25, 0.85, -0.15], [0.05, -0.35, 1.15, 0], [0.62, -0.42, 0.7, -0.2]]) {
    eggs.push({ geo: ball, color: 0x6b5a4a, at: [x, 0.5 * s, z], rot: [0, 0, t], scale: [0.32 * s, 0.55 * s, 0.32 * s] }, { geo: ball, color: 0x9dff4a, at: [x, 0.86 * s, z], rot: [0, 0, t], scale: [0.17 * s, 0.22 * s, 0.17 * s], glow: 0.8 },
      ...[0, 1, 2, 3].map((k) => limb([x + Math.sin(k * 1.57) * 0.2 * s, 0.75 * s, z + Math.cos(k * 1.57) * 0.2 * s], [x + Math.sin(k * 1.57) * 0.36 * s, 1.1 * s, z + Math.cos(k * 1.57) * 0.36 * s], 0.09 * s, 0.02, 0x54463a, 0, 4)))
  }
  return {
    console: sculpt([b(STEEL, [0, 0.45, 0], [2.2, 0.9, 0.7]), b(DARK, [0, 0.96, 0.08], [2.2, 0.12, 0.8], 0, [0.25, 0, 0]), b(DARK, [0, 1.5, -0.24], [2.1, 0.7, 0.14], 0, [-0.12, 0, 0]), ...screens(3, 1.52, -0.14, -0.12),
      ...[-0.8, -0.5, -0.2, 0.1, 0.4, 0.7].map((x, i) => b([RED, AMBER, GREEN][i % 3], [x, 1.05, 0.18], [0.12, 0.05, 0.12], 1.1, [0.25, 0, 0]))]),
    locker: sculpt([b(0x6f8296, [-0.46, 1.05, 0], [0.86, 2.1, 0.8]), b(0x7f6a4c, [0.46, 1.05, 0], [0.86, 2.1, 0.8]), ...[-0.46, 0.46].flatMap((x) => [b(DARK, [x, 1.75, 0.41], [0.5, 0.05, 0.03]), b(DARK, [x, 1.62, 0.41], [0.5, 0.05, 0.03]), b(x < 0 ? GREEN : RED, [x + 0.28, 1.1, 0.42], [0.08, 0.14, 0.03], 1.3)])]),
    tank: sculpt([{ geo: can, color: STEEL, at: [0, 0.2, 0], scale: [0.8, 0.4, 0.8] }, { geo: can, color: 0x3fd98a, at: [0, 1.15, 0], scale: [0.62, 1.5, 0.62], glow: 0.28 }, { geo: can, color: STEEL, at: [0, 2, 0], scale: [0.76, 0.24, 0.76] },
      { geo: ball, color: 0x1d5a3c, at: [0, 1.1, 0.3], rot: [0.4, 0, 0.3], scale: [0.28, 0.5, 0.36] }, ...[0, 1, 2, 3].map((k) => b(DARK, [Math.sin(k * 1.57 + 0.78) * 0.68, 1.1, Math.cos(k * 1.57 + 0.78) * 0.68], [0.1, 1.6, 0.1], 0, [0, k * 1.57 + 0.78, 0]))]),
    crates: sculpt([b(0x8a7440, [-0.4, 0.5, 0], [1.1, 1, 1.1]), b(DARK, [-0.4, 0.5, 0], [1.14, 0.16, 1.14]), b(0x4f7088, [-0.35, 1.32, -0.05], [0.8, 0.64, 0.8], 0, [0, 0.3, 0]), b(0x8f4a3a, [0.72, 0.36, 0.1], [0.72, 0.72, 0.72], 0, [0, -0.25, 0]), b(AMBER, [-0.4, 0.78, 0.56], [0.4, 0.12, 0.02], 0.6)]),
    eggs: sculpt([{ geo: ball, color: 0x3c3a34, at: [0, 0, 0], scale: [1.05, 0.14, 0.9] }, ...eggs]),
  }
}

/** Лицом к +z, точка опоры — на стене у пола. */
const VENT_FRAME = sculpt([b(0x050608, [0, 0.95, 0.02], [1.7, 1.35, 0.12]), ...[[0, 1.66, 1.96, 0.16], [0, 0.24, 1.96, 0.16]].map(([x, y, w, h]) => b(AMBER, [x, y, 0.12], [w, h, 0.22])), ...[-0.92, 0.92].map((x) => b(DARK, [x, 0.95, 0.12], [0.14, 1.5, 0.22])),
  ...[-0.7, -0.23, 0.23, 0.7].flatMap((x) => [1.66, 0.24].map((y) => b(0x15181d, [x, y, 0.235], [0.2, 0.165, 0.01], 0, [0, 0, 0.5])))])
const VENT_GRATE = sculpt([...[0, 1, 2, 3, 4].map((i) => b(0x9aa5b4, [0, 0.45 + i * 0.25, 0.15], [1.66, 0.11, 0.05], 0, [0.5, 0, 0])), ...[-0.8, 0, 0.8].map((x) => b(STEEL, [x, 0.95, 0.14], [0.07, 1.24, 0.07]))])
export const makeVentGrate = () => {
  const mesh = new THREE.Mesh(VENT_GRATE, withVision(tinted(), 'wall'))
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

const CHEST = sculpt([
  b(0x55627a, [0, 0.42, 0], [1.3, 0.62, 0.86]), b(0x7c8ba6, [0, 0.86, 0], [1.36, 0.28, 0.92]), b(CYAN, [0, 0.72, 0], [1.38, 0.05, 0.94], 1.7),
  b(CYAN, [0, 0.44, 0.44], [0.34, 0.2, 0.03], 1.9), b(DARK, [0, 0.07, 0], [1.4, 0.14, 0.96]),
  ...[-0.52, 0.52].flatMap((x) => [b(AMBER, [x, 0.42, 0], [0.12, 0.66, 0.92]), b(0xdfe8f2, [x, 1.02, 0], [0.16, 0.08, 0.6])]),
])
/** Космический контейнер вместо золотого сундука. */
export const makeSpaceChest = () => {
  const mesh = new THREE.Mesh(CHEST, withVision(tinted(), 'world'))
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export interface Flicker { mesh: THREE.Object3D; lamp: Lamp }
type Item = { m: THREE.Matrix4; c: THREE.Color }

/** Пятно с рваным краем, лежащее на полу. */
function blot(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 15).rotateX(-Math.PI / 2), p = g.attributes.position
  for (let i = 1; i < p.count - 1; i++) { const k = 0.55 + 0.5 * Math.abs(Math.sin(i * 2.3)); p.setXYZ(i, p.getX(i) * k, 0, p.getZ(i) * k) }
  p.setXYZ(p.count - 1, p.getX(1), 0, p.getZ(1))
  return g
}

/** Погибший член экипажа сидит у стены в разбитом скафандре. Спиной к стене, лицом к +z. */
const BODY = (() => {
  const suit = 0x6e6a60, worn = 0x4a4740
  return sculpt([
    { geo: ball, color: suit, at: [0, 0.52, 0.22], rot: [-0.3, 0, 0.12], scale: [0.3, 0.42, 0.24] },
    { geo: ball, color: GORE, at: [0.06, 0.5, 0.42], scale: [0.17, 0.22, 0.08] },
    ...[0, 1, 2].flatMap((i) => [-1, 1].map((s) => limb([0.06, 0.6 - i * 0.09, 0.47], [0.06 + s * 0.13, 0.63 - i * 0.09, 0.5], 0.018, 0.01, 0xa89c84, 0, 4))),
    { geo: ball, color: suit, at: [0.12, 1.02, 0.3], rot: [0.5, 0, -0.4], scale: [0.25, 0.25, 0.25] },
    { geo: ball, color: 0x08090b, at: [0.16, 0.99, 0.44], scale: [0.17, 0.15, 0.13] },
    { geo: ball, color: 0xa89c84, at: [0.16, 0.98, 0.49], scale: [0.1, 0.12, 0.09] },
    ...[-1, 1].map((s): Part => ({ geo: ball, color: 0x050404, at: [0.16 + s * 0.04, 1, 0.56], scale: [0.028, 0.034, 0.03] })),
    limb([-0.26, 0.72, 0.2], [-0.5, 0.3, 0.34], 0.1, 0.075, suit), limb([-0.5, 0.3, 0.34], [-0.62, 0.07, 0.66], 0.075, 0.05, worn),
    limb([0.28, 0.72, 0.2], [0.5, 0.42, 0.36], 0.1, 0.07, suit), { geo: ball, color: GORE, at: [0.52, 0.4, 0.38], scale: [0.085, 0.085, 0.085] }, limb([0.5, 0.42, 0.36], [0.58, 0.3, 0.46], 0.025, 0.02, 0xa89c84, 0, 4),
    limb([-0.14, 0.16, 0.3], [-0.26, 0.4, 0.8], 0.13, 0.1, suit), limb([-0.26, 0.4, 0.8], [-0.3, 0.08, 1.14], 0.1, 0.08, worn),
    limb([0.16, 0.14, 0.3], [0.32, 0.12, 0.86], 0.13, 0.1, suit), limb([0.32, 0.12, 0.86], [0.5, 0.1, 1.3], 0.1, 0.08, worn),
  ])
})()

/** Нарост чужой плоти, вползающий на стену из угла. */
const GROWTH = sculpt([
  ...([[0, 0.1, 0.1, 0.95, 0.24, 0.34], [-0.5, 0.45, 0, 0.42, 0.6, 0.2], [0.35, 0.65, 0, 0.36, 0.8, 0.18], [0.75, 0.25, 0.05, 0.3, 0.4, 0.24]] as const).map(([x, y, z, a, h, d]): Part => ({ geo: ball, color: FLESH, at: [x, y, z], scale: [a, h, d] })),
  limb([-0.5, 0.8, 0.1], [-0.85, 1.9, 0.12], 0.13, 0.02, FLESH), limb([-0.3, 0.8, 0.1], [0, 2.3, 0.13], 0.12, 0.015, 0x2a1215), limb([0.4, 1.2, 0.1], [0.6, 2.5, 0.13], 0.12, 0.015, FLESH), limb([0.75, 0.5, 0.1], [1, 1.5, 0.12], 0.09, 0.01, 0x2a1215),
  limb([0, 0.1, 0.3], [-0.3, 0.03, 1], 0.1, 0.01, 0x2a1215), limb([0.4, 0.1, 0.3], [0.7, 0.03, 0.9], 0.09, 0.01, FLESH),
  ...([[-0.45, 0.62, 0.19, 0.08], [0.38, 0.95, 0.17, 0.07], [0.2, 0.24, 0.4, 0.09], [0.7, 0.4, 0.26, 0.06]] as const).map(([x, y, z, r]): Part => ({ geo: ball, color: 0x7a4486, at: [x, y, z], scale: [r, r, r], glow: 0.45 })),
])

/** Следы бойни: лужи, полосы, по которым кого-то волокли, наросты у шахт и тела у стен. */
function carnage(level: Level, group: THREE.Group, instances: (geo: THREE.BufferGeometry, list: Item[], kind: 'wall' | 'world') => void) {
  const { grid, spawn } = level, rand = rng(31), up = new THREE.Vector3(0, 1, 0), pools: Item[] = [], bodies: Item[] = [], growths: Item[] = []
  const put = (list: Item[], x: number, y: number, z: number, rot: number, sx: number, sy: number, sz: number, c: THREE.Color) =>
    list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, rot), new THREE.Vector3(sx, sy, sz)), c })
  const blood = () => new THREE.Color(0x4a0508).multiplyScalar(0.45 + rand() * 0.75), white = new THREE.Color(1, 1, 1)
  const pool = (x: number, z: number, r: number, k = 1, rot = rand() * 6.3) => { if (!grid.isSolid(Math.floor(x / CELL), Math.floor(z / CELL))) put(pools, x, 0.02 + pools.length * 0.00003, z, rot, r * k, 1, r, blood()) }
  const free: { x: number; z: number; dx: number; dz: number }[] = []
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    if (grid.isSolid(cx, cz)) continue
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    if (rand() < 0.045) {
      const r = 0.5 + rand() * 0.9
      pool(x, z, r)
      for (let i = 0; i < 4; i++) pool(x + (rand() - 0.5) * 3, z + (rand() - 0.5) * 3, 0.08 + rand() * 0.2)
      // Иногда от лужи тянется след волочения.
      if (rand() < 0.4) { const a = rand() * 6.3; for (let i = 1; i < 9; i++) { const w = a + Math.sin(i * 0.6) * 0.25; pool(x + Math.sin(w) * i * 0.75, z + Math.cos(w) * i * 0.75, 0.62, 0.42 - i * 0.03, w) } }
    }
    for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) if (grid.isSolid(cx + dx, cz + dz)) free.push({ x: x + dx, z: z + dz, dx, dz })
  }
  const taken = [...level.lamps.map((l) => ({ x: l.x, z: l.z })), ...level.colliders]
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1));[free[i], free[j]] = [free[j], free[i]] }
  for (const s of free) {
    if (taken.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 2.4)) continue
    const vent = level.vents.reduce((m, v) => Math.min(m, Math.hypot(v.x - s.x, v.z - s.z)), 1e9), rot = Math.atan2(-s.dx, -s.dz)
    if (vent < 1.6) continue
    if (vent < 4.5 || rand() < 0.07) put(growths, s.x, 0, s.z, rot, (rand() < 0.5 ? -1 : 1) * (0.8 + rand() * 0.4), 0.8 + rand() * 0.5, 1, white)
    else if (bodies.length < 26 && Math.hypot(s.x - spawn.x, s.z - spawn.z) > 9 && rand() < 0.2) { put(bodies, s.x, 0, s.z, rot + (rand() - 0.5) * 0.5, 1.1, 1.1, 1.1, white); pool(s.x - s.dx * 0.7, s.z - s.dz * 0.7, 0.9 + rand() * 0.4) } else continue
    taken.push(s)
  }
  const floor = new THREE.InstancedMesh(blot(), withVision(new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.88, depthWrite: false }), 'world'), pools.length)
  pools.forEach((o, i) => { floor.setMatrixAt(i, o.m); floor.setColorAt(i, o.c) })
  floor.receiveShadow = true
  floor.frustumCulled = false
  group.add(floor)
  instances(BODY, bodies, 'world')
  // Зеркальные копии выворачивают грани наизнанку, поэтому у наростов рисуются обе стороны.
  const both = tinted()
  both.side = THREE.DoubleSide
  const mesh = new THREE.InstancedMesh(GROWTH, withVision(both, 'wall'), growths.length)
  growths.forEach((o, i) => mesh.setMatrixAt(i, o.m))
  mesh.frustumCulled = false
  group.add(mesh)
}

/** Глаза в темноте шахты. */
const EYES = sculpt([-1, 1].map((s): Part => ({ geo: ball, color: 0xff1c0a, at: [s * 0.13, 0.95, 0.12], rot: [0, 0, s * 0.5], scale: [0.075, 0.035, 0.03], glow: 4 })))
export const makeVentEyes = () => new THREE.Mesh(EYES, withVision(tinted(), 'actor'))

/** Корабль: стальной настил, панели с трубами, лампы, решётки вентиляции и иллюминаторы в полу. */
export function buildShipView(level: Level): THREE.Group {
  const group = new THREE.Group(), { grid } = level, rand = rng(19)
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1)
  const item = (x: number, z: number, rot: number, c: THREE.Color): Item => ({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, rot), one), c })
  const instances = (geo: THREE.BufferGeometry, list: Item[], kind: 'wall' | 'world') => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(geo, withVision(tinted(), kind), list.length)
    list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c) })
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  const room = (cx: number, cz: number) => level.rooms.find((r) => cx >= r.x && cx < r.x + r.w && cz >= r.z && cz < r.z + r.h)
  const windows = level.rooms.filter((_, i) => i % 3 === 1).map((r) => ({ x: r.x + Math.floor(r.w / 2) - 1, z: r.z + Math.floor(r.h / 2) - 1 }))
  const nearLight = (x: number, z: number) => [...level.vents, ...level.lamps].some((v) => Math.hypot(v.x - x, v.z - z) < 1.4)

  const cores: Item[] = [], tops: Item[] = [], plinths: Item[] = [], glass: Item[] = [], panels: Item[][] = PANELS.map(() => []), tiles: Item[][] = TILES.map(() => [])
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    if (!grid.isSolid(cx, cz)) {
      if (windows.some((w) => cx >= w.x && cx < w.x + 2 && cz >= w.z && cz < w.z + 2)) { glass.push(item(x, z, Math.floor(rand() * 4) * Math.PI / 2, new THREE.Color(1, 1, 1))); continue }
      const r = room(cx, cz), c = new THREE.Color(r ? r.tint : 0x7f8794).multiplyScalar(0.36 + rand() ** 2 * 0.26).lerp(new THREE.Color(RUST), rand() < 0.22 ? 0.35 : 0.06)
      tiles[!r && rand() < 0.55 ? 2 : rand() < 0.3 ? 1 : rand() < 0.08 ? 2 : 0].push(item(x, z, Math.floor(rand() * 2) * Math.PI / 2, c))
      continue
    }
    let near = false
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near ||= !grid.isSolid(cx + i, cz + j)
    if (!near) continue
    const shade = new THREE.Color().setScalar(0.6 + rand() * 0.35)
    cores.push(item(x, z, 0, shade)); tops.push(item(x, z, 0, shade))
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (grid.isSolid(cx + dx, cz + dz)) continue
      const wx = x + dx, wz = z + dz, rot = Math.atan2(dx, dz)
      plinths.push(item(wx, wz, rot, shade))
      panels[nearLight(wx, wz) ? 0 : [0, 0, 0, 0, 1, 1, 2, 2, 3, 4][Math.floor(rand() * 10)]].push(item(wx, wz, rot, shade))
    }
  }
  instances(sculpt([b(0x4a5261, [0, HEIGHT / 2, 0], [2, HEIGHT, 2])]), tops, 'wall')
  instances(sculpt([b(0x2b313b, [0, 0.28, 0], [2, 0.56, 2])]), cores, 'world')
  instances(sculpt(PLINTH), plinths, 'world')
  PANELS.forEach((p, i) => instances(sculpt(p), panels[i], 'wall'))
  TILES.forEach((p, i) => instances(sculpt(p), tiles[i], 'world'))
  // Иллюминатор: под ногами чёрный космос и звёзды.
  const stars = Array.from({ length: 13 }, (): Part => { const s = 0.012 + rand() ** 3 * 0.035; return { geo: box, color: rand() < 0.25 ? 0xffd9a0 : 0xcfe4ff, at: [(rand() - 0.5) * 1.8, -0.055, (rand() - 0.5) * 1.8], rot: [0, 0.78, 0], scale: [s, 0.02, s], glow: 1.6 } })
  instances(sculpt([b(0x04060f, [0, -0.1, 0], [2, 0.08, 2]), ...stars]), glass, 'world')
  const frame = tinted()
  for (const w of windows) {
    const m = new THREE.Mesh(sculpt([...[-1, 1].flatMap((s) => [b(STEEL, [s * 2, 0, 0], [0.2, 0.1, 4.2]), b(STEEL, [0, 0, s * 2], [4.2, 0.1, 0.2])]), b(STEEL, [0, -0.02, 0], [0.1, 0.06, 4]), b(STEEL, [0, -0.02, 0], [4, 0.06, 0.1])]), withVision(frame, 'world'))
    m.position.set((w.x + 1) * CELL, 0, (w.z + 1) * CELL)
    m.receiveShadow = true
    group.add(m)
  }

  const under = new THREE.Mesh(new THREE.PlaneGeometry(grid.worldW, grid.worldH).rotateX(-Math.PI / 2), withVision(new THREE.MeshLambertMaterial({ color: 0x14171c }), 'world'))
  under.position.set(grid.worldW / 2, -0.12, grid.worldH / 2)
  group.add(under)

  const models = furniture(), mat = withVision(tinted(), 'world')
  for (const p of level.props) {
    const m = new THREE.Mesh(models[p.model], mat)
    m.position.set(p.x, 0, p.z)
    m.rotation.y = p.rot
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }
  const white = new THREE.Color(1, 1, 1)
  instances(VENT_FRAME, level.vents.map((v) => item(v.x, v.z, v.rot, white)), 'wall')
  // Лампа сидит на стене, а её свет вынесен чуть вперёд.
  const onWall = (l: Lamp) => item(l.x - Math.sin(l.rot!) * 0.6, l.z - Math.cos(l.rot!) * 0.6, l.rot!, white)
  const tube = (color: number, glow: number) => sculpt([b(color, [0, 2.2, 0.19], [0.92, 0.18, 0.06], glow)])
  instances(sculpt([b(DARK, [0, 2.2, 0.08], [1.1, 0.34, 0.2])]), level.lamps.map(onWall), 'wall')
  instances(tube(RED, 2), level.lamps.filter((l) => l.blink).map(onWall), 'wall')
  instances(tube(0xb8dcd8, 1.3), level.lamps.filter((l) => !l.blink && !l.broken && l.intensity > 0).map(onWall), 'wall')
  instances(tube(0x1a1c1e, 0), level.lamps.filter((l) => l.broken || l.intensity === 0).map(onWall), 'wall')
  // У неисправных ламп светящаяся трубка — отдельная: она то есть, то нет.
  const spark = tube(0xcdf0ea, 2), glow = withVision(tinted(), 'wall'), flicker: Flicker[] = level.lamps.filter((l) => l.broken).map((lamp) => {
    const mesh = new THREE.Mesh(spark, glow)
    mesh.applyMatrix4(onWall(lamp).m)
    mesh.scale.multiplyScalar(1.01)
    group.add(mesh)
    return { mesh, lamp }
  })
  group.userData.flicker = flicker
  carnage(level, group, instances)
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
