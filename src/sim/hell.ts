import { crowd, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { CRYSTAL_RADIUS, SPRING_RADIUS, blockCells, rewards, type Collider, type Lamp, type Level, type Prop, type Room, type Torch } from './level.ts'

/** Залы: x, z, w, h в клетках. spring — квадратный зал с источником посередине, boss — здесь ждёт арахнид. */
const HALLS: (Room & { spring?: boolean; boss?: boolean })[] = [
  { name: 'Врата', x: 5, z: 31, w: 13, h: 12, tint: 0x8a6f66 },
  { name: 'Зал цепей', x: 30, z: 28, w: 18, h: 17, tint: 0x86665c },
  { name: 'Костница', x: 4, z: 4, w: 18, h: 16, tint: 0x8c7a68, boss: true },
  { name: 'Первый источник', x: 31, z: 4, w: 16, h: 16, tint: 0x84545a, spring: true },
  { name: 'Галерея', x: 57, z: 5, w: 17, h: 14, tint: 0x806a70 },
  { name: 'Кузница', x: 82, z: 4, w: 18, h: 17, tint: 0x91664e, boss: true },
  { name: 'Тронный двор', x: 56, z: 27, w: 20, h: 19, tint: 0x7c5c66, boss: true },
  { name: 'Второй источник', x: 84, z: 29, w: 16, h: 16, tint: 0x84545a, spring: true },
  { name: 'Третий источник', x: 5, z: 53, w: 16, h: 16, tint: 0x84545a, spring: true },
  { name: 'Темница', x: 30, z: 54, w: 18, h: 15, tint: 0x776a72 },
  { name: 'Четвёртый источник', x: 57, z: 54, w: 16, h: 16, tint: 0x84545a, spring: true },
  { name: 'Алтарь', x: 82, z: 53, w: 18, h: 17, tint: 0x8c5a52, boss: true },
]
/** Проходы: x, z, w, h в клетках. Соседние сдвинуты, чтобы не простреливались насквозь. */
const PASSAGES: [number, number, number, number][] = [
  [18, 35, 12, 5], [22, 9, 9, 5], [47, 11, 10, 5], [74, 7, 8, 5],
  [48, 31, 8, 5], [76, 36, 8, 5], [21, 60, 9, 5], [48, 57, 9, 5], [73, 62, 9, 5],
  [35, 20, 5, 8], [63, 19, 5, 8], [89, 21, 5, 8], [40, 45, 5, 9], [61, 46, 5, 8], [90, 45, 5, 8],
]
/** Озёра лавы: x, z в клетках, радиус в метрах. Обойти нужно, а стрелять поверх можно. */
const LAVA: [number, number, number][] = [
  [39, 36.5, 3.4], [10, 12, 2.6], [16.5, 12, 2.6], [65.5, 12, 3], [91, 9.5, 2.8], [91, 16, 2.8],
  [61, 41.5, 3], [71, 31.5, 3], [35, 61.5, 2.8], [43, 61.5, 2.8], [86.5, 65.5, 3], [95.5, 57.5, 3],
]
/** Обстановка у стен: [dx, dz, r] в координатах модели, спиной к стене. */
const FURNITURE: Record<string, [number, number, number][]> = {
  skulls: [[0, 0, 0.95]],
  spikes: [[-0.45, 0, 0.6], [0.45, 0, 0.6]],
  cage: [[0, 0, 0.8]],
  statue: [[0, 0, 0.95]],
}

export function buildHell(): Level {
  const grid = new Grid(104, 74), rand = rng(666)
  for (const r of HALLS) grid.carve(r.x, r.z, r.w, r.h)
  for (const p of PASSAGES) grid.carve(...p)
  // По четыре толстых столба вокруг каждого источника: за ними можно укрыться от огненных шаров.
  for (const r of HALLS) {
    if (r.spring) for (const i of [3, r.w - 5]) for (const j of [3, r.h - 5]) grid.fill(r.x + i, r.z + j, 2, 2)
    else if (r.name !== 'Врата') for (const [i, j] of [[3, 3], [r.w - 4, r.h - 4], [r.w - 4, 3], [3, r.h - 4]]) if (rand() < 0.75) grid.fill(r.x + i, r.z + j)
  }
  grid.finalize()

  const colliders: Collider[] = [], props: Prop[] = [], torches: Torch[] = [], taken: { x: number; z: number }[] = []
  const at = (x: number, z: number) => ({ x: x * CELL, z: z * CELL }), middle = (r: Room) => at(r.x + r.w / 2, r.z + r.h / 2)
  const springs = HALLS.filter((r) => r.spring).map((room) => ({ ...middle(room), room }))
  for (const s of springs) colliders.push({ x: s.x, z: s.z, r: SPRING_RADIUS })
  const pools = LAVA.map(([x, z, r]) => ({ ...at(x, z), r }))
  for (const p of pools) colliders.push({ ...p, low: true })
  const crystals: Level['crystals'] = HALLS.flatMap((r) => [at(r.x + 1.5, r.z + r.h - 1.5), at(r.x + r.w - 1.5, r.z + 1.5)])
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })
  const spawn = middle(HALLS[0])

  // Места у стен: жаровни — на северных и западных (остальные «срезает» камера), обстановка — на любых.
  const spots: { x: number; z: number; dx: number; dz: number }[] = []
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    if (grid.isSolid(cx, cz)) continue
    for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
      const flat = [-1, 0, 1].every((k) => grid.isSolid(cx + dx + (dz ? k : 0), cz + dz + (dx ? k : 0)) && !grid.isSolid(cx + (dz ? k : 0), cz + (dx ? k : 0)))
      if (flat) spots.push({ x: (cx + 0.5 + dx * 0.5) * CELL, z: (cz + 0.5 + dz * 0.5) * CELL, dx, dz })
    }
  }
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1));[spots[i], spots[j]] = [spots[j], spots[i]] }
  const clear = (x: number, z: number, d: number) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > d) && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 1.6)
  for (const s of spots) {
    if (s.dx + s.dz > 0 || torches.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 11.5) || !clear(s.x, s.z, 2.6)) continue
    torches.push({ x: s.x, z: s.z, rot: Math.atan2(-s.dx, -s.dz), lx: s.x - s.dx * 0.8, lz: s.z - s.dz * 0.8 })
    taken.push(s)
  }
  for (const s of spots) {
    const hall = HALLS.find((r) => s.x >= r.x * CELL && s.x <= (r.x + r.w) * CELL && s.z >= r.z * CELL && s.z <= (r.z + r.h) * CELL)
    if (!hall || rand() < 0.5 || !clear(s.x, s.z, 4.2)) continue
    const names = Object.keys(FURNITURE), model = names[Math.floor(rand() * names.length)], rot = Math.atan2(-s.dx, -s.dz)
    const off = Math.max(...FURNITURE[model].map(([, z, r]) => Math.abs(z) + r)) + 0.05, x = s.x - s.dx * off, z = s.z - s.dz * off
    if (!clear(x, z, 3.4) || Math.hypot(x - spawn.x, z - spawn.z) < 5) continue
    props.push({ model, x, z, rot, scale: 1 })
    const c = Math.cos(rot), n = Math.sin(rot)
    for (const [dx, dz, r] of FURNITURE[model]) colliders.push({ x: x + dx * c + dz * n, z: z - dx * n + dz * c, r })
    taken.push(s)
  }
  const lamps: Lamp[] = pools.map((p) => ({ x: p.x, z: p.z, radius: 6 + p.r * 2.6, intensity: 1.15, color: 0xff4a14 }))

  const blocked = blockCells(grid, colliders), open = reachable(grid, blocked, spawn)
  // Залы с источниками пусты: там врагов рождает сам источник.
  const dens = HALLS.slice(1).filter((r) => !r.spring).map((r) => ({ x: r.x + r.w / 2, z: r.z + r.h / 2, rx: r.w / 2 - 2, rz: r.h / 2 - 2, packs: 2 }))
  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, dens, { small: 'knight', big: 'imp', size: 14, leaders: 6 }, rand)
  for (const r of HALLS.filter((r) => r.boss)) {
    // Мини-босс встаёт как можно ближе к середине зала, где вокруг него свободно.
    const c = middle(r), wide = (q: number) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => open[q + i + j * grid.w]))
    let best = c, far = 1e9
    for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
      const p = at(cx + 0.5, cz + 0.5), d = Math.hypot(p.x - c.x, p.z - c.z)
      if (d < far && wide(cz * grid.w + cx)) { best = p; far = d }
    }
    for (let i = enemies.length - 1; i >= 0; i--) if (Math.hypot(enemies[i].x - best.x, enemies[i].z - best.z) < 2.4) enemies.splice(i, 1)
    enemies.push({ ...best, kind: 'arachnid' })
  }

  return {
    id: 'hell', name: 'Адская цитадель', cleared: 'Цитадель пала', next: null, reward: rewards.demon_crown,
    grid, rooms: HALLS, props, torches, lamps, vents: [], crystals, obelisks: [], springs, pools, colliders, blocked, spawn, enemies, chests: [],
  }
}
