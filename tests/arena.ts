// Небольшая карта с известными координатами: на ней проверяются правила игры, чтобы тесты не зависели от настоящих уровней.
import { CELL, Grid } from '../src/sim/grid.ts'
import { CRYSTAL_RADIUS, PROP_COLLIDERS, blockCells, type Collider, type Level, type Prop, type Room, type Torch } from '../src/sim/level.ts'

const ROOMS: Room[] = [
  { name: 'Вход', x: 3, z: 28, w: 8, h: 8, tint: 0x8f8778 },
  { name: 'Кладовая', x: 15, z: 27, w: 9, h: 9, tint: 0x8c7a62 },
  { name: 'Колонный зал', x: 3, z: 13, w: 12, h: 11, tint: 0x7d8590 },
  { name: 'Трапезная', x: 17, z: 14, w: 10, h: 9, tint: 0x957c68 },
  { name: 'Казарма', x: 29, z: 26, w: 13, h: 10, tint: 0x7f8a78 },
  { name: 'Тронный зал', x: 30, z: 9, w: 13, h: 13, tint: 0x8a7590 },
  { name: 'Архив', x: 4, z: 3, w: 11, h: 7, tint: 0x6f8590 },
  { name: 'Склеп', x: 20, z: 3, w: 9, h: 8, tint: 0x748078 },
]

/** Коридоры и дверные проёмы: x, z, w, h в клетках. */
const CORRIDORS: [number, number, number, number][] = [
  [11, 31, 4, 2], [6, 24, 2, 4], [19, 23, 2, 4], [15, 17, 2, 2], [24, 30, 5, 2],
  [34, 22, 2, 4], [27, 17, 3, 2], [8, 10, 2, 3], [15, 5, 5, 2], [29, 5, 7, 2],
  [34, 5, 2, 4], [22, 11, 2, 3],
]

/** Колонны и перегородки внутри комнат. */
const BLOCKS: [number, number, number, number][] = [
  [5, 16, 1, 1], [11, 16, 1, 1], [5, 20, 1, 1], [11, 20, 1, 1],
  [35, 26, 1, 4], [35, 32, 1, 4],
  [33, 12, 1, 1], [39, 12, 1, 1], [33, 18, 1, 1], [39, 18, 1, 1],
  [7, 5, 1, 3], [11, 5, 1, 3],
  [23, 6, 2, 1],
]

// Модель, x и z в клетках (.5 — центр клетки), поворот в четвертях оборота.
const PROPS: [string, number, number, number][] = [
  ['barrel_large', 3.5, 28.5, 0], ['box_large', 4.6, 28.5, 0.1], ['barrel_small_stack', 10.4, 35.4, 0],
  ['crates_stacked', 15.7, 27.7, 0], ['box_stacked', 23, 35, 1], ['barrel_large', 17.5, 27.5, 0],
  ['keg_decorated', 22.6, 27.6, 0], ['box_large', 17.5, 31.6, 0.3], ['crates_stacked', 21.5, 32.5, 0],
  ['barrel_large', 15.5, 35.5, 0], ['barrel_small_stack', 16.6, 35.5, 0],
  ['table_long_decorated_A', 21.5, 17.5, 1], ['chair', 21, 16.6, 0], ['chair', 22.2, 16.6, 0.1],
  ['chair', 21, 18.5, 2], ['chair', 22.2, 18.5, 1.9], ['keg_decorated', 25.6, 14.6, 0], ['table_long_broken', 24.5, 21, 0.2],
  ['bed_decorated', 30.5, 27, 0], ['bed_decorated', 32.7, 27, 0], ['bed_decorated', 38, 27, 0], ['bed_decorated', 40.4, 27, 0],
  ['box_large', 29.5, 35.4, 0], ['barrel_large', 41.4, 35.4, 0], ['table_long_decorated_A', 38.5, 32, 0],
  ['barrel_large', 42.4, 21.4, 0], ['crates_stacked', 30.7, 21.3, 0],
  ['box_large', 14.4, 23.4, 0], ['barrel_small_stack', 3.6, 13.5, 0],
  ['table_long_broken', 9.5, 6.5, 0], ['box_large', 4.5, 9.4, 0], ['crates_stacked', 14.3, 3.7, 0],
  ['barrel_large', 20.5, 10.4, 0], ['box_large', 28.4, 10.4, 0.2],
]

