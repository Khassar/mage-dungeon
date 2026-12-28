import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { CELL } from '../sim/grid.ts'
import type { Lamp, Level } from '../sim/level.ts'
import type { World } from '../sim/world.ts'
import { TUNING } from '../sim/world.ts'
import { withVision } from './materials.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const HEIGHT = 4.8
type V = [number, number, number]
type Item = { m: THREE.Matrix4; c: THREE.Color }
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1, 1)
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, rot, glow })
const WALL = 0x4a5264, DARK = 0x1b1e28, STEEL = 0x626b7a, WARM = 0xffc27a, COLD = 0x8fd8ff
const drawn = (parts: Part[]) => { const g = sculpt(parts); if (!g.attributes.glow) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g }

/** Фасады лицом к +z шириной в клетку: бетон с окнами, витрина, ставни, трубы и кондиционеры. */
const windows = (lit: number[]): Part[] => [0, 1].flatMap((i) => [-0.48, 0.48].map((x, j) => b(lit[i * 2 + j] ? (lit[i * 2 + j] === 1 ? WARM : COLD) : 0x141a26, [x, 3.15 + i * 1.02, 0.05], [0.66, 0.56, 0.06], lit[i * 2 + j] ? 0.45 : 0)))
const BASE = [b(DARK, [0, 0.2, 0.06], [2, 0.4, 0.14]), b(STEEL, [0, 2.6, 0.12], [2, 0.12, 0.26]), b(DARK, [0, HEIGHT - 0.08, 0.1], [2, 0.16, 0.26])]
const FACADES: Part[][] = [
  [...BASE, b(WALL, [0, 1.5, 0.02], [1.92, 2.1, 0.08]), b(DARK, [0, 1.5, 0.05], [0.05, 2.1, 0.06]), ...windows([0, 1, 0, 0])],
  [...BASE, b(0x2a2230, [0, 1.35, 0.03], [1.8, 1.7, 0.04]), b(WARM, [0, 1.4, 0.05], [1.6, 1.3, 0.03], 0.6), ...[-0.4, 0.4].map((x) => b(DARK, [x, 1.4, 0.08], [0.06, 1.34, 0.05])), ...[-0.5, 0, 0.45].map((x, i) => b([0x7a3a2a, 0x2a4a5a, 0x5a3a6a][i], [x, 0.98, 0.09], [0.3, 0.3 + i * 0.12, 0.06])), b(0xa03048, [0, 2.32, 0.36], [2, 0.08, 0.72], 0, [0.35, 0, 0]), ...windows([1, 0, 2, 0])],
  [...BASE, ...Array.from({ length: 9 }, (_, i) => b(i % 2 ? 0x565f70 : 0x454d5e, [0, 0.55 + i * 0.22, 0.06], [1.8, 0.2, 0.06])), b(0xd2a52a, [0, 0.46, 0.1], [1.8, 0.08, 0.06]), ...windows([0, 0, 1, 1])],
  [...BASE, b(WALL, [0, 1.5, 0.02], [1.92, 2.1, 0.08]), limb([-0.7, 0, 0.18], [-0.7, HEIGHT, 0.18], 0.08, 0.08, STEEL, 0, 6), limb([-0.5, 0, 0.16], [-0.5, 2.6, 0.16], 0.05, 0.05, 0x7a4a3a, 0, 5), b(0x9aa4b2, [0.35, 1.9, 0.26], [0.8, 0.56, 0.42]), { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10).rotateX(Math.PI / 2), color: DARK, at: [0.35, 1.9, 0.48] }, b(0x9aa4b2, [0.42, 3.4, 0.24], [0.7, 0.5, 0.4]), b(0x3dff9a, [0.62, 1.72, 0.48], [0.06, 0.06, 0.03], 2)],
  [...BASE, b(0x23303e, [0, 1.4, 0.03], [1.86, 1.9, 0.05]), b(COLD, [0, 1.95, 0.06], [1.7, 0.7, 0.03], 0.35), b(COLD, [0, 1.0, 0.06], [1.7, 0.8, 0.03], 0.15), b(DARK, [0, 1.5, 0.08], [1.86, 0.08, 0.06]), ...windows([2, 2, 0, 2])],
]

