import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CELL, Grid } from '../src/sim/grid.ts'
import { buildArena } from './arena.ts'
import { reachable } from '../src/sim/crowd.ts'
import { buildHell } from '../src/sim/hell.ts'
import { buildCity } from '../src/sim/city.ts'
import { buildHive } from '../src/sim/hive.ts'
import { buildGauntlet } from '../src/sim/gauntlet.ts'
import { buildShip } from '../src/sim/ship.ts'
import { buildJungle } from '../src/sim/jungle.ts'
import { BOSSES, buildDungeon, zoneAt, type EnemyKind, type Level } from '../src/sim/level.ts'
import { MAX_LEVEL, SPELL_IDS, spellAt, spellsAt } from '../src/sim/spells.ts'
import { DIFFICULTY, TUNING, globeSize, World, type Carry, type Input, NEW_HERO } from '../src/sim/world.ts'

const DT = 1 / 60
/** Мир на учебной карте. */
/** Герой, нашедший все навыки. */
const SKILLED: Carry = { ...NEW_HERO, levels: { fireball: 1, flame: 1, meteor: 1, lightning: 1, shield: 1, teleport: 1, hydra: 1, globe: 1 } }
const arena = (seed: number, carry: Carry = SKILLED) => new World(seed, buildArena(), carry)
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
  assert.ok(casts <= 3, `понадобилось ${casts}`)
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

test('метеор: на первом уровне убивает обычных врагов даже на высокой сложности, крепких — только с прокачкой, боссов ранит', () => {
  const after = (kind: EnemyKind, level: number) => {
    const { w, e } = duel('goblin', 8)
    const { hp } = TUNING.enemies[kind], shield = kind === 'sergeant' ? TUNING.fields.sergeant.shield : 0
    Object.assign(w.player.levels, { meteor: level })
    Object.assign(w, { spells: spellsAt(w.player.levels) })
    w.player.orbs.mana = 100; w.player.mana = w.maxMana
    Object.assign(e, { kind, hp: hp * (level === 1 ? DIFFICULTY.hard.hp : 1), shield, state: 'recover', timer: 99 })
    const was = e.hp + shield
    w.step(DT, { ...still(w), meteor: true, aimX: e.x, aimZ: e.z })
    run(w, 1, () => ({}))
    return e.state === 'dead' ? 'убит' : Math.round(was - e.hp - e.shield)
  }
  for (const kind of ['skeleton', 'goblin', 'snake', 'reptile', 'spider', 'xeno', 'knight', 'imp', 'trooper', 'gnawer'] as const) assert.equal(after(kind, 1), 'убит', kind)
  assert.deepEqual([after('spitter', 2), after('spitter', 3)], [320, 'убит'])
  assert.deepEqual([after('sergeant', 3), after('sergeant', 4)], [450, 'убит'])
  // Крупные понемногу лечатся, поэтому урон сверяем с небольшим допуском.
  for (const [level, dmg] of [[1, 220], [5, 900]]) { const got = after('hulk', level); assert.ok(typeof got === 'number' && got <= dmg && got > dmg - 12, `громила, уровень ${level}: ${got}`) }
})

test('зажатая клавиша повторяет заклинание, как только оно остынет', () => {
  const hold = (key: string, event: string, seconds: number, over: Partial<Input> = {}, each = (_w: World) => {}) => {
    const { w, e } = duel('goblin', 8)
    let n = 0
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      w.player.mana = 100; w.player.hp = 100
      Object.assign(e, { hp: 1e6, state: 'recover', timer: 9, vx: 0, vz: 0 })
      each(w)
      w.events.length = 0
      w.step(DT, { ...still(w), aimX: e.x, aimZ: e.z, [key]: true, ...over })
      n += w.events.filter((v) => v.type === event).length
    }
    return { n, w }
  }
  const S = TUNING, times = (s: number, cd: number) => Math.floor(s / cd) + 1
  const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) <= 1 && got > 1, `${what}: ${got}, ждали около ${want}`)
  near(hold('meteor', 'meteorCast', 10, {}).n, times(10, S.meteor.cooldown), 'метеор')
  near(hold('lightning', 'lightning', 5).n, times(5, S.lightning.cooldown), 'молния')
  near(hold('shield', 'shieldUp', 13, {}, (w) => { w.player.shield = Math.min(w.player.shield, 10) }).n, times(13, S.shield.cooldown), 'щит')
  // Целый щит заново не ставится, живых гидр зажатая клавиша не вытесняет.
  assert.equal(hold('shield', 'shieldUp', 9).n, 1)
  const { n, w } = hold('hydra', 'hydraRise', 8)
  assert.deepEqual([n, w.hydras.length], [S.hydras.max, S.hydras.max])
  // Но новое нажатие ставит гидру взамен самой старой.
  const oldest = w.hydras[0].id
  w.step(DT, still(w)); w.player.mana = 100
  w.step(DT, { ...still(w), hydra: true })
  assert.ok(w.hydras.length === S.hydras.max && w.hydras.every((h) => h.id !== oldest))
  // Шаровая молния дороже ста маны.
  const g = hold('globe', 'globeCast', 9, {}, (v) => { v.player.orbs.mana = 100; v.player.mana = v.maxMana })
  near(g.n, times(9, S.globe.cooldown), 'шаровая молния')
  // Телепорт прыгает, пока курсор далеко, и не топчется на месте.
  const far = hold('teleport', 'teleport', 3, {}, () => {})
  assert.ok(far.n >= 1 && far.n <= 2, `телепорт: ${far.n}`)
})

test('счёт убитых: каждый враг один раз, источники и турели не в счёт', () => {
  const w = new World(1, 'city')
  assert.equal(w.slain, 0)
  const was = w.alive
  for (const kind of ['trooper', 'turret', 'sergeant'] as const) (w as any).kill(w.enemies.find((e) => e.kind === kind), 0, 0, 0)
  assert.deepEqual([w.slain, was - w.alive], [2, 2])
})

test('пока клавишу держат без маны, отказ звучит изредка', () => {
  const { w } = duel('goblin', 8)
  let n = 0
  for (let i = 0; i < 360; i++) { w.player.mana = 0; w.events.length = 0; w.step(DT, { ...still(w), shield: true }); n += w.events.filter((v) => v.type === 'noMana').length }
  assert.ok(n >= 2 && n <= 3, `отказов ${n}`)
})

test('метеор нельзя бросить сквозь стену', () => {
  const w = arena(1)
  w.enemies = []
  place(w.player, 14, 65)
  w.step(DT, { ...still(w), meteor: true, aimX: 14, aimZ: 200 })
  assert.ok(!w.level.grid.isSolid(Math.floor(w.meteors[0].x / CELL), Math.floor(w.meteors[0].z / CELL)))
})

