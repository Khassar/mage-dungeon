import { CELL, Grid } from './grid.ts'
import { crowd, guard, reachable, rng } from './crowd.ts'

export type EnemyKind = 'skeleton' | 'goblin' | 'reptile' | 'snake' | 'spider' | 'xeno' | 'spitter' | 'knight' | 'imp' | 'arachnid' | 'brute' | 'gorgon' | 'source' | 'trooper' | 'sergeant' | 'turret' | 'tank' | 'gnawer' | 'quill' | 'hulk' | 'santa'
export type LevelId = 'dungeon' | 'jungle' | 'ship' | 'hell' | 'city' | 'hive' | 'gauntlet'
/** Порядок уровней: по нему же их выбирают клавишами. */
export const LEVELS: LevelId[] = ['dungeon', 'jungle', 'ship', 'hell', 'city', 'hive', 'gauntlet']
/** Вещь за полную зачистку. heal — сколько здоровья она возвращает в секунду, field — сколько прочности силового поля, speed — прибавка к скорости бега. */
export interface Reward { id: 'demon_heart' | 'mage_mantle' | 'swift_boots'; name: string; text: string; heal?: number; field?: number; speed?: number }
/** rot — светильник висит на стене и смотрит в эту сторону; blink — аварийный, мигает; broken — неисправный, судорожно вспыхивает; intensity 0 — перегорел. */
export interface Lamp { x: number; z: number; radius: number; intensity: number; color: number; rot?: number; blink?: boolean; broken?: boolean }
/** low — преграда только под ногами: ходить нельзя, а снаряды пролетают. */
export interface Collider { x: number; z: number; r: number; low?: boolean }
export interface Prop { model: string; x: number; z: number; rot: number; scale: number }
export interface Torch { x: number; z: number; rot: number; lx: number; lz: number }
export interface Room { name: string; x: number; z: number; w: number; h: number; tint: number }
/** Зал последнего уровня; look — на какой из уровней он похож. */
export type Hall = Room & { look: LevelId }

export interface Level {
  id: LevelId
  name: string
  /** Заголовок карточки после зачистки. */
  cleared: string
  /** Куда ведёт портал после зачистки; null — это последний уровень. */
  next: LevelId | null
  /** Подарок за полную зачистку: вещь или новое заклинание. У последнего уровня его нет. */
  reward?: Reward
  teaches?: 'hydra'
  /** Источники здесь — гнёзда: они не рождают врагов сами, а вышвыривают яйца. */
  eggs?: true
  grid: Grid
  rooms: Room[]
  props: Prop[]
  torches: Torch[]
  /** Источники света без факела: солнечные пятна. */
  lamps: Lamp[]
  /** Решётки вентиляции: точка на стене и куда она смотрит. */
  vents: { x: number; z: number; rot: number }[]
  /** Кристаллы маны. */
  crystals: { x: number; z: number }[]
  /** Обелиски, где улучшают заклинания. */
  obelisks: { x: number; z: number }[]
  /** Источники, из которых лезут враги, пока их не разрушишь; просыпаются, когда герой входит в их зал. */
  springs: { x: number; z: number; room: Room; nest?: true }[]
  /** Портал посреди карты: открыт с самого начала. */
  gate: { x: number; z: number } | null
  /** Засады: стоит герою подойти к середине ближе r, из-под земли вырывается толпа. */
  ambushes: { x: number; z: number; r: number }[]
  /** Лужи: круги, в которых герой вязнет. */
  puddles: { x: number; z: number; r: number }[]
  /** Озёра лавы. */
  pools: { x: number; z: number; r: number }[]
  colliders: Collider[]
  /** Клетки, по которым нельзя прокладывать путь (стены и мебель). */
  blocked: Uint8Array
  spawn: { x: number; z: number }
  /** vent — враг сидит в этой шахте, пока герой не подойдёт. */
  enemies: { x: number; z: number; kind: EnemyKind; vent?: number }[]
  /** Сундук, стоящий на карте с самого начала. */
  chests: { x: number; z: number }[]
  /** Двери в стенах: точка на стене и куда они смотрят. Обычная выпускает один отряд, arena — подкрепления, пока жив босс. */
  doors?: { x: number; z: number; rot: number; arena: boolean }[]
  /** Ворота: клетки, которые закрыты, пока герой не подойдёт вплотную. */
  barriers?: { x: number; z: number; w: number; h: number }[]
  /** Зал последнего босса: он просыпается, когда герой входит сюда, и не выходит наружу. */
  arena?: Room
  /** Залы, которые проходят по очереди: ворота номер i ведут в зал i и открываются, когда предыдущие зачищены. */
  halls?: Hall[]
  /** Какому залу принадлежит участок карты вместе с проходами: от этого зависит, как он выглядит. */
  zones?: { x: number; z: number; w: number; h: number; hall: number }[]
}

