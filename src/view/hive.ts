import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { CELL } from '../sim/grid.ts'
import type { Level } from '../sim/level.ts'
import { withVision, type Paint } from './materials.ts'
import { Art, FLOOR_H, FLOOR_W, tones } from './paint.ts'
import { buildFloor } from './stage.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const HEIGHT = 3.2
/** Сторона участка карты, который рисуется целиком, в метрах. */
const TILE = 28
type V = [number, number, number]
type Item = { m: THREE.Matrix4; c: THREE.Color }
const ball = new THREE.IcosahedronGeometry(1, 1), stone = new THREE.IcosahedronGeometry(1), STEM = 0x3f3350, LEAF = 0x2c4a48, BONE = 0xb7a384
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: ball, color, at, scale, glow, rot })
const round = (n: number, f: (s: number, c: number, i: number) => Part[]) => Array.from({ length: n }, (_, i) => f(Math.sin((i / n) * 6.283), Math.cos((i / n) * 6.283), i)).flat()

/** Светящиеся растения; цвета те же, что у их света в sim/hive.ts. */
const FLORA: Record<string, THREE.BufferGeometry> = {
  // Высокий стебель со свисающей каплей.
  bulb: sculpt([
    limb([0, 0, 0], [0.1, 1.3, 0], 0.17, 0.1, STEM, 0, 6), limb([0.1, 1.3, 0], [0.45, 2.3, 0.1], 0.1, 0.07, STEM, 0, 6), limb([0.45, 2.3, 0.1], [0.95, 2.45, 0.2], 0.07, 0.04, STEM), limb([0.95, 2.45, 0.2], [1.05, 2.2, 0.22], 0.04, 0.03, STEM),
    b(0x35d8ff, [1.06, 1.85, 0.22], [0.28, 0.4, 0.28], 1.7), b(0xc8f8ff, [1.06, 1.72, 0.22], [0.14, 0.2, 0.14], 2), b(STEM, [1.06, 2.16, 0.22], [0.2, 0.12, 0.2]),
    limb([0.1, 1.3, 0], [-0.4, 1.95, -0.2], 0.06, 0.04, STEM), b(0x35d8ff, [-0.42, 2.02, -0.21], [0.14, 0.18, 0.14], 1.7),
    ...round(6, (s, c) => [limb([0, 0.05, 0], [s * 0.55, 0.42, c * 0.55], 0.09, 0.08, LEAF, 0, 3), limb([s * 0.55, 0.42, c * 0.55], [s * 1.05, 0.12, c * 1.05], 0.08, 0.004, LEAF, 0, 3)]),
  ]),
  // Семейка грибов.
  caps: sculpt(([[0, 0, 1.55, 0.72], [0.65, 0.35, 0.95, 0.46], [-0.55, 0.42, 0.7, 0.38], [0.1, -0.62, 0.55, 0.32], [-0.62, -0.3, 1.1, 0.42]] as const).flatMap(([x, z, h, r]) => [
    limb([x, 0, z], [x * 1.12, h, z * 1.12], r * 0.22, r * 0.15, 0x8c7a9c, 0.12, 6), b(0x5b2f86, [x * 1.12, h + r * 0.1, z * 1.12], [r, r * 0.42, r], 0.55), b(0xc48bff, [x * 1.12, h - r * 0.06, z * 1.12], [r * 0.86, r * 0.2, r * 0.86], 1.7),
    ...[0, 1, 2, 3].map((i) => b(0xd9b0ff, [x * 1.12 + Math.sin(i * 1.7 + h) * r * 0.55, h + r * 0.42, z * 1.12 + Math.cos(i * 1.7 + h) * r * 0.55], [r * 0.11, r * 0.07, r * 0.11], 1.8)),
  ])),
  // Куст изогнутых лезвий с горящими кончиками.
  fronds: sculpt(round(9, (s, c, i) => { const k = 0.8 + (i % 3) * 0.28; return [limb([s * 0.1, 0, c * 0.1], [s * 0.4 * k, 0.95 * k, c * 0.4 * k], 0.08, 0.07, LEAF, 0.05, 4), limb([s * 0.4 * k, 0.95 * k, c * 0.4 * k], [s * 0.85 * k, 1.5 * k, c * 0.85 * k], 0.07, 0.045, 0x2f8a52, 0.6, 4), limb([s * 0.85 * k, 1.5 * k, c * 0.85 * k], [s * 1.25 * k, 1.45 * k, c * 1.25 * k], 0.045, 0.008, 0x5dff7a, 1.9, 4)] })),
  // Лопнувшие стручки с янтарным соком.
  pods: sculpt(([[0, 0, 0.62], [0.72, 0.2, 0.42], [-0.6, 0.38, 0.46], [0.15, -0.68, 0.36], [-0.45, -0.5, 0.3]] as const).flatMap(([x, z, r]) => [
    b(0x5a3a34, [x, r * 0.7, z], [r, r * 1.05, r]), b(0xffa02e, [x, r * 1.35, z], [r * 0.62, r * 0.55, r * 0.62], 1.5), b(0xffe0a0, [x, r * 1.6, z], [r * 0.36, r * 0.36, r * 0.36], 1.9),
    ...round(5, (s, c) => [limb([x + s * r * 0.8, r * 1.05, z + c * r * 0.8], [x + s * r * 1.15, r * 2, z + c * r * 1.15], r * 0.26, 0.01, 0x7a4a3c, 0, 4)]),
  ])),
  // Мясистая трубка с венцом щупалец.
  anemone: sculpt([
    limb([0, 0, 0], [0, 0.95, 0], 0.5, 0.36, 0x6a2f4c, 0.05, 8), b(0xff4f9a, [0, 0.98, 0], [0.3, 0.1, 0.3], 1.6), b(0x4a2238, [0, 0.05, 0], [0.7, 0.2, 0.7]),
    ...round(10, (s, c, i) => { const h = 0.35 + (i % 2) * 0.25; return [limb([s * 0.32, 0.92, c * 0.32], [s * 0.62, 1.1 + h, c * 0.62], 0.075, 0.05, 0xa33f70, 0.45, 4), limb([s * 0.62, 1.1 + h, c * 0.62], [s * 0.72, 1.45 + h, c * 0.72], 0.05, 0.02, 0xff7ab4, 1.7, 4), b(0xffb0d4, [s * 0.72, 1.47 + h, c * 0.72], [0.06, 0.06, 0.06], 2)] }),
  ]),
}

