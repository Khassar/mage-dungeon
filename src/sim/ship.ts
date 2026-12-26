import { crowd, post, reachable, rng } from './crowd.ts'
import { CELL, Grid } from './grid.ts'
import { CRYSTAL_RADIUS, OBELISK_RADIUS, blockCells, rewards, type Collider, type Lamp, type Level, type Prop, type Room } from './level.ts'

/** Отсеки стоят в узлах сетки; часть узлов — просто развилки коридоров. */
const COLS = 5, ROWS = 4, STEP_X = 17, STEP_Z = 15
const START = 15, OBELISKS = [13, 4]
/** Отсек в середине корабля: в нём портал. */
const HEART = 7
/** Отсеки, где бродят большие ксеноморфы; ещё двое стоят у портала. */
const BRUTES = [0, 4, 18]
/** Доля лишних проходов сверх лабиринта: с ними есть куда отступать и откуда зайти со спины. */
const LOOPS = 0.4
const VENTS = 28, INHABITED = 0.75, LURKERS = 20

/** Радиусы столкновений обстановки: [dx, dz, r] в координатах модели, спиной к стене. */
const FURNITURE: Record<string, [number, number, number][]> = {
  console: [[-0.6, 0, 0.65], [0.6, 0, 0.65]],
  locker: [[-0.45, 0, 0.6], [0.45, 0, 0.6]],
  tank: [[0, 0, 0.85]],
  crates: [[-0.4, 0, 0.85], [0.7, 0.1, 0.6]],
  eggs: [[0, 0, 1]],
}