/** На какой уровень похоже это место: на последнем уровне у каждого зала свой вид. */
export function lookAt(level: Level, x: number, z: number): LevelId {
  return level.halls?.[zoneAt(level, x, z)].look ?? level.id
}
/** Номер зала, которому принадлежит место; без залов — 0. */
export function zoneAt(level: Level, x: number, z: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL)
  return level.zones?.find((o) => cx >= o.x && cx < o.x + o.w && cz >= o.z && cz < o.z + o.h)?.hall ?? 0
}

export const CRYSTAL_RADIUS = 0.75
export const OBELISK_RADIUS = 0.95
export const SPRING_RADIUS = 1.35

/** Клетки, занятые стенами или предметами: через них путь не прокладывается. */
export function blockCells(grid: Grid, colliders: Collider[]): Uint8Array {
  const blocked = grid.solid.slice()
  for (let j = 0; j < grid.h; j++) {
    for (let i = 0; i < grid.w; i++) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL
      if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.45)) blocked[j * grid.w + i] = 1
    }
  }
  return blocked
}

/** Круги столкновений [dx, dz, r] в координатах модели. */
export const PROP_COLLIDERS: Record<string, [number, number, number][]> = {
  barrel_large: [[0, 0, 0.9]],
  barrel_small_stack: [[-0.45, 0, 0.5], [0.45, 0, 0.5]],
  box_large: [[0, 0, 0.9]],
  box_stacked: [[0, 0, 1.7]],
  crates_stacked: [[0, 0, 1.15]],
  table_long_decorated_A: [[0, -1.2, 0.95], [0, 0, 0.95], [0, 1.2, 0.95]],
  table_long_broken: [[0, -1.2, 0.95], [0, 0, 0.95], [0, 1.2, 0.95]],
  chair: [[0, 0, 0.4]],
  keg_decorated: [[-0.9, 0, 0.9], [0.8, 0, 0.9]],
  bed_decorated: [[0, -0.7, 0.85], [0, 0.7, 0.85]],
}

/** Во сколько раз уровень крупнее своего чертежа по стороне: площадь больше на 20%. */
export const GROW = Math.sqrt(1.2)
/** Прямоугольник чертежа в увеличенных клетках: общие края комнат и проходов остаются общими. */
export function grown(x: number, z: number, w: number, h: number): [number, number, number, number] {
  const a = Math.round(x * GROW), b = Math.round(z * GROW)
  return [a, b, Math.round((x + w) * GROW) - a, Math.round((z + h) * GROW) - b]
}

/** Комнаты чертежа: x, z, w, h в клетках; decor — что стоит вдоль стен. */
const PLAN: (Room & { decor: string[] })[] = [
  { name: 'Вход', x: 5, z: 48, w: 14, h: 13, tint: 0x8f8778, decor: ['barrel_large', 'box_large'] },
  { name: 'Кладовая', x: 26, z: 46, w: 15, h: 15, tint: 0x8c7a62, decor: ['barrel_large', 'crates_stacked', 'box_stacked', 'keg_decorated', 'barrel_small_stack', 'box_large'] },
  { name: 'Колонный зал', x: 5, z: 22, w: 21, h: 19, tint: 0x7d8590, decor: ['barrel_small_stack', 'box_large'] },
  { name: 'Трапезная', x: 29, z: 24, w: 17, h: 15, tint: 0x957c68, decor: ['keg_decorated', 'barrel_large', 'barrel_small_stack'] },
  { name: 'Казарма', x: 49, z: 44, w: 22, h: 17, tint: 0x7f8a78, decor: ['bed_decorated', 'bed_decorated', 'box_large', 'barrel_large'] },
  { name: 'Тронный зал', x: 51, z: 15, w: 22, h: 22, tint: 0x8a7590, decor: ['barrel_large', 'crates_stacked'] },
  { name: 'Архив', x: 7, z: 5, w: 19, h: 12, tint: 0x6f8590, decor: ['crates_stacked', 'box_large', 'table_long_broken'] },
  { name: 'Склеп', x: 34, z: 5, w: 15, h: 14, tint: 0x748078, decor: ['barrel_large', 'box_large', 'box_stacked'] },
  { name: 'Святилище', x: 79, z: 10, w: 20, h: 22, tint: 0x82769a, decor: ['barrel_small_stack', 'box_large'] },
  { name: 'Оружейная', x: 79, z: 40, w: 19, h: 20, tint: 0x8d8272, decor: ['crates_stacked', 'box_stacked', 'barrel_large', 'box_large'] },
]

const ROOMS = PLAN.map((r) => { const [x, z, w, h] = grown(r.x, r.z, r.w, r.h); return { ...r, x, z, w, h } })