const RESIN = tones(325, 0.045, 6, 0.2, 0.52, 290, 350), CREEP = tones(345, 0.09, 7, 0.22, 0.62, 300, 20)
/** Застывшая смола: вздутые соты с бликом. */
const CRUST = (() => {
  const art = new Art(FLOOR_W, FLOOR_H, 21), W = 16, H = 12
  art.each((x, y) => {
    // Ближайший центр соты и второй по близости: между ними шов.
    let one = 1e9, two = 1e9, dx = 0, dy = 0, id = 0
    const cy = Math.floor(y / H)
    for (let j = cy - 1; j <= cy + 1; j++) for (let i = Math.floor(x / W) - 1; i <= Math.floor(x / W) + 1; i++) {
      const a = ((i % 24) + 24) % 24, b = ((j % 24) + 24) % 24, h = Math.abs(Math.sin(a * 12.9 + b * 78.2) * 43758.5) % 1, h2 = Math.abs(Math.sin(a * 39.3 + b * 11.1) * 24634.6) % 1
      const px = (i + 0.5 + (j % 2 ? 0.5 : 0) + (h - 0.5) * 0.5) * W, py = (j + 0.5 + (h2 - 0.5) * 0.5) * H, d = Math.hypot(x - px, (y - py) * 1.3)
      if (d < one) { two = one; one = d; dx = x - px; dy = y - py; id = h } else if (d < two) two = d
    }
    const seam = two - one, base = id < 0.25 ? 1 : id > 0.8 ? 3 : 2
    art.set(x, y, RESIN[seam < 1.7 ? 0 : dy > 1.5 && seam < 4 ? base + 1 : dx < -1 && dy > 1 && Math.hypot(dx + 3, dy - 3) < 1.5 ? base + 2 : dy < -2 && seam < 4 ? base - 1 : base])
  })
  return art.tex()
})()
/** Живая плоть: жилы и поры поверх ровного мяса. */
const FLESH = (() => {
  const art = new Art(FLOOR_W, FLOOR_H, 22)
  art.each((x, y) => art.set(x, y, CREEP[2]))
  for (let i = 0; i < 420; i++) { const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), w = 4 + Math.floor(art.rand() * 12); for (let j = 0; j < w / 3; j++) { const q = Math.round((w / 2) * Math.sqrt(1 - (j / (w / 3)) ** 2)); art.rect(x - q, y + j, q * 2, 1, CREEP[i % 2 ? 3 : 1]) } }
  for (let i = 0; i < 130; i++) { const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), seed = art.rand() < 0.5 ? 0.3 : 0.7; let a = x, b = y; for (let k = 0; k < 26; k++) { art.set(a, b, CREEP[5]); art.set(a, b - 1, CREEP[0]); if (art.rand() < seed) a++; else b += art.rand() < 0.5 ? 1 : -1 } }
  for (let i = 0; i < 260; i++) art.stamp(Math.floor(art.rand() * FLOOR_W), Math.floor(art.rand() * FLOOR_H), i % 3 ? ['.aa.', 'akkb', '.bb.'] : ['aa', 'bb'], { a: CREEP[5], b: CREEP[1], k: 0x1a0a16 })
  const edge = new Art(1, 1, 23)
  art.each((x, y) => art.alpha(x, y, 0.5 + 0.3 * Math.sin(x * 0.9 + Math.sin(y * 0.7) * 2) + (edge.rand() - 0.5) * 0.3))
  return art.tex()
})()
/** Складки мяса на стенах; цвет даёт сам нарост. */
const FOLDS = (() => {
  const art = new Art(96, 72, 24), g = (k: number) => Math.round(k * 255) * 0x10101
  art.each((x, y) => art.set(x, y, g(0.7)))
  for (let i = 0; i < 46; i++) { const x = Math.floor(art.rand() * 96), y = Math.floor(art.rand() * 72), w = 7 + Math.floor(art.rand() * 9); for (let k = 0; k < w; k++) { const up = Math.round(Math.sin((k / w) * Math.PI) * 2.4); art.set(x + k, y + up, g(1)); art.set(x + k, y + up - 1, g(0.85)); art.set(x + k, y + up - 2, g(0.4)) } }
  for (let i = 0; i < 30; i++) art.stamp(Math.floor(art.rand() * 96), Math.floor(art.rand() * 72), ['.a.', 'akb', '.b.'], { a: g(1), b: g(0.5), k: g(0.2) })
  return art.tex()
})()
const folds: Paint = { mode: 'floor', tex: FOLDS }

