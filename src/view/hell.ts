import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { CELL } from '../sim/grid.ts'
import type { Level } from '../sim/level.ts'
import { TORCH_Y } from './dungeon.ts'
import { withVision } from './materials.ts'
import { Art, brickWall, cellHash, slabFloor, tones } from './paint.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'
import { buildFloor, buildShell, footShade } from './stage.ts'

const HEIGHT = 3.2
type V = [number, number, number]
type Item = { m: THREE.Matrix4; c: THREE.Color }
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1, 1)
const BASALT = 0x4c444e, DARK = 0x2a2430, IRON = 0x45414a, BONE = 0xb8a580, LAVA = 0xff5212
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, rot, glow })
const skull = (x: number, y: number, z: number, k = 1, color = BONE): Part[] => [
  { geo: ball, color, at: [x, y, z], scale: [0.16 * k, 0.17 * k, 0.17 * k] }, b(color, [x, y - 0.15 * k, z + 0.05 * k], [0.17 * k, 0.1 * k, 0.15 * k]),
  ...[-1, 1].map((s): Part => ({ geo: ball, color: 0x090405, at: [x + s * 0.065 * k, y, z + 0.14 * k], scale: [0.045 * k, 0.055 * k, 0.045 * k] })),
]

const ASH = tones(345, 0.03, 9, 0.18, 0.62, 310, 40), ROCK = tones(350, 0.035, 8, 0.17, 0.66, 310, 40), CAP = tones(330, 0.03, 5, 0.14, 0.34, 300, 30)
const FLOOR = slabFloor(13, ASH, { base: 4, chips: 0.05, cracks: 90 }).tex(), TOP = slabFloor(5, CAP, { base: 2, chips: 0.03, cracks: 30 }).tex()
/** Стены: базальтовая кладка, ниша с черепом, цепи, трещина с лавой, рёбра. */
const WALLS = (() => {
  const high = 36, n = 6, art = new Art(24 * n, high, 14), IVORY = tones(80, 0.05, 5, 0.4, 0.84)
  const skullAt = (x: number, y: number) => art.stamp(x, y, ['.aaaaaa.', 'abbbbbbc', 'abbbbbbc', 'bkkbbkkc', 'bkrbbrkc', 'bbbkkbbc', '.bbbbbc.', '.kbkbkb.'], { a: IVORY[4], b: IVORY[3], c: IVORY[1], k: 0x12080c, r: 0xff7a20 }, { r: 1 })
  for (let p = 0; p < n; p++) {
    const x = p * 24
    brickWall(art, x, high, ROCK, { high: p === 1 ? 12 : 9, long: p === 1 ? 24 : 12 })
    art.rect(x, 0, 24, 6, ROCK[1]); art.rect(x, 6, 24, 1, ROCK[4]); art.rect(x, 31, 24, 5, ROCK[2]); art.rect(x, 35, 24, 1, ROCK[6]); art.rect(x, 30, 24, 1, ROCK[0])
    if (p === 2) { art.rect(x + 5, 11, 14, 16, 0x0e080e); art.rect(x + 5, 11, 14, 1, ROCK[5]); art.rect(x + 7, 27, 10, 2, 0x0e080e); skullAt(x + 8, 13) }
    if (p === 3) for (const [a, len] of [[4, 18], [11, 13], [18, 16]]) for (let k = 0; k < len; k++) { const c = k % 3 === 2 ? 0x2a2028 : k % 3 ? 0x8a7a78 : 0x5a4c50; art.set(x + a, 29 - k, c); if (k % 3 !== 2) art.set(x + a + 1, 29 - k, 0x4a3e44) }
    if (p === 4) { let a = x + 7; for (let y = 7; y < 30; y++) { art.set(a, y, 0xffb83a, 1); art.set(a - 1, y, 0xe8501a, 0.8); art.set(a + 1, y, 0xb02a12, 0.6); if (y === 16) for (let k = 0; k < 7; k++) art.set(a + 2 + k, y + Math.floor(k / 2), 0xff7a20, 0.9); if (art.rand() < 0.6) a += art.rand() < 0.62 ? 1 : -1 } }
    if (p === 5) for (const a of [2, 8, 14, 20]) for (let y = 7; y < 28; y++) { art.set(x + a, y, IVORY[y > 22 ? 3 : 2]); art.set(x + a + 1, y, IVORY[1]); art.set(x + a + 2, y, 0x160c12) }
  }
  return art.tex()
})()
/** Плита, расколотая лавой: ломаная трещина от края до края с ответвлениями. */
const vein = (pts: [number, number][], w: number): Part[] => pts.slice(1).map(([x, z], i) => { const [a, c] = pts[i], l = Math.hypot(x - a, z - c); return b(LAVA, [(a + x) / 2, 0.005, (c + z) / 2], [w, 0.02, l + w * 0.6], 1.1, [0, Math.atan2(x - a, z - c), 0]) })
const CRACK = [...vein([[-0.97, -0.5], [-0.55, -0.62], [-0.3, -0.2], [0.12, -0.12], [0.3, 0.32], [0.72, 0.38], [0.97, 0.72]], 0.07), ...vein([[-0.3, -0.2], [-0.42, 0.25], [-0.2, 0.55], [-0.36, 0.97]], 0.045), ...vein([[0.12, -0.12], [0.38, -0.46], [0.34, -0.97]], 0.045), ...vein([[0.72, 0.38], [0.97, 0.12]], 0.035)]

