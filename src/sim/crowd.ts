import { CELL, type Grid } from './grid.ts'
import { BOSSES, type EnemyKind, type Level } from './level.ts'

/** Повторяемые случайные числа 0…1: карта всегда получается одинаковой. */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Область, где живут стаи: центр и полуразмеры в клетках. */
export interface Den { x: number; z: number; rx: number; rz: number; packs: number }
/** Состав стаи: size мелких и в среднем leaders крупных. */
export interface Pack { small: EnemyKind; big: EnemyKind; size: number; leaders: number }

const GAP = 1.45
/** Ближе этого к герою на старте никого, кого он мог бы увидеть. */
const SAFE = 30

/** Клетки, до которых можно дойти от старта: в карман за мебелью никого не ставим. */
export function reachable(grid: Grid, blocked: Uint8Array, spawn: { x: number; z: number }): Uint8Array {
  const from = Math.floor(spawn.z / CELL) * grid.w + Math.floor(spawn.x / CELL), open = new Uint8Array(grid.w * grid.h), queue = [from]
  open[from] = 1
  for (const c of queue) for (const n of [c - 1, c + 1, c - grid.w, c + grid.w]) if (!open[n] && !blocked[n]) { open[n] = 1; queue.push(n) }
  return open
}

/** Ставит босса как можно ближе к точке at, где вокруг него свободно; мелочь под ним убирает. */
export function post(grid: Grid, open: Uint8Array, enemies: Level['enemies'], at: { x: number; z: number }, kind: EnemyKind) {
  const wide = (q: number) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => open[q + i + j * grid.w]))
  let best: { x: number; z: number } | null = null, far = 20
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL, d = Math.hypot(x - at.x, z - at.z)
    if (d < far && wide(cz * grid.w + cx) && enemies.every((e) => !BOSSES.includes(e.kind) || Math.hypot(e.x - x, e.z - z) > 5)) { best = { x, z }; far = d }
  }
  if (!best) throw new Error('Боссу негде встать')
  for (let i = enemies.length - 1; i >= 0; i--) if (Math.hypot(enemies[i].x - best.x, enemies[i].z - best.z) < 2.4) enemies.splice(i, 1)
  enemies.push({ ...best, kind })
}

/** Стража: count врагов кольцами вокруг точки at, начиная с расстояния from. Мелочь, стоявшая на этом месте, уступает его. */
export function guard(open: Uint8Array, grid: Grid, enemies: Level['enemies'], at: { x: number; z: number }, kind: EnemyKind, count: number, from: number) {
  for (let i = 0, put = 0; put < count && i < 400; i++) {
    const r = from + i * 0.12, a = i * 2.4, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r
    if (!open[Math.floor(z / CELL) * grid.w + Math.floor(x / CELL)] || enemies.some((e) => e.kind === kind && Math.hypot(e.x - x, e.z - z) < 1.7)) continue
    for (let j = enemies.length - 1; j >= 0; j--) if (Math.hypot(enemies[j].x - x, enemies[j].z - z) < 1.3) enemies.splice(j, 1)
    enemies.push({ x, z, kind })
    put++
  }
}

/** Расставляет врагов стаями: крупные в середине, мелкие вокруг. */
export function crowd(grid: Grid, blocked: Uint8Array, spawn: { x: number; z: number }, dens: Den[], pack: Pack, rand: () => number) {
  const list: { x: number; z: number; kind: EnemyKind }[] = [], open = reachable(grid, blocked, spawn)
  const free = (x: number, z: number) => {
    const c = Math.floor(z / CELL) * grid.w + Math.floor(x / CELL)
    return open[c] === 1 && list.every((e) => Math.hypot(e.x - x, e.z - z) > GAP * 0.85)
      && (Math.hypot(x - spawn.x, z - spawn.z) > SAFE || !grid.lineOfSight(x, z, spawn.x, spawn.z))
  }
  let owed = 0
  for (const d of dens) {
    const centers: { x: number; z: number }[] = []
    for (let tries = 0; centers.length < d.packs && tries < 400; tries++) {
      const a = rand() * Math.PI * 2, k = Math.sqrt(rand())
      const x = (d.x + Math.cos(a) * d.rx * k) * CELL, z = (d.z + Math.sin(a) * d.rz * k) * CELL
      // Сначала ищем места подальше друг от друга, потом соглашаемся на более тесные.
      if (free(x, z) && centers.every((c) => Math.hypot(c.x - x, c.z - z) > 15 - tries * 0.04)) centers.push({ x, z })
    }
    for (const c of centers) {
      owed += pack.leaders
      const total = pack.size + Math.floor(owed)
      for (let i = 0, put = 0; put < total && i < total * 4; i++) {
        const r = GAP * Math.sqrt(i) * (0.9 + rand() * 0.25), a = i * 2.4 + rand() * 0.5
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r
        if (!free(x, z) || !grid.lineOfSight(c.x, c.z, x, z)) continue
        put++
        const big = owed >= 1
        if (big) owed--
        list.push({ x, z, kind: big ? pack.big : pack.small })
      }
    }
  }
  return list
}