// ——— Неон: буквы из светящихся трубок-штрихов на сетке 4×6 ———
const GLYPH: Record<string, [number, number, number, number][]> = {
  A: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 0, 3, 5], [0, 2.5, 3, 2.5]], B: [[0, 0, 0, 5], [0, 5, 2.6, 5], [2.6, 5, 2.6, 2.6], [0, 2.6, 3, 2.6], [3, 2.6, 3, 0], [0, 0, 3, 0]], C: [[0, 0, 0, 5], [0, 5, 3, 5], [0, 0, 3, 0]],
  D: [[0, 0, 0, 5], [0, 5, 2.2, 5], [2.2, 5, 3, 4], [3, 4, 3, 1], [3, 1, 2.2, 0], [0, 0, 2.2, 0]], E: [[0, 0, 0, 5], [0, 5, 3, 5], [0, 2.5, 2.4, 2.5], [0, 0, 3, 0]], H: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 2.5, 3, 2.5]],
  I: [[1.5, 0, 1.5, 5]], K: [[0, 0, 0, 5], [0, 2.4, 3, 5], [0.7, 2.9, 3, 0]], L: [[0, 0, 0, 5], [0, 0, 3, 0]], M: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 5, 1.5, 2.6], [1.5, 2.6, 3, 5]], N: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 5, 3, 0]],
  O: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 5, 3, 5], [0, 0, 3, 0]], P: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 2.5], [0, 2.5, 3, 2.5]], R: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 2.6], [0, 2.6, 3, 2.6], [1.2, 2.6, 3, 0]],
  S: [[3, 5, 0, 5], [0, 5, 0, 2.5], [0, 2.5, 3, 2.5], [3, 2.5, 3, 0], [3, 0, 0, 0]], T: [[1.5, 0, 1.5, 5], [0, 5, 3, 5]], U: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 0, 3, 0]], Y: [[0, 5, 1.5, 2.5], [3, 5, 1.5, 2.5], [1.5, 2.5, 1.5, 0]],
  '2': [[0, 5, 3, 5], [3, 5, 3, 2.5], [3, 2.5, 0, 2.5], [0, 2.5, 0, 0], [0, 0, 3, 0]], '4': [[0, 5, 0, 2.5], [0, 2.5, 3, 2.5], [3, 5, 3, 0]],
}
const tube = (x0: number, y0: number, x1: number, y1: number, w = 0.075): Part => { const l = Math.hypot(x1 - x0, y1 - y0); return b(0xffffff, [(x0 + x1) / 2, (y0 + y1) / 2, 0], [l + w, w, w], 1.75, [0, 0, Math.atan2(y1 - y0, x1 - x0)]) }
/** Слово в строку или столбиком, по центру точки (0, 0). */
function word(text: string, size: number, down = false): Part[] {
  const k = size / 5, step = down ? size * 1.28 : k * 4.5, from = -((text.length - 1) * step) / 2
  return [...text].flatMap((ch, i) => GLYPH[ch].map(([a, c, d, e]) => { const ox = down ? 0 : from + i * step, oy = down ? -(from + i * step) : 0; return tube(ox + (a - 1.5) * k, oy + (c - 2.5) * k, ox + (d - 1.5) * k, oy + (e - 2.5) * k) }))
}
const frame = (w: number, h: number) => [tube(-w, -h, w, -h, 0.05), tube(-w, h, w, h, 0.05), tube(-w, -h, -w, h, 0.05), tube(w, -h, w, h, 0.05)]
const back = (w: number, h: number): Part => b(0x0c0d14, [0, 0, -0.1], [w * 2, h * 2, 0.1])
const ringed = (r: number, n = 18): Part[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, c = ((i + 1) / n) * 6.283; return tube(Math.cos(a) * r, Math.sin(a) * r, Math.cos(c) * r, Math.sin(c) * r, 0.06) })
const SIGNS: Part[][] = [
  [...word('NEON', 0.95), back(1.75, 0.75), ...frame(1.75, 0.75)], [...word('BAR', 1.15), back(1.5, 0.85), ...frame(1.5, 0.85)], [...word('RAMEN', 0.85), back(1.95, 0.7), tube(-1.7, -0.6, 1.7, -0.6)],
  [...word('HOTEL', 0.85, true), back(0.55, 2.75), ...frame(0.55, 2.75)].map((p) => ({ ...p, at: [p.at![0], p.at![1] * 0.72, p.at![2]] as V, scale: [p.scale![0], p.scale![1] * (p.rot![2] === 0 && p.scale![1] > 0.2 ? 0.72 : 1), p.scale![2]] as V })),
  [...word('SUSHI', 0.85), back(1.95, 0.7), ...frame(1.95, 0.7)], [...word('24', 1.2), ...ringed(1.05)], [...word('CLUB', 1), back(1.8, 0.75), tube(-1.6, 0.68, 1.6, 0.68), tube(-1.6, -0.68, 1.6, -0.68)],
  // Бокал, стрелка и глаз.
  [tube(-0.6, 0.8, 0.6, 0.8), tube(-0.6, 0.8, 0, 0), tube(0.6, 0.8, 0, 0), tube(0, 0, 0, -0.75), tube(-0.35, -0.75, 0.35, -0.75), tube(-0.3, 0.45, 0.3, 0.45), tube(0.2, 0.6, 0.7, 1.15, 0.05), ...ringed(1.25)],
  [...[0, 0.6, 1.2].flatMap((x) => [tube(x - 1.1, 0.6, x - 0.5, 0), tube(x - 0.5, 0, x - 1.1, -0.6)]), back(1.5, 0.85), ...frame(1.5, 0.85)],
  [tube(-1.2, 0, -0.5, 0.55), tube(-0.5, 0.55, 0.5, 0.55), tube(0.5, 0.55, 1.2, 0), tube(1.2, 0, 0.5, -0.55), tube(0.5, -0.55, -0.5, -0.55), tube(-0.5, -0.55, -1.2, 0), ...ringed(0.32, 10), tube(0, 0.85, 0, 1.15), tube(-0.7, 0.75, -0.9, 1), tube(0.7, 0.75, 0.9, 1)],
]