const SCONCE = sculpt([
  b(IRON, [0, TORCH_Y - 0.1, 0.05], [0.42, 0.9, 0.12]), limb([0, TORCH_Y - 0.35, 0.1], [0, TORCH_Y + 0.1, 0.46], 0.07, 0.06, IRON), ...skull(0, TORCH_Y - 0.1, 0.16, 1.2),
  { geo: new THREE.CylinderGeometry(0.34, 0.16, 0.24, 7), color: IRON, at: [0, TORCH_Y + 0.2, 0.46] }, { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.05, 7), color: 0xff7a20, at: [0, TORCH_Y + 0.32, 0.46], glow: 2 },
  ...[0, 1, 2, 3].map((i) => limb([Math.sin(i * 1.57 + 0.78) * 0.3, TORCH_Y + 0.25, 0.46 + Math.cos(i * 1.57 + 0.78) * 0.3], [Math.sin(i * 1.57 + 0.78) * 0.4, TORCH_Y + 0.62, 0.46 + Math.cos(i * 1.57 + 0.78) * 0.4], 0.04, 0.005, IRON)),
])

function furniture(): Record<string, THREE.BufferGeometry> {
  const heap = Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, ring = i < 9 ? 0 : i < 14 ? 1 : 2, r = [0.62, 0.36, 0.1][ring]; return skull(Math.sin(a) * r, 0.17 + ring * 0.27, Math.cos(a) * r, 1.15, [BONE, 0x9c8a68, 0xc6b691][i % 3]) }).flat()
  return {
    skulls: sculpt([{ geo: ball, color: 0x4a3c34, at: [0, 0.1, 0], scale: [0.8, 0.45, 0.8] }, ...heap]),
    // Пики с насаженными черепами.
    spikes: sculpt([-0.75, -0.25, 0.3, 0.8].flatMap((x, i) => { const h = 1.9 + (i % 2) * 0.5, lean = (i - 1.5) * 0.12; return [limb([x, 0, 0], [x + lean, h, (i % 2) * 0.12], 0.06, 0.012, IRON), ...(i !== 1 ? skull(x + lean * 0.8, h * 0.82, (i % 2) * 0.1, 1.25) : [])] })),
    // Клетка с останками.
    cage: sculpt([
      { geo: new THREE.CylinderGeometry(0.72, 0.72, 0.1, 8), color: IRON, at: [0, 0.12, 0] }, { geo: new THREE.CylinderGeometry(0.72, 0.72, 0.08, 8), color: IRON, at: [0, 2.05, 0] }, { geo: new THREE.ConeGeometry(0.72, 0.5, 8), color: IRON, at: [0, 2.33, 0] },
      ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 6.283, x = Math.sin(a) * 0.66, z = Math.cos(a) * 0.66; return limb([x, 0.1, z], [x, 2.05, z], 0.035, 0.035, 0x4a434a, 0, 4) }),
      ...skull(0.1, 0.95, 0, 1.3), limb([0, 0.2, -0.1], [0.08, 0.8, 0], 0.05, 0.04, BONE), ...[0.42, 0.56, 0.7].flatMap((y) => [-1, 1].map((s) => limb([0.05, y, 0], [s * 0.24, y - 0.06, 0.14], 0.025, 0.012, BONE, 0, 4))), limb([0, 0.2, 0], [0.3, 0.19, 0.4], 0.045, 0.03, BONE), limb([0, 0.2, 0], [-0.32, 0.19, 0.34], 0.045, 0.03, BONE),
    ]),
    // Каменный рогатый идол с горящими глазами.
    statue: sculpt([
      b(DARK, [0, 0.3, 0], [1.5, 0.6, 1.3]), b(BASALT, [0, 0.66, 0], [1.2, 0.14, 1.05]), { geo: ball, color: BASALT, at: [0, 1.25, 0], scale: [0.55, 0.6, 0.42] }, { geo: ball, color: BASALT, at: [0, 2.05, 0.1], scale: [0.32, 0.36, 0.34] },
      { geo: ball, color: BASALT, at: [0, 1.88, 0.36], scale: [0.18, 0.14, 0.2] },
      ...[-1, 1].flatMap((s): Part[] => [{ geo: ball, color: BASALT, at: [s * 0.55, 1.5, 0], scale: [0.26, 0.26, 0.26] }, limb([s * 0.6, 1.45, 0], [s * 0.5, 0.95, 0.45], 0.14, 0.12, BASALT), { geo: ball, color: LAVA, at: [s * 0.13, 2.1, 0.4], scale: [0.06, 0.035, 0.04], glow: 2.4 }, limb([s * 0.22, 2.3, 0.05], [s * 0.6, 2.5, 0.02], 0.12, 0.085, DARK), limb([s * 0.6, 2.5, 0.02], [s * 0.66, 3, 0.2], 0.085, 0.005, DARK)]),
      b(LAVA, [0, 1.25, 0.41], [0.08, 0.5, 0.03], 1.4), b(LAVA, [0, 1.35, 0.41], [0.34, 0.07, 0.03], 1.4),
    ]),
  }
}

