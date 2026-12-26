import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CELL, Grid } from '../src/sim/grid.ts'
import { buildArena } from './arena.ts'
import { reachable } from '../src/sim/crowd.ts'
import { buildHell } from '../src/sim/hell.ts'
import { buildShip } from '../src/sim/ship.ts'
import { buildJungle } from '../src/sim/jungle.ts'
import { BOSSES, buildDungeon, type Level } from '../src/sim/level.ts'
import { MAX_LEVEL, SPELL_IDS, spellAt } from '../src/sim/spells.ts'
import { TUNING, World, type Carry, type Input, NEW_HERO } from '../src/sim/world.ts'

const DT = 1 / 60
/** Мир на учебной карте. */
const arena = (seed: number, carry?: Carry) => new World(seed, buildArena(), carry)
const still = (w: World): Input => ({ moveX: 0, moveZ: 0, aimX: w.player.x, aimZ: w.player.z - 5, fire: false, flame: false, meteor: false, lightning: false, shield: false, teleport: false })
const place = (b: { x: number; z: number }, x: number, z: number) => { b.x = x; b.z = z }

function inPolygon(poly: Float32Array, x: number, z: number) {
  let inside = false
  const n = poly.length / 2
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], zi = poly[i * 2 + 1], xj = poly[j * 2], zj = poly[j * 2 + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

test('луч упирается в стену и не выходит с её обратной стороны', () => {
  const g = new Grid(9, 3)
  g.carve(1, 1, 3, 1); g.carve(5, 1, 3, 1); g.finalize()
  assert.equal(g.raycast(3, 3, 1, 0, 50), 5)
  assert.equal(g.raycast(3, 3, 1, 0, 50, 1.5), 6.5)
  assert.equal(g.raycast(3, 3, 1, 0, 50, 10), 7)
  assert.ok(g.lineOfSight(3, 3, 7, 3))
  assert.ok(!g.lineOfSight(3, 3, 11, 3))
})

test('многоугольник видимости совпадает с прямой проверкой луча', () => {
  let checked = 0
  const views: [Grid, number, number][] = [[14, 65], [16, 37], [62, 28], [38, 40.3], [71, 61]].map(([x, z]) => [buildArena().grid, x, z])
  for (const l of [buildDungeon(), buildJungle(), buildShip()]) for (const e of [l.enemies[5], l.enemies[90]]) views.push([l.grid, e.x, e.z])
  for (const [grid, ox, oz] of views) {
    const poly = grid.visibility(ox, oz)
    for (let z = 0.37; z < grid.worldH; z += 0.9) {
      for (let x = 0.41; x < grid.worldW; x += 0.9) {
        if (grid.isSolid(Math.floor(x / CELL), Math.floor(z / CELL))) continue
        // Точки у самой границы тени пропускаем: там ответ решает погрешность.
        const ring = [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].map(([a, b]) => grid.lineOfSight(ox, oz, x + a, z + b))
        if (ring.some((v) => v !== ring[0])) continue
        assert.equal(inPolygon(poly, x, z), ring[0], `из ${ox},${oz} в ${x},${z}`)
        checked++
      }
    }
  }
  assert.ok(checked > 3000)
})

for (const build of [buildDungeon, buildJungle]) test(`${build().name}: всё достижимо от входа, на старте никто не видит игрока`, () => {
  const l = build(), { w } = l.grid
  const cell = (x: number, z: number) => Math.floor(z / CELL) * w + Math.floor(x / CELL)
  const seen = new Set([cell(l.spawn.x, l.spawn.z)])
  for (const c of seen) for (const n of [c - 1, c + 1, c - w, c + w]) if (!l.blocked[n]) seen.add(n)
  for (const e of l.enemies) {
    assert.ok(seen.has(cell(e.x, e.z)), `враг ${e.x / CELL},${e.z / CELL} замурован`)
    assert.ok(!l.grid.lineOfSight(e.x, e.z, l.spawn.x, l.spawn.z) || Math.hypot(e.x - l.spawn.x, e.z - l.spawn.z) > TUNING.enemies[e.kind].sight)
  }
  for (const c of l.crystals) {
    const cx = Math.floor(c.x / CELL), cz = Math.floor(c.z / CELL)
    assert.ok(!l.grid.isSolid(cx, cz), `кристалл ${c.x / CELL},${c.z / CELL} в стене`)
    assert.ok([-2, -1, 0, 1, 2].some((j) => [-2, -1, 0, 1, 2].some((i) => seen.has((cz + j) * w + cx + i))), 'к кристаллу не подойти')
  }
  for (const t of l.torches) {
    const where = `факел ${t.x / CELL},${t.z / CELL}`
    assert.ok(!l.grid.isSolid(Math.floor(t.lx / CELL), Math.floor(t.lz / CELL)), `${where} в стене`)
    assert.ok(l.grid.isSolid(Math.floor((2 * t.x - t.lx) / CELL), Math.floor((2 * t.z - t.lz) / CELL)), `${where} висит в воздухе`)
  }
  for (const b of l.props.filter((p) => p.model.startsWith('banner'))) {
    assert.ok(l.grid.isSolid(Math.floor(b.x / CELL), Math.floor(b.z / CELL)), `знамя ${b.x / CELL},${b.z / CELL} висит в воздухе`)
  }
})

test('игрок не проходит сквозь стены при случайном беге', () => {
  const w = arena(3)
  w.enemies = []
  let a = 0
  for (let i = 0; i < 20000; i++) {
    if (i % 40 === 0) a = (i * 2.399) % (Math.PI * 2)
    w.step(DT, { ...still(w), moveX: Math.sin(a), moveZ: Math.cos(a) })
    const p = w.player
    assert.ok(!w.level.grid.isSolid(Math.floor(p.x / CELL), Math.floor(p.z / CELL)))
  }
})

test('фаербол убивает скелета, стена от фаербола защищает', () => {
  const w = arena(1)
  w.enemies = [w.enemies[0]]
  const e = w.enemies[0]
  place(w.player, 14, 65); place(e, 14, 59)
  let casts = 0
  for (let i = 0; i < 300 && e.state !== 'dead'; i++) {
    w.step(DT, { ...still(w), aimX: e.x, aimZ: e.z, fire: true })
    casts += w.events.filter((v) => v.type === 'cast').length
    w.events = []
  }
  assert.equal(e.state, 'dead')
  assert.ok(casts <= 2, `понадобилось ${casts}`)
  assert.ok(w.won)

  const v = arena(1)
  v.enemies = [v.enemies[0]]
  place(v.player, 20, 58); place(v.enemies[0], 32, 58)
  v.enemies[0].timer = 99
  for (let i = 0; i < 60; i++) v.step(DT, { ...still(v), aimX: 40, aimZ: 58, fire: true })
  assert.equal(v.enemies[0].hp, TUNING.enemies.skeleton.hp)
})

test('скелет обходит стены, догоняет и убивает стоящего игрока', () => {
  const w = arena(1)
  w.enemies = [w.enemies[0]]
  const e = w.enemies[0]
  place(w.player, 14, 65); place(e, 40, 62)
  e.state = 'chase'
  let t = 0
  for (; t < 60 && !w.player.dead; t += DT) { e.unseen = 0; w.step(DT, still(w)) }
  assert.ok(w.player.dead, `игрок жив через ${t} с, враг в ${e.x},${e.z}, ${e.state}`)
})

test('потеряв игрока из виду, скелет успокаивается', () => {
  const w = arena(1)
  w.enemies = [w.enemies[0]]
  const e = w.enemies[0]
  place(w.player, 14, 65); place(e, 80, 30)
  e.state = 'chase'
  // Телепортируем обратно: проверяем только таймер памяти.
  for (let i = 0; i < 60 * (TUNING.enemies.skeleton.forget + 1); i++) { place(e, 80, 30); w.step(DT, still(w)) }
  assert.ok(e.state === 'idle' || e.state === 'wander')
})

/** Мир с одним врагом нужного типа в стартовой комнате. */
function duel(kind: 'skeleton' | 'goblin', dist = 6) {
  const w = arena(1)
  w.enemies = [w.enemies.find((e) => e.kind === kind)!]
  place(w.player, 14, 65); place(w.enemies[0], 14, 65 - dist)
  return { w, e: w.enemies[0] }
}
const run = (w: World, seconds: number, input: (w: World) => Partial<Input>) => {
  const seen: string[] = []
  for (let i = 0; i < seconds * 60; i++) {
    w.step(DT, { ...still(w), ...input(w) })
    seen.push(...w.events.map((e) => e.type)); w.events = []
  }
  return seen
}

test('струя огня держит мага на месте, быстро сжигает скелета и заканчивается', () => {
  const { w, e } = duel('skeleton', 7)
  run(w, 0.9, () => ({ flame: true, moveX: 1 }))
  assert.equal(e.state, 'dead')
  assert.ok(Math.abs(w.player.x - 14) < 0.1, 'маг сдвинулся')
  run(w, 6, () => ({ flame: true }))
  assert.ok(w.player.mana < TUNING.flame.minMana + 2, 'мана должна кончиться')
})

test('струя не достаёт врага за спиной и за стеной', () => {
  const { w, e } = duel('skeleton', -5)
  e.timer = 99
  w.player.rot = Math.PI
  w.step(DT, { ...still(w), flame: true })
  run(w, 0.3, () => ({ flame: true }))
  assert.equal(e.hp, TUNING.enemies.skeleton.hp)
  const far = duel('goblin')
  place(far.w.player, 20, 58); place(far.e, 32, 58)
  run(far.w, 1, () => ({ flame: true, aimX: 40, aimZ: 58 }))
  assert.equal(far.e.hp, TUNING.enemies.goblin.hp)
})

test('метеор убивает всех в радиусе, но не дальше и не за стеной', () => {
  const w = arena(1)
  const [a, b, c, d] = w.enemies
  const g = w.enemies.find((e) => e.kind === 'goblin')!
  w.enemies = [a, b, c, d, g]
  place(w.player, 16, 45); place(a, 16, 36); place(b, 19, 38); place(g, 14, 38)
  place(c, 27, 30); place(d, 31.5, 38) // далеко; за восточной стеной
  const aim = { aimX: 16, aimZ: 37 }
  const seen = run(w, 0.7, () => ({ meteor: true, ...aim }))
  assert.equal(seen.filter((t) => t === 'meteorCast').length, 1, 'перезарядка')
  for (const e of w.enemies) assert.notEqual(e.state, 'dead')
  // Враги за это время разбегаются — возвращаем к точке удара.
  place(a, 16, 36); place(b, 19, 38); place(g, 14, 38); place(c, 27, 30); place(d, 31.5, 38)
  run(w, 0.2, () => aim)
  assert.deepEqual([a, b, g, c, d].map((e) => e.state === 'dead'), [true, true, true, false, false])
})

test('метеор нельзя бросить сквозь стену', () => {
  const w = arena(1)
  w.enemies = []
  place(w.player, 14, 65)
  w.step(DT, { ...still(w), meteor: true, aimX: 14, aimZ: 200 })
  assert.ok(!w.level.grid.isSolid(Math.floor(w.meteors[0].x / CELL), Math.floor(w.meteors[0].z / CELL)))
})

test('гоблин → сфера на его месте, без сундука: сила фаербола +2%, запас маны +5 или её восстановление +2%', () => {
  const { w, e } = duel('goblin', 5), chests = w.chests.length
  e.hp = 1
  const at = { x: e.x, z: e.z }
  run(w, 0.3, () => ({ fire: true, aimX: e.x, aimZ: e.z }))
  assert.equal(e.state, 'dead')
  assert.equal(w.chests.length, chests)
  assert.equal(w.orbs.length, 1)
  assert.ok(Math.hypot(w.orbs[0].x - at.x, w.orbs[0].z - at.z) < 1.5, 'сфера должна лежать на месте гоблина')
  assert.deepEqual([w.power, w.maxMana, w.manaRegen], [1, 100, 10])
  const { kind } = w.orbs[0]
  run(w, 2, (q) => ({ moveX: at.x - q.player.x, moveZ: at.z - q.player.z }))
  assert.deepEqual([w.power, w.maxMana, w.manaRegen], [kind === 'fire' ? 1.02 : 1, kind === 'mana' ? 105 : 100, kind === 'regen' ? 10.2 : 10])
  const { w: v, e: t } = duel('goblin', 4)
  v.player.orbs.fire = 2
  v.step(DT, { ...still(v), fire: true, aimX: t.x, aimZ: t.z })
  run(v, 0.2, () => ({}))
  assert.ok(Math.abs(t.hp - (TUNING.enemies.goblin.hp - TUNING.fireball.damage * 1.04)) < 1e-6, `здоровье ${t.hp}`)
})

test('гоблин мощнее скелета в 2–3 раза по здоровью и урону', () => {
  const { skeleton: s, goblin: g } = TUNING.enemies
  for (const k of ['hp', 'damage'] as const) assert.ok(g[k] / s[k] >= 2 && g[k] / s[k] <= 3)
})

test('сундук в проходе не запирает врагов', () => {
  const { w, e } = duel('skeleton')
  w.chests.push({ id: 999, x: 25, z: 63, t: 0, hp: 50, ready: false })
  place(e, 34, 63); e.state = 'chase'
  for (let t = 0; t < 40 && !w.player.dead; t += DT) { e.unseen = 0; w.step(DT, still(w)) }
  assert.ok(w.player.dead, `враг застрял в ${e.x},${e.z}`)
})

test('мана: 10 в секунду, предел 100, без маны заклинания не работают', () => {
  const w = arena(1)
  w.enemies.length = 1
  w.enemies[0].state = 'recover'; w.enemies[0].timer = 999
  w.player.mana = 0
  run(w, 1, () => ({}))
  assert.ok(Math.abs(w.player.mana - 10) < 0.01)
  run(w, 12, () => ({}))
  assert.equal(w.player.mana, 100)
  const cost = (input: Partial<Input>) => {
    const v = duel('goblin', 6).w
    v.step(DT, { ...still(v), aimX: 14, aimZ: 59, ...input })
    return Math.round(100 - v.player.mana)
  }
  assert.deepEqual([cost({ fire: true }), cost({ meteor: true }), cost({ lightning: true }), cost({ shield: true })], [TUNING.fireball, TUNING.meteor, TUNING.lightning, TUNING.shield].map((t) => t.cost))
  const { w: v, e } = duel('goblin', 6)
  v.player.mana = 3
  v.step(DT, { ...still(v), aimX: e.x, aimZ: e.z, fire: true, meteor: true, lightning: true, shield: true, flame: true })
  assert.deepEqual(v.events.map((q) => q.type).filter((q) => q !== 'enemyNotice'), ['noMana'])
  assert.equal(v.fireballs.length + v.meteors.length + v.player.shield, 0)
})

test('кристалл быстро отдаёт ману, пустеет и заряжается снова', () => {
  const w = arena(1)
  w.enemies.forEach((e) => { e.state = 'idle'; e.timer = 99 })
  const c = w.crystals[0]
  place(w.player, c.x + 2, c.z)
  w.player.mana = 0
  run(w, 1, () => ({}))
  assert.ok(w.player.mana > 60, `мана ${w.player.mana}`)
  assert.equal(w.draining, 0)
  assert.ok(c.charge < 50)
  run(w, 2, () => ({}))
  assert.equal(w.player.mana, 100)
  const left = c.charge
  run(w, 5, () => ({}))
  assert.ok(c.charge > left + 15)
})

test('молния убивает цель и цепью достаёт соседей, но не сквозь стены', () => {
  const w = arena(1)
  const g = w.enemies.find((e) => e.kind === 'goblin')!
  const [a, b, far] = w.enemies
  w.enemies = [g, a, b, far]
  place(w.player, 14, 66); place(g, 14, 60); place(a, 18, 60); place(b, 18, 64); place(far, 32, 58)
  w.step(DT, { ...still(w), lightning: true, aimX: 14, aimZ: 59 })
  assert.deepEqual([g, a, b, far].map((e) => e.state === 'dead'), [true, true, true, false])
  const bolt = w.events.find((e) => e.type === 'lightning')
  assert.ok(bolt?.type === 'lightning' && bolt.points.length === 4)
  const v = arena(1)
  v.step(DT, { ...still(v), lightning: true })
  assert.equal(v.player.mana, 100, 'без цели мана не тратится')
})

test('силовое поле не гаснет со временем, принимает урон и сообщает, откуда удар', () => {
  const { w, e } = duel('goblin', 1.8)
  e.timer = 999; e.state = 'recover'
  w.step(DT, { ...still(w), shield: true })
  run(w, 90, () => ({}))
  assert.equal(w.player.shield, TUNING.shield.capacity, 'поле держится, пока не бьют')
  w.player.shieldCd = 0
  const { mana } = w.player
  w.step(DT, { ...still(w), shield: true })
  assert.equal(w.player.mana, mana, 'целое поле заново не накладывается')
  w.events = []
  e.timer = 0
  let hits = 0, broken = false
  for (let i = 0; i < 60 * 20 && !broken; i++) {
    w.step(DT, still(w))
    for (const q of w.events) {
      if (q.type === 'shieldHit') hits++
      if (q.type === 'shieldBreak') broken = true
      if (q.type === 'shieldHit' || q.type === 'shieldBreak') assert.ok(Math.hypot(q.x - e.x, q.z - e.z) < 0.5, 'удар должен идти от врага')
    }
    w.events = []
    if (w.player.shield > 0) assert.equal(w.player.hp, 100)
  }
  assert.ok(broken)
  assert.equal(hits, Math.ceil(TUNING.shield.capacity / TUNING.enemies.goblin.damage) - 1)
})

test('яд змеи отнимает здоровье, но щит от укуса спасает', () => {
  const bite = (shield: boolean) => {
    const w = new World(1, 'jungle')
    const e = w.enemies.find((q) => q.kind === 'snake')!
    w.enemies = [e]
    place(e, w.player.x, w.player.z - 1.5)
    if (shield) w.step(DT, { ...still(w), shield: true })
    const seen: string[] = []
    while (!seen.includes('playerHit') && !seen.includes('shieldHit') && w.time < 5) seen.push(...run(w, DT, () => ({})))
    w.enemies.length = 0; w.won = true
    run(w, 3.5, () => ({}))
    return w.player.hp
  }
  assert.ok(Math.abs(bite(false) - (100 - TUNING.enemies.snake.damage - TUNING.enemies.snake.poison * TUNING.poisonDps)) < 0.2, `осталось ${bite(false)}`)
  assert.equal(bite(true), 100)
})

test('зачистка: награда, броня 10%, портал перед героем и переход с сохранением вещей', () => {
  const { w, e } = duel('skeleton', 4)
  assert.equal(w.player.armor, 0)
  w.player.orbs.fire = 3
  w.player.orbs.mana = 2
  w.player.levels.meteor = 4
  e.hp = 1
  const seen = run(w, 3, () => ({ fire: true, aimX: e.x, aimZ: e.z }))
  assert.ok(seen.includes('win') && seen.includes('reward') && seen.includes('portalOpen'), seen.join())
  assert.equal(w.player.armor, 0.1)
  const gate = w.portal!
  const d = Math.hypot(gate.x - w.player.x, gate.z - w.player.z)
  assert.ok(d > 2 && d < 6 && w.level.grid.lineOfSight(w.player.x, w.player.z, gate.x, gate.z))
  const walk = run(w, 2, (q) => ({ moveX: gate.x - q.player.x, moveZ: gate.z - q.player.z }))
  assert.equal(walk.filter((q) => q === 'portalEnter').length, 1)

  const j = new World(1, w.level.next!, w.carry)
  assert.equal(j.level.id, 'jungle')
  assert.deepEqual([j.player.orbs, j.player.levels.meteor, j.player.mana, j.player.armor, j.player.items[0].id], [{ fire: 3, mana: 2, regen: 0, life: 0 }, 4, 110, 0.1, 'bone_armor'])
  assert.deepEqual(new Set(j.enemies.map((q) => q.kind)), new Set(['reptile', 'snake', 'gorgon']))
  const g = j.enemies.find((q) => q.kind === 'reptile')!
  j.enemies = [g]
  place(g, j.player.x, j.player.z - 2)
  while (j.player.hp === 100 && j.time < 5) j.step(DT, still(j))
  assert.ok(Math.abs(j.player.hp - (100 - TUNING.enemies.reptile.damage * 0.9)) < 1e-6, `броня должна снизить урон: ${j.player.hp}`)
})

test('в джунглях враги находят дорогу к игроку с любой поляны', () => {
  for (const kind of ['reptile', 'snake'] as const) {
    const all = new World(1, 'jungle').enemies.filter((e) => e.kind === kind)
    for (let i = 0; i < all.length; i += 13) {
      const w = new World(1, 'jungle')
      const e = w.enemies.filter((q) => q.kind === kind)[i]
      w.enemies = [e]
      e.state = 'chase'
      for (let t = 0; t < 70 && w.player.hp === 100; t += DT) { e.unseen = 0; w.step(DT, still(w)) }
      assert.ok(w.player.hp < 100, `${kind} ${i} застрял в ${e.x / CELL},${e.z / CELL}`)
    }
  }
})

test('телепорт переносит под курсор, стоит маны и не пускает в стены и мебель', () => {
  const w = arena(1)
  w.enemies.length = 0; w.won = true
  place(w.player, 14, 66)
  w.step(DT, { ...still(w), teleport: true, aimX: 18, aimZ: 62 })
  assert.ok(Math.hypot(w.player.x - 18, w.player.z - 62) < 0.01, `${w.player.x},${w.player.z}`)
  assert.equal(w.player.px, w.player.x)
  assert.equal(w.player.mana, 100 - TUNING.teleport.cost)
  w.player.mana = 5; w.player.teleportCd = 0
  w.step(DT, { ...still(w), teleport: true, aimX: 14, aimZ: 66 })
  assert.ok(Math.hypot(w.player.x - 18, w.player.z - 62) < 0.01, 'без маны телепорт не работает')

  let seed = 5
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const id of ['dungeon', 'jungle'] as const) {
    const v = new World(1, id), { grid } = v.level, r = TUNING.player.radius
    v.enemies.length = 0; v.won = true
    let jumps = 0
    for (let i = 0; i < 3000; i++) {
      const p = v.player, from = { x: p.x, z: p.z }
      p.mana = 100; p.teleportCd = 0; v.portal = null
      v.step(DT, { ...still(v), teleport: true, aimX: rnd() * grid.worldW, aimZ: rnd() * grid.worldH })
      if (Math.hypot(p.x - from.x, p.z - from.z) > 0.5) jumps++
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = p.x + a * (r - 0.05), z = p.z + b * (r - 0.05)
        assert.ok(!grid.isSolid(Math.floor(x / CELL), Math.floor(z / CELL)), `${id}: застрял в стене ${x},${z}`)
      }
      for (const c of v.level.colliders) assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > c.r + r - 0.3, `${id}: застрял в предмете ${c.x},${c.z}`)
    }
    assert.ok(jumps > 1000, `${id}: прыжков ${jumps}`)
  }
})