/** Обстановка улицы. car стоит вдоль +z, остальное — спиной к стене, лицом к +z. */
function furniture(): Record<string, THREE.BufferGeometry> {
  const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10).rotateZ(Math.PI / 2)
  return {
    car: drawn([
      b(0xffffff, [0, 0.52, 0], [1.72, 0.42, 4]), b(0xffffff, [0, 0.68, 1.2], [1.6, 0.18, 1.5], 0, [0.09, 0, 0]), b(0x11151f, [0, 0.98, -0.25], [1.42, 0.46, 1.9]), b(0xffffff, [0, 1.22, -0.35], [1.3, 0.08, 1.45]), b(0x11151f, [0, 0.88, 0.85], [1.38, 0.08, 0.7], 0, [0.6, 0, 0]),
      b(DARK, [0, 0.3, 0], [1.76, 0.16, 4.06]), b(0xff2a3a, [0, 0.66, -2.01], [1.6, 0.08, 0.05], 2.2), ...[-1, 1].flatMap((s): Part[] => [b(0xdff4ff, [s * 0.6, 0.6, 2.0], [0.4, 0.09, 0.05], 2.4), b(0x20e0ff, [s * 0.88, 0.24, 0], [0.04, 0.04, 2.6], 1.8), ...[-1.25, 1.25].map((z): Part => ({ geo: wheel, color: 0x0c0d11, at: [s * 0.8, 0.34, z] }))]),
    ]),
    vending: drawn([b(0xffffff, [0, 1, 0], [1.05, 2, 0.8]), b(0xbfe8ff, [-0.12, 1.25, 0.41], [0.68, 1.1, 0.03], 1.1), ...[0, 1, 2, 3].flatMap((i) => [-0.32, -0.12, 0.08].map((x, j) => b([0xe0403a, 0x2a8ae0, 0xf0c030, 0x3ac070][(i + j) % 4], [x, 0.86 + i * 0.27, 0.44], [0.12, 0.17, 0.05]))), b(DARK, [-0.1, 0.42, 0.41], [0.7, 0.2, 0.03]), b(0xff2f8e, [0, 1.93, 0.41], [1, 0.1, 0.03], 2), b(0x3dff9a, [0.39, 1.2, 0.41], [0.12, 0.2, 0.03], 1.8)]),
    dumpster: drawn([b(0x37634f, [0, 0.55, 0], [1.9, 0.9, 1.05]), b(0x274a3b, [0, 1.06, -0.05], [1.96, 0.1, 1.1], 0, [0.09, 0, 0]), ...[-0.6, 0, 0.6].map((x) => b(0x2b5342, [x, 0.55, 0.54], [0.08, 0.86, 0.05])), b(0xe8c040, [0.55, 0.75, 0.56], [0.36, 0.24, 0.02]), { geo: ball, color: 0x15171d, at: [-1.15, 0.24, 0.3], scale: [0.32, 0.27, 0.3] }, { geo: ball, color: 0x1d2027, at: [-1.05, 0.2, -0.18], scale: [0.26, 0.23, 0.26] }]),
    // Уличная кухня под навесом с фонариками.
    stall: drawn([b(0x5a3a2a, [0, 0.55, 0.1], [2.9, 1.1, 0.9]), b(0x8a5a3a, [0, 1.12, 0.2], [3, 0.08, 1.2]), ...[-1.4, 1.4].map((x) => limb([x, 0, -0.3], [x, 2.3, -0.3], 0.05, 0.05, DARK, 0, 5)), b(0xffffff, [0, 2.35, 0.2], [3.2, 0.09, 1.6], 0, [0.2, 0, 0]), b(WARM, [0, 1.75, -0.42], [2.7, 0.9, 0.05], 0.75), ...[-1, -0.3, 0.45].map((x, i): Part => ({ geo: new THREE.CylinderGeometry(0.2, 0.16, 0.24, 9), color: [0x9aa4b2, 0x7a8492, 0xb08a4a][i], at: [x, 1.28, 0.05] })), ...[-1.1, -0.37, 0.37, 1.1].map((x): Part => ({ geo: ball, color: 0xff5a2a, at: [x, 1.92, 0.94], scale: [0.16, 0.2, 0.16], glow: 1.8 })), ...[-0.9, 0, 0.9].map((x): Part => ({ geo: new THREE.CylinderGeometry(0.2, 0.2, 0.08, 9), color: 0xa03048, at: [x, 0.62, 1.05] })), ...[-0.9, 0, 0.9].map((x) => limb([x, 0, 1.05], [x, 0.6, 1.05], 0.05, 0.05, DARK, 0, 5))]),
    barrier: drawn([b(0x8a92a0, [0, 0.42, 0], [2.6, 0.84, 0.42]), b(0x707886, [0, 0.12, 0], [2.7, 0.24, 0.72]), ...[-0.9, -0.3, 0.3, 0.9].map((x, i) => b(i % 2 ? 0x15171d : 0xf0b428, [x, 0.6, 0.215], [0.42, 0.26, 0.02])), ...[-1.1, 1.1].map((x) => b(0xffa52a, [x, 0.92, 0], [0.16, 0.16, 0.16], 2.4))]),
    lamppost: drawn([limb([0, 0, 0], [0, 4.1, 0], 0.11, 0.07, 0x3a414e, 0, 6), { geo: new THREE.CylinderGeometry(0.2, 0.26, 0.4, 8), color: DARK, at: [0, 0.2, 0] }, limb([0, 4.05, 0], [0, 4.35, 1.4], 0.06, 0.05, 0x3a414e, 0, 5), b(DARK, [0, 4.36, 1.55], [0.42, 0.12, 0.9]), b(0xdfeeff, [0, 4.28, 1.55], [0.32, 0.06, 0.8], 2)]),
  }
}