/** Факелы и знамёна: клетка пола у стены и сторона стены. Южных и восточных нет: эти стены «срезаются» камерой. */
const TORCHES: [number, number, 'N' | 'W'][] = [
  [9, 28, 'N'], [3, 33, 'W'], [18, 27, 'N'], [15, 34, 'W'], [4, 13, 'N'], [12, 13, 'N'], [3, 21, 'W'],
  [19, 14, 'N'], [17, 21, 'W'], [31, 26, 'N'], [39, 26, 'N'], [36, 33, 'W'], [32, 9, 'N'], [40, 9, 'N'],
  [30, 19, 'W'], [40, 18, 'W'], [5, 3, 'N'], [13, 3, 'N'], [24, 3, 'N'], [25, 6, 'W'], [18, 5, 'N'], [27, 17, 'N'],
]
const BANNERS: [string, number, number][] = [
  ['banner_red', 5, 28], ['banner_patternA_blue', 10, 13], ['banner_red', 33, 9], ['banner_red', 37, 9],
  ['banner_patternA_blue', 9, 3], ['banner_red', 20, 14], ['banner_patternA_blue', 22, 3], ['banner_patternA_blue', 26, 3],
]

/** Враги, координаты в клетках. */
const ENEMIES: [number, number][] = [
  [20, 30], [18, 33.5],
  [8, 15], [8.5, 21], [13, 18],
  [19, 20], [24, 16], [22, 21],
  [31, 30], [32, 33], [38, 29.5], [40.5, 32],
  [32, 15], [36, 14], [40, 15], [36, 18.5], [41, 10.5],
  [5.5, 6], [9.5, 4], [13, 7],
  [21.5, 8], [26, 8.5], [26, 5],
]

/** Гоблины сторожат дальние комнаты. */
const GOBLINS: [number, number][] = [
  [19, 16], [38.5, 34.5], [31, 33], [35.5, 12], [36, 20], [9.5, 8.6], [24, 9],
]
const CHESTS: [number, number][] = [[36.5, 10]]

/** Кристаллы маны стоят у стен, чтобы не загораживать проходы. */
const CRYSTALS: [number, number][] = [[4.4, 35], [19, 29], [4, 18.5], [17.8, 15], [37.2, 31], [36.5, 16], [13.6, 8.8], [21, 4]]

export function buildArena(): Level {
  const grid = new Grid(46, 39)
  for (const r of ROOMS) grid.carve(r.x, r.z, r.w, r.h)
  for (const c of CORRIDORS) grid.carve(...c)
  for (const b of BLOCKS) grid.fill(...b)
  grid.finalize()

  const colliders: Collider[] = []
  const props: Prop[] = []
  for (const [model, cx, cz, q] of PROPS) {
    const x = cx * CELL, z = cz * CELL, rot = (q * Math.PI) / 2
    props.push({ model, x, z, rot, scale: 1 })
    const c = Math.cos(rot), s = Math.sin(rot)
    for (const [dx, dz, r] of PROP_COLLIDERS[model] ?? []) {
      colliders.push({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r })
    }
  }
  const crystals = CRYSTALS.map(([x, z]) => ({ x: x * CELL, z: z * CELL }))
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })
  const blocked = blockCells(grid, colliders)

  const torches: Torch[] = TORCHES.map(([i, j, side]) => {
    const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL
    if (side === 'N') return { x: cx, z: j * CELL, rot: 0, lx: cx, lz: j * CELL + 0.7 }
    return { x: i * CELL, z: cz, rot: Math.PI / 2, lx: i * CELL + 0.7, lz: cz }
  })
  for (const [model, i, j] of BANNERS) {
    props.push({ model, x: (i + 0.5) * CELL, z: j * CELL - 0.24, rot: 0, scale: 0.78 })
  }

  return {
    id: 'dungeon', name: 'Подземелье', cleared: 'Подземелье зачищено', next: 'jungle',
    reward: { id: 'bone_armor', name: 'Костяной доспех', text: 'Рёбра павших скелетов, скреплённые гоблинскими клыками', armor: 0.1 },
    grid, rooms: ROOMS, props, torches, lamps: [], vents: [], springs: [], pools: [], gate: null, ambushes: [], puddles: [], crystals, obelisks: [], colliders, blocked,
    spawn: { x: 7 * CELL, z: 32.5 * CELL },
    enemies: [
      ...ENEMIES.map(([x, z]) => ({ x: x * CELL, z: z * CELL, kind: 'skeleton' as const })),
      ...GOBLINS.map(([x, z]) => ({ x: x * CELL, z: z * CELL, kind: 'goblin' as const })),
    ],
    chests: CHESTS.map(([x, z]) => ({ x: x * CELL, z: z * CELL })),
  }
}