test('повторная зачистка уровня не даёт вторую такую же вещь', () => {
  const first = arena(1)
  first.enemies.length = 0
  first.step(DT, still(first))
  const again = arena(1, first.carry)
  again.enemies.length = 0
  again.step(DT, still(again))
  assert.equal(again.player.armor, 0.1)
  assert.equal(again.player.items.length, 1)
  assert.ok(again.events.some((e) => e.type === 'reward' && !e.fresh))
})

test('уровни просторные, врагов много, и все они медленнее героя', () => {
  for (const l of [buildDungeon(), buildJungle()]) {
    assert.ok(l.enemies.length >= 500 && l.enemies.length <= 580, `${l.name}: врагов ${l.enemies.length}`)
    const free = l.grid.solid.reduce((n, s) => n + (s ? 0 : 1), 0)
    assert.ok(free > 4100, `${l.name}: свободных клеток ${free}`)
  }
  const { speed } = TUNING.player
  for (const kind of ['skeleton', 'goblin', 'reptile', 'snake', 'spider'] as const) assert.ok(TUNING.enemies[kind].run < speed - 0.4 && TUNING.enemies[kind].run > 6.5, kind)
  assert.ok(TUNING.enemies.xeno.run > speed * 1.1, 'ксеноморф быстрее героя')
  assert.equal(TUNING.enemies.spitter.run, speed / 2, 'жирный вдвое медленнее')
})