const DOOR_W = 3.2, DOOR_H = 2.75
const doorLeaf = (side: number) => drawn([b(0x3c4250, [side * DOOR_W / 4, DOOR_H / 2, 0], [DOOR_W / 2 - 0.03, DOOR_H, 0.14]), b(0x545c6c, [side * DOOR_W / 4, 1.9, 0.08], [1.2, 1.1, 0.06]), b(0x545c6c, [side * DOOR_W / 4, 0.7, 0.08], [1.2, 0.9, 0.06]), b(0xff3a22, [side * DOOR_W / 4, 2.1, 0.12], [0.9, 0.09, 0.03], 2.2), b(0xf0b428, [side * DOOR_W / 4, 0.12, 0.09], [1.5, 0.2, 0.04]), b(0xd0d8e4, [side * 0.18, 1.25, 0.14], [0.07, 0.5, 0.08])])
/** Светящаяся рама двери — видно издалека, что отсюда могут выбежать. */
const DOOR_FRAME = drawn([b(0x07080c, [0, DOOR_H / 2, 0.02], [DOOR_W, DOOR_H, 0.04]), ...[-1, 1].flatMap((s) => [b(STEEL, [s * (DOOR_W / 2 + 0.16), DOOR_H / 2, 0.12], [0.34, DOOR_H + 0.3, 0.4]), b(0xffffff, [s * (DOOR_W / 2 + 0.03), DOOR_H / 2, 0.33], [0.09, DOOR_H, 0.06], 2)]), b(STEEL, [0, DOOR_H + 0.2, 0.12], [DOOR_W + 0.66, 0.36, 0.44]), b(0xffffff, [0, DOOR_H + 0.03, 0.34], [DOOR_W + 0.1, 0.09, 0.06], 2), b(0xffffff, [0, 0.03, 0.75], [DOOR_W, 0.02, 0.1], 1.6), { geo: ball, color: 0xffffff, at: [0, DOOR_H + 0.52, 0.2], scale: [0.2, 0.18, 0.2], glow: 2.6 }])
const COVER = drawn([{ geo: new THREE.CylinderGeometry(0.86, 0.86, 0.1, 16), color: 0x4c535f, at: [0, 0.05, 0] }, ...[-0.45, -0.15, 0.15, 0.45].map((x) => b(0x2a2f38, [x, 0.105, 0], [0.1, 0.02, 1.1 - Math.abs(x) * 0.7])), { geo: new THREE.TorusGeometry(0.72, 0.035, 4, 20).rotateX(Math.PI / 2), color: 0xffa52a, at: [0, 0.1, 0], glow: 0.9 }])
const PIT = drawn([{ geo: new THREE.CircleGeometry(0.84, 16).rotateX(-Math.PI / 2), color: 0x030406, at: [0, 0.012, 0] }, { geo: new THREE.TorusGeometry(0.94, 0.09, 4, 20).rotateX(Math.PI / 2), color: 0x596170, at: [0, 0.03, 0] }])

