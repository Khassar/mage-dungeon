import { crowd, post, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { CRYSTAL_RADIUS, SPRING_RADIUS, blockCells, type Collider, type Lamp, type Level, type Prop, type Room } from './level.ts'

/** Спираль в клетках: середина карты, радиус середины хода снаружи, шаг между витками, полширины хода и число витков. */
const MID = 49, OUTER = 41.25, PITCH = 11, HALF = 4, TURNS = 2.25
/** Радиусы логова в центре и площадки у входа. */
const LAIR = 10.5, MOUTH = 5.4
/** Где на пути, в долях его длины, ждут громилы и стоят гнёзда. */
const HULKS = [0.17, 0.41, 0.66, 0.89], NESTS = [0.28, 0.53, 0.78]

/** Растения, которые светят: цвет, дальность, яркость и круг, который нельзя пройти насквозь. */
export const PLANTS: Record<string, { color: number; radius: number; intensity: number; r: number }> = {
  bulb: { color: 0x35d8ff, radius: 15, intensity: 1.5, r: 0.45 },
  caps: { color: 0xa85cff, radius: 13, intensity: 1.5, r: 0.7 },
  fronds: { color: 0x5dff7a, radius: 13, intensity: 1.15, r: 0.4 },
  pods: { color: 0xffa02e, radius: 14, intensity: 1.35, r: 0.6 },
  anemone: { color: 0xff4f9a, radius: 12, intensity: 1.35, r: 0.55 },
}

/** Ход, разложенный в линию: точка на расстоянии s метров от входа и направление вперёд. */
function trail() {
  const pts: { x: number; z: number; s: number }[] = [], end = TURNS * Math.PI * 2
  for (let a = 0, s = 0; a <= end; a += 0.01) {
    const r = OUTER - (PITCH * a) / (Math.PI * 2), x = (MID + Math.cos(a + 2.4) * r) * CELL, z = (MID + Math.sin(a + 2.4) * r) * CELL, last = pts[pts.length - 1]
    if (last) s += Math.hypot(x - last.x, z - last.z)
    pts.push({ x, z, s })
  }
  const length = pts[pts.length - 1].s
  /** side — сдвиг в клетках от середины хода: плюс — к наружной стене. */
  const at = (s: number, side = 0) => {
    const i = Math.max(1, pts.findIndex((p) => p.s >= Math.min(s, length))), p = pts[i], q = pts[i - 1], d = Math.hypot(p.x - q.x, p.z - q.z) || 1
    const fx = (p.x - q.x) / d, fz = (p.z - q.z) / d
    return { x: p.x + fz * side * CELL, z: p.z - fx * side * CELL, fx, fz }
  }
  return { length, at }
}

/** Улей: один длинный ход, который по спирали ведёт к логову с порталом. */
export function buildHive(): Level {
  const grid = new Grid(MID * 2, MID * 2), rand = rng(616), { length, at } = trail(), center = { x: MID * CELL, z: MID * CELL }
  const mouth = at(0), last = at(length)
  // Клетка — часть хода, если от неё до середины какого-нибудь витка не дальше полширины; стены чуть волнистые.
  for (let cz = 2; cz < grid.h - 2; cz++) for (let cx = 2; cx < grid.w - 2; cx++) {
    const dx = cx + 0.5 - MID, dz = cz + 0.5 - MID, r = Math.hypot(dx, dz), a = (Math.atan2(dz, dx) - 2.4 + Math.PI * 4) % (Math.PI * 2)
    const wave = HALF + 0.35 * Math.sin(a * 11 + r * 0.8)
    let open = r < LAIR || Math.hypot(cx + 0.5 - mouth.x / CELL, cz + 0.5 - mouth.z / CELL) < MOUTH
    for (let k = 0; k <= TURNS; k++) { const t = a + k * Math.PI * 2; open ||= t <= TURNS * Math.PI * 2 && Math.abs(r - (OUTER - (PITCH * t) / (Math.PI * 2))) < wave }
    // Последний виток сворачивает в логово.
    const ex = last.x / CELL - MID, ez = last.z / CELL - MID, l = Math.hypot(ex, ez), along = (dx * ex + dz * ez) / l, across = Math.abs(dx * ez - dz * ex) / l
    open ||= along > 0 && along < l && across < HALF - 0.4
    if (open) grid.carve(cx, cz, 1, 1)
  }

  const spawn = at(5), nests = NESTS.map((k) => at(k * length)), hulks = HULKS.map((k) => at(k * length))
  const far = (p: { x: number; z: number }, list: { x: number; z: number }[], d: number) => list.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > d)
  // Каменные столбы посреди хода: за ними можно укрыться от шипов.
  const pillars: { x: number; z: number }[] = []
  for (let s = 34; s < length - 16; s += 13 + rand() * 9) {
    const p = at(s, (rand() < 0.5 ? -1 : 1) * (0.9 + rand() * 0.9)), cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL)
    if (!far(p, nests, 13) || !far(p, hulks, 6)) continue
    grid.fill(cx, cz)
    pillars.push({ x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL })
  }
  grid.finalize()

  const colliders: Collider[] = nests.map((n) => ({ x: n.x, z: n.z, r: SPRING_RADIUS }))
  const crystals: Level['crystals'] = []
  for (let s = 22, side = 1; s < length; s += 44, side = -side) crystals.push(at(s, side * (HALF - 1.1)))
  for (const a of [0.6, 2.7, 4.8]) crystals.push({ x: center.x + Math.sin(a) * (LAIR - 1.6) * CELL, z: center.z + Math.cos(a) * (LAIR - 1.6) * CELL })
  for (const c of crystals) colliders.push({ x: c.x, z: c.z, r: CRYSTAL_RADIUS })

  // Растения вдоль стен, то с одной стороны, то с другой; цвет меняется от участка к участку.
  const props: Prop[] = [], lamps: Lamp[] = [], names = Object.keys(PLANTS)
  const plant = (p: { x: number; z: number }, model: string) => {
    const { color, radius, intensity, r } = PLANTS[model], cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL)
    if (grid.isSolid(cx, cz) || !colliders.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > c.r + r + 1)) return
    props.push({ model, x: p.x, z: p.z, rot: rand() * Math.PI * 2, scale: 0.85 + rand() * 0.4 })
    lamps.push({ x: p.x, z: p.z, color, radius, intensity })
    // Низкая преграда: пройти нельзя, а снаряды пролетают.
    colliders.push({ x: p.x, z: p.z, r, low: true })
  }
  let side = 1
  for (let s = 2; s < length; s += 9 + rand() * 3, side = -side) {
    const zone = Math.floor((s / length) * 7)
    plant(at(s, side * (HALF - 0.75)), rand() < 0.6 ? names[zone % names.length] : names[Math.floor(rand() * names.length)])
  }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; plant({ x: center.x + Math.sin(a) * (LAIR - 1.1) * CELL, z: center.z + Math.cos(a) * (LAIR - 1.1) * CELL }, names[i % names.length]) }

  const blocked = blockCells(grid, colliders), open = reachable(grid, blocked, spawn)
  // Стаи по всему ходу; у гнёзд пусто: там врагов хватает и без них.
  const dens: Parameters<typeof crowd>[3] = []
  for (let s = 40; s < length + 1; s += 23) { const p = at(s); if (far(p, nests, 15)) dens.push({ x: p.x / CELL, z: p.z / CELL, rx: 1.5, rz: 1.5, packs: 1 }) }
  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, dens, { small: 'gnawer', big: 'quill', size: 20, leaders: 3 }, rand)
  for (const h of hulks) post(grid, open, enemies, h, 'hulk')
  for (const i of [0, 1, 2, 3]) post(grid, open, enemies, { x: center.x + Math.sin(i * 1.571 + 0.785) * 10, z: center.z + Math.cos(i * 1.571 + 0.785) * 10 }, 'hulk')

  const around = (name: string, p: { x: number; z: number }, half: number, tint: number): Room => ({ name, x: Math.round(p.x / CELL) - half, z: Math.round(p.z / CELL) - half, w: half * 2, h: half * 2, tint })
  const dens3 = nests.map((n, i) => around(['Первое гнездо', 'Второе гнездо', 'Третье гнездо'][i], n, 4, 0x5a4664))
  return {
    id: 'hive', name: 'Улей', cleared: 'Улей уничтожен', next: 'gauntlet', eggs: true,
    grid, rooms: [...dens3, around('Логово', center, 10, 0x604a62)], props, torches: [], lamps, vents: [], crystals: crystals.map(({ x, z }) => ({ x, z })), obelisks: [],
    springs: nests.map((n, i) => ({ x: n.x, z: n.z, room: dens3[i] })), pools: [], ambushes: [], puddles: [], gate: center, colliders, blocked, spawn: { x: spawn.x, z: spawn.z }, enemies, chests: [],
  }
}