test('последние враги сами находят героя', () => {
  const w = new World(1)
  w.enemies.forEach((e, i) => { if (i % 50) e.state = 'dead' })
  let t = 0
  for (; t < 90 && w.player.hp === 100; t += DT) w.step(DT, still(w))
  assert.ok(w.player.hp < 100, 'никто не пришёл')
})

test('толпа не вдавливает врагов и героя в стены', () => {
  const w = arena(1), g = w.level.grid
  // Угол комнаты входа: герой прижат, на него наваливаются все сразу.
  const corner = { x: 0, z: 0 }
  for (let x = Math.floor(w.level.spawn.x / 2), z = Math.floor(w.level.spawn.z / 2); ; ) {
    if (!g.isSolid(x - 1, z)) x--; else if (!g.isSolid(x, z + 1)) z++; else { corner.x = x * 2 + 0.6; corner.z = z * 2 + 1.4; break }
  }
  place(w.player, corner.x, corner.z)
  w.enemies.forEach((e, i) => { place(e, corner.x + 0.5 + (i % 5) * 0.3, corner.z - 0.5 - Math.floor(i / 5) * 0.3); e.state = 'chase' })
  for (let i = 0; i < 60 * 6; i++) {
    w.player.hp = 100
    w.step(DT, still(w))
    for (const b of [w.player, ...w.enemies]) assert.ok(!g.isSolid(Math.floor(b.x / 2), Math.floor(b.z / 2)), `шаг ${i}: ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`)
  }
})