/** Коридоры и проёмы: x, z, w, h в клетках. Ширина не меньше четырёх, чтобы в них помещалась толпа. */
const CORRIDORS: [number, number, number, number][] = [
  [19, 53, 7, 4], [10, 41, 4, 7], [32, 39, 4, 7], [26, 29, 3, 4], [41, 51, 8, 4],
  [58, 37, 4, 7], [46, 29, 5, 4], [14, 17, 4, 5], [26, 9, 8, 4], [49, 9, 13, 4],
  [58, 13, 4, 2], [37, 19, 4, 5],
  [73, 22, 6, 4], [71, 50, 8, 4], [86, 32, 4, 8],
]

/** Колонны и перегородки внутри комнат. */
const BLOCKS: [number, number, number, number][] = [
  [9, 26, 1, 1], [20, 26, 1, 1], [9, 35, 1, 1], [20, 35, 1, 1], [14, 30, 2, 2],
  [60, 44, 1, 6], [60, 55, 1, 6],
  [56, 20, 1, 1], [67, 20, 1, 1], [56, 31, 1, 1], [67, 31, 1, 1],
  [12, 9, 2, 4], [19, 9, 2, 4],
  [39, 11, 4, 1],
  [84, 15, 1, 1], [93, 15, 1, 1], [84, 26, 1, 1], [93, 26, 1, 1],
  [84, 45, 1, 5], [92, 50, 1, 5],
]

/** Мебель посреди комнат: модель, x и z в клетках, поворот в четвертях оборота. */
const CENTER: [string, number, number, number][] = [
  ['table_long_decorated_A', 34, 29, 1], ['chair', 33.4, 28, 0], ['chair', 34.6, 28, 0.1], ['chair', 33.4, 30, 2], ['chair', 34.6, 30, 1.9],
  ['table_long_decorated_A', 41, 34, 1], ['chair', 40.4, 33, 0], ['chair', 41.6, 33, 0.1], ['chair', 41, 35, 2],
  ['table_long_broken', 41, 27.6, 0.3], ['table_long_decorated_A', 66, 52, 0], ['table_long_broken', 54.5, 53, 0.2],
  ['crates_stacked', 33, 53.6, 0.2], ['box_large', 34.4, 54.2, 0.5],
  ['crates_stacked', 88.4, 48.6, 0.3], ['table_long_broken', 87.5, 56, 0.8],
]

/** Обелиски: один по пути, второй в дальнем зале. */
const OBELISKS: [number, number][] = [[15, 37], [89, 21]]

export const rewards = {
  demon_heart: { id: 'demon_heart', name: 'Сердце демона', text: 'Всё ещё бьётся и гонит по жилам чужую жизнь', heal: 3 },
  mage_mantle: { id: 'mage_mantle', name: 'Плащ истинного мага', text: 'Сам сплетает силовое поле вокруг хозяина', field: 5 },
  swift_boots: { id: 'swift_boots', name: 'Сапоги-скороходы', text: 'Крылья на них настоящие', speed: 0.2 },
} satisfies Record<Reward['id'], Reward>

/** Мини-боссы: видны их полоски здоровья, метеор их не убивает, а толпа и взрывы не сдвигают. */
export const BOSSES: EnemyKind[] = ['arachnid', 'brute', 'gorgon', 'tank', 'hulk', 'santa']

/** Сколько гоблинов стоит вокруг портала сверх обычных стай. */
const GATE_GOBLINS = 18

