import { NEON } from './city.ts'
import { post, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { PLANTS } from './hive.ts'
import { CRYSTAL_RADIUS, OBELISK_RADIUS, PROP_COLLIDERS, SPRING_RADIUS, blockCells, type Collider, type EnemyKind, type Hall, type Lamp, type Level, type Prop, type Torch } from './level.ts'

/**
 * Семь залов подряд, x, z, w, h в клетках. Первый ряд идёт с запада на восток, второй — обратно, под ними большой квадратный зал.
 * Каждый похож на один из пройденных уровней.
 */
const HALLS: Hall[] = [
  { name: 'Зал костей', x: 18, z: 6, w: 30, h: 22, tint: 0x7d8590, look: 'dungeon' },
  { name: 'Болото', x: 53, z: 6, w: 30, h: 22, tint: 0xffffff, look: 'jungle' },
  { name: 'Трюм', x: 88, z: 6, w: 30, h: 22, tint: 0x86a09a, look: 'ship' },
  { name: 'Пекло', x: 88, z: 34, w: 30, h: 22, tint: 0x84545a, look: 'hell' },
  { name: 'Неоновый двор', x: 45, z: 32, w: 38, h: 26, tint: 0x646a78, look: 'city' },
  { name: 'Гнездовье', x: 10, z: 34, w: 30, h: 22, tint: 0x5a4664, look: 'hive' },
  { name: 'Мастерская', x: 14, z: 62, w: 40, h: 40, tint: 0xa9c4dc, look: 'gauntlet' },
]
/** Проходы и площадка у входа. */
const PASSAGES: [number, number, number, number][] = [
  [3, 12, 10, 10], [13, 14, 5, 6], [48, 14, 5, 6], [83, 14, 5, 6],
  [118, 14, 11, 6], [123, 14, 6, 34], [118, 42, 5, 6],
  [83, 42, 5, 6], [40, 42, 5, 6],
  [3, 42, 7, 6], [3, 42, 6, 43], [9, 79, 5, 6],
]
/** Створки ворот: столбец x и верхняя клетка z; ширина прохода — 6 клеток. Ворота номер i ведут в зал i. */
const GATES: [number, number][] = [[15, 14], [50, 14], [85, 14], [120, 42], [85, 42], [42, 42], [11, 79]]
/** Какой участок карты в каком стиле построен. Граница проходит по воротам. */
const ZONES: NonNullable<Level['zones']> = [
  { x: 0, z: 0, w: 51, h: 30, hall: 0 }, { x: 51, z: 0, w: 35, h: 30, hall: 1 }, { x: 86, z: 0, w: 46, h: 30, hall: 2 },
  { x: 121, z: 30, w: 11, h: 30, hall: 2 }, { x: 85, z: 30, w: 36, h: 30, hall: 3 }, { x: 42, z: 30, w: 43, h: 30, hall: 4 },
  { x: 0, z: 30, w: 42, h: 30, hall: 5 }, { x: 0, z: 60, w: 12, h: 45, hall: 5 }, { x: 12, z: 60, w: 120, h: 45, hall: 6 },
]
/** Колонны: x, z от угла зала, сторона в клетках. */
const PILLARS: [number, number, number][][] = [
  [[5, 5, 1], [24, 5, 1], [5, 16, 1], [24, 16, 1], [9, 10, 2], [19, 10, 2]],
  [[6, 5, 1], [22, 4, 1], [8, 16, 1], [24, 15, 1], [18, 17, 1], [13, 4, 1]],
  [4, 9, 14, 19, 24].flatMap((x) => [3, 8, 13, 18].map((z): [number, number, number] => [x + (z % 2), z, 1])).filter(([x, z]) => Math.hypot(x - 14.5, z - 10.5) > 3.5),
  [[7, 5, 2], [21, 5, 2], [7, 15, 2], [21, 15, 2]],
  [[9, 6, 2], [27, 6, 2], [9, 18, 2], [27, 18, 2]],
  [[14, 6, 1], [15, 15, 1], [9, 10, 1], [21, 11, 1]],
  [[9, 9, 2], [29, 9, 2], [9, 29, 2], [29, 29, 2]],
]
/** Кто ждёт в залах. Мини-боссы и источники расставлены ниже. */
const CROWDS: Partial<Record<EnemyKind, number>>[] = [
  { goblin: 30, skeleton: 170 },
  { reptile: 34, snake: 136 },
  { spitter: 14, xeno: 22, spider: 124 },
  { imp: 50, knight: 100 },
  { sergeant: 10, trooper: 60 },
  { quill: 12, gnawer: 170 },
  {},
]
/** Мини-боссы: кто и где, в клетках от угла зала. */
const CHIEFS: [EnemyKind, number, number][][] = [
  [],
  [['gorgon', 22, 11], ['gorgon', 17, 4], ['gorgon', 17, 18]],
  [['brute', 8, 5], ['brute', 21, 5], ['brute', 4, 11], ['brute', 25, 11], ['brute', 8, 16], ['brute', 21, 16]],
  [['arachnid', 5, 11], ['arachnid', 11, 4], ['arachnid', 11, 18], ['arachnid', 20, 4], ['arachnid', 20, 18]],
  [['tank', 13, 13]],
  [['hulk', 5, 11], ['hulk', 14, 3], ['hulk', 14, 19]],
  [['santa', 20, 20], ['tank', 31, 20], ['gorgon', 20, 7], ['gorgon', 20, 33], ['hulk', 13, 13], ['hulk', 27, 13], ['hulk', 13, 27], ['hulk', 27, 27]],
]
/** Люки с турелями и двери подкреплений пятого зала, в клетках от его угла. */
const TURRETS: [number, number][] = [[4, 3], [13, 3], [25, 3], [34, 3], [4, 22], [13, 22], [25, 22], [34, 22], [3, 8], [3, 18], [35, 8], [35, 18], [19, 6], [19, 20], [14, 10], [24, 10], [14, 16], [24, 16]]
const BARRACKS: [number, number, 'N' | 'W'][] = [[2, 0, 'N'], [8, 0, 'N'], [14, 0, 'N'], [22, 0, 'N'], [28, 0, 'N'], [34, 0, 'N'], [0, 4, 'W'], [0, 19, 'W']]
const NESTS: [number, number][] = [[8, 5.5], [21.5, 5.5], [8, 16.5], [21.5, 16.5]]
const LAVA: [number, number, number][] = [[4, 5, 2.6], [15, 5, 3], [26, 11, 2.8], [15, 17, 3], [4, 17.5, 2.6]]
const PUDDLES: [number, number, number][] = [[5, 11, 3.4], [11, 7, 3], [10, 15, 3.6], [20, 8, 3.6], [20.5, 14.5, 3.2], [26, 11, 2.8], [26, 19, 3], [3.5, 19, 2.8]]
/** Растения шестого зала и прохода за ним. */
const FLORA: [string, number, number][] = [
  ['bulb', 1.2, 3], ['caps', 5, 0.9], ['fronds', 11, 1], ['pods', 18, 0.9], ['anemone', 25, 1], ['bulb', 28.8, 6], ['fronds', 28.8, 17], ['caps', 25, 21], ['pods', 18, 21.1], ['bulb', 11, 21], ['anemone', 4, 21.1], ['caps', 1.1, 17],
  ['bulb', -6.2, 9], ['pods', -1.9, 16.5], ['caps', -6.3, 24], ['fronds', -1.9, 31], ['anemone', -6.3, 38], ['bulb', -6.2, 48],
]
/** Ёлки последнего зала. */
const TREES: [number, number][] = [[4, 4], [36, 4], [4, 36], [36, 36], [20, 3], [3, 28], [37, 20], [20, 37]]
const GARLAND = [0xff3a3a, 0x3dff7a, 0xffc23a, 0x4a9dff]

/** Последний уровень: семь залов, в каждом толпа, которая сразу бросается на героя. */
export function buildGauntlet(): Level {
  const grid = new Grid(132, 105), rand = rng(2512)
  for (const r of [...HALLS.map((h): [number, number, number, number] => [h.x, h.z, h.w, h.h]), ...PASSAGES]) grid.carve(...r)
  HALLS.forEach((h, i) => { for (const [x, z, s] of PILLARS[i]) grid.fill(h.x + x, h.z + z, s, s) })
  grid.finalize()

  const at = (hall: number, x: number, z: number) => ({ x: (HALLS[hall].x + x) * CELL, z: (HALLS[hall].z + z) * CELL })
  const middle = (i: number) => at(i, HALLS[i].w / 2, HALLS[i].h / 2)
  const colliders: Collider[] = [], props: Prop[] = [], torches: Torch[] = [], lamps: Lamp[] = []
  const spawn = { x: 6.5 * CELL, z: 17 * CELL }

  const obelisks = [0, 1, 2].map(middle)
  // Танк спит посреди двора, поэтому обелиск стоит чуть в стороне.
  obelisks.push(at(4, 24, 13))
  for (const o of obelisks) colliders.push({ ...o, r: OBELISK_RADIUS })
  const springs: Level['springs'] = [{ ...middle(3), room: HALLS[3] }, ...NESTS.map(([x, z]) => ({ ...at(5, x, z), room: HALLS[5], nest: true as const }))]
  for (const s of springs) colliders.push({ x: s.x, z: s.z, r: SPRING_RADIUS })
  const crystals = HALLS.flatMap((h, i) => [[2, 2], [h.w - 2, 2], [2, h.h - 2], [h.w - 2, h.h - 2], ...(i === 6 ? [[20, 13], [20, 27]] : [])].map(([x, z]) => at(i, x, z)))
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })

  const puddles: Level['puddles'] = PUDDLES.flatMap(([x, z, r]) => {
    const p = at(1, x, z), turn = rand() * 6.3
    return [{ ...p, r }, ...[0, 2.3, 4.1].map((a) => ({ x: p.x + Math.sin(turn + a) * r * 0.75, z: p.z + Math.cos(turn + a) * r * 0.75, r: r * (0.5 + rand() * 0.3) }))]
  })
  const pools = LAVA.map(([x, z, r]) => ({ ...at(3, x, z), r }))
  for (const p of pools) { colliders.push({ ...p, low: true }); lamps.push({ x: p.x, z: p.z, radius: 6 + p.r * 2.6, intensity: 1.5, color: 0xff4a14 }) }
  const doors: Level['doors'] = BARRACKS.map(([x, z, side]) => ({ ...(side === 'N' ? at(4, x + 1, z) : at(4, x, z + 1)), rot: side === 'N' ? 0 : Math.PI / 2, arena: true }))
  const turrets = TURRETS.map(([x, z]) => at(4, x, z))

  const clear = (x: number, z: number, r: number) => colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r + 1)
  const put = (model: string, p: { x: number; z: number }, rot: number, circles: [number, number, number][], low = false) => {
    const c = Math.cos(rot), s = Math.sin(rot), list = circles.map(([dx, dz, r]) => ({ x: p.x + dx * c + dz * s, z: p.z - dx * s + dz * c, r, ...(low ? { low: true } : {}) }))
    if (!list.every((q) => clear(q.x, q.z, q.r))) return
    colliders.push(...list)
    props.push({ model, ...p, rot, scale: 1 })
  }

  // Свет на стенах, которые видит камера: северных и западных.
  const lights = (zone: number, step: number, hang: (x: number, z: number, dx: number, dz: number, n: number) => void) => {
    const used: { x: number; z: number }[] = []
    for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
      if (grid.isSolid(cx, cz)) continue
      for (const [dx, dz] of [[0, -1], [-1, 0]]) {
        const x = (cx + 0.5 + dx * 0.5) * CELL, z = (cz + 0.5 + dz * 0.5) * CELL
        const flat = [-1, 0, 1].every((k) => grid.isSolid(cx + dx + (dz ? k : 0), cz + dz + (dx ? k : 0)) && !grid.isSolid(cx + (dz ? k : 0), cz + (dx ? k : 0)))
        const mine = ZONES.some((o) => o.hall === zone && cx >= o.x + 1 && cx < o.x + o.w - 1 && cz >= o.z && cz < o.z + o.h)
        if (!flat || !mine || used.some((u) => Math.hypot(u.x - x, u.z - z) < step) || doors.some((d) => Math.hypot(d.x - x, d.z - z) < 4)) continue
        hang(x, z, dx, dz, used.push({ x, z }))
      }
    }
  }
  const torch = (x: number, z: number, dx: number, dz: number) => { torches.push({ x, z, rot: dx ? Math.PI / 2 : 0, lx: x - dx * 0.7, lz: z - dz * 0.7 }) }
  lights(0, 8, (x, z, dx, dz, n) => { if (n % 3 || dx) torch(x, z, dx, dz); else props.push({ model: n % 2 ? 'banner_red' : 'banner_patternA_blue', x, z: z - 0.24, rot: 0, scale: 0.78 }) })
  lights(2, 10, (x, z, dx, dz, n) => { lamps.push({ x: x - dx * 0.6, z: z - dz * 0.6, rot: Math.atan2(-dx, -dz), radius: 19, ...(n % 4 === 1 ? { intensity: 1.05, color: 0xff2a1c, blink: true } : n % 4 === 3 ? { intensity: 0.85, color: 0xa9d4d0, broken: true } : { intensity: 0.75, color: 0x9fc4c8 }) }) })
  lights(3, 11, torch)
  lights(4, 9.5, (x, z, dx, dz, n) => { lamps.push({ x: x - dx * 0.5, z: z - dz * 0.5, rot: Math.atan2(-dx, -dz), radius: 17, intensity: 1.5, color: NEON[n % NEON.length] }) })
  lights(6, 20, torch)
  for (const [x, z] of [[8, 11], [22, 11]]) lamps.push({ ...at(1, x, z), radius: 36, intensity: 0.95, color: 0xffe2a0 })
  PILLARS[4].forEach(([x, z], i) => lamps.push({ ...at(4, x + 2.6, z + 2.6), radius: 16, intensity: 1.4, color: NEON[i] }))
  PILLARS[6].forEach(([x, z], i) => lamps.push({ ...at(6, x + 2.6, z + 2.6), radius: 22, intensity: 0.8, color: [0xffd9a0, 0xa8d0ff][i % 2] }))

  // Обстановка: в каждом зале своя, и только у стен или там, где она не мешает толпе.
  for (const [model, x, z] of [['barrel_large', 12, 21.2], ['crates_stacked', 8, 21], ['box_large', 20, 21.2], ['barrel_large', 29.2, 5], ['crates_stacked', 29, 17], ['box_large', 0.8, 5]] as const) put(model, at(0, x, z), 0, PROP_COLLIDERS[model])
  for (const [x, z, rot] of [[3, 3.5, 0.4], [15, 20, 1.2], [27, 3.5, 2], [1.6, 15.5, 0.9]]) put('rock', at(1, x, z), rot, [[0, 0, 1.1]])
  for (const [x, z, rot] of [[15.5, 6.4, 0.7], [23, 19, 2.6], [5, 7, 0.3]]) put('log', at(1, x, z), rot, [[-1.1, 0, 0.8], [0, 0, 0.8], [1.1, 0, 0.8]])
  for (const [model, x, z, circles] of [['console', 6.5, 0.4, [[-0.6, 0, 0.65], [0.6, 0, 0.65]]], ['tank', 13, 0.5, [[0, 0, 0.85]]], ['locker', 18, 0.4, [[-0.45, 0, 0.6], [0.45, 0, 0.6]]], ['crates', 25, 0.5, [[-0.4, 0, 0.85], [0.7, 0.1, 0.6]]], ['eggs', 11.6, 0.6, [[0, 0, 1]]], ['tank', 23, 0.5, [[0, 0, 0.85]]]] as [string, number, number, [number, number, number][]][]) put(model, at(2, x, z), 0, circles)
  for (const [x, z] of [[1, 6.5], [29, 5], [9, 0.8], [20, 0.8]]) put('skulls', at(3, x, z), 0, [[0, 0, 0.95]])
  for (const [x, z] of [[29, 17], [11.5, 21.2], [19, 21.2]]) put('statue', at(3, x, z), Math.PI, [[0, 0, 0.95]])
  for (const [x, z, q] of [[17, 9, 0], [23, 19, 0], [7, 10.5, 1], [31, 14, 1]]) put('barrier', at(4, x, z), (q * Math.PI) / 2, [[-0.9, 0, 0.5], [0, 0, 0.5], [0.9, 0, 0.5]])
  for (const [model, x, z] of FLORA) {
    const p = at(5, x, z), before = props.length, { color, radius, intensity, r } = PLANTS[model]
    put(model, p, rand() * 6.3, [[0, 0, r]], true)
    if (props.length > before) lamps.push({ ...p, color, radius, intensity })
  }
  TREES.forEach(([x, z], i) => {
    const p = at(6, x, z), before = props.length
    put('fir', p, i, [[0, 0, 1.1]])
    if (props.length > before) lamps.push({ ...p, radius: 11, intensity: 0.6, color: GARLAND[i % GARLAND.length] })
  })

  const blocked = blockCells(grid, colliders), open = reachable(grid, blocked, spawn), enemies: Level['enemies'] = []
  HALLS.forEach((h, i) => {
    const own: Level['enemies'] = []
    for (const [kind, x, z] of CHIEFS[i]) post(grid, open, own, at(i, x, z), kind)
    if (i === 4) for (const t of turrets) own.push({ ...t, kind: 'turret' })
    const [gx, gz] = [(GATES[i][0] + 0.5) * CELL, (GATES[i][1] + 3) * CELL]
    for (const kind of Object.keys(CROWDS[i]) as EnemyKind[]) for (let n = CROWDS[i][kind]!, tries = 0; n > 0 && tries < 20000; tries++) {
      const p = at(i, 0.6 + rand() * (h.w - 1.2), 0.6 + rand() * (h.h - 1.2)), gap = Math.max(1, 1.5 - tries * 0.0002)
      // У самых ворот пусто: герою нужно успеть войти и осмотреться.
      if (!open[Math.floor(p.z / CELL) * grid.w + Math.floor(p.x / CELL)] || Math.hypot(p.x - gx, p.z - gz) < 17) continue
      if (own.some((e) => Math.hypot(e.x - p.x, e.z - p.z) < (e.kind in CROWDS[i] ? gap : 3)) || springs.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 3)) continue
      own.push({ ...p, kind })
      n--
    }
    enemies.push(...own)
  })
  for (const [i, h] of HALLS.entries()) if (!open[Math.floor(h.z + h.h / 2) * grid.w + h.x + 3]) throw new Error(`В зал ${i + 1} нельзя попасть`)

  return {
    id: 'gauntlet', name: 'Последний рубеж', cleared: 'Последний рубеж пройден', next: null,
    grid, rooms: HALLS, props, torches, lamps, vents: [], crystals, obelisks, springs, pools, ambushes: [], puddles, gate: null, colliders, blocked, spawn, enemies, chests: [],
    doors, barriers: GATES.map(([x, z]) => ({ x, z, w: 1, h: 6 })), arena: HALLS[4], halls: HALLS, zones: ZONES,
  }
}