test('из сундуков выпадают все три вида сфер, примерно поровну', () => {
  const n = { fire: 0, mana: 0, regen: 0 }
  for (let seed = 1; seed <= 300; seed++) {
    const w = arena(seed)
    w.enemies.length = 1
    const [c] = w.chests
    c.hp = 1
    place(w.player, c.x, c.z + 4)
    for (let i = 0; i < 40 && !w.orbs.length; i++) w.step(DT, { ...still(w), fire: true, aimX: c.x, aimZ: c.z })
    n[w.orbs[0].kind]++
  }
  for (const [kind, k] of Object.entries(n)) assert.ok(k > 70 && k < 130, `${kind}: ${k} из 300`)
})

test('сферы маны поднимают предел и скорость восстановления', () => {
  const w = arena(1)
  w.enemies.length = 1
  w.enemies[0].state = 'recover'; w.enemies[0].timer = 999
  Object.assign(w.player.orbs, { mana: 4, regen: 10 })
  w.player.mana = 0
  run(w, 1, () => ({}))
  assert.ok(Math.abs(w.player.mana - 12) < 0.01, `за секунду ${w.player.mana}`)
  run(w, 10, () => ({}))
  assert.equal(w.player.mana, 120)
})

test('каждый уровень делает заклинание сильнее и дороже', () => {
  const gain = { fireball: 'damage', flame: 'dps', meteor: 'radius', lightning: 'damage', shield: 'capacity', teleport: 'wave' }
  for (const id of SPELL_IDS) {
    for (let l = 2; l <= MAX_LEVEL; l++) {
      const a = spellAt(id, l - 1) as Record<string, number>, b = spellAt(id, l) as Record<string, number>
      assert.ok(b.cost > a.cost && b[gain[id]] > a[gain[id]], `${id} ${l}`)
      if (id === 'lightning') assert.ok(b.targets > a.targets)
    }
    assert.ok(spellAt(id, MAX_LEVEL).cost < 100, `${id}: на высшем уровне должно хватать маны без сфер`)
  }
})