export interface CityParts {
  doors: { left: THREE.Object3D; right: THREE.Object3D; k: number }[]
  gates: { a: THREE.Object3D; b: THREE.Object3D }[]
  covers: { mesh: THREE.Object3D; x: number; z: number; k: number }[]
}

export function buildCityView(level: Level): THREE.Group {
  const group = new THREE.Group(), { grid } = level, rand = rng(77), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), white = new THREE.Color(1, 1, 1)
  const item = (x: number, z: number, rot: number, c = white, y = 0): Item => ({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rot), one), c })
  const solidMat = { wall: withVision(tinted(), 'wall'), world: withVision(tinted(), 'world') }
  const instances = (geo: THREE.BufferGeometry, list: Item[], kind: 'wall' | 'world') => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(geo, withVision(tinted(), kind), list.length)
    list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c) })
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  // Створки ворот — не дом: под ними обычная мостовая.
  const leaf = (cx: number, cz: number) => (level.barriers ?? []).some((g) => cx >= g.x && cx < g.x + g.w && cz >= g.z && cz < g.z + g.h)
  const solid = (cx: number, cz: number) => grid.isSolid(cx, cz) && !leaf(cx, cz), plaza = level.arena!
  const cores: Item[] = [], walls: Item[][] = FACADES.map(() => []), road: Item[] = [], walk: Item[] = [], slab: Item[] = [], lines: Item[] = [], strips: Item[] = []
  const doorAt = (x: number, z: number) => level.doors!.some((d) => Math.hypot(d.x - x, d.z - z) < 1.6)
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    if (!solid(cx, cz)) {
      const shade = 0.72 + rand() * 0.3
      if (cx >= plaza.x && cx < plaza.x + plaza.w && cz >= plaza.z && cz < plaza.z + plaza.h) {
        slab.push(item(x, z, 0, new THREE.Color(0x6a7184).multiplyScalar(shade)))
        // Светящиеся линии на площади — квадрат вокруг центра.
        const dx = Math.abs(cx + 0.5 - plaza.x - plaza.w / 2), dz = Math.abs(cz + 0.5 - plaza.z - plaza.h / 2)
        if (dx === 9.5 && dz < 9) strips.push(item(x, z, 0, new THREE.Color(0x20e0ff)))
        if (dz === 9.5 && dx < 9) strips.push(item(x, z, Math.PI / 2, new THREE.Color(0xff2f8e)))
        continue
      }
      let edge = false
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) edge ||= solid(cx + i, cz + j)
      if (edge) walk.push(item(x, z, Math.floor(rand() * 4) * 1.5708, new THREE.Color(0x767d8e).multiplyScalar(shade)))
      else road.push(item(x, z, 0, new THREE.Color(0x3c4252).multiplyScalar(shade)))
      const r = level.rooms.find((o) => cx >= o.x && cx < o.x + o.w && cz >= o.z && cz < o.z + o.h)
      if (r && !edge) {
        const wide = r.w > r.h, along = wide ? cx : cz, mid = wide ? cz - r.z : cx - r.x, half = Math.floor((wide ? r.h : r.w) / 2)
        if (mid === half && along % 3 !== 2) lines.push(item(x - (wide ? 0 : CELL / 2), z - (wide ? CELL / 2 : 0), wide ? Math.PI / 2 : 0))
      }
      continue
    }
    let near = false
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near ||= !solid(cx + i, cz + j)
    if (!near) continue
    const shade = new THREE.Color().setScalar(0.75 + rand() * 0.4)
    cores.push(item(x, z, 0, shade))
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (solid(cx + dx, cz + dz)) continue
      const wx = x + dx, wz = z + dz
      if (doorAt(wx, wz)) continue
      walls[[0, 0, 0, 1, 1, 2, 3, 3, 4][Math.floor(rand() * 9)]].push(item(wx, wz, Math.atan2(dx, dz), shade))
    }
  }
  instances(drawn([b(0x2c313e, [0, HEIGHT / 2, 0], [2, HEIGHT, 2])]), cores, 'wall')
  FACADES.forEach((p, i) => instances(drawn(p), walls[i], 'wall'))
  instances(drawn([b(0xffffff, [0, -0.1, 0], [2, 0.2, 2])]), road, 'world')
  instances(drawn([b(0xffffff, [-0.5, -0.07, 0], [0.96, 0.2, 1.95]), b(0xffffff, [0.5, -0.07, -0.5], [0.96, 0.2, 0.95]), b(0xffffff, [0.5, -0.07, 0.5], [0.96, 0.2, 0.95])]), walk, 'world')
  instances(drawn([b(0xffffff, [0, -0.1, 0], [1.94, 0.2, 1.94])]), slab, 'world')
  instances(drawn([b(0xffffff, [0, 0.012, 0], [0.16, 0.02, 1.3], 0.25)]), lines, 'world')
  instances(drawn([b(0xffffff, [0, 0.01, 0], [0.12, 0.03, 2], 1.5)]), strips, 'world')

  const under = new THREE.Mesh(new THREE.PlaneGeometry(grid.worldW, grid.worldH).rotateX(-Math.PI / 2), withVision(new THREE.MeshLambertMaterial({ color: 0x14161e }), 'world'))
  under.position.set(grid.worldW / 2, -0.06, grid.worldH / 2)
  group.add(under)

  // Вывески и их размытые отражения в мокром асфальте.
  const signs: Item[][] = SIGNS.map(() => []), glare: Item[] = [], flicker: { mesh: THREE.Object3D; lamp: Lamp }[] = []
  let n = 0
  for (const l of level.lamps) {
    if (l.rot === undefined) continue
    const s = Math.sin(l.rot), c = Math.cos(l.rot), kind = (n++ * 7) % SIGNS.length, at = item(l.x - s * 0.18, l.z - c * 0.18, l.rot, new THREE.Color(l.color), kind === 3 ? 2.35 : 2.75)
    if (l.broken) {
      const mesh = new THREE.InstancedMesh(drawn(SIGNS[kind]), solidMat.wall, 1)
      mesh.setMatrixAt(0, at.m); mesh.setColorAt(0, at.c)
      mesh.frustumCulled = false
      group.add(mesh)
      flicker.push({ mesh, lamp: l })
    } else signs[kind].push(at)
    glare.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(l.x + s * 2.6, 0.03, l.z + c * 2.6), q.setFromAxisAngle(up, l.rot), new THREE.Vector3(1.5 + rand(), 1, 3)), c: new THREE.Color(l.color).multiplyScalar(0.42) })
  }
  SIGNS.forEach((p, i) => instances(drawn(p), signs[i], 'wall'))
  group.userData.flicker = flicker
  // Рваные вертикальные полосы: так отражается свет в мокрой мостовой.
  const streak = (() => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], w = 14, h = 6
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
      const x = (i / w) * 2 - 1, z = (j / h) * 2 - 1, k = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z) * (0.35 + 0.65 * Math.abs(Math.sin(i * 2.3)))
      pos.push(x, 0, z); col.push(k, k, k)
      if (i < w && j < h) { const a = j * (w + 1) + i; idx.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx)
    return g
  })()
  const shine = new THREE.InstancedMesh(streak, withVision(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor'), glare.length)
  glare.forEach((o, i) => { shine.setMatrixAt(i, o.m); shine.setColorAt(i, o.c) })
  shine.frustumCulled = false
  group.add(shine)

  const mat = withVision(tinted(), 'world'), models = furniture()
  const byModel = new Map<string, Item[]>(), PAINT = [0x8a2436, 0x2a4a7a, 0xc9ccd6, 0x23262e, 0xb08a2a, 0x2f7a6a]
  for (const p of level.props) {
    const list = byModel.get(p.model) ?? []
    list.push(item(p.x, p.z, p.rot, new THREE.Color(['car', 'vending', 'stall'].includes(p.model) ? PAINT[list.length % PAINT.length] : 0xffffff)))
    byModel.set(p.model, list)
  }
  // Машины красятся целиком, но фары и стёкла должны остаться своими: краска ложится только на белые части.
  for (const [model, list] of byModel) for (const o of list) {
    const geo = models[model], own = ['car', 'vending', 'stall'].includes(model)
    let g = geo
    if (own) {
      g = geo.clone()
      const c = g.attributes.color as THREE.BufferAttribute, glow = g.attributes.glow
      for (let i = 0; i < c.count; i++) if (c.getX(i) === 1 && c.getY(i) === 1 && c.getZ(i) === 1 && glow.getX(i) === 0) c.setXYZ(i, o.c.r, o.c.g, o.c.b)
    }
    const m = new THREE.Mesh(g, mat)
    m.applyMatrix4(o.m)
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }

  const parts: CityParts = { doors: [], gates: [], covers: [] }, moving: THREE.Object3D[] = []
  const leaves = [doorLeaf(1), doorLeaf(-1)]
  for (const [arena, color] of [[false, 0xffa52a], [true, 0xff3a2a]] as const) instances(DOOR_FRAME, level.doors!.filter((d) => d.arena === arena).map((d) => item(d.x, d.z, d.rot, new THREE.Color(color))), 'wall')
  for (const d of level.doors!) {
    // Створки висят на петлях по краям проёма.
    const s = Math.sin(d.rot), c = Math.cos(d.rot), hinge = (side: number, geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, solidMat.wall)
      m.position.set(d.x + c * side * DOOR_W / 2 + s * 0.16, 0, d.z - s * side * DOOR_W / 2 + c * 0.16)
      m.rotation.y = d.rot
      m.receiveShadow = true
      group.add(m); moving.push(m)
      return m
    }
    parts.doors.push({ left: hinge(-1, leaves[0]), right: hinge(1, leaves[1]), k: 0 })
  }
  for (const g of level.barriers!) {
    const len = (g.h * CELL) / 2, panel = drawn([
      b(0x4d5667, [0, 1.75, 0], [0.7, 3.5, len]), b(0x2a2f3a, [0, 0.25, 0], [0.86, 0.5, len]), b(0x2a2f3a, [0, 3.4, 0], [0.86, 0.24, len]), ...[-1, 1].flatMap((s) => [b(0xff2f4a, [s * 0.37, 2.4, 0], [0.06, 0.14, len * 0.86], 2.2), b(0xff2f4a, [s * 0.45, 0.42, 0], [0.04, 0.08, len * 0.94], 2.2), ...[-2, -1, 0, 1, 2].map((i) => b(i % 2 ? 0x15171d : 0xf0b428, [s * 0.37, 1.2, i * len * 0.19], [0.05, 0.66, len * 0.13], 0, [0.5, 0, 0]))]),
    ])
    const make = (side: number) => {
      const m = new THREE.Mesh(panel, solidMat.wall)
      m.position.set((g.x + g.w / 2) * CELL, 0, (g.z + g.h / 2) * CELL + (side * len) / 2)
      m.castShadow = m.receiveShadow = true
      group.add(m); moving.push(m)
      return m
    }
    parts.gates.push({ a: make(-1), b: make(1) })
  }
  const holes = level.enemies.filter((e) => e.kind === 'turret')
  instances(PIT, holes.map((t) => item(t.x, t.z, 0)), 'world')
  for (const t of holes) {
    const mesh = new THREE.Mesh(COVER, mat)
    mesh.position.set(t.x, 0, t.z)
    mesh.receiveShadow = true
    group.add(mesh); moving.push(mesh)
    parts.covers.push({ mesh, x: t.x, z: t.z, k: 0 })
  }
  group.userData.city = parts
  group.traverse((o) => { if (moving.includes(o)) return; o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}

/** Двери распахиваются, ворота разъезжаются, крышки люков отодвигаются — по тому, что происходит в мире. */
export function moveCity({ doors, gates, covers }: CityParts, world: World, dt: number) {
  const { level } = world
  doors.forEach((d, i) => {
    const open = world.doors[i].open ? 1 : 0, { rot } = level.doors![i]
    d.k += Math.max(-dt * 1.6, Math.min(dt * 5, open - d.k))
    const a = 1.95 * Math.sin((d.k * Math.PI) / 2)
    d.left.rotation.y = rot - a
    d.right.rotation.y = rot + a
  })
  gates.forEach((g, i) => {
    const b = level.barriers![i], t = Math.max(0, Math.min(1, world.barriers[i].t / TUNING.barrier.slide)), len = (b.h * CELL) / 2, mid = (b.z + b.h / 2) * CELL, k = t * t * (3 - 2 * t)
    g.a.position.z = mid - len / 2 - k * len * 1.02
    g.b.position.z = mid + len / 2 + k * len * 1.02
  })
  for (const c of covers) {
    const t = world.enemies.find((e) => e.kind === 'turret' && e.x === c.x && e.z === c.z), out = t && t.state !== 'hidden' ? 1 : 0
    c.k += Math.max(-dt * 4, Math.min(dt * 4, out - c.k))
    c.mesh.position.set(c.x - c.k * 1.45, 0.04 * Math.sin(c.k * Math.PI), c.z + c.k * 0.5)
    c.mesh.rotation.z = c.k * 0.06
  }
}

/** Дождь вокруг героя: косые струи и круги на лужах. Струи подсвечены тем же неоном, что и улица. */
export class Rain {
  readonly group = new THREE.Group()
  private drops: THREE.InstancedMesh
  private rings: THREE.InstancedMesh
  private at: Float32Array
  private hit: { x: number; z: number; t: number }[]
  private m = new THREE.Matrix4()
  private static COUNT = 900
  private static SIZE = 44
  private static TOP = 13

  constructor() {
    const { COUNT, SIZE, TOP } = Rain, geo = new THREE.BoxGeometry(0.022, 1, 0.022)
    geo.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(0.32), 1))
    this.drops = new THREE.InstancedMesh(geo, withVision(new THREE.MeshLambertMaterial({ color: 0x9fc4e8, transparent: true, opacity: 0.42, depthWrite: false }), 'actor'), COUNT)
    const ring = new THREE.RingGeometry(0.82, 1, 14).rotateX(-Math.PI / 2)
    ring.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(ring.attributes.position.count).fill(0.25), 1))
    this.rings = new THREE.InstancedMesh(ring, withVision(new THREE.MeshLambertMaterial({ color: 0xa8c8e8, transparent: true, opacity: 0.26, depthWrite: false }), 'actor'), 260)
    this.drops.frustumCulled = this.rings.frustumCulled = false
    this.at = new Float32Array(COUNT * 4)
    for (let i = 0; i < COUNT; i++) this.at.set([Math.random() * SIZE, Math.random() * TOP, Math.random() * SIZE, 24 + Math.random() * 10], i * 4)
    this.hit = Array.from({ length: 260 }, () => ({ x: Math.random() * SIZE, z: Math.random() * SIZE, t: Math.random() }))
    this.group.add(this.drops, this.rings)
    this.group.visible = false
  }

  update(dt: number, x: number, z: number) {
    const { COUNT, SIZE, TOP } = Rain, wrap = (v: number, o: number) => o - SIZE / 2 + ((((v - o + SIZE / 2) % SIZE) + SIZE) % SIZE), { at, m } = this, lean = 0.12
    const a = this.drops.instanceMatrix.array as Float32Array
    for (let i = 0; i < COUNT; i++) {
      const o = i * 4, k = i * 16
      at[o + 1] -= at[o + 3] * dt
      if (at[o + 1] < 0) { at[o + 1] += TOP; at[o] = Math.random() * SIZE; at[o + 2] = Math.random() * SIZE }
      const y = at[o + 1], len = 0.75 + (i % 5) * 0.12
      // Ось струи наклонена ветром, поэтому матрица собрана вручную.
      a[k] = 1; a[k + 1] = 0; a[k + 2] = 0; a[k + 3] = 0; a[k + 4] = lean * len; a[k + 5] = len; a[k + 6] = 0; a[k + 7] = 0; a[k + 8] = 0; a[k + 9] = 0; a[k + 10] = 1; a[k + 11] = 0
      a[k + 12] = wrap(at[o] + y * lean, x); a[k + 13] = y; a[k + 14] = wrap(at[o + 2], z); a[k + 15] = 1
    }
    this.drops.instanceMatrix.needsUpdate = true
    this.hit.forEach((h, i) => {
      if ((h.t += dt * 2.6) > 1) { h.t = Math.random() * 0.2; h.x = Math.random() * SIZE; h.z = Math.random() * SIZE }
      const s = 0.04 + h.t * 0.19
      this.rings.setMatrixAt(i, m.makeScale(s, 1, s).setPosition(wrap(h.x, x), 0.06, wrap(h.z, z)))
    })
    this.rings.instanceMatrix.needsUpdate = true
  }
}
