import { crowd, post, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { CRYSTAL_RADIUS, GROW, OBELISK_RADIUS, blockCells, rewards, type Collider, type Level, type Prop } from './level.ts'

/** Во сколько раз карта крупнее своего чертежа: координаты ниже даны в клетках чертежа. */
const S = 1.9 * GROW

/** Поляны: центр и радиус в клетках. */
const GLADES: [number, number, number][] = [
  [7, 38, 4.4], [17, 34, 5.2], [30, 38, 5], [42, 32, 5.2], [29, 25, 6.4], [12, 20, 6], [42, 16, 5.6], [26, 9, 6], [9, 7, 5.2],
]
/** Тропы между полянами: номера полян и ширина. */
const TRAILS: [number, number, number][] = [
  [0, 1, 2.6], [1, 2, 2.4], [2, 3, 2.4], [3, 6, 2.6], [1, 5, 2.4], [5, 4, 2.6], [4, 3, 2.4], [4, 2, 2.2], [5, 8, 2.4], [8, 7, 2.4], [7, 6, 2.6], [4, 7, 2.4],
]
/** Поляны, посреди которых стоят обелиски. */
const SACRED = [5, 6]
/** Поляна в центре карты: посреди неё портал. */
const HEART = 4
/** Деревья-великаны посреди полян: одна клетка, закрывают обзор. */
const TREES: [number, number][] = [
  [17, 36], [14, 32], [30, 35], [32, 40], [41, 34], [44, 30], [26, 22], [32, 23], [27, 28], [31, 27],
  [10, 18], [14, 22], [40, 14], [44, 18], [23, 7], [28, 11], [8, 5], [11, 9],
]
// Модель, x, z в клетках, поворот, радиус столкновения.
const PROPS: [string, number, number, number, number][] = [
  ['rock', 5, 40.5, 0.4, 1.1], ['log', 19.8, 31.5, 0.7, 0.8], ['rock', 34, 36.5, 1.2, 1.1], ['log', 27, 41, 2.6, 0.8],
  ['rock', 45.5, 34, 2, 1.1], ['log', 24.5, 26, 1.4, 0.8], ['rock', 33.6, 28, 0.2, 1.1], ['log', 9, 23.5, 0.3, 0.8],
  ['rock', 16, 17.5, 1.7, 1.1], ['log', 45, 13.6, 2.1, 0.8], ['rock', 38.4, 18, 0.9, 1.1], ['rock', 30, 6, 2.4, 1.1], ['log', 22.6, 11.6, 0.2, 0.8], ['rock', 5.6, 9, 1, 1.1],
]
export function buildJungle(): Level {
  const grid = new Grid(Math.ceil(50 * S), Math.ceil(45 * S)), rand = rng(5)
  const disc = (cx: number, cz: number, r: number) => {
    for (let j = 1; j < grid.h - 1; j++) for (let i = 1; i < grid.w - 1; i++) {
      if (Math.hypot(i + 0.5 - cx, j + 0.5 - cz) < r) grid.solid[j * grid.w + i] = 0
    }
  }
  const glades = GLADES.map(([x, z, r]) => [x * S, z * S, r * S] as const)
  for (const g of glades) disc(...g)
  for (const [a, b, w] of TRAILS) {
    const [ax, az] = glades[a], [bx, bz] = glades[b]
    const len = Math.hypot(bx - ax, bz - az)
    // Тропа слегка петляет.
    for (let t = 0; t <= len; t += 0.4) {
      const k = t / len, s = Math.sin(k * Math.PI * 2) * 2
      disc(ax + (bx - ax) * k - ((bz - az) / len) * s, az + (bz - az) * k + ((bx - ax) / len) * s, (w * S) / 2 + 0.25)
    }
  }
  for (const [x, z] of TREES) grid.fill(Math.round(x * S), Math.round(z * S))
  grid.finalize()

  const props: Prop[] = [], colliders: Collider[] = []
  for (const [model, cx, cz, rot, r] of PROPS) {
    const p = { x: cx * S * CELL, z: cz * S * CELL }
    props.push({ model, ...p, rot, scale: 1 })
    if (model === 'log') for (const k of [-1, 0, 1]) colliders.push({ x: p.x + Math.cos(rot) * k * 1.1, z: p.z - Math.sin(rot) * k * 1.1, r })
    else colliders.push({ ...p, r })
  }
  const obelisks = SACRED.map((i) => ({ x: glades[i][0] * CELL, z: glades[i][1] * CELL }))
  for (const o of obelisks) colliders.push({ ...o, r: OBELISK_RADIUS })
  // По два кристалла на поляну, на открытом месте.
  const crystals: Level['crystals'] = []
  for (const [x, z, r] of glades) {
    const start = rand() * Math.PI * 2
    for (let i = 0, put = 0; i < 24 && put < 2; i++) {
      const a = start + put * Math.PI + i * 0.26, c = { x: (x + Math.cos(a) * r * 0.6) * CELL, z: (z + Math.sin(a) * r * 0.6) * CELL }
      const open = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => !grid.isSolid(Math.floor((c.x + dx) / CELL), Math.floor((c.z + dz) / CELL)))
      if (!open || colliders.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < q.r + 2.5)) continue
      crystals.push(c)
      put++
    }
  }
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })
  const gate = { x: glades[HEART][0] * CELL, z: glades[HEART][1] * CELL }

  // Лужи: каждая — несколько пересекающихся кругов. По две на поляну и ещё на некоторых тропах.
  const wet = rng(31), puddles: Level['puddles'] = [], middles: Level['puddles'] = []
  const pour = (x: number, z: number, r: number) => {
    const clash = [...crystals, ...obelisks].some((o) => Math.hypot(o.x - x, o.z - z) < r + 3) || Math.hypot(gate.x - x, gate.z - z) < r + 5
      || middles.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 1.3 + 3) || grid.isSolid(Math.floor(x / CELL), Math.floor(z / CELL))
    if (clash) return false
    middles.push({ x, z, r })
    const turn = wet() * 6.3
    puddles.push({ x, z, r }, ...[0, 2.3, 4.1].map((a) => ({ x: x + Math.sin(turn + a) * r * 0.75, z: z + Math.cos(turn + a) * r * 0.75, r: r * (0.5 + wet() * 0.3) })))
    return true
  }
  for (const [x, z, r] of glades.slice(1)) for (let put = 0, i = 0; put < 2 && i < 60; i++) {
    const a = wet() * 6.3, d = Math.sqrt(wet()) * r * 0.75
    if (pour((x + Math.sin(a) * d) * CELL, (z + Math.cos(a) * d) * CELL, 2.8 + wet() * 1.8)) put++
  }
  TRAILS.forEach(([a, b], i) => { if (i % 2) pour((glades[a][0] + glades[b][0]) / 2 * CELL, (glades[a][1] + glades[b][1]) / 2 * CELL, 2.4 + wet()) })

  const blocked = blockCells(grid, colliders), spawn = { x: glades[0][0] * CELL, z: glades[0][1] * CELL }

  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, glades.slice(1).map(([x, z, r]) => ({ x, z, rx: r - 1.5, rz: r - 1.5, packs: 2 })), { small: 'snake', big: 'reptile', size: 29, leaders: 3 }, rand)
  // Горгона лежит у самого портала.
  post(grid, reachable(grid, blocked, spawn), enemies, { x: gate.x, z: gate.z - 7 }, 'gorgon')

  return {
    id: 'jungle', name: 'Джунгли', cleared: 'Джунгли зачищены', next: 'ship',
    reward: rewards.mage_mantle,
    grid,
    rooms: glades.map(([x, z, r], i) => ({ name: `Поляна ${i + 1}`, x: x - r, z: z - r, w: r * 2, h: r * 2, tint: 0xffffff })),
    props, torches: [], vents: [], springs: [], pools: [], gate, puddles,
    ambushes: glades.slice(1).map(([x, z, r]) => ({ x: x * CELL, z: z * CELL, r: r * CELL - 4 })),
    lamps: glades.map(([x, z, r]) => ({ x: x * CELL, z: z * CELL, radius: r * CELL * 1.9, intensity: 1.15, color: 0xffe2a0 })),
    crystals, obelisks, colliders, blocked, spawn,
    enemies,
    chests: [],
  }
}