/** Герой у обелиска на учебной карте, врагов рядом нет. */
function shrine() {
  const l = buildArena()
  l.obelisks.push({ x: 14, z: 62 })
  const w = new World(1, l)
  w.enemies.length = 1
  place(w.enemies[0], 62, 28)
  w.enemies[0].state = 'recover'; w.enemies[0].timer = 9999
  place(w.player, 14, 64)
  return w
}

test('обелиск: улучшает одно заклинание, один раз и не выше пятого уровня', () => {
  const w = shrine()
  assert.equal(run(w, 2, () => ({})).filter((t) => t === 'obelisk').length, 1, 'предлагает один раз за подход')
  w.player.levels.lightning = MAX_LEVEL
  assert.equal(w.upgrade(0, 'lightning'), false, 'высший уровень')
  assert.equal(w.obelisks[0].used, false, 'отказ не тратит обелиск')
  assert.equal(w.upgrade(0, 'fireball'), true)
  assert.deepEqual([w.player.levels.fireball, w.spells.fireball.damage, w.spells.fireball.cost], [2, 38, 5])
  assert.equal(w.upgrade(0, 'meteor'), false, 'обелиск уже потрачен')
  assert.equal(run(w, 2, () => ({})).filter((t) => t === 'obelisk').length, 0)
  const far = shrine()
  place(far.player, 14, 70)
  assert.equal(far.upgrade(0, 'meteor'), false, 'издалека нельзя')
})

test('обелиск не открывается, пока рядом нападают', () => {
  const w = shrine(), e = w.enemies[0]
  place(e, 14, 69)
  const seen = run(w, 1.5, () => ({}))
  assert.ok(seen.includes('obeliskBusy') && !seen.includes('obelisk'), seen.join())
  e.state = 'dead'
  assert.ok(run(w, 1, () => ({})).includes('obelisk'))
})

test('телепорт со второго уровня бьёт волной вокруг места прибытия', () => {
  for (const level of [1, 2]) {
    const { w, e } = duel('skeleton', 6)
    e.state = 'recover'; e.timer = 99
    const l = new World(1, w.level, { ...w.carry, levels: { ...w.carry.levels, teleport: level } })
    l.enemies = [e]
    place(l.player, w.player.x, w.player.z)
    l.step(DT, { ...still(l), teleport: true, aimX: e.x, aimZ: e.z + 2 })
    assert.equal(e.hp, TUNING.enemies.skeleton.hp - (level === 2 ? 25 : 0), `уровень ${level}`)
  }
})

test('до обелисков можно дойти, и по два стоит на каждом уровне', () => {
  for (const l of [buildDungeon(), buildJungle(), buildShip(), buildHell()]) {
    assert.equal(l.obelisks.length, l.id === 'hell' ? 0 : 2)
    const { w } = l.grid, cell = (x: number, z: number) => Math.floor(z / CELL) * w + Math.floor(x / CELL)
    const seen = new Set([cell(l.spawn.x, l.spawn.z)])
    for (const c of seen) for (const n of [c - 1, c + 1, c - w, c + w]) if (!l.blocked[n]) seen.add(n)
    for (const o of [...l.obelisks, ...l.springs]) assert.ok([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([x, z]) => seen.has(cell(o.x + x, o.z + z))), `${l.name}: ${o.x}, ${o.z}`)
    for (const e of l.enemies) assert.ok(seen.has(cell(e.x, e.z)), `${l.name}: враг отрезан ${e.x}, ${e.z}`)
  }
})

test('стычка с одной стаей не поднимает полкарты', () => {
  for (const id of ['dungeon', 'jungle', 'ship', 'hell'] as const) {
    const w = new World(1, id), awake = new Set<number>(), { grid } = w.level
    // Засады проверяются отдельно: здесь важно, как далеко расходится тревога.
    w.level.ambushes = []
    const note = () => { for (const e of w.enemies) if (!['idle', 'wander', 'dead', 'hidden', 'lurk', 'dormant'].includes(e.state)) awake.add(e.id) }
    for (let i = 0; i < 600; i++) { w.step(DT, still(w)); note() }
    assert.equal(awake.size, 0, `${id}: на старте проснулись ${awake.size}`)
    const e = w.enemies[5]
    const a = Array.from({ length: 24 }, (_, i) => i * 0.26).find((q) => grid.lineOfSight(e.x + Math.sin(q) * 14, e.z + Math.cos(q) * 14, e.x, e.z))!
    place(w.player, e.x + Math.sin(a) * 14, e.z + Math.cos(a) * 14)
    for (let i = 0; i < 180; i++) { w.player.hp = 100; w.step(DT, { ...still(w), fire: true, aimX: e.x, aimZ: e.z }); note() }
    assert.ok(awake.size > 3 && awake.size < 110, `${id}: проснулись ${awake.size}`)
  }
})

test('на карту попадает только то, что герой видел вблизи', () => {
  const w = new World(1), { grid, rooms } = w.level
  const cell = (x: number, z: number) => Math.floor(z / CELL) * grid.w + Math.floor(x / CELL)
  const share = (name: string) => {
    const r = rooms.find((q) => q.name === name)!
    let n = 0, all = 0
    for (let j = r.z; j < r.z + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) if (!grid.isSolid(i, j)) { all++; n += w.explored[j * grid.w + i] }
    return n / all
  }
  w.step(DT, still(w))
  assert.ok(share('Вход') > 0.9, `вход ${share('Вход')}`)
  for (const r of rooms.slice(1)) assert.ok(share(r.name) < 0.1, `${r.name}: ${share(r.name)}`)
  for (const c of w.seen) assert.ok(!grid.isSolid(c % grid.w, Math.floor(c / grid.w)))
  assert.equal(w.seen.length, w.explored.reduce((a, b) => a + b, 0))
  // Побывали в архиве — он остаётся на карте и после ухода.
  w.enemies.length = 1
  place(w.player, 32, 28); run(w, 0.3, () => ({}))
  place(w.player, w.level.spawn.x, w.level.spawn.z); run(w, 0.3, () => ({}))
  assert.ok(share('Архив') > 0.4 && w.explored[cell(32, 28)])
  assert.ok(share('Казарма') < 0.1)
})

const lab = (path: string[]) => path.join('')
/** Один ксеноморф на учебной карте; герой в комнате входа. */
function hunt(x: number, z: number, state: 'lurk' | 'chase' = 'lurk') {
  const w = arena(1), e = w.enemies[0]
  w.enemies = [e]
  Object.assign(e, { kind: 'xeno', hp: TUNING.enemies.xeno.hp, state, wait: 0 })
  place(e, x, z); place(w.player, 14, 65)
  return { w, e }
}