export function buildDungeon(): Level {
  const grid = new Grid(Math.ceil(103 * GROW), Math.ceil(66 * GROW)), rand = rng(21)
  for (const r of ROOMS) grid.carve(r.x, r.z, r.w, r.h)
  for (const c of CORRIDORS) grid.carve(...grown(...c))
  // Колонны остаются прежней толщины, растут только длинные перегородки.
  for (const [x, z, w, h] of BLOCKS) { const [i, j, k, l] = grown(x, z, w, h); grid.fill(i, j, w > 2 ? k : w, h > 2 ? l : h) }
  grid.finalize()

  const colliders: Collider[] = [], props: Prop[] = [], torches: Torch[] = []
  const put = (model: string, cx: number, cz: number, q: number) => {
    const x = cx * CELL, z = cz * CELL, rot = (q * Math.PI) / 2, c = Math.cos(rot), s = Math.sin(rot)
    props.push({ model, x, z, rot, scale: 1 })
    for (const [dx, dz, r] of PROP_COLLIDERS[model] ?? []) colliders.push({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r })
  }
  for (const [model, x, z, q] of CENTER) put(model, x * GROW, z * GROW, q)

  /** Клетка у стены, рядом с которой нет прохода. */
  const wallAt = (cx: number, cz: number, dx: number, dz: number, clear: number) => {
    for (let k = -clear; k <= clear; k++) {
      const x = cx + (dz ? k : 0), z = cz + (dx ? k : 0)
      if (!grid.isSolid(x + dx, z + dz)) return false
    }
    return !grid.isSolid(cx, cz)
  }
  const crystals: Level['crystals'] = []
  for (const r of ROOMS) {
    // Кристаллы — в двух противоположных углах, чуть отступив от стен.
    for (const [cx, cz] of [[r.x + 2.5, r.z + r.h - 2.5], [r.x + r.w - 2.5, r.z + 2.5]]) crystals.push({ x: cx * CELL, z: cz * CELL })

    // Факелы и знамёна висят только на северных и западных стенах: остальные «срезает» камера.
    const taken: [number, number][] = []
    let n = 0
    for (let i = r.x + 1; i < r.x + r.w - 1; i++) {
      if (!wallAt(i, r.z, 0, -1, 1) || taken.some(([a]) => i - a < 3)) continue
      taken.push([i, r.z])
      const x = (i + 0.5) * CELL
      if (n++ % 2 === 0) torches.push({ x, z: r.z * CELL, rot: 0, lx: x, lz: r.z * CELL + 0.7 })
      else props.push({ model: n % 4 ? 'banner_red' : 'banner_patternA_blue', x, z: r.z * CELL - 0.24, rot: 0, scale: 0.78 })
    }
    for (let j = r.z + 3; j < r.z + r.h - 2; j += 1) {
      if (!wallAt(r.x, j, -1, 0, 1) || taken.some(([a, b]) => a === r.x && j - b < 7)) continue
      taken.push([r.x, j])
      const z = (j + 0.5) * CELL
      torches.push({ x: r.x * CELL, z, rot: Math.PI / 2, lx: r.x * CELL + 0.7, lz: z })
    }

    // Мебель вдоль стен, с промежутками и не в проходах.
    for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const along = dz ? r.w : r.h
      for (let k = 1 + Math.floor(rand() * 2); k < along - 1; k += 3 + Math.floor(rand() * 3)) {
        const cx = dz ? r.x + k : dx < 0 ? r.x : r.x + r.w - 1, cz = dx ? r.z + k : dz < 0 ? r.z : r.z + r.h - 1
        if (rand() < 0.3 || !wallAt(cx, cz, dx, dz, 2) || taken.some(([a, b]) => Math.hypot(a - cx, b - cz) < 1.5)) continue
        const model = r.decor[Math.floor(rand() * r.decor.length)]
        // Сколько места предмет занимает от стены.
        const deep = Math.max(...PROP_COLLIDERS[model].map(([, z, rr]) => Math.abs(z) + rr)) / CELL
        const x = dx ? (dx < 0 ? r.x + deep + 0.05 : r.x + r.w - deep - 0.05) : cx + 0.5
        const z = dz ? (dz < 0 ? r.z + deep + 0.05 : r.z + r.h - deep - 0.05) : cz + 0.5
        if (crystals.some((c) => Math.hypot(c.x - x * CELL, c.z - z * CELL) < 3.6)) continue
        put(model, x, z, dx || model === 'bed_decorated' ? 0 : (rand() - 0.5) * 0.2)
      }
    }
  }
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })
  const obelisks = OBELISKS.map(([x, z]) => ({ x: x * GROW * CELL, z: z * GROW * CELL }))
  for (const o of obelisks) colliders.push({ ...o, r: OBELISK_RADIUS })
  const blocked = blockCells(grid, colliders)
  const spawn = { x: 12 * GROW * CELL, z: 55.5 * GROW * CELL }, throne = ROOMS.find((r) => r.name === 'Тронный зал')!

  const gate = { x: (throne.x + throne.w / 2) * CELL, z: (throne.z + throne.h / 2) * CELL }
  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, ROOMS.slice(1).map((r) => ({ x: r.x + r.w / 2, z: r.z + r.h / 2, rx: r.w / 2 - 2, rz: r.h / 2 - 2, packs: Math.max(2, Math.round((r.w * r.h) / 165)) })), { small: 'skeleton', big: 'goblin', size: 21, leaders: 1.8 }, rand)
  // Портал сторожит толпа гоблинов.
  guard(reachable(grid, blocked, spawn), grid, enemies, gate, 'goblin', GATE_GOBLINS, 4)

  return {
    id: 'dungeon', name: 'Подземелье', cleared: 'Подземелье зачищено', next: 'jungle', reward: rewards.demon_heart,
    grid, rooms: ROOMS, props, torches, lamps: [], vents: [], springs: [], pools: [], ambushes: [], puddles: [], gate, crystals, obelisks, colliders, blocked, spawn,
    enemies,
    chests: [{ x: 62 * GROW * CELL, z: 17 * GROW * CELL }],
  }
}