/** Озеро лавы: раскалённая гладь, плавающая корка и каменный берег. */
function lava(r: number, rand: () => number): THREE.BufferGeometry {
  const parts: Part[] = [{ geo: new THREE.CircleGeometry(r, 26).rotateX(-Math.PI / 2), color: 0xff4a0c, at: [0, 0.03, 0], glow: 1.05 }, { geo: new THREE.CircleGeometry(r * 0.6, 18).rotateX(-Math.PI / 2), color: 0xff7414, at: [0, 0.035, 0], glow: 1.05 }]
  for (let i = 0; i < r * 6; i++) { const a = rand() * 6.3, d = Math.sqrt(rand()) * r * 0.85, s = 0.16 + rand() * 0.34; parts.push({ geo: new THREE.CircleGeometry(1, 6).rotateX(-Math.PI / 2), color: 0x3a130c, at: [Math.sin(a) * d, 0.045, Math.cos(a) * d], rot: [0, rand() * 6, 0], scale: [s * 1.5, 1, s] }) }
  const n = Math.round(r * 7)
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, s = 0.3 + rand() * 0.22; parts.push({ geo: ball, color: i % 3 ? 0x43343a : 0x574248, at: [Math.sin(a) * r, 0.06, Math.cos(a) * r], rot: [rand(), rand() * 6, 0], scale: [s * 1.2, s * 0.75, s] }) }
  return sculpt(parts)
}

/** Адская цитадель: базальт, прожилки лавы, жаровни с черепами. */
export function buildHellView(level: Level): THREE.Group {
  const group = new THREE.Group(), { grid } = level, rand = rng(13), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), white = new THREE.Color(1, 1, 1)
  const item = (x: number, z: number, rot: number, c = white): Item => ({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, rot), one), c })
  const instances = (geo: THREE.BufferGeometry, list: Item[], kind: 'wall' | 'world') => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(geo, withVision(tinted(), kind), list.length)
    list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c) })
    mesh.frustumCulled = false
    group.add(mesh)
  }
  const cracks: Item[] = [], glum = new THREE.Color(0x5a5260)
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    if (grid.isSolid(cx, cz)) continue
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    // Возле лавы и источников пол трескается чаще.
    const hot = [...level.pools, ...level.springs].some((o) => Math.hypot(o.x - x, o.z - z) < 7)
    if (rand() < (hot ? 0.16 : 0.035)) cracks.push(item(x, z, Math.floor(rand() * 4) * Math.PI / 2))
  }
  buildFloor(group, grid, { mode: 'floor', tex: FLOOR }, (cx, cz) => {
    const r = level.rooms.find((o) => cx >= o.x && cx < o.x + o.w && cz >= o.z && cz < o.z + o.h), c = new THREE.Color(r ? r.tint : 0x7a666a).lerp(glum, 0.55)
    return c.multiplyScalar(0.8 / Math.max(c.r, c.g, c.b))
  })
  const lit = (x: number, z: number) => level.torches.some((t) => Math.hypot(t.x - x, t.z - z) < 1.2)
  buildShell(group, grid, { height: HEIGHT, wall: WALLS, top: TOP, tile: (cx, cz, dx, dz) => lit((cx + 0.5) * CELL + dx, (cz + 0.5) * CELL + dz) ? 0 : [0, 0, 0, 1, 1, 2, 3, 4, 4, 5][Math.floor(cellHash(cx + dx * 3, cz + dz * 5, 3) * 10)] })
  footShade(group, (x, z) => grid.isSolid(x, z), grid)
  instances(sculpt(CRACK), cracks, 'world')
  instances(SCONCE, level.torches.map((t) => item(t.x, t.z, t.rot)), 'wall')

  const mat = withVision(tinted(), 'world'), models = furniture()
  const place = (geo: THREE.BufferGeometry, x: number, z: number, rot: number) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, 0, z)
    m.rotation.y = rot
    group.add(m)
  }
  for (const p of level.pools) place(lava(p.r, rand), p.x, p.z, 0)
  for (const p of level.props) place(models[p.model], p.x, p.z, p.rot)
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