test('ксеноморф не бежит в лоб: крадётся вне взгляда, прыгает и больно кусает', () => {
  let ambush = 0
  for (let seed = 1; seed <= 12; seed++) {
    const { w, e } = hunt(22, 44)
    ;(w as unknown as { seed: number }).seed = seed * 991
    const states: string[] = []
    let hidden = 0, stalked = 0
    for (let i = 0; i < 60 * 14 && w.player.hp === 100; i++) {
      w.step(DT, still(w))
      if (e.state === 'stalk' || e.state === 'lurk') { stalked++; if (!w.level.grid.lineOfSight(e.x, e.z, w.player.x, w.player.z)) hidden++ }
      if (states[states.length - 1] !== e.state) states.push(e.state)
    }
    assert.ok(states.includes('leap'), lab(states))
    assert.ok(w.player.hp <= 100 - TUNING.enemies.xeno.damage + 1, `укусил на ${100 - w.player.hp}`)
    if (stalked > 30 && hidden / stalked > 0.7) ambush++
  }
  assert.ok(ambush >= 9, `засад ${ambush} из 12`)
})

test('ксеноморф догоняет убегающего героя, а жирный — нет', () => {
  const gap = (kind: 'xeno' | 'spitter') => {
    const { w, e } = hunt(52, 62, 'chase')
    Object.assign(e, { kind, leapCd: 999, timer: 0 })
    place(w.player, 47, 62); place(e, 32, 62)
    const from = Math.hypot(e.x - w.player.x, e.z - w.player.z)
    for (let i = 0; i < 70; i++) { w.player.hp = 100; if (kind === 'spitter') e.state = 'chase'; w.step(DT, { ...still(w), moveX: 1, moveZ: 0 }) }
    return from - Math.hypot(e.x - w.player.x, e.z - w.player.z)
  }
  assert.ok(gap('xeno') > 1)
  assert.ok(gap('spitter') < -2)
})

test('ксеноморф в шахте неуязвим и не виден, а рядом с героем выбивает решётку', () => {
  const l = buildArena()
  l.vents.push({ x: 14, z: 56, rot: 0 })
  l.enemies = [{ x: 14, z: 56.75, kind: 'xeno', vent: 0 }]
  const w = new World(1, l), e = w.enemies[0]
  place(w.player, 14, 70)
  w.step(DT, { ...still(w), meteor: true, aimX: 14, aimZ: 58 })
  assert.ok(!run(w, 2, () => ({})).includes('ventBurst'))
  assert.equal(e.state, 'hidden')
  assert.equal(e.hp, TUNING.enemies.xeno.hp)
  assert.equal(w.won, false, 'уровень не зачищен, пока он там')
  place(w.player, 14, 63)
  const seen = run(w, 2, () => ({}))
  assert.ok(seen.includes('ventBurst') && seen.includes('leap') && seen.includes('playerHit'), lab(seen))
  assert.equal(w.openVents[0], true)
})

test('жирный ксеноморф плюётся кислотой издалека: стоящего травит, бегущий вбок может увернуться', () => {
  const shoot = (moveX: number) => {
    const { w, e } = duel('goblin', 7)
    Object.assign(e, { kind: 'spitter', hp: 300, state: 'chase', timer: 0 })
    const seen: string[] = []
    for (let i = 0; i < 100 && !seen.includes('acidHit'); i++) { w.step(DT, { ...still(w), moveX: i > 30 ? (i > 45 ? -moveX : moveX) : 0 }); seen.push(...w.events.map((q) => q.type)); w.events = [] }
    assert.ok(seen.includes('spit') && seen.includes('acidHit'), lab(seen))
    return w.player
  }
  const hit = shoot(0)
  assert.ok(hit.hp < 100 && hit.poison > 0)
  assert.equal(shoot(1).hp, 100)
  // Сквозь стену не плюёт.
  const { w, e } = duel('goblin', 7)
  Object.assign(e, { kind: 'spitter', hp: 300, state: 'chase', timer: 0 })
  place(e, 38, 62)
  assert.ok(!run(w, 0.8, () => ({})).includes('spit'))
})

test('корабль: лабиринт с тремя видами врагов и обитаемыми шахтами', () => {
  const l = buildShip(), n = { spider: 0, xeno: 0, spitter: 0, brute: 0 } as Record<string, number>
  for (const e of l.enemies) n[e.kind]++
  assert.deepEqual(Object.keys(n).length, 4)
  assert.ok(n.spider > 250 && n.xeno > 40 && n.spitter > 18, JSON.stringify(n))
  const inVents = l.enemies.filter((e) => e.vent !== undefined)
  assert.ok(inVents.length > 12 && inVents.length < n.xeno)
  for (const v of l.vents) {
    const at = (k: number) => l.grid.isSolid(Math.floor((v.x + Math.sin(v.rot) * k) / CELL), Math.floor((v.z + Math.cos(v.rot) * k) / CELL))
    assert.ok(at(-0.5) && !at(0.5), 'решётка должна быть на стене')
  }
  for (const c of l.colliders) assert.ok(Math.hypot(c.x - l.spawn.x, c.z - l.spawn.z) > 2.5)
})

test('последние враги корабля, даже из шахт, сами находят героя', () => {
  const w = new World(1, 'ship'), keep = w.enemies.filter((e) => e.kind === 'xeno').filter((_, i) => i % 8 === 0).slice(0, 5)
  for (const e of w.enemies) if (!keep.includes(e)) e.state = 'dead'
  assert.ok(keep.some((e) => e.state === 'hidden'))
  let bites = 0
  for (let t = 0; t < 60 && bites < 6; t += DT) { w.player.hp = 100; w.step(DT, still(w)); bites += w.events.filter((e) => e.type === 'playerHit').length; w.events = [] }
  assert.ok(bites >= 6, `укусов ${bites}`)
  assert.ok(keep.every((e) => e.state !== 'hidden'))
})

test('цитадель: четыре источника в пустых квадратных залах, ни одного обелиска, восемь мини-боссов', () => {
  const l = buildHell(), n = { knight: 0, imp: 0, arachnid: 0 } as Record<string, number>
  for (const e of l.enemies) n[e.kind]++
  assert.equal(l.springs.length, 4)
  assert.equal(l.obelisks.length, 0)
  assert.deepEqual(Object.keys(n).length, 3)
  assert.ok(n.arachnid === 8 && n.knight > 150 && n.imp > 60, JSON.stringify(n))
  for (const { x, z, room: r } of l.springs) {
    assert.equal(r.w, r.h)
    assert.ok(x === (r.x + r.w / 2) * CELL && z === (r.z + r.h / 2) * CELL, 'источник посередине')
    assert.ok(!l.enemies.some((e) => e.x > r.x * CELL && e.x < (r.x + r.w) * CELL && e.z > r.z * CELL && e.z < (r.z + r.h) * CELL), 'в зале источника никого нет заранее')
  }
})

/** Цитадель без врагов: остаются только источники. */
function springs(carry?: Carry) {
  const l = buildHell()
  l.enemies = []
  const w = new World(3, l, carry), s = w.sources[0], { room } = l.springs[0]
  return { w, s, room }
}