export function buildShip(): Level {
  const rand = rng(77), grid = new Grid(COLS * STEP_X + 4, ROWS * STEP_Z + 4)
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))

  const nodes = Array.from({ length: COLS * ROWS }, (_, i) => {
    const room = i === START || i === HEART || OBELISKS.includes(i) || rand() < 0.62
    const w = room ? int(10, 13) : 4, h = room ? int(8, 11) : 4, shake = room ? 1 : 3
    return { room, w, h, x: 2 + (i % COLS) * STEP_X + Math.floor(STEP_X / 2) + int(-shake, shake), z: 2 + Math.floor(i / COLS) * STEP_Z + Math.floor(STEP_Z / 2) + int(-shake, shake) }
  })
  const rooms: Room[] = []
  nodes.forEach((n, i) => {
    const x = n.x - Math.floor(n.w / 2), z = n.z - Math.floor(n.h / 2)
    grid.carve(x, z, n.w, n.h)
    if (n.room) rooms.push({ name: i === START ? 'Шлюз' : `Отсек ${i + 1}`, x, z, w: n.w, h: n.h, tint: [0x8d98a8, 0x86a09a, 0xa3968c, 0x8c92b0][int(0, 3)] })
  })
  const startRoom = rooms.find((r) => r.name === 'Шлюз')!

  // Коридор с изломом посередине: за каждым углом может кто-то ждать.
  const corridor = (a: number, b: number) => {
    const p = nodes[a], q = nodes[b], w = 3 + int(0, 1), along = b - a === 1
    const line = (x0: number, z0: number, x1: number, z1: number) => grid.carve(Math.min(x0, x1) - 1, Math.min(z0, z1) - 1, Math.abs(x1 - x0) + w, Math.abs(z1 - z0) + w)
    if (along) { const m = Math.round((p.x + q.x) / 2); line(p.x, p.z, m, p.z); line(m, p.z, m, q.z); line(m, q.z, q.x, q.z) }
    else { const m = Math.round((p.z + q.z) / 2); line(p.x, p.z, p.x, m); line(p.x, m, q.x, m); line(q.x, m, q.x, q.z) }
  }
  const edges: [number, number][] = []
  for (let i = 0; i < nodes.length; i++) {
    if (i % COLS < COLS - 1) edges.push([i, i + 1])
    if (i + COLS < nodes.length) edges.push([i, i + COLS])
  }
  for (let i = edges.length - 1; i > 0; i--) { const j = int(0, i);[edges[i], edges[j]] = [edges[j], edges[i]] }
  const group = nodes.map((_, i) => i)
  for (const [a, b] of edges) {
    if (group[a] !== group[b]) { const from = group[b], to = group[a]; group.forEach((g, i) => { if (g === from) group[i] = to }); corridor(a, b) } else if (rand() < LOOPS) corridor(a, b)
  }

  const gate = { x: (nodes[HEART].x + 0.5) * CELL, z: (nodes[HEART].z + 0.5) * CELL }

  // Переборки внутри больших отсеков: ещё углы и укрытия.
  for (const r of rooms) {
    if (r === startRoom || r.name === `Отсек ${HEART + 1}`) continue
    for (const [fx, fz] of [[0.28, 0.35], [0.72, 0.65]]) {
      if (rand() < 0.3) continue
      const long = rand() < 0.5, x = r.x + Math.round(r.w * fx) - 1, z = r.z + Math.round(r.h * fz) - 1
      grid.fill(x, z, long ? 3 : 1, long ? 1 : 3)
    }
  }
  grid.finalize()

  const colliders: Collider[] = [], props: Prop[] = [], lamps: Lamp[] = [], vents: Level['vents'] = []
  const put = (model: string, x: number, z: number, rot: number) => {
    props.push({ model, x, z, rot, scale: 1 })
    const c = Math.cos(rot), s = Math.sin(rot)
    for (const [dx, dz, r] of FURNITURE[model]) colliders.push({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r })
  }
  const spawn = { x: (startRoom.x + startRoom.w / 2) * CELL, z: (startRoom.z + startRoom.h / 2) * CELL }

  const obelisks = OBELISKS.map((i) => ({ x: (nodes[i].x + 0.5) * CELL, z: (nodes[i].z + 0.5) * CELL }))
  for (const o of obelisks) colliders.push({ ...o, r: OBELISK_RADIUS })
  const crystals: Level['crystals'] = []
  for (const r of rooms) crystals.push({ x: (r.x + 1.5) * CELL, z: (r.z + r.h - 1.5) * CELL }, ...(rand() < 0.4 ? [{ x: (r.x + r.w - 1.5) * CELL, z: (r.z + 1.5) * CELL }] : []))
  for (const c of crystals) colliders.push({ ...c, r: CRYSTAL_RADIUS })

  // Места у стен. Решётки и лампы — только на северных и западных: остальные «срезает» камера.
  type Spot = { cx: number; cz: number; dx: number; dz: number }
  const spots: Spot[] = []
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    if (grid.isSolid(cx, cz)) continue
    for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
      const flat = [-1, 0, 1].every((k) => grid.isSolid(cx + dx + (dz ? k : 0), cz + dz + (dx ? k : 0)) && !grid.isSolid(cx + (dz ? k : 0), cz + (dx ? k : 0)))
      if (flat) spots.push({ cx, cz, dx, dz })
    }
  }
  for (let i = spots.length - 1; i > 0; i--) { const j = int(0, i);[spots[i], spots[j]] = [spots[j], spots[i]] }
  const taken: { x: number; z: number }[] = []
  const clear = (x: number, z: number, d: number) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > d) && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 1.6)
  /** Точка на самой стене и поворот лицом от неё. */
  const onWall = (s: Spot) => ({ x: (s.cx + 0.5 + s.dx * 0.5) * CELL, z: (s.cz + 0.5 + s.dz * 0.5) * CELL, rot: Math.atan2(-s.dx, -s.dz) })
  const seen = spots.filter((s) => s.dx + s.dz < 0)

  for (const s of seen) {
    const w = onWall(s)
    if (vents.length >= VENTS) break
    if (vents.some((v) => Math.hypot(v.x - w.x, v.z - w.z) < 13) || Math.hypot(w.x - spawn.x, w.z - spawn.z) < 24 || !clear(w.x, w.z, 3)) continue
    vents.push(w); taken.push(w)
  }
  for (const s of seen) {
    const w = onWall(s)
    if (lamps.some((l) => Math.hypot(l.x - w.x, l.z - w.z) < 15) || !clear(w.x, w.z, 2.6)) continue
    // Исправных ламп почти не осталось.
    const calm = Math.hypot(w.x - spawn.x, w.z - spawn.z) < 20, roll = calm ? 1 : rand()
    const at = { x: w.x - s.dx * 0.6, z: w.z - s.dz * 0.6, rot: w.rot, radius: 17 }
    if (roll < 0.3) lamps.push({ ...at, intensity: 1.05, color: 0xff2a1c, blink: true })
    else if (roll < 0.62) lamps.push({ ...at, intensity: 0.85, color: 0xa9d4d0, broken: true })
    else lamps.push({ ...at, intensity: roll < 0.8 ? 0 : 0.5, color: 0x9fc4c8 })
    taken.push(w)
  }
  for (const s of spots) {
    const inRoom = rooms.find((r) => s.cx >= r.x && s.cx < r.x + r.w && s.cz >= r.z && s.cz < r.z + r.h), w = onWall(s)
    if (!inRoom || rand() < 0.45 || !clear(w.x, w.z, 3.4)) continue
    const models = ['console', 'locker', 'tank', 'crates', 'eggs'], model = models[int(0, inRoom === startRoom ? 3 : 4)]
    const off = Math.max(...FURNITURE[model].map(([, z, r]) => Math.abs(z) + r)) + 0.05
    const x = w.x - s.dx * off, z = w.z - s.dz * off
    if (!clear(x, z, 3.2)) continue
    put(model, x, z, w.rot)
    taken.push(w)
  }

  const blocked = blockCells(grid, colliders), open = reachable(grid, blocked, spawn)
  const dens = rooms.filter((r) => r !== startRoom).map((r) => ({ x: r.x + r.w / 2, z: r.z + r.h / 2, rx: r.w / 2 - 1.5, rz: r.h / 2 - 1.5, packs: 1 }))
  const enemies: Level['enemies'] = crowd(grid, blocked, spawn, dens, { small: 'spider', big: 'spitter', size: 22, leaders: 1.8 }, rand)

  // Ксеноморфы: одни сидят в шахтах, другие притаились у стен.
  vents.forEach((v, i) => {
    if (rand() > INHABITED) return
    const inside = { x: v.x + Math.sin(v.rot) * 0.75, z: v.z + Math.cos(v.rot) * 0.75 }
    for (let k = rand() < 0.35 ? 2 : 1; k > 0; k--) enemies.push({ ...inside, kind: 'xeno', vent: i })
  })
  for (const s of spots) {
    const x = (s.cx + 0.5) * CELL, z = (s.cz + 0.5) * CELL
    if (enemies.filter((e) => e.kind === 'xeno' && e.vent === undefined).length >= LURKERS) break
    if (!open[s.cz * grid.w + s.cx] || Math.hypot(x - spawn.x, z - spawn.z) < 34 || enemies.some((e) => Math.hypot(e.x - x, e.z - z) < (e.kind === 'xeno' ? 12 : 1.5))) continue
    enemies.push({ x, z, kind: 'xeno' })
  }

  // Большие ксеноморфы: по одному в трёх отсеках и двое по сторонам портала.
  for (const i of BRUTES) post(grid, open, enemies, { x: (nodes[i].x + 0.5) * CELL, z: (nodes[i].z + 0.5) * CELL }, 'brute')
  for (const k of [-1, 1]) post(grid, open, enemies, { x: gate.x + k * 5, z: gate.z - k * 5 }, 'brute')

  return {
    id: 'ship', name: 'Космический корабль', cleared: 'Корабль зачищен', next: 'hell', reward: rewards.xeno_carapace,
    grid, rooms, props, torches: [], lamps, vents, springs: [], pools: [], ambushes: [], puddles: [], gate, crystals, obelisks, colliders, blocked, spawn, enemies, chests: [],
  }
}
