import { crowd, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { CRYSTAL_RADIUS, OBELISK_RADIUS, blockCells, type Collider, type Lamp, type Level, type Prop, type Room } from './level.ts'

/**
 * Улицы: x, z, w, h в клетках. Проспект с запада на восток упирается в площадь, вокруг неё идёт кольцо улиц.
 * Площадь отделена домами, войти можно только через ворота.
 */
const STREETS: (Room & { packs: number })[] = [
  { name: 'Западный проспект', x: 3, z: 33, w: 26, h: 10, tint: 0x5b6270, packs: 2 },
  { name: 'Рыночная', x: 29, z: 10, w: 9, h: 56, tint: 0x5e6070, packs: 8 },
  { name: 'Северная', x: 38, z: 10, w: 44, h: 9, tint: 0x5a6474, packs: 6 },
  { name: 'Южная', x: 38, z: 57, w: 44, h: 9, tint: 0x625e70, packs: 6 },
  { name: 'Портовая', x: 82, z: 10, w: 9, h: 56, tint: 0x5a6270, packs: 8 },
  { name: 'Восточный проспект', x: 91, z: 33, w: 27, h: 10, tint: 0x605f6c, packs: 4 },
  { name: 'Двор закусочных', x: 52, z: 3, w: 16, h: 7, tint: 0x6a6066, packs: 2 },
]
const PLAZA: Room = { name: 'Площадь', x: 43, z: 24, w: 34, h: 28, tint: 0x646a78 }
/** Проёмы, перекрытые воротами: клетки проёма и клетки самих створок. */
const GATES = [
  { arch: [38, 35, 5, 6], leaf: [40, 35, 1, 6] },
  { arch: [77, 35, 5, 6], leaf: [79, 35, 1, 6] },
] as const
/** Рекламные башни на площади: за ними можно укрыться от пушки робота. */
const TOWERS: [number, number][] = [[51, 31], [67, 31], [51, 43], [67, 43]]
/** Двери: клетка стены по длинной стороне и сторона, куда они смотрят (N — в северной стене, W — в западной). Другие стены камера «срезает». */
const DOORS: [number, number, 'N' | 'W'][] = [
  [17, 33, 'N'], [29, 21, 'W'], [29, 54, 'W'], [44, 10, 'N'], [74, 10, 'N'], [47, 57, 'N'], [71, 57, 'N'], [82, 26, 'W'], [82, 50, 'W'], [105, 33, 'N'],
]
const BARRACKS: [number, number, 'N' | 'W'][] = [[50, 24, 'N'], [70, 24, 'N'], [43, 29, 'W'], [43, 47, 'W']]
/** Люки с турелями на улицах и по краям площади, в клетках. */
const TURRETS: [number, number][] = [[25, 38], [33.5, 14.5], [33.5, 61.5], [60, 14.5], [60, 61.5], [86.5, 14.5], [86.5, 61.5], [96, 38], [111, 36],
  [16, 36], [33.5, 26], [33.5, 50], [46, 14.5], [74, 14.5], [46, 61.5], [74, 61.5], [86.5, 30], [104, 40]]
const CORNERS: [number, number][] = [[47, 28], [73, 28], [47, 48], [73, 48], [60, 28], [60, 48], [46, 43], [74, 33]]
const OBELISKS: [number, number][] = [[60, 5.5], [115, 38]]
/** Цвета неона. */
export const NEON = [0xff2f8e, 0x20e0ff, 0xb04dff, 0xffa52a, 0x3dff9a, 0xff4a3a, 0x4a7dff]

/** Круги столкновений обстановки: [dx, dz, r] в координатах модели; car стоит вдоль +z, остальное — спиной к стене. */
const FURNITURE: Record<string, [number, number, number][]> = {
  car: [[0, -1.2, 1], [0, 0, 1], [0, 1.2, 1]],
  vending: [[0, 0, 0.6]],
  dumpster: [[-0.5, 0, 0.7], [0.5, 0, 0.7]],
  stall: [[-1, 0, 0.9], [0, 0, 0.9], [1, 0, 0.9]],
  barrier: [[-0.9, 0, 0.5], [0, 0, 0.5], [0.9, 0, 0.5]],
  lamppost: [[0, 0, 0.3]],
}

export function buildCity(): Level {
  const grid = new Grid(121, 69), rand = rng(2077)
  for (const r of [...STREETS, PLAZA]) grid.carve(r.x, r.z, r.w, r.h)
  for (const g of GATES) grid.carve(...(g.arch as unknown as [number, number, number, number]))
  for (const [x, z] of TOWERS) grid.fill(x, z, 2, 2)
  grid.finalize()

  const at = (x: number, z: number) => ({ x: x * CELL, z: z * CELL })
  const colliders: Collider[] = [], props: Prop[] = [], lamps: Lamp[] = []
  const boss = at(PLAZA.x + PLAZA.w / 2, PLAZA.z + PLAZA.h / 2), spawn = at(7, 38)
  const door = ([x, z, side]: [number, number, 'N' | 'W'], arena: boolean) => ({ ...(side === 'N' ? at(x + 1, z) : at(x, z + 1)), rot: side === 'N' ? 0 : Math.PI / 2, arena })
  const doors: Level['doors'] = [...DOORS.map((d) => door(d, false)), ...BARRACKS.map((d) => door(d, true))]
  const turrets = [...TURRETS, ...CORNERS].map(([x, z]) => at(x, z))
  const obelisks = OBELISKS.map(([x, z]) => at(x, z))
  for (const o of obelisks) colliders.push({ ...o, r: OBELISK_RADIUS })
  const crystals = ([[5.2, 41.5], [27.5, 34.5], [36.5, 23], [30.5, 45], [50, 17.5], [70, 11.5], [50, 64.5], [70, 58.5], [89.5, 24], [83.5, 54], [100, 41.5], [116.5, 34.5], [53.5, 4.5], [59.5, 25.5], [60.5, 50.5], [44.5, 38], [75.5, 38]] as [number, number][]).map(([x, z]) => at(x, z))
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })

  // Свободно ли место: не загораживаем двери, люки, ворота и старт.
  const arches = GATES.map((g) => at(g.arch[0] + g.arch[2] / 2, g.arch[1] + g.arch[3] / 2))
  const clear = (x: number, z: number, r: number) => !doors.some((d) => Math.hypot(d.x + Math.sin(d.rot) * 3 - x, d.z + Math.cos(d.rot) * 3 - z) < 4.6 + r)
    && !turrets.some((t) => Math.hypot(t.x - x, t.z - z) < 2.8 + r) && !arches.some((g) => Math.hypot(g.x - x, g.z - z) < 10 + r)
    && !colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 1.2) && Math.hypot(spawn.x - x, spawn.z - z) > 6
  const put = (model: string, x: number, z: number, rot: number) => {
    const c = Math.cos(rot), s = Math.sin(rot), list = FURNITURE[model].map(([dx, dz, r]) => ({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r }))
    // У лотков, автоматов и фонарей за спиной должна быть стена, а не перекрёсток.
    if (model !== 'car' && model !== 'barrier' && ![-1, 1].every((k) => grid.isSolid(Math.floor((x - s * 1.6 + c * k) / CELL), Math.floor((z - c * 1.6 - s * k) / CELL)))) return false
    if (!list.every((q) => clear(q.x, q.z, q.r))) return false
    colliders.push(...list)
    props.push({ model, x, z, rot, scale: 1 })
    return true
  }
  // Вдоль обочин: с одной стороны, под вывесками, — лотки и автоматы, с другой — фонари; машины стоят у проезжей части.
  for (const r of STREETS) {
    const wide = r.w > r.h, long = wide ? r.w : r.h, across = wide ? r.h : r.w
    const spot = (along: number, side: number) => (wide ? at(r.x + along, r.z + side) : at(r.x + side, r.z + along))
    const face = wide ? 0 : Math.PI / 2
    if (across < 8) continue
    for (let k = 2.5 + rand() * 2; k < long - 2; k += 5.5 + rand() * 2.5) {
      // Столб стоит ровно посреди клетки: тогда и враги обходят его, а не упираются.
      const c = Math.floor(k) + 0.5, p = spot(c, across - 0.5)
      if (put('lamppost', p.x, p.z, face + Math.PI)) { const l = spot(c, across - 1.3); lamps.push({ ...l, radius: 15, intensity: 1.15, color: 0xcfe0ff }) }
    }
    for (let k = 1.5 + rand() * 3; k < long - 2; k += 3.5 + rand() * 4) {
      const roll = rand(), model = roll < 0.34 ? 'vending' : roll < 0.62 ? 'dumpster' : 'stall', p = spot(k, model === 'stall' ? 0.75 : 0.45)
      put(model, p.x, p.z, face)
    }
    for (const side of [2.35, across - 2.35]) for (let k = 4 + rand() * 5; k < long - 3; k += 7 + rand() * 8) {
      const p = spot(k, side)
      put(rand() < 0.75 ? 'car' : 'barrier', p.x, p.z, (wide ? Math.PI / 2 : 0) + (rand() - 0.5) * 0.14)
    }
  }
  for (const [x, z, q] of [[57, 29, 0], [63.5, 47, 0], [54.5, 38, 1], [65.5, 38, 1], [48, 34, 1], [72, 42, 1], [57, 47, 0], [63.5, 29, 0]]) { const p = at(x, z); put('barrier', p.x, p.z, (q * Math.PI) / 2) }

  // Вывески на стенах, которые видит камера: от каждой падает цветной свет.
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    if (grid.isSolid(cx, cz)) continue
    for (const [dx, dz] of [[0, -1], [-1, 0]]) {
      const flat = [-1, 0, 1].every((k) => grid.isSolid(cx + dx + (dz ? k : 0), cz + dz + (dx ? k : 0)))
      const x = (cx + 0.5 + dx * 0.5) * CELL, z = (cz + 0.5 + dz * 0.5) * CELL
      if (!flat || lamps.some((l) => l.rot !== undefined && Math.hypot(l.x - x, l.z - z) < 9.5) || doors.some((d) => Math.hypot(d.x - x, d.z - z) < 4.5)) continue
      lamps.push({ x: x - dx * 0.5, z: z - dz * 0.5, rot: Math.atan2(-dx, -dz), radius: 17, intensity: 1.5, color: NEON[Math.floor(rand() * NEON.length)], ...(rand() < 0.12 ? { broken: true } : {}) })
    }
  }
  // Башни на площади светятся со всех сторон.
  for (const [i, [x, z]] of TOWERS.entries()) lamps.push({ ...at(x + 2.6, z + 2.6), radius: 16, intensity: 1.5, color: NEON[i] })

  const blocked = blockCells(grid, colliders)
  const dens = STREETS.map((r) => ({ x: r.x + r.w / 2, z: r.z + r.h / 2, rx: r.w / 2 - 1.5, rz: r.h / 2 - 1.5, packs: r.packs }))
  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, dens, { small: 'trooper', big: 'sergeant', size: 8, leaders: 1 }, rand)
  // Рядом с люком и перед дверью никто не стоит.
  const guests = enemies.filter((e) => !turrets.some((t) => Math.hypot(t.x - e.x, t.z - e.z) < 2))
  for (const t of turrets) guests.push({ ...t, kind: 'turret' })
  guests.push({ ...boss, kind: 'tank' })
  if (!reachable(grid, blocked, spawn)[Math.floor(boss.z / CELL) * grid.w + Math.floor(boss.x / CELL)]) throw new Error('На площадь нельзя попасть')

  return {
    id: 'city', name: 'Неоновая улица', cleared: 'Город свободен', next: 'hive',
    grid, rooms: [...STREETS, PLAZA], props, torches: [], lamps, vents: [], crystals, obelisks, springs: [], pools: [], ambushes: [], puddles: [], gate: null, colliders, blocked, spawn, enemies: guests, chests: [],
    doors, barriers: GATES.map((g) => { const [x, z, w, h] = g.leaf; return { x, z, w, h } }), arena: PLAZA,
  }
}