/** Улей: живые стены, жилы на полу и растения, которые светят вместо ламп. */
export function buildHiveView(level: Level): THREE.Group {
  const group = new THREE.Group(), { grid } = level, rand = rng(31), q = new THREE.Quaternion(), e = new THREE.Euler()
  const item = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color, tilt = 0): Item => {
    q.setFromEuler(e.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt))
    return { m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), c }
  }
  const instances = (geo: THREE.BufferGeometry, list: Item[], mat: THREE.Material) => {
    // По участкам: те, что за краем экрана, видеокарта не рисует.
    const tiles = new Map<string, Item[]>()
    for (const o of list) { const k = `${Math.floor(o.m.elements[12] / TILE)},${Math.floor(o.m.elements[14] / TILE)}`; tiles.set(k, [...(tiles.get(k) ?? []), o]) }
    for (const part of tiles.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, part.length)
      part.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c) })
      mesh.computeBoundingSphere()
      group.add(mesh)
    }
  }
  const flesh = (light: number) => new THREE.Color().setHSL(0.86 + rand() * 0.09, 0.2 + rand() * 0.16, (0.19 + rand() * 0.08) * light), white = () => new THREE.Color().setScalar(0.75 + rand() * 0.45)
  const low: Item[] = [], high: Item[] = [], ribs: Item[] = [], sores: Item[] = [], pillars: Item[] = [], veins: Item[] = [], sprouts: Item[] = [], pebbles: Item[] = []
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
    let open = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && !grid.isSolid(cx + i, cz + j)) open++
    const spot = () => [x + (rand() - 0.5) * 1.8, z + (rand() - 0.5) * 1.8] as const
    if (!grid.isSolid(cx, cz)) {
      if (rand() < 0.16) veins.push(item(x, 0.01, z, 1, 1, 1, white()))
      if (open < 8 && rand() < 0.5) { const [px, pz] = spot(), s = 0.5 + rand() * 0.7; sprouts.push(item(px, 0, pz, s, s, s, new THREE.Color([0x35d8ff, 0xa85cff, 0x5dff7a, 0xff4f9a][Math.floor(rand() * 4)]))) }
      for (let i = 0; i < 2; i++) if (rand() < 0.35) { const [px, pz] = spot(), s = 0.08 + rand() * 0.16; pebbles.push(item(px, s * 0.3, pz, s, s * 0.7, s, flesh(1.7), 1)) }
      continue
    }
    if (!open) continue
    if (open === 8) { pillars.push(item(x, 0, z, 1, 1, 1, white())); continue }
    // Низ стены остаётся, даже когда верх срезан ради обзора.
    for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) low.push(item(x + dx + (rand() - 0.5) * 0.3, 0.05, z + dz + (rand() - 0.5) * 0.3, 0.86, 0.56, 0.86, flesh(1), 0.3))
    for (let i = 0; i < 6; i++) { const k = i / 5, r = 0.85 + rand() * 0.4; high.push(item(x + (rand() - 0.5) * 1.1, 0.7 + k * (HEIGHT - 1.1) + rand() * 0.25, z + (rand() - 0.5) * 1.1, r, r * 0.72, r, flesh(1.05 + k * 0.5), 0.9)) }
    if (rand() < 0.3) ribs.push(item(x, 0.4, z, 1, 0.9 + rand() * 0.4, 1, white(), 0.5))
    if (rand() < 0.22) sores.push(item(x, 0.7 + rand() * 1.6, z, 1, 1, 1, new THREE.Color(rand() < 0.6 ? 0x8dff4a : 0xffa02e)))
  }
  const rough = (kind: 'wall' | 'world') => withVision(new THREE.MeshLambertMaterial(), kind, { paint: folds })
  instances(ball, low, rough('world'))
  instances(ball, high, rough('wall'))
  // Костяные дуги торчат из стен.
  instances(sculpt([limb([-0.2, 0, 0.7], [0, 1.5, 1.15], 0.17, 0.13, BONE), limb([0, 1.5, 1.15], [0.1, 2.7, 0.7], 0.13, 0.02, BONE), limb([0.3, 0, -0.7], [0.1, 1.4, -1.15], 0.15, 0.11, BONE), limb([0.1, 1.4, -1.15], [0, 2.5, -0.75], 0.11, 0.02, BONE)]), ribs, withVision(tinted(), 'wall'))
  instances(sculpt(round(4, (s, c, i) => [{ geo: ball, color: 0xffffff, at: [s * 1.12, (i % 2) * 0.35, c * 1.12], scale: [0.17, 0.2, 0.17], glow: 0.9 }])), sores, withVision(tinted(), 'wall'))
  // Столбы: сросшиеся наплывы с костяными кольцами.
  instances(sculpt([
    ...[0, 1, 2, 3, 4].map((i) => b([0x4d3547, 0x5c3f52][i % 2], [Math.sin(i * 2.1) * 0.12, 0.25 + i * 0.68, Math.cos(i * 2.1) * 0.12], [1.12 - 0.11 * Math.min(i, 4 - i) * 1.6, 0.56, 1.12 - 0.11 * Math.min(i, 4 - i) * 1.6])),
    ...round(5, (s, c) => [limb([s * 1.05, 0, c * 1.05], [s * 0.85, 1.7, c * 0.85], 0.13, 0.09, 0x7a4a58), limb([s * 0.85, 1.7, c * 0.85], [s * 1.02, 3.1, c * 1.02], 0.09, 0.1, 0x7a4a58)]),
  ]), pillars, withVision(tinted(), 'wall'))
  instances(sculpt([
    limb([-1, 0, -0.4], [-0.3, 0.03, 0.1], 0.07, 0.1, 0x4a2a3c), limb([-0.3, 0.03, 0.1], [0.35, 0.02, -0.15], 0.1, 0.08, 0x4a2a3c), limb([0.35, 0.02, -0.15], [1, 0, 0.35], 0.08, 0.05, 0x4a2a3c),
    limb([-0.3, 0.03, 0.1], [-0.1, 0, 0.95], 0.07, 0.03, 0x43273a), limb([0.35, 0.02, -0.15], [0.5, 0, -0.95], 0.06, 0.03, 0x43273a),
  ]), veins, withVision(tinted(), 'world'))
  // Мелкая светящаяся поросль у стен: сама видна, но вокруг не освещает.
  instances(sculpt(([[0, 0, 0.42], [0.2, 0.12, 0.28], [-0.16, 0.18, 0.33], [0.05, -0.22, 0.22]] as const).flatMap(([x, z, h]) => [limb([x, 0, z], [x * 1.3, h, z * 1.3], 0.025, 0.018, 0x555555, 0, 3), { geo: ball, color: 0xffffff, at: [x * 1.3, h, z * 1.3] as V, scale: [0.06, 0.075, 0.06] as V, glow: 1.1 }])), sprouts, withVision(tinted(), 'world'))
  instances(stone, pebbles, rough('world'))

  buildFloor(group, grid, { mode: 'floor', tex: CRUST, alt: FLESH, mix: '(0.42 + 0.3 * sin(vWPos.x * 0.27 + sin(vWPos.z * 0.21) * 1.9) + 0.3 * sin(vWPos.z * 0.33 + sin(vWPos.x * 0.17) * 2.3))' }, undefined, (cx, cz) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!grid.isSolid(cx + i, cz + j)) return true; return false })

  const mat = withVision(tinted(), 'world')
  for (const o of level.props) {
    const m = new THREE.Mesh(FLORA[o.model], mat)
    m.position.set(o.x, 0, o.z)
    m.rotation.y = o.rot
    m.scale.setScalar(o.scale)
    group.add(m)
  }
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