test('источник просыпается, когда герой входит в его зал, и рождает врагов не больше предела', () => {
  const { w, s, room } = springs()
  place(w.player, (room.x - 1) * CELL, (room.z + 7) * CELL)
  run(w, 2, () => ({}))
  assert.equal(s.state, 'dormant')
  assert.equal(w.alive, 0)
  place(w.player, (room.x + 0.6) * CELL, (room.z + 7) * CELL)
  const seen: string[] = []
  let most = 0
  for (let t = 0; t < 40; t += DT) { w.player.hp = 100; w.step(DT, still(w)); most = Math.max(most, w.alive); seen.push(...w.events.map((e) => e.type)); w.events = [] }
  assert.ok(seen.includes('sourceWake') && seen.filter((e) => e === 'spawn').length >= TUNING.source.first, lab(seen))
  assert.equal(most, TUNING.source.brood)
  assert.deepEqual([...new Set(w.enemies.map((e) => e.kind))].sort(), ['imp', 'knight', 'source'])
  assert.equal(w.sources.filter((o) => o.state === 'active').length, 1, 'остальные спят')
  // Убитых сменяют новые, а тела исчезают.
  const before = w.total
  for (const e of w.enemies) if (e.kind !== 'source') { e.state = 'dead'; e.hp = 0; e.timer = 0 }
  for (let t = 0; t < 12; t += DT) { w.player.hp = 100; w.step(DT, still(w)) }
  assert.ok(w.alive > 5 && w.total > before, `живых ${w.alive}, всего ${w.total}`)
  assert.ok(w.enemies.length <= 4 + 2 * TUNING.source.brood, `тела не убраны: ${w.enemies.length}`)
})

test('разрушенный источник больше никого не рождает и один раз улучшает заклинание', () => {
  const { w, s } = springs()
  place(w.player, s.x, s.z + 9)
  w.step(DT, still(w))
  assert.equal(s.state, 'active')
  ;(w as any).hurtEnemy(s, 5000, 0, -1)
  assert.equal(s.state, 'dead')
  assert.equal(w.obelisks.length, 1)
  for (const e of w.enemies) if (e.kind !== 'source') e.state = 'dead'
  w.events = []
  const seen = run(w, 4, () => ({}))
  assert.ok(!seen.includes('spawn'))
  assert.equal(w.won, false, 'остались ещё три источника')
  place(w.player, s.x, s.z + 2.6)
  assert.ok(run(w, 0.8, () => ({})).includes('obelisk'))
  assert.ok(w.upgrade(0, 'fireball'))
  assert.equal(w.player.levels.fireball, 2)
  assert.ok(!w.upgrade(0, 'fireball'), 'второй раз нельзя')
  for (const o of w.sources) (w as any).hurtEnemy(o, 5000, 0, 0)
  for (const e of w.enemies) e.state = 'dead'
  run(w, 0.1, () => ({}))
  assert.equal(w.won, true)
})

test('источник можно разрушить обычными заклинаниями, а метеор его только ранит', () => {
  // Герой, собравший на трёх уровнях большую часть сфер.
  const { w, s } = springs({ ...NEW_HERO, orbs: { fire: 20, mana: 20, regen: 20, life: 0 }, levels: { ...NEW_HERO.levels, fireball: 3, lightning: 3 } })
  place(w.player, s.x, s.z + 9)
  w.step(DT, { ...still(w), meteor: true, aimX: s.x, aimZ: s.z })
  run(w, 2.5, () => ({}))
  assert.ok(s.hp < TUNING.enemies.source.hp && s.hp > 0, `${s.hp}`)
  for (let t = 0; t < 180 && s.state !== 'dead'; t += DT) { w.player.hp = 100; w.step(DT, { ...still(w), fire: true, aimX: s.x, aimZ: s.z }) }
  assert.equal(s.state, 'dead')
})

test('поле мини-босса принимает урон раньше здоровья и восстанавливается, если его не трогать', () => {
  const { w, e } = duel('goblin', 12), A = TUNING.arachnid, { hp } = TUNING.enemies.arachnid
  Object.assign(e, { kind: 'arachnid', hp, shield: A.shield, state: 'recover', timer: 99 })
  const hurt = (n: number) => (w as any).hurtEnemy(e, n, 0, -1)
  hurt(100)
  assert.equal(e.hp, hp)
  assert.equal(e.shield, A.shield - 100)
  hurt(A.shield)
  assert.equal(e.shield, 0)
  assert.equal(e.hp, hp - 100)
  assert.ok(w.events.some((q) => q.type === 'bossShield' && q.broken))
  place(w.player, 14, 6)
  const idle = (t: number) => { for (let i = 0; i < t * 60; i++) { Object.assign(e, { state: 'recover', timer: 99 }); w.step(DT, still(w)) } }
  idle(A.calm - 0.5)
  assert.equal(e.shield, 0)
  idle(A.shield / A.refill + 1)
  assert.equal(e.shield, A.shield)
  assert.equal(e.hp, hp - 100, 'здоровье само не растёт')
})

test('бес бросает огонь издалека, а вблизи дерёт когтями; арахнид бьёт очередью', () => {
  const fight = (kind: 'imp' | 'arachnid', d: number) => {
    const { w, e } = duel('goblin', d)
    Object.assign(e, { kind, hp: TUNING.enemies[kind].hp, state: 'chase', timer: 0 })
    const seen: string[] = []
    for (let i = 0; i < 150; i++) { w.player.hp = 100; w.step(DT, still(w)); seen.push(...w.events.map((q) => q.type)); w.events = [] }
    return seen
  }
  const far = fight('imp', 8)
  assert.ok(far.includes('spit') && far.includes('playerHit'), lab(far))
  const near = fight('imp', 1.6).slice(0, 400)
  assert.ok(near.indexOf('playerHit') >= 0 && (near.indexOf('spit') < 0 || near.indexOf('playerHit') < near.indexOf('spit')), lab(near))
  assert.ok(fight('arachnid', 10).filter((q) => q === 'spit').length > 8)
  assert.ok(fight('arachnid', 3).includes('stomp'))
})

test('портал посреди карты есть на каждом уровне, до него можно дойти, и он сразу уводит дальше', () => {
  for (const [l, to] of [[buildDungeon(), 'jungle'], [buildJungle(), 'ship'], [buildShip(), 'hell'], [buildHell(), 'dungeon']] as const) {
    const g = l.gate!, open = reachable(l.grid, l.blocked, l.spawn)
    assert.ok(open[Math.floor(g.z / CELL) * l.grid.w + Math.floor(g.x / CELL)], `${l.name}: не дойти`)
    assert.ok(Math.abs(g.x / l.grid.worldW - 0.5) < 0.15 && Math.abs(g.z / l.grid.worldH - 0.5) < 0.15, `${l.name}: портал не в центре`)
    assert.ok(l.colliders.every((c) => Math.hypot(c.x - g.x, c.z - g.z) > c.r + 1.5), `${l.name}: портал загорожен`)
    l.enemies = []; l.springs = []; l.ambushes = []
    const w = new World(1, l)
    w.enemies.push({ ...new World(1).enemies[0], x: l.spawn.x + 500, z: 0, state: 'hidden' })
    place(w.player, g.x + 6, g.z)
    assert.ok(run(w, 0.2, () => ({})).includes('gateSeen'))
    const seen = run(w, 3, (q) => ({ moveX: g.x - q.player.x, moveZ: g.z - q.player.z }))
    assert.equal(w.won, false)
    assert.equal(seen.filter((q) => q === 'portalEnter').length, 1, lab(seen))
    assert.equal(to, l.next ?? 'dungeon')
  }
})