test('гоблин → сфера на его месте, без сундука: сила фаербола +1%, запас маны +5 или её восстановление +2%', () => {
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
  assert.deepEqual([w.power, w.maxMana, w.manaRegen], [kind === 'fire' ? 1.01 : 1, kind === 'mana' ? 103 : 100, kind === 'regen' ? 10.2 : 10])
  const { w: v, e: t } = duel('goblin', 4)
  v.player.orbs.fire = 2
  v.step(DT, { ...still(v), fire: true, aimX: t.x, aimZ: t.z })
  run(v, 0.2, () => ({}))
  assert.ok(Math.abs(t.hp - (TUNING.enemies.goblin.hp - TUNING.fireball.damage * 1.02)) < 1e-6, `здоровье ${t.hp}`)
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

test('зачистка: награда, портал перед героем и переход с сохранением вещей', () => {
  const { w, e } = duel('skeleton', 4)
  assert.equal(w.player.items.length, 0)
  w.player.orbs.fire = 3
  w.player.orbs.mana = 2
  w.player.levels.meteor = 4
  e.hp = 1
  const seen = run(w, 3, () => ({ fire: true, aimX: e.x, aimZ: e.z }))
  assert.ok(seen.includes('win') && seen.includes('reward') && seen.includes('portalOpen'), seen.join())
  assert.deepEqual(w.player.items.map((i) => i.id), ['demon_heart'])
  const gate = w.portal!
  const d = Math.hypot(gate.x - w.player.x, gate.z - w.player.z)
  assert.ok(d > 2 && d < 6 && w.level.grid.lineOfSight(w.player.x, w.player.z, gate.x, gate.z))
  const walk = run(w, 2, (q) => ({ moveX: gate.x - q.player.x, moveZ: gate.z - q.player.z }))
  assert.equal(walk.filter((q) => q === 'portalEnter').length, 1)

  const j = new World(1, w.level.next!, w.carry)
  assert.equal(j.level.id, 'jungle')
  assert.deepEqual([j.player.orbs, j.player.levels.meteor, j.player.mana, j.player.items[0].id], [{ fire: 3, mana: 2, regen: 0, life: 0 }, 4, 106, 'demon_heart'])
  assert.deepEqual(new Set(j.enemies.map((q) => q.kind)), new Set(['reptile', 'snake', 'gorgon']))
  const g = j.enemies.find((q) => q.kind === 'reptile')!
  j.enemies = [g]
  place(g, j.player.x, j.player.z - 2)
  while (j.player.hp === 100 && j.time < 5) j.step(DT, still(j))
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
  for (const kind of ['gnawer', 'quill', 'hulk'] as const) assert.ok(TUNING.enemies[kind].run < speed, kind)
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

test('из сундуков выпадают все три вида сфер, фаербол — вдвое реже других', () => {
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
  for (const [kind, k] of Object.entries(n)) { const want = kind === 'fire' ? 60 : 120; assert.ok(Math.abs(k - want) < 28, `${kind}: ${k} из 300`) }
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
  assert.equal(w.player.mana, 112)
})

test('каждый уровень делает заклинание сильнее и дороже', () => {
  const gain = { fireball: 'damage', flame: 'dps', meteor: 'radius', lightning: 'damage', shield: 'capacity', teleport: 'wave', hydra: 'damage', globe: 'power' }
  for (const id of SPELL_IDS) {
    for (let l = 2; l <= MAX_LEVEL; l++) {
      const a = spellAt(id, l - 1) as Record<string, number>, b = spellAt(id, l) as Record<string, number>
      assert.ok(b.cost > a.cost && b[gain[id]] > a[gain[id]], `${id} ${l}`)
      if (id === 'lightning') assert.ok(b.targets > a.targets)
    }
    // Шаровая молния, гидра и метеор нарочно дорогие: на них должно хватать тому, кто собрал сферы первых четырёх уровней.
    const rich = new World(1, 'city')
    rich.catchUp()
    assert.ok(spellAt(id, MAX_LEVEL).cost < (id === 'globe' || id === 'hydra' || id === 'meteor' ? rich.maxMana : 100), `${id}: на высшем уровне должно хватать маны`)
  }
})

/** Герой у обелиска на учебной карте, врагов рядом нет. */
function shrine() {
  const l = buildArena()
  l.obelisks.push({ x: 14, z: 62 })
  const w = new World(1, l, SKILLED)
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
  assert.deepEqual([w.player.levels.fireball, w.spells.fireball.damage, w.spells.fireball.cost], [2, 30, 5])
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
  for (const l of [buildDungeon(), buildJungle(), buildShip(), buildHell(), buildCity(), buildHive()]) {
    assert.equal(l.obelisks.length, l.springs.length ? 0 : 2)
    const { w } = l.grid, cell = (x: number, z: number) => Math.floor(z / CELL) * w + Math.floor(x / CELL)
    const seen = new Set([cell(l.spawn.x, l.spawn.z)])
    for (const c of seen) for (const n of [c - 1, c + 1, c - w, c + w]) if (!l.blocked[n]) seen.add(n)
    for (const o of [...l.obelisks, ...l.springs]) assert.ok([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([x, z]) => seen.has(cell(o.x + x, o.z + z))), `${l.name}: ${o.x}, ${o.z}`)
    for (const e of l.enemies) assert.ok(seen.has(cell(e.x, e.z)), `${l.name}: враг отрезан ${e.x}, ${e.z}`)
  }
})

test('стычка с одной стаей не поднимает полкарты', () => {
  for (const id of ['dungeon', 'jungle', 'ship', 'hell', 'city', 'hive'] as const) {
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
    // В городе врагов вдвое больше, и рядом могут распахнуться двери.
    assert.ok(awake.size > 3 && awake.size < (id === 'city' || id === 'hive' ? 160 : 110), `${id}: проснулись ${awake.size}`)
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
function springs(carry: Carry = SKILLED) {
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
  const { w, s } = springs({ ...NEW_HERO, orbs: { fire: 20, mana: 20, regen: 20, life: 0 }, levels: { ...SKILLED.levels, fireball: 3, lightning: 3 } })
  place(w.player, s.x, s.z + 9)
  w.step(DT, { ...still(w), meteor: true, aimX: s.x, aimZ: s.z })
  run(w, 2.5, () => ({}))
  assert.ok(s.hp < TUNING.enemies.source.hp && s.hp > 0, `${s.hp}`)
  for (let t = 0; t < 180 && s.state !== 'dead'; t += DT) { w.player.hp = 100; w.step(DT, { ...still(w), fire: true, lightning: w.player.lightningCd === 0, aimX: s.x, aimZ: s.z }) }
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
  for (const [l, to] of [[buildDungeon(), 'jungle'], [buildJungle(), 'ship'], [buildShip(), 'hell'], [buildHell(), 'city'], [buildHive(), 'gauntlet']] as const) {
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

test('сфера здоровья: +10 к пределу навсегда, и на следующем уровне тоже', () => {
  const w = arena(1)
  w.enemies.length = 1
  Object.assign(w.enemies[0], { state: 'recover', timer: 999 })
  w.orbs.push({ id: 7000, kind: 'life', x: w.player.x + 0.5, z: w.player.z, t: 1 })
  run(w, 0.2, () => ({}))
  assert.deepEqual([w.maxHp, w.player.hp], [110, 110])
  w.player.hp = 50
  run(w, 12, () => ({}))
  assert.equal(w.player.hp, 110)
  const next = new World(1, 'jungle', w.carry)
  assert.deepEqual([next.maxHp, next.player.hp], [110, 110])
})

test('силовое поле растёт всё быстрее: +40, +60, +80, +100', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((l) => spellAt('shield', l).capacity), [80, 120, 190, 305, 455])
})

test('навыки: закрыты с начала, лежат у входа на своих уровнях и открываются подбором', () => {
  const w = new World(1, 'dungeon'), p = w.player
  assert.deepEqual([p.levels.flame, p.levels.meteor, p.levels.lightning], [0, 0, 0])
  assert.deepEqual(w.skills.map((k) => k.spell), ['flame'])
  // Чужой навык не срабатывает, маны не тратит и говорит, почему.
  const mana = p.mana
  w.step(DT, { ...still(w), meteor: true, lightning: true, flame: true })
  assert.ok(w.events.some((e) => e.type === 'locked'))
  assert.equal(w.meteors.length, 0)
  assert.equal(p.channel, false)
  assert.ok(p.mana >= mana)
  // Закрытая клавиша не мешает стрелять.
  w.step(DT, { ...still(w), meteor: true, fire: true })
  assert.equal(w.fireballs.length, 1)
  // Первый навык сам подлетает к стоящему герою.
  assert.ok(run(w, 4, () => ({})).includes('skill'))
  assert.equal(p.levels.flame, 1)
  assert.equal(w.skills.length, 0)
  run(w, 0.2, () => ({ flame: true }))
  assert.equal(p.channel, true)

  for (const [id, spell] of [['jungle', 'meteor'], ['ship', 'lightning']] as const) {
    const v = new World(1, id, { ...SKILLED, levels: { ...SKILLED.levels, [spell]: 0 } }), k = v.skills[0], q = v.player
    assert.deepEqual(v.skills.map((o) => o.spell), [spell])
    const d = Math.hypot(k.x - q.x, k.z - q.z)
    assert.ok(d > TUNING.skill.magnet && d < 8 && v.level.grid.lineOfSight(q.x, q.z, k.x, k.z), `${id}: ${d}`)
    run(v, 1.5, () => ({}))
    assert.equal(q.levels[spell], 0, 'нужно подойти')
    for (let t = 0; t < 4 && !q.levels[spell]; t += DT) v.step(DT, { ...still(v), moveX: k.x - q.x, moveZ: k.z - q.z })
    assert.equal(q.levels[spell], 1, id)
  }
})

test('пропущенные навыки ждут у входа на следующих уровнях, а найденные больше не лежат', () => {
  for (const [id, n] of [['dungeon', 1], ['jungle', 2], ['ship', 3], ['hell', 3], ['city', 4], ['hive', 4]] as const) {
    const w = new World(1, id)
    assert.equal(w.skills.length, n, id)
    for (const a of w.skills) for (const b of w.skills) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 3.9, `${id}: навыки слиплись`)
    assert.equal(new World(1, id, SKILLED).skills.length, 0)
  }
})

test('неоткрытый навык нельзя улучшить у обелиска; урон молнии и метеора', () => {
  const w = shrine()
  w.player.levels.meteor = 0
  assert.equal(w.upgrade(0, 'meteor'), false)
  assert.equal(w.obelisks[0].used, false)
  assert.deepEqual(spellAt('meteor', 0), spellAt('meteor', 1))
  assert.deepEqual([1, 5].map((l) => spellAt('lightning', l).damage), [156, 288])
  assert.deepEqual([1, 2, 3, 4, 5].map((l) => [spellAt('meteor', l).damage, spellAt('meteor', l).cost]), [[220, 60], [320, 80], [450, 100], [640, 125], [900, 150]])
})

// ——— Неоновая улица ———
/** Улица с одними только нужными врагами. */
const street = (keep: (e: World['enemies'][number]) => boolean = () => false) => {
  const w = new World(1, 'city', SKILLED)
  w.enemies = w.enemies.filter((e) => e.kind === 'tank' || keep(e))
  return w
}
const live = (w: World, seconds: number, each?: (t: number) => void) => { const seen: World['events'] = []; for (let i = 0; i < seconds * 60; i++) { each?.(i * DT); w.step(DT, still(w)); seen.push(...w.events); w.events.length = 0 } return seen }

test('город: ворота закрыты, пока герой не подойдёт вплотную, и только тогда на площадь можно пройти', () => {
  const w = street(), g = w.level.barriers![0], { grid } = w.level, x = g.x * CELL, z = (g.z + g.h / 2) * CELL
  const way = () => reachable(grid, w.blocked, w.player)[Math.floor(z / CELL) * grid.w + g.x + 6]
  place(w.player, x - 6, z)
  live(w, 1)
  assert.ok(grid.isSolid(g.x, g.z + 2) && !way() && w.gates.length === 2)
  place(w.player, x - 2.5, z)
  const seen = live(w, TUNING.barrier.slide + 0.1)
  assert.ok(seen.some((e) => e.type === 'gateOpen'))
  assert.ok(!grid.isSolid(g.x, g.z + 2) && way() && w.gates.length === 1)
  assert.ok(grid.lineOfSight(x - 2.5, z, x + 8, z))
  assert.equal(w.enemies[0].state, 'dormant')
  // Новая игра — ворота снова закрыты.
  assert.ok(new World(2, 'city').level.grid.isSolid(g.x, g.z + 2))
})

test('город: дверь один раз выпускает двадцать солдат и двух сержантов, когда герой рядом', () => {
  const w = street(), d = w.level.doors![0]
  w.player.armor = 1
  place(w.player, d.x, d.z + TUNING.door.range + 3)
  live(w, 0.5)
  assert.ok(!w.doors[0].open)
  place(w.player, d.x, d.z + 8)
  const seen = live(w, 6)
  const born = seen.filter((e) => e.type === 'spawn').length, kinds = w.enemies.filter((e) => e.kind !== 'tank').map((e) => e.kind)
  assert.equal(seen.filter((e) => e.type === 'doorOpen').length, 1)
  assert.equal(born, 22)
  assert.equal(kinds.filter((k) => k === 'trooper').length, 20)
  assert.equal(kinds.filter((k) => k === 'sergeant').length, 2)
  assert.ok(w.enemies.every((e) => !w.level.grid.isSolid(Math.floor(e.x / CELL), Math.floor(e.z / CELL))))
})

test('город: солдат стреляет по три, сержант по пять и прикрыт полем', () => {
  for (const [kind, shots] of [['trooper', 3], ['sergeant', 5]] as const) {
    const w = street((e) => e.kind === kind), e = w.enemies.find((q) => q.kind === kind)!
    w.enemies = [e]
    place(w.player, 30, 76); place(e, 30, 68); e.state = 'chase'
    w.player.armor = 1
    const at: number[] = []
    live(w, 3.4, (t) => { if (w.spits.some((s) => s.life > TUNING.bullet.life - DT * 1.5)) at.push(t) })
    const first = at.filter((t) => t < at[0] + 0.9)
    assert.equal(first.length, shots, `${kind}: ${at}`)
    if (kind !== 'sergeant') { assert.equal(e.shield, 0); continue }
    const { hp } = e
    w.hurtEnemy(e, 100, 0, 0)
    assert.ok(e.hp === hp && e.shield === TUNING.fields.sergeant.shield - 100)
    w.hurtEnemy(e, 9999, 0, 0)
    assert.equal(w.orbs.length, 2)
  }
})

test('город: турель сидит в люке, поднимается, стреляет и роняет два бонуса', () => {
  const w = street((e) => e.kind === 'turret'), e = w.enemies.find((q) => q.kind === 'turret')!
  w.enemies = w.enemies.filter((q) => q === e || q.kind === 'tank')
  w.player.armor = 1
  place(w.player, e.x + 25, e.z)
  live(w, 0.5)
  assert.equal(e.state, 'hidden')
  // Пока она под землёй, её не задеть.
  w.meteors.length = 0
  place(w.player, e.x + 9, e.z)
  const alive = w.alive, seen = live(w, 3)
  assert.ok(seen.some((q) => q.type === 'turretRise') && seen.some((q) => q.type === 'spit'))
  w.hurtEnemy(e, 9999, 0, 0)
  assert.equal(w.orbs.length, 2)
  assert.equal(w.alive, alive, 'турели не входят в счёт врагов')
})

/** Герой на площади против босса; dodge — что он делает, когда лазер готов. */
function showdown(dodge: (w: World, side: number) => void) {
  const w = street(), t = w.enemies[0], p = w.player
  w.level.doors = []; w.doors = []
  place(p, t.x + 11, t.z); p.hp = 1000
  let hits = 0
  for (let i = 0; i < 60 * 12 && t.state !== 'aim'; i++) { w.step(DT, still(w)); w.events.length = 0 }
  assert.equal(t.state, 'aim')
  for (let i = 0; i < 60 * 4 && t.state !== 'recover'; i++) {
    if (t.state === 'aim' && t.timer < DT * 1.5) dodge(w, i % 2 ? 1 : -1)
    w.step(DT, still(w))
    hits += w.events.filter((e) => e.type === 'playerHit').length
    w.events.length = 0
  }
  return hits
}

test('город: снаряды робота попадают в того, кто стоит, а телепорт уводит из-под них', () => {
  assert.equal(showdown(() => {}), TUNING.tank.shells)
  assert.equal(showdown((w) => {
    const p = w.player, t = w.enemies[0], a = Math.atan2(p.x - t.x, p.z - t.z) + Math.PI / 2, R = w.spells.teleport.range
    w.castTeleport({ ...still(w), aimX: p.x + Math.sin(a) * R, aimZ: p.z + Math.cos(a) * R })
  }), 0)
})

test('город: подкрепления выбегают, пока жив робот; с его гибелью они прекращаются и открывается портал', () => {
  const w = street(), t = w.enemies[0]
  w.player.armor = 1
  place(w.player, t.x + 14, t.z + 6)
  live(w, 30)
  const troopers = () => w.enemies.filter((e) => (e.kind === 'trooper' || e.kind === 'sergeant') && e.state !== 'dead'), chiefs = () => troopers().filter((e) => e.kind === 'sergeant')
  assert.ok(chiefs().length >= 2 && chiefs().length * TUNING.barracks.squad <= TUNING.barracks.brood * TUNING.barracks.sergeants, `сержантов ${chiefs().length}`)
  // Подкрепления бонусов не оставляют.
  for (let i = 0; i < 2; i++) w.hurtEnemy(chiefs()[0], 9999, 0, 0)
  assert.ok(w.enemies.some((e) => e.kind === 'sergeant' && e.state === 'dead') && w.orbs.length === 0)
  assert.ok(troopers().length >= TUNING.barracks.squad * 2 && troopers().length <= TUNING.barracks.brood, `${troopers().length}`)
  assert.equal(w.gate, null)
  w.hurtEnemy(t, 99999, 0, 0)
  assert.equal(w.orbs.filter((o) => o.kind === 'life').length, 1)
  assert.equal(w.orbs.length, 1 + TUNING.bossOrbs)
  assert.ok(w.gate)
  const left = troopers().length
  live(w, 9)
  assert.equal(troopers().length, left)
  assert.ok(!w.won)
  for (const e of troopers()) w.hurtEnemy(e, 9999, 0, 0)
  live(w, 0.1)
  assert.ok(w.won && w.player.items.length === 0)
})

test('бонусы прошлых уровней: выдаются целиком, случайно и только один раз', () => {
  assert.equal(new World(1).catchUp(), null)
  const sum = (w: World) => SPELL_IDS.reduce((n, s) => n + Math.max(0, w.player.levels[s] - 1), 0), small = (w: World) => w.player.orbs.fire + w.player.orbs.mana + w.player.orbs.regen
  const w = new World(1, 'city'), got = w.catchUp()!
  // По два обелиска на трёх уровнях и четыре источника; боссы: горгона, пять ксеноморфов, восемь пауканов.
  assert.deepEqual([got.upgrades, sum(w), got.life, w.player.orbs.life, small(w)], [10, 10, 14, 14, got.orbs])
  assert.ok(got.orbs > 100, `сфер ${got.orbs}`)
  assert.deepEqual([w.player.items.length, w.skills.length, w.player.hp, w.player.mana], [3, 1, w.maxHp, w.maxMana])
  assert.equal(w.player.levels.hydra > 0, true)
  assert.equal(w.maxHp, 100 + 14 * 10)
  // Шаровая молния лежит в самом городе, её подбирают сами.
  assert.deepEqual([w.player.levels.globe, w.skills[0].spell], [0, 'globe'])
  assert.ok(SPELL_IDS.every((s) => (s === 'globe' || w.player.levels[s] >= 1) && w.player.levels[s] <= MAX_LEVEL))
  assert.equal(w.catchUp(), null)
  assert.equal(new World(2, 'city', w.carry).catchUp(), null)
  // Каждый раз по-разному.
  const all = new Set([1, 2, 3, 4, 5, 6].map((seed) => { const q = new World(seed, 'city'); q.catchUp(); return JSON.stringify(q.player.levels) }))
  assert.ok(all.size > 3)
  // В джунглях за спиной только подземелье.
  const j = new World(1, 'jungle'), first = j.catchUp()!
  assert.deepEqual([first.upgrades, first.life, j.player.items.map((i) => i.id), j.player.levels.meteor, j.skills.length], [2, 0, ['demon_heart'], 0, 1])
  assert.equal(j.player.levels.hydra, 0)
})

test('особые подарки дают только за полную зачистку, и они работают', () => {
  const calm = (w: World, t: number, over: Partial<Input> = {}) => { for (let i = 0; i < Math.round(t / DT); i++) { w.events.length = 0; w.step(DT, { ...still(w), ...over }) } }
  const cleared = (id: 'dungeon' | 'jungle' | 'ship' | 'hell') => {
    const w = new World(1, id)
    // Пока жив хоть один враг, подарка нет.
    for (const e of w.enemies.slice(1)) e.state = 'dead'
    Object.assign(w.enemies[0], { x: w.level.spawn.x, z: w.level.spawn.z, state: 'hidden' })
    calm(w, 0.1)
    assert.deepEqual([w.won, w.player.items.length, w.player.levels.hydra], [false, 0, 0], id)
    w.enemies[0].state = 'dead'
    w.step(DT, still(w))
    assert.ok(w.won, id)
    return w
  }
  // Сердце демона: 3 в секунду даже сразу после раны.
  const heart = cleared('dungeon'), q = heart.player
  assert.deepEqual(q.items.map((i) => i.id), ['demon_heart'])
  heart.portal = heart.gate = null
  q.hp = 50; q.sinceHurt = 0
  calm(heart, 2)
  assert.ok(Math.abs(q.hp - 56) < 0.1, `${q.hp}`)
  assert.equal(q.shield, 0)
  // Плащ: поле растёт с нуля на 5 в секунду и останавливается на полной прочности.
  const cloak = cleared('jungle'), c = cloak.player
  assert.deepEqual(c.items.map((i) => i.id), ['mage_mantle'])
  cloak.portal = cloak.gate = null
  c.shield = 0
  calm(cloak, 4)
  assert.ok(Math.abs(c.shield - 20) < 0.1, `${c.shield}`)
  calm(cloak, 14)
  assert.equal(c.shield, cloak.spells.shield.capacity)
  // Крохи поля лопаются молча, настоящее поле — со звоном.
  const broke = (shield: number) => { c.shield = shield; c.fieldUp = false; c.hp = 100; cloak.step(DT, still(cloak)); cloak.events.length = 0; cloak['hurtPlayer'](shield + 20, 0, { x: 0, z: 0 }); return cloak.events.some((e) => e.type === 'shieldBreak') }
  assert.deepEqual([broke(4), broke(40)], [false, true])
  // Корабль учит призывать гидру.
  const ship = cleared('ship')
  assert.deepEqual([ship.player.items.map((i) => i.id), ship.player.levels.hydra], [[], 1])
  assert.ok(ship.events.some((e) => e.type === 'skill' && e.spell === 'hydra') && ship.events.some((e) => e.type === 'reward' && e.teaches === 'hydra'))
  // Сапоги: +20% к скорости.
  const boots = cleared('hell')
  assert.deepEqual(boots.player.items.map((i) => i.id), ['swift_boots'])
  const pace = (carry: Carry) => { const w = arena(1, carry); w.enemies.length = 0; w.won = true; place(w.player, 14, 66); calm(w, 0.8, { moveZ: -1 }); return Math.hypot(w.player.vx, w.player.vz) }
  assert.ok(Math.abs(pace(boots.carry) / pace(NEW_HERO) - 1.2) < 0.001, `${pace(boots.carry)} и ${pace(NEW_HERO)}`)
})

test('огненная гидра: стоит 40 секунд, стреляет дважды в секунду по ближайшему, растёт с уровнем', () => {
  const setup = (level: number, foes = 1) => {
    const w = arena(1, { ...SKILLED, levels: { ...SKILLED.levels, hydra: level } }), list = w.enemies.filter((e) => e.kind === 'skeleton').slice(0, foes)
    w.enemies = list
    place(w.player, 14, 66)
    for (const [i, e] of list.entries()) { place(e, 22 - i * 3, 58); e.hp = 1e6 }
    return w
  }
  const shots = (w: World, t: number, over: Partial<Input> = {}) => {
    let n = 0
    for (let i = 0; i < Math.round(t / DT); i++) {
      w.events.length = 0
      for (const e of w.enemies) Object.assign(e, { state: 'recover', timer: 9, vx: 0, vz: 0 })
      w.step(DT, { ...still(w), ...(i ? {} : over) })
      n += w.events.filter((e) => e.type === 'hydraShot').length
    }
    return n
  }
  const call = { hydra: true, aimX: 17, aimZ: 63 }
  // Без навыка ничего не происходит.
  const none = setup(0)
  shots(none, 0.1, call)
  assert.deepEqual([none.hydras.length, none.player.mana], [0, 100])
  const w = setup(1)
  shots(w, 0.05, call)
  assert.equal(w.hydras.length, 1)
  assert.ok(Math.hypot(w.hydras[0].x - 17, w.hydras[0].z - 63) < 0.05 && w.player.mana < 100 - w.spells.hydra.cost + 1)
  assert.equal(shots(w, 39.8), 79)
  const lost = 1e6 - w.enemies[0].hp
  assert.ok(Math.abs(lost - 79 * 30) < 1, `урон ${lost}`)
  shots(w, 0.3)
  assert.equal(w.hydras.length, 0)
  // Бьёт ближайшего; дальнему достаётся не больше, чем брызги.
  const two = setup(1, 2)
  shots(two, 6, call)
  assert.ok(two.enemies[1].hp < two.enemies[0].hp, 'ближний получает больше')
  // Чем выше уровень, тем дороже, больнее и чаще.
  const top = setup(5)
  assert.deepEqual([top.spells.hydra.cost, top.spells.hydra.damage, top.spells.hydra.every], [110, 70, 0.25])
  top.player.orbs.mana = 10; top.player.mana = top.maxMana
  assert.equal(shots(top, 39.9, call), 158)
  // Не больше трёх: четвёртая сменяет самую старую.
  const many = setup(1)
  for (let i = 0; i < 4; i++) { many.player.mana = 100; shots(many, 1.1, call) }
  assert.equal(many.hydras.length, TUNING.hydras.max)
  // В стену и в мебель гидру не поставить.
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const id of ['dungeon', 'city'] as const) {
    const v = new World(1, id, SKILLED), { grid, colliders } = v.level
    v.enemies.length = 0; v.won = true
    for (let i = 0; i < 400; i++) {
      v.player.mana = 100; v.player.hydraCd = 0
      v.step(DT, { ...still(v), hydra: true, aimX: rnd() * grid.worldW, aimZ: rnd() * grid.worldH })
      const h = v.hydras.at(-1)!
      assert.ok(!grid.isSolid(Math.floor(h.x / CELL), Math.floor(h.z / CELL)) && grid.lineOfSight(v.player.x, v.player.z, h.x, h.z), `${id}: ${h.x},${h.z}`)
      if (Math.hypot(h.x - v.player.x, h.z - v.player.z) > 0.01) assert.ok(colliders.every((c) => Math.hypot(c.x - h.x, c.z - h.z) > c.r + 0.7), `${id}: гидра в мебели`)
    }
  }
})

test('шаровая молния: летит по прямой, бьёт всех рядом и тает от нанесённого урона', () => {
  const setup = (level: number, spots: [number, number][], hp = 1e6) => {
    // Шар дороже запаса маны нового героя: у этого уже собраны сферы.
    const w = arena(1, { ...SKILLED, orbs: { ...SKILLED.orbs, mana: 20 }, levels: { ...SKILLED.levels, globe: level } })
    const one = w.enemies.find((e) => e.kind === 'skeleton')!
    w.enemies = spots.map((_, i) => ({ ...one, id: 9000 + i, path: [] }))
    place(w.player, 14, 66)
    w.enemies.forEach((e, i) => { place(e, ...spots[i]); e.hp = hp })
    return w
  }
  const fly = (w: World, t: number, first: Partial<Input> = {}) => {
    const seen: string[] = []
    for (let i = 0; i < Math.round(t / DT); i++) {
      w.events.length = 0
      for (const e of w.enemies) if (e.state !== 'dead') Object.assign(e, { state: 'recover', timer: 9, vx: 0, vz: 0 })
      w.step(DT, { ...still(w), ...(i ? {} : first) })
      seen.push(...w.events.map((e) => e.type))
    }
    return seen
  }
  const cast = { globe: true, aimX: 14, aimZ: 40 }
  const none = setup(0, [[14, 62]])
  assert.ok(fly(none, 0.1, cast).includes('locked') && none.globes.length === 0 && none.player.mana === none.maxMana)
  // Без врагов летит ровно, не тает и медленнее героя.
  const free = setup(1, [])
  free.won = true
  fly(free, 1, cast)
  const [g] = free.globes, G = free.spells.globe
  assert.ok(Math.abs(g.x - 14) < 1e-6 && Math.abs(66 - g.z - G.speed) < 0.2 && G.speed < TUNING.player.speed, `${g.x},${g.z}`)
  assert.deepEqual([g.left, globeSize(g)], [G.power, 1])
  assert.ok(free.player.mana < free.maxMana - G.cost + 11)
  assert.ok(fly(free, G.life).includes('globeEnd') && free.globes.length === 0)
  // Бьёт сразу нескольких; сколько урона нанёс, столько и потерял.
  const w = setup(1, [[12, 61], [16, 60], [14, 58]])
  fly(w, 1, cast)
  const dealt = () => w.enemies.reduce((n, e) => n + 1e6 - e.hp, 0), size = globeSize(w.globes[0])
  assert.ok(w.enemies.every((e) => e.hp < 1e6), 'достаётся всем рядом')
  assert.ok(Math.abs(w.globes[0].full - w.globes[0].left - dealt()) < 0.01 && size < 1)
  fly(w, 0.4)
  assert.ok(!w.globes.length || globeSize(w.globes[0]) < size)
  fly(w, 3)
  assert.ok(dealt() <= G.power + 0.01, `урона ${dealt()}`)
  // Весь запас уходит и шар исчезает, если врагов хватает.
  const crowd = setup(1, Array.from({ length: 12 }, (_, i) => [13 + (i % 2) * 2, 62 - Math.floor(i / 2) * 2]))
  fly(crowd, 4, cast)
  assert.equal(crowd.globes.length, 0)
  assert.ok(Math.abs(crowd.enemies.reduce((n, e) => n + 1e6 - e.hp, 0) - G.power) < 0.01)
  // Слабых убивает, и лишний урон на них не тратится.
  const weak = setup(1, [[13, 61], [15, 61]], 20)
  fly(weak, 1.2, cast)
  assert.ok(weak.enemies.every((e) => e.state === 'dead'))
  assert.ok(Math.abs(weak.globes[0].full - weak.globes[0].left - 40) < 0.01)
  // Лежит в начале пятого уровня; кто его пропустил, найдёт на шестом.
  assert.deepEqual((['dungeon', 'jungle', 'ship', 'hell', 'city', 'hive'] as const).map((id) => new World(1, id).skills.some((k) => k.spell === 'globe')), [false, false, false, false, true, true])
})

test('каждый следующий уровень шаровой молнии даёт больше предыдущего', () => {
  const at = [1, 2, 3, 4, 5].map((l) => spellAt('globe', l))
  for (const k of ['power', 'dps', 'radius'] as const) for (let i = 2; i < 5; i++) assert.ok(at[i][k] - at[i - 1][k] > at[i - 1][k] - at[i - 2][k] + 1e-6, `${k} ${i}`)
})

test('сложность меняет здоровье врагов и урон по герою', () => {
  for (const [d, k] of [['easy', 0.5], ['normal', 1], ['hard', 1.25]] as const) {
    assert.deepEqual([DIFFICULTY[d].hp, DIFFICULTY[d].damage], [k, k])
    for (const id of ['dungeon', 'hell', 'city', 'hive'] as const) for (const e of new World(1, id, SKILLED, d).enemies) assert.equal(e.hp, (id === 'hive' && e.kind === 'source' ? TUNING.nest.hp : TUNING.enemies[e.kind].hp) * k)
    // Поля врагов вдвое слабее только на лёгком уровне, и восстанавливаются они до того же предела.
    const city = new World(1, 'city', SKILLED, d), guard = city.enemies.find((e) => e.kind === 'sergeant')!, full = 250 * (d === 'easy' ? 0.5 : 1)
    assert.equal(guard.shield, full)
    guard.shield = 1; guard.sinceHurt = 99; city.enemies = [guard]
    live(city, 6)
    assert.equal(guard.shield, full)
    const w = new World(1, buildArena(), SKILLED, d)
    w.enemies.length = 0; w.won = true
    w['hurtPlayer'](20, 0, { x: 0, z: 0 })
    assert.equal(w.player.hp, 100 - 20 * k)
    w.player.poison = 1
    w.step(DT, still(w))
    assert.ok(Math.abs(w.player.hp - (100 - 20 * k - TUNING.poisonDps * k * DT)) < 1e-6)
  }
})

/** Логово улья: герой в стороне от портала, из врагов — только перечисленные, рядом с ним. */
const lair = (...list: [string, number, number][]) => {
  const w = new World(1, 'hive', SKILLED), g = w.level.gate!, pool = [...w.enemies]
  place(w.player, g.x + 6, g.z + 4)
  w.enemies = list.map(([kind, dx, dz]) => { const e = pool.splice(pool.findIndex((q) => q.kind === kind), 1)[0]; place(e, w.player.x + dx, w.player.z + dz); return Object.assign(e, { px: e.x, pz: e.z, state: 'chase', awake: true }) })
  return w
}

test('улей: спираль без коротких путей, три гнезда по дороге, четыре громилы на пути и четыре у портала', () => {
  const l = buildHive(), { w } = l.grid, cell = (x: number, z: number) => Math.floor(z / CELL) * w + Math.floor(x / CELL), g = l.gate!
  const dist = new Map([[cell(l.spawn.x, l.spawn.z), 0]])
  for (const [c, d] of dist) for (const n of [c - 1, c + 1, c - w, c + w]) if (!l.blocked[n] && !dist.has(n)) dist.set(n, d + 1)
  const way = (o: { x: number; z: number }) => Math.min(...[[3, 0], [-3, 0], [0, 3], [0, -3]].map(([x, z]) => dist.get(cell(o.x + x, o.z + z)) ?? Infinity)) * CELL, total = way(g)
  assert.ok(total > 600, `путь до портала ${total} м`)
  assert.ok(Math.hypot(l.spawn.x - g.x, l.spawn.z - g.z) < 100, 'по прямой близко, а идти далеко')
  assert.equal(l.springs.length, 3)
  const nests = l.springs.map(way)
  assert.ok(nests[0] > total * 0.15 && nests[0] < nests[1] && nests[1] < nests[2] && nests[2] < total * 0.9, nests.join())
  const hulks = l.enemies.filter((e) => e.kind === 'hulk'), near = hulks.filter((e) => Math.hypot(e.x - g.x, e.z - g.z) < 20)
  assert.deepEqual([hulks.length, near.length], [8, 4])
  const count = (kind: string) => l.enemies.filter((e) => e.kind === kind).length
  assert.ok(count('gnawer') > 550 && count('quill') > 80, `${count('gnawer')} и ${count('quill')}`)
  // Свет — от растений: у каждого светящегося свой.
  assert.ok(l.lamps.length > 60 && l.lamps.length === l.props.length && !l.torches.length)
})

test('шипострел: в полтора раза живучее сержанта и стреляет тремя шипами сразу в разные стороны', () => {
  assert.equal(TUNING.enemies.quill.hp, TUNING.enemies.sergeant.hp * 1.5)
  const w = lair(['quill', -10, 0])
  for (let i = 0; i < 300 && !w.spits.length; i++) w.step(DT, still(w))
  assert.deepEqual(w.spits.map((s) => s.shot), ['spine', 'spine', 'spine'])
  const [a, b, c] = w.spits.map((s) => Math.atan2(s.dx, s.dz)).sort((x, y) => x - y)
  assert.ok(Math.abs(b - a - 0.21) < 1e-6 && Math.abs(c - b - 0.21) < 1e-6)
})

test('раны шипострела и громилы медленно затягиваются, а у грызунов нет', () => {
  const w = lair(['quill', -10, 0], ['hulk', 0, -12], ['gnawer', -8, 2])
  const before = w.enemies.map((e) => (e.hp *= 0.5)), full = w.enemies.map((e) => TUNING.enemies[e.kind].hp)
  w.player.armor = 1
  live(w, 2, () => { w.player.hp = 100 })
  const back = w.enemies.map((e, i) => (e.hp - before[i]) / full[i])
  assert.ok(Math.abs(back[0] - 0.03) < 0.001 && Math.abs(back[1] - 0.012) < 0.001 && back[2] === 0, back.join())
  for (const e of w.enemies) e.hp = TUNING.enemies[e.kind].hp - 0.01
  live(w, 1, () => { w.player.hp = 100 })
  assert.deepEqual(w.enemies.slice(0, 2).map((e) => e.hp), full.slice(0, 2))
})

test('громила бросает яйцо: через две секунды после падения взрыв и ровно двадцать грызунов, которые бегут к герою', () => {
  const w = lair(['hulk', -12, 0])
  for (let i = 0; i < 400 && !w.eggs.length; i++) w.step(DT, still(w))
  assert.equal(w.eggs.length, 1)
  const [egg] = w.eggs, hulk = w.enemies[0]
  assert.ok(Math.hypot(egg.x - w.player.x, egg.z - w.player.z) < TUNING.hulk.miss + 1)
  // Дальше громила не участвует.
  w.enemies = []
  place(w.player, egg.x + 2, egg.z)
  let land = 0, burst = 0, hurt = 0, t = 0
  for (; t < 5 && !burst; t += DT) {
    w.events.length = 0; w.step(DT, still(w))
    assert.ok(!w.won, 'пока яйцо цело, победы нет')
    for (const e of w.events) { if (e.type === 'eggLand') land = t; if (e.type === 'eggBurst') burst = t; if (e.type === 'playerHit') hurt++ }
  }
  assert.ok(Math.abs(burst - land - 2) < 0.03, `${land} → ${burst}`)
  assert.equal(hurt, 1)
  w.player.armor = 1
  live(w, 0.2)
  assert.deepEqual([w.eggs.length, w.enemies.length, new Set(w.enemies.map((e) => e.kind)).size], [0, 20, 1])
  assert.ok(w.enemies.every((e) => e.spring === 1000 + hulk.id && e.awake))
  live(w, 1.5)
  assert.ok(w.enemies.filter((e) => e.state !== 'dead' && Math.hypot(e.x - w.player.x, e.z - w.player.z) < 4).length > 10)
  // Сфер из вылупившихся не выпадает.
  for (const e of w.enemies) w.hurtEnemy(e, 999, 0, 0)
  assert.equal(w.orbs.length, 0)
  live(w, 0.1)
  assert.ok(w.won)
})

test('громила вблизи бьёт о землю и не засыпает уровень яйцами без конца', () => {
  const close = lair(['hulk', -3, 0])
  assert.ok(live(close, 2, () => { close.player.hp = 100 }).some((e) => e.type === 'stomp'))
  const w = lair(['hulk', -12, 0])
  let most = 0
  live(w, 40, () => { w.player.hp = 100; place(w.player, w.level.gate!.x + 6, w.level.gate!.z + 4); most = Math.max(most, w.enemies.filter((e) => e.kind === 'gnawer' && e.state !== 'dead').length) })
  assert.ok(most >= 40 && most <= TUNING.hulk.brood + TUNING.egg.brood, `грызунов ${most}`)
})

test('гнездо спит, пока герой далеко, потом раскидывает яйца вокруг себя, а под разрушенным открывается обелиск', () => {
  const w = new World(1, 'hive', SKILLED), nest = w.sources[0], s = w.level.springs[0]
  w.enemies = [nest]
  live(w, 2)
  assert.deepEqual([nest.state, w.eggs.length, w.obelisks.length], ['dormant', 0, 0])
  place(w.player, s.x + 8, s.z + 4)
  live(w, 0.1)
  assert.deepEqual([nest.state, w.eggs.length], ['active', 3])
  assert.ok(w.eggs.every((g) => Math.hypot(g.x - s.x, g.z - s.z) < TUNING.nest.max + 5 && !w.blocked[Math.floor(g.z / CELL) * w.level.grid.w + Math.floor(g.x / CELL)]))
  let most = 0
  live(w, 30, () => { w.player.hp = 100; most = Math.max(most, w.enemies.filter((e) => e.kind === 'gnawer' && e.state !== 'dead').length) })
  assert.ok(most >= 60 && most <= TUNING.nest.brood + TUNING.egg.brood, `грызунов ${most}`)
  w.hurtEnemy(nest, 99999, 0, 0)
  assert.deepEqual(w.obelisks.map((o) => [o.x, o.z, o.used]), [[s.x, s.z, false]])
})

test('улей: бонусы прошлых уровней включают всё, что осталось в городе', () => {
  const w = new World(1, 'hive'), got = w.catchUp()!
  // Ещё два обелиска и робот; сфер больше, чем было бы на входе в город.
  assert.deepEqual([got.upgrades, got.life, w.player.items.length, w.maxHp], [12, 15, 3, 100 + 15 * 10])
  assert.ok(got.orbs > new World(1, 'city').catchUp()!.orbs + 100)
  assert.equal(w.skills.length, 0)
})

test('улей: грызун, которого толпа вдавила за растение, выбирается сам и добегает до героя', () => {
  const l = buildHive(), { grid } = l, plants = l.colliders.filter((c) => c.low).slice(0, 25)
  let tried = 0
  for (const c of plants) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = c.x + i * (c.r + 0.4), z = c.z + j * (c.r + 0.4), cell = Math.floor(z / CELL) * grid.w + Math.floor(x / CELL)
    if (grid.isSolid(Math.floor(x / CELL), Math.floor(z / CELL)) || !l.blocked[cell]) continue
    const w = new World(1, 'hive', SKILLED), e = w.enemies.find((q) => q.kind === 'gnawer')!
    const s = [6, 7, 8, 9].flatMap((r) => Array.from({ length: 12 }, (_, k) => ({ x: c.x + Math.sin(k * 0.52) * r, z: c.z + Math.cos(k * 0.52) * r }))).find((q) => !l.blocked[Math.floor(q.z / CELL) * grid.w + Math.floor(q.x / CELL)] && grid.lineOfSight(q.x, q.z, c.x, c.z))!
    w.enemies = [Object.assign(e, { x, z, px: x, pz: z, state: 'chase', awake: true })]
    place(w.player, s.x, s.z)
    live(w, 6, () => { w.player.hp = 100 })
    assert.ok(Math.hypot(e.x - w.player.x, e.z - w.player.z) < 3, `застрял у ${x}, ${z}`)
    tried++
  }
  assert.ok(tried > 20, `проверено ${tried}`)
})

test('громила, увидев героя, сразу бросает яйцо и не подходит ближе', () => {
  for (const d of [8, 16]) {
    const w = lair(['hulk', -d, 0]), [e] = w.enemies, g = w.level.gate!
    Object.assign(e, { state: 'idle', awake: false })
    place(w.player, g.x + 6, g.z + 4)
    const x = e.x, z = e.z
    let first = 0
    live(w, 15, (t) => { w.player.hp = 100; place(w.player, g.x + 6, g.z + 4); if (!first && w.eggs.length) first = t; w.enemies = w.enemies.filter((q) => q === e) })
    assert.ok(first > 0 && first < 1.1, `первое яйцо через ${first} с`)
    assert.ok(Math.hypot(e.x - x, e.z - z) < 0.5, `сдвинулся на ${Math.hypot(e.x - x, e.z - z)} м`)
  }
})

test('клавиша O: все заклинания открыты и на пятом уровне, повтор ничего не меняет', () => {
  const w = new World(1, 'jungle')
  assert.equal(w.maxOut(), true)
  assert.ok(SPELL_IDS.every((s) => w.player.levels[s] === MAX_LEVEL) && w.skills.length === 0)
  assert.deepEqual([w.spells.flame.dps, w.spells.flame.cost], [534, 60])
  assert.ok(Math.abs(w.spells.flame.range - 14.1 * 1.4) < 0.01)
  const F = w.spells.flame, half = F.halfWidth + F.spread * F.range
  assert.ok(Math.abs(half - 3.3214 * 0.85) < 0.01, `полуширина на конце ${half}`)
  assert.equal(w.maxOut(), false)
  assert.deepEqual(new World(1, 'ship', w.carry).player.levels, w.player.levels)
})

/** Седьмой уровень, где прежние залы уже пройдены: герой стоит в зале n. */
function hallWorld(n: number) {
  const w = new World(3, 'gauntlet'), l = w.level, h = l.halls![n]
  w.enemies = w.enemies.filter((e) => e.hall >= n)
  w.hall = n
  for (let i = 0; i <= n; i++) { const b = l.barriers![i]; w.barriers[i].t = 99; l.grid.carve(b.x, b.z, b.w, b.h) }
  l.grid.finalize()
  place(w.player, (h.x + h.w / 2) * CELL, (h.z + h.h / 2) * CELL + 8)
  return w
}

test('последний рубеж: семь залов, в каждом те, кого обещали, и до всех можно дойти', () => {
  const l = buildGauntlet(), open = reachable(l.grid, l.blocked, l.spawn), of = (hall: number, kind: string) => l.enemies.filter((e) => e.kind === kind && zoneAt(l, e.x, e.z) === hall).length
  assert.equal(l.halls!.length, 7)
  assert.equal(l.barriers!.length, 7)
  assert.deepEqual([of(1, 'gorgon'), of(2, 'brute'), of(3, 'arachnid'), of(4, 'tank'), of(5, 'hulk'), of(6, 'santa'), of(6, 'tank'), of(6, 'gorgon'), of(6, 'hulk')], [3, 6, 5, 1, 3, 1, 1, 2, 4])
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((h) => l.springs.filter((s) => zoneAt(l, s.x, s.z) === h).length), [0, 0, 0, 1, 0, 4, 0])
  assert.equal(l.doors!.length, 8)
  for (const o of [...l.enemies, ...l.obelisks]) assert.ok([-1, 0, 1].some((dz) => [-1, 0, 1].some((dx) => open[(Math.floor(o.z / CELL) + dz) * l.grid.w + Math.floor(o.x / CELL) + dx])), `не дойти до ${o.x},${o.z}`)
})

test('последний рубеж: ворота не пускают, пока зал не зачищен, а трупы потом исчезают', () => {
  const w = hallWorld(0), b = w.level.barriers![1], gate = { x: (b.x - 1) * CELL, z: (b.z + b.h / 2) * CELL }
  w.enemies = w.enemies.filter((e, i) => e.hall > 0 || i === 0)
  const last = w.enemies[0]
  Object.assign(last, { x: 40, z: 40 }); Object.assign(w, { hallDone: false })
  place(w.player, gate.x, gate.z)
  assert.ok(run(w, 0.3, () => ({})).includes('gateLocked'))
  assert.ok(w.barriers[1].t < 0)
  w.hurtEnemy(last, 1e6, 0, 0)
  w.player.hp = 1e6
  const seen = run(w, 3, () => ({}))
  assert.ok(seen.includes('hallClear') && seen.includes('gateOpen') && seen.includes('hallStart'), lab(seen))
  assert.equal(w.hall, 1)
  assert.ok(w.enemies.filter((e) => e.hall === 1).every((e) => e.awake), 'зал должен проснуться весь')
  assert.ok(w.enemies.filter((e) => e.hall > 1).every((e) => !e.awake))
  run(w, TUNING.halls.bury + 1, () => ({}))
  assert.ok(!w.enemies.includes(last))
})

test('механический Санта: просыпается, бросает подарки, стреляет шарами, топает; щит держит, а после победы открывается портал', () => {
  const w = hallWorld(6), s = w.enemies.find((e) => e.kind === 'santa')!, seen = new Set<string>(), still = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, flame: false } as Input
  w.enemies = [s]
  assert.equal(s.hp, TUNING.enemies.santa.hp)
  assert.equal(s.shield, TUNING.santa.shield)
  let gifts = 0
  for (let i = 0; i < 60 * 40; i++) {
    w.player.hp = 1e6; w.player.dead = false
    if (i > 60 * 20) place(w.player, s.x + 4, s.z)
    w.step(1 / 60, still)
    gifts = Math.max(gifts, w.eggs.filter((g) => g.gift).length)
    for (const e of w.events) seen.add(e.type)
    for (const q of w.spits) seen.add(q.shot)
    w.events.length = 0
  }
  assert.ok(gifts >= TUNING.santa.gifts, `подарков: ${gifts}`)
  for (const q of ['bossWake', 'eggBurst', 'bauble', 'stomp', 'playerHit']) assert.ok(seen.has(q), `${q}: ${[...seen]}`)
  assert.equal(w.enemies.length, 1, 'из подарков никто не вылезает')
  s.shield = TUNING.santa.shield
  w.hurtEnemy(s, 5000, 0, 0)
  assert.equal(s.hp, TUNING.enemies.santa.hp)
  assert.equal(s.shield, TUNING.santa.shield - 5000)
  s.shield = 0; w.eggs.length = 0
  w.hurtEnemy(s, 1e6, 0, 0)
  assert.ok(run(w, 1, () => ({})).includes('portalOpen'))
  assert.ok(w.won && w.gate)
})
