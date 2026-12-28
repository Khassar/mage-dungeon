import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { CELL } from '../sim/grid.ts'
import type { Level } from '../sim/level.ts'
import { TORCH_Y } from './dungeon.ts'
import { withVision } from './materials.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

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

/** Облицовка стен лицом к +z: ребристый камень, ниша с черепом, цепи, светящаяся трещина. */
const COURSE = [b(BASALT, [0, 0.75, 0.04], [1.94, 0.5, 0.12]), b(BASALT, [0, 2.95, 0.08], [2.02, 0.42, 0.22])]
const WALLS: Part[][] = [
  [...COURSE, b(BASALT, [-0.5, 1.5, 0.03], [0.94, 0.9, 0.1]), b(BASALT, [0.5, 1.5, 0.05], [0.94, 0.9, 0.1]), b(BASALT, [0, 2.32, 0.04], [1.94, 0.66, 0.1])],
  [...COURSE, b(BASALT, [-0.78, 1.8, 0.06], [0.34, 1.8, 0.14]), b(BASALT, [0.78, 1.8, 0.06], [0.34, 1.8, 0.14]), b(DARK, [0, 1.8, 0], [1.3, 1.8, 0.03]), ...skull(0, 1.75, 0.12, 1.9)],
  [...COURSE, b(DARK, [0, 1.85, 0.02], [1.94, 1.8, 0.05]), ...[-0.5, 0, 0.5].flatMap((x, i) => Array.from({ length: 7 - i }, (_, k): Part => ({ geo: new THREE.TorusGeometry(0.085, 0.024, 4, 7), color: 0x6a5c54, at: [x, 2.65 - k * 0.19, 0.12], rot: [0, k % 2 ? 1.57 : 0, 0], scale: [0.8, 1.3, 1] })))],
  [...COURSE, b(BASALT, [0, 1.85, 0.03], [1.94, 1.74, 0.1]), ...([[[-0.35, 0.98], [-0.12, 1.4]], [[-0.12, 1.4], [-0.3, 1.8]], [[-0.3, 1.8], [0.1, 2.2]], [[0.1, 2.2], [0, 2.7]], [[-0.3, 1.8], [-0.62, 2.1]], [[0.1, 2.2], [0.5, 2.35]]] as const).map(([[x, y], [u, v]], i) => b(LAVA, [(x + u) / 2, (y + v) / 2, 0.085], [i > 3 ? 0.035 : 0.055, Math.hypot(u - x, v - y) + 0.03, 0.03], 1.3, [0, 0, -Math.atan2(u - x, v - y)]))],
  [...COURSE, b(DARK, [0, 1.85, 0.02], [1.94, 1.74, 0.08]), ...[-0.75, -0.25, 0.25, 0.75].map((x) => limb([x, 0.95, 0.1], [x * 0.92, 2.75, 0.34], 0.1, 0.06, 0x6b5a4c))],
]
const FLOORS: Part[][] = [
  [b(0xffffff, [0, -0.1, 0], [1.95, 0.2, 1.95])],
  [b(0xffffff, [-0.5, -0.1, 0], [0.95, 0.2, 1.95]), b(0xffffff, [0.5, -0.11, 0], [0.95, 0.2, 1.95])],
  [b(0xffffff, [0, -0.1, -0.5], [1.95, 0.2, 0.95]), b(0xffffff, [-0.5, -0.115, 0.5], [0.95, 0.2, 0.95]), b(0xffffff, [0.5, -0.095, 0.5], [0.95, 0.2, 0.95])],
]
/** Плита, расколотая лавой: ломаная трещина от края до края с ответвлениями. */
const vein = (pts: [number, number][], w: number): Part[] => pts.slice(1).map(([x, z], i) => { const [a, c] = pts[i], l = Math.hypot(x - a, z - c); return b(LAVA, [(a + x) / 2, 0.005, (c + z) / 2], [w, 0.02, l + w * 0.6], 1.1, [0, Math.atan2(x - a, z - c), 0]) })
const CRACK = [b(0x463c44, [0, -0.1, 0], [1.95, 0.2, 1.95]), ...vein([[-0.97, -0.5], [-0.55, -0.62], [-0.3, -0.2], [0.12, -0.12], [0.3, 0.32], [0.72, 0.38], [0.97, 0.72]], 0.07), ...vein([[-0.3, -0.2], [-0.42, 0.25], [-0.2, 0.55], [-0.36, 0.97]], 0.045), ...vein([[0.12, -0.12], [0.38, -0.46], [0.34, -0.97]], 0.045), ...vein([[0.72, 0.38], [0.97, 0.12]], 0.035)]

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
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  const cores: Item[] = [], walls: Item[][] = WALLS.map(() => []), floors: Item[][] = FLOORS.map(() => []), cracks: Item[] = []
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    if (!grid.isSolid(cx, cz)) {
      const r = level.rooms.find((o) => cx >= o.x && cx < o.x + o.w && cz >= o.z && cz < o.z + o.h), turn = Math.floor(rand() * 4) * Math.PI / 2
      // Возле лавы и источников пол трескается чаще.
      const hot = [...level.pools, ...level.springs].some((o) => Math.hypot(o.x - x, o.z - z) < 7)
      if (rand() < (hot ? 0.16 : 0.035)) cracks.push(item(x, z, turn, new THREE.Color().setScalar(0.8 + rand() * 0.3)))
      else floors[Math.floor(rand() * 3)].push(item(x, z, turn, new THREE.Color(r ? r.tint : 0x7a666a).lerp(new THREE.Color(0x5a5260), 0.45).multiplyScalar(0.5 + rand() * 0.28)))
      continue
    }
    let near = false
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near ||= !grid.isSolid(cx + i, cz + j)
    if (!near) continue
    const shade = new THREE.Color().setScalar(0.75 + rand() * 0.4)
    cores.push(item(x, z, 0, shade))
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (grid.isSolid(cx + dx, cz + dz)) continue
      const wx = x + dx, wz = z + dz, lit = level.torches.some((t) => Math.hypot(t.x - wx, t.z - wz) < 1.2)
      walls[lit ? 0 : [0, 0, 0, 0, 1, 2, 3, 3, 4][Math.floor(rand() * 9)]].push(item(wx, wz, Math.atan2(dx, dz), shade))
    }
  }
  instances(sculpt([b(0x3b2f35, [0, HEIGHT / 2, 0], [2, HEIGHT, 2])]), cores, 'wall')
  instances(sculpt([b(DARK, [0, 0.27, 0], [2.14, 0.54, 2.14])]), cores, 'world')
  WALLS.forEach((p, i) => instances(sculpt(p), walls[i], 'wall'))
  FLOORS.forEach((p, i) => instances(sculpt(p), floors[i], 'world'))
  instances(sculpt(CRACK), cracks, 'world')
  instances(SCONCE, level.torches.map((t) => item(t.x, t.z, t.rot)), 'wall')

  // В щелях между плитами тлеет.
  const under = new THREE.Mesh(new THREE.PlaneGeometry(grid.worldW, grid.worldH).rotateX(-Math.PI / 2), withVision(new THREE.MeshLambertMaterial({ color: 0x2a1210 }), 'world'))
  under.position.set(grid.worldW / 2, -0.06, grid.worldH / 2)
  group.add(under)
  const mat = withVision(tinted(), 'world'), models = furniture()
  const place = (geo: THREE.BufferGeometry, x: number, z: number, rot: number) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, 0, z)
    m.rotation.y = rot
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }
  for (const p of level.pools) place(lava(p.r, rand), p.x, p.z, 0)
  for (const p of level.props) place(models[p.model], p.x, p.z, p.rot)
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