test('поляна в джунглях: из-под земли разом вылезает толпа, но только один раз', () => {
  const l = buildJungle(), a = l.ambushes[0]
  assert.equal(l.ambushes.length, 8)
  l.enemies = []
  const w = new World(5, l), n = TUNING.ambush.count
  run(w, 0.5, () => ({}))
  assert.equal(w.alive, 0, 'на стартовой поляне спокойно')
  place(w.player, a.x + a.r * 0.9, a.z)
  const seen = run(w, 0.6, () => ({}))
  assert.equal(seen.filter((e) => e === 'ambush').length, 1)
  assert.ok(w.alive >= n * 0.85 && w.alive <= n, `вылезло ${w.alive}`)
  for (const e of w.enemies) assert.ok(Math.hypot(e.x - w.player.x, e.z - w.player.z) > 2 && !l.grid.isSolid(Math.floor(e.x / CELL), Math.floor(e.z / CELL)))
  const { alive } = w
  place(w.player, l.spawn.x, l.spawn.z); run(w, 0.3, () => ({}))
  place(w.player, a.x, a.z)
  assert.ok(!run(w, 0.6, () => ({})).includes('ambush'))
  assert.equal(w.alive, alive)
})

test('в луже герой вдвое медленнее', () => {
  const pace = (wet: boolean) => {
    const l = buildArena()
    l.enemies = []
    if (wet) l.puddles.push({ x: l.spawn.x, z: l.spawn.z, r: 50 })
    const w = new World(1, l)
    w.won = true
    for (let i = 0; i < 40; i++) w.step(DT, { ...still(w), moveX: 1 })
    return w.player.vx
  }
  assert.ok(Math.abs(pace(true) / pace(false) - 0.5) < 0.01)
  const l = buildJungle(), inside = (x: number, z: number) => l.puddles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r)
  assert.ok(l.puddles.length > 40 && !inside(l.spawn.x, l.spawn.z) && !inside(l.gate!.x, l.gate!.z))
})

test('у порталов стоит стража, а мини-боссов столько, сколько задумано', () => {
  const near = (l: Level, kind: string, r: number) => l.enemies.filter((e) => e.kind === kind && Math.hypot(e.x - l.gate!.x, e.z - l.gate!.z) < r).length
  const all = (l: Level, kind: string) => l.enemies.filter((e) => e.kind === kind).length
  const [dungeon, jungle, ship, hell] = (['dungeon', 'jungle', 'ship', 'hell'] as const).map((id) => new World(1, id).level)
  assert.ok(near(dungeon, 'goblin', 14) >= 18, `гоблинов у портала ${near(dungeon, 'goblin', 14)}`)
  assert.deepEqual([all(jungle, 'gorgon'), near(jungle, 'gorgon', 14)], [1, 1])
  assert.deepEqual([all(ship, 'brute'), near(ship, 'brute', 14)], [5, 2])
  assert.deepEqual([all(hell, 'arachnid'), near(hell, 'arachnid', 14)], [8, 3])
  for (const l of [dungeon, jungle, ship, hell]) {
    const open = reachable(l.grid, l.blocked, l.spawn)
    for (const e of l.enemies) if (BOSSES.includes(e.kind)) assert.ok(open[Math.floor(e.z / CELL) * l.grid.w + Math.floor(e.x / CELL)], `${l.name}: ${e.kind} недоступен`)
  }
})

/** Герой и один босс на расстоянии d друг от друга. */
function versus(kind: 'brute' | 'gorgon', d: number) {
  const w = arena(1)
  w.enemies.length = 1
  const e = w.enemies[0]
  Object.assign(e, { kind, hp: TUNING.enemies[kind].hp, state: 'chase' })
  place(w.player, 14, 65); place(e, 14, 65 - d)
  return { w, e }
}

test('горгона выпускает по три стрелы сразу, и от них можно уйти в сторону', () => {
  // Один залп: герой стоит или бежит через всю комнату.
  const volley = (move: number) => {
    const { w } = versus('gorgon', 8), counts: number[] = [], known = new Set<number>()
    if (move) place(w.player, 8, 65)
    for (let i = 0; i < 90; i++) {
      w.step(DT, { ...still(w), moveX: move })
      const fresh = w.spits.filter((s) => !known.has(s.id))
      for (const s of fresh) known.add(s.id)
      if (fresh.length) { counts.push(fresh.length); assert.ok(fresh.every((s) => s.shot === 'arrow')) }
    }
    return { counts, hits: w.events.filter((e) => e.type === 'playerHit').length }
  }
  assert.deepEqual(volley(0), { counts: [3], hits: 1 })
  assert.deepEqual(volley(1), { counts: [3], hits: 0 })
})

test('большой ксеноморф прыгает на героя, а метеор и толчки его не берут', () => {
  const { w, e } = versus('brute', 8)
  const seen = new Set<string>()
  for (let i = 0; i < 60 * 3 && !w.player.dead; i++) { w.step(DT, still(w)); seen.add(e.state) }
  assert.ok(seen.has('crouch') && seen.has('leap'), [...seen].join())
  assert.ok(w.player.hp < 100)
  w.castMeteor({ ...still(w), aimX: e.x, aimZ: e.z } as Input)
  const { hp } = e
  for (let i = 0; i < 70; i++) w.step(DT, still(w))
  assert.ok(e.hp > 0 && e.hp <= hp)
  ;(w as any).kill(e, 0, 0, 0)
  assert.equal(w.chests.length, arena(1).chests.length)
  assert.equal(w.orbs.length, TUNING.bossOrbs + 1)
  assert.equal(w.orbs.filter((o) => o.kind === 'life').length, 1)
})

test('молния первого уровня поражает шестерых', () => {
  assert.equal(spellAt('lightning', 1).targets, 6)
})

test('сфера здоровья: +5 к пределу навсегда, и на следующем уровне тоже', () => {
  const w = arena(1)
  w.enemies.length = 1
  Object.assign(w.enemies[0], { state: 'recover', timer: 999 })
  w.orbs.push({ id: 7000, kind: 'life', x: w.player.x + 0.5, z: w.player.z, t: 1 })
  run(w, 0.2, () => ({}))
  assert.deepEqual([w.maxHp, w.player.hp], [105, 105])
  w.player.hp = 50
  run(w, 12, () => ({}))
  assert.equal(w.player.hp, 105)
  const next = new World(1, 'jungle', w.carry)
  assert.deepEqual([next.maxHp, next.player.hp], [105, 105])
})

test('силовое поле растёт всё быстрее: +40, +60, +80, +100', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((l) => spellAt('shield', l).capacity), [80, 120, 180, 260, 360])
})
