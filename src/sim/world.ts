import { CELL } from './grid.ts'
import { buildJungle } from './jungle.ts'
import { FIRST_LEVELS, MAX_LEVEL, SPELLS, spellsAt, type Levels, type SpellId, type Spells } from './spells.ts'
import { buildDungeon, type Collider, type EnemyKind, type Level, type LevelId, type Reward } from './level.ts'

/** Все числа баланса в одном месте. */
export const TUNING = {
  player: { hp: 100, speed: 8.8, accel: 14, radius: 0.55, regenDelay: 4, regen: 8, mana: 100, manaRegen: 10 },
  /** С какого расстояния место считается разведанным и попадает на карту. */
  explore: { radius: 25, every: 0.1 },
  // Числа заклинаний и их рост по уровням — в spells.ts.
  ...SPELLS,
  crystal: { charge: 100, range: 3.6, rate: 70, recharge: 5 },
  portal: { delay: 1.6, ready: 0.9, radius: 1.15 },
  loot: { chestHp: 45, chestRadius: 0.8, appear: 0.7, magnet: 5, pickup: 0.95 },
  /** Что даёт одна сфера: доля к силе фаербола, единицы к запасу маны, доля к скорости её восстановления. */
  orb: { fire: 0.05, mana: 5, regen: 0.05 },
  /** Обелиск открывается, если calm секунд рядом (ближе danger) никто не нападает. */
  obelisk: { range: 3.4, calm: 0.5, danger: 20 },
  /** Когда врагов почти не осталось, последние сами идут к герою: искать их по всей карте скучно. */
  hunt: { left: 8, killed: 20 },
  // Все враги бегают быстро, но медленнее героя.
  // sight — откуда замечают героя; alertRadius — кого поднимает на ноги раненый или заметивший. С большими числами одна стычка будит полкарты.
  enemies: {
    skeleton: {
      hp: 45, radius: 0.46, walk: 2, run: 7.6, sight: 21, react: 0.2, forget: 8, alertRadius: 13,
      range: 1.6, windup: 0.38, recover: 0.6, reach: 2.1, damage: 5, stagger: 0.14, push: 0.45, loot: false, poise: false, poison: 0,
    },
    // В 2,5 раза больше здоровья и урона; удар медленнее, чтобы от него можно было отскочить.
    goblin: {
      hp: 112, radius: 0.62, walk: 2.1, run: 7.3, sight: 21, react: 0.3, forget: 9, alertRadius: 13,
      range: 1.9, windup: 0.55, recover: 0.7, reach: 2.5, damage: 12.5, stagger: 0.06, push: 0.2, loot: true, poise: true, poison: 0,
    },
    // Быстрый копейщик: достаёт дальше гоблина, но бьёт слабее.
    reptile: {
      hp: 130, radius: 0.56, walk: 2.1, run: 7.7, sight: 23, react: 0.25, forget: 9, alertRadius: 13,
      range: 2.2, windup: 0.42, recover: 0.6, reach: 2.8, damage: 13, stagger: 0.06, push: 0.28, loot: true, poise: true, poison: 0,
    },
    // Слабый укус, зато яд: poison — секунды действия.
    snake: {
      hp: 40, radius: 0.42, walk: 1.8, run: 7.9, sight: 21, react: 0.2, forget: 7, alertRadius: 12,
      range: 1.6, windup: 0.3, recover: 0.75, reach: 2, damage: 4, stagger: 0.14, push: 0.55, loot: false, poise: false, poison: 3,
    },
  },
  poisonDps: 2,
}

/** Виды сфер: сила фаербола, запас маны, восстановление маны. */
export type OrbKind = 'fire' | 'mana' | 'regen'
export const ORB_KINDS: OrbKind[] = ['fire', 'mana', 'regen']
export type Orbs = Record<OrbKind, number>

/** То, что герой уносит с собой на следующий уровень. */
export interface Carry { orbs: Orbs; levels: Levels; armor: number; items: Reward[] }
export const NEW_HERO: Carry = { orbs: { fire: 0, mana: 0, regen: 0 }, levels: FIRST_LEVELS, armor: 0, items: [] }

export interface Input { moveX: number; moveZ: number; aimX: number; aimZ: number; fire: boolean; flame: boolean; meteor: boolean; lightning: boolean; shield: boolean; teleport: boolean }

export interface Body { x: number; z: number; px: number; pz: number; vx: number; vz: number; rot: number }
export interface Player extends Body {
  hp: number; cooldown: number; sinceHurt: number; dead: boolean
  mana: number
  /** Идёт ли сейчас струя огня. */
  channel: boolean
  meteorCd: number; lightningCd: number; shieldCd: number; teleportCd: number
  /** Сколько урона ещё примет силовое поле. */
  shield: number
  /** Секунды до конца отравления. */
  poison: number
  /** Доля урона, которую гасит броня: 0…1. */
  armor: number
  items: Reward[]
  /** Сколько сфер каждого вида съедено. */
  orbs: Orbs
  /** Уровни заклинаний: 1…MAX_LEVEL. */
  levels: Levels
}
export type EnemyState = 'idle' | 'wander' | 'notice' | 'chase' | 'windup' | 'recover' | 'stagger' | 'dead'
export interface Enemy extends Body {
  id: number; kind: EnemyKind; hp: number; burn: number; state: EnemyState; timer: number; unseen: number
  homeX: number; homeZ: number; tx: number; tz: number
}
export interface Fireball { id: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; life: number }
export interface Meteor { id: number; x: number; z: number; t: number }
export interface Chest { id: number; x: number; z: number; t: number; hp: number; ready: boolean }
export interface Orb { id: number; kind: OrbKind; x: number; z: number; t: number }

export type GameEvent =
  | { type: 'cast'; x: number; z: number }
  | { type: 'explode'; x: number; z: number }
  | { type: 'enemyNotice'; id: number }
  | { type: 'enemyHit'; id: number }
  | { type: 'enemyAttack'; id: number }
  | { type: 'enemyDead'; id: number }
  /** x, z — откуда пришёл удар. */
  | { type: 'playerHit' | 'shieldHit' | 'shieldBreak'; x: number; z: number }
  | { type: 'playerDead' }
  | { type: 'win' }
  | { type: 'meteorCast'; x: number; z: number }
  | { type: 'meteorLand'; x: number; z: number }
  | { type: 'chestAppear' | 'chestHit' | 'chestBreak'; x: number; z: number }
  | { type: 'orbEaten'; kind: OrbKind; x: number; z: number }
  /** Герой подошёл к обелиску: можно выбирать улучшение. obeliskBusy — мешают враги. */
  | { type: 'obelisk'; index: number }
  | { type: 'obeliskBusy' }
  | { type: 'upgrade'; spell: SpellId; x: number; z: number }
  | { type: 'lightning'; points: { x: number; z: number }[] }
  | { type: 'shieldUp' | 'noMana' | 'noTarget' | 'poisoned' }
  /** wave — радиус ударной волны, 0 — волны нет. */
  | { type: 'teleport'; wave: number; fromX: number; fromZ: number; x: number; z: number }
  /** fresh — вещь получена впервые; при повторной зачистке второй такой не дают. */
  | { type: 'reward'; item: Reward; fresh: boolean }
  | { type: 'portalOpen'; x: number; z: number }
  | { type: 'portalEnter'; to: LevelId }

export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}
/** Угол поворота модели, смотрящей вдоль +Z. */
const heading = (dx: number, dz: number) => Math.atan2(dx, dz)

export class World {
  readonly level: Level
  player: Player
  enemies: Enemy[]
  fireballs: Fireball[] = []
  meteors: Meteor[] = []
  chests: Chest[] = []
  orbs: Orb[] = []
  crystals: { x: number; z: number; charge: number }[]
  /** Номер кристалла, из которого маг сейчас тянет ману, или -1. */
  draining = -1
  obelisks: { x: number; z: number; used: boolean }[]
  /** Разведанные клетки пола: метка по номеру клетки и они же в порядке открытия. */
  explored: Uint8Array
  seen: number[] = []
  private exploreClock = 0
  /** Числа заклинаний с учётом их уровней. */
  spells: Spells
  portal: { x: number; z: number; t: number } | null = null
  events: GameEvent[] = []
  time = 0
  won = false
  private nextId = 1
  private seed: number
  private flow: Int32Array
  private flowCell = -1
  private hunting = false
  private flameClock = 0
  private portalClock = 0
  private entered = false
  private refuseClock = 0
  /** Обелиск, у которого стоит герой; открыт ли он уже и сколько длится затишье. */
  private near = { index: -1, offered: false, warned: false, calm: 0 }
  /** Мебель и стоящие сундуки: всё, что мешает ходить, кроме стен. */
  private obstacles: Collider[] = []
  private blocked: Uint8Array

  constructor(seed = 1, level: LevelId | Level = 'dungeon', carry: Carry = NEW_HERO) {
    this.seed = seed
    this.level = typeof level === 'object' ? level : level === 'jungle' ? buildJungle() : buildDungeon()
    this.crystals = this.level.crystals.map((c) => ({ ...c, charge: TUNING.crystal.charge }))
    this.obelisks = this.level.obelisks.map((o) => ({ ...o, used: false }))
    this.spells = spellsAt(carry.levels)
    const s = this.level.spawn
    this.player = { x: s.x, z: s.z, px: s.x, pz: s.z, vx: 0, vz: 0, rot: Math.PI, hp: TUNING.player.hp, cooldown: 0, sinceHurt: 99, dead: false, mana: TUNING.player.mana,
      channel: false, meteorCd: 0, lightningCd: 0, shieldCd: 0, teleportCd: 0, shield: 0, poison: 0,
      orbs: { ...carry.orbs }, levels: { ...carry.levels }, armor: carry.armor, items: [...carry.items] }
    this.player.mana = this.maxMana
    this.enemies = this.level.enemies.map(({ x, z, kind }) => ({
      id: this.nextId++, kind, burn: 0, x, z, px: x, pz: z, vx: 0, vz: 0, rot: this.rand() * Math.PI * 2, hp: TUNING.enemies[kind].hp,
      state: 'idle', timer: 1 + this.rand() * 4, unseen: 0, homeX: x, homeZ: z, tx: x, tz: z,
    }))
    this.explored = new Uint8Array(this.level.grid.w * this.level.grid.h)
    this.flow = new Int32Array(this.level.grid.w * this.level.grid.h)
    this.blocked = this.level.blocked
    for (const c of this.level.chests) this.chests.push({ id: this.nextId++, x: c.x, z: c.z, t: 9, hp: TUNING.loot.chestHp, ready: true })
    this.rebuildObstacles()
  }

  /** Множитель силы фаербола от съеденных сфер. */
  get power() { return 1 + this.player.orbs.fire * TUNING.orb.fire }
  get maxMana() { return TUNING.player.mana + this.player.orbs.mana * TUNING.orb.mana }
  get manaRegen() { return TUNING.player.manaRegen * (1 + this.player.orbs.regen * TUNING.orb.regen) }

  get carry(): Carry { const { orbs, levels, armor, items } = this.player; return { orbs: { ...orbs }, levels: { ...levels }, armor, items: [...items] } }

  get alive() { return this.enemies.reduce((n, e) => n + (e.state === 'dead' ? 0 : 1), 0) }

  private rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  step(dt: number, input: Input) {
    this.time += dt
    this.stepPlayer(dt, input)
    this.updateFlow()
    const left = this.alive
    this.hunting = left <= TUNING.hunt.left && this.enemies.length - left >= TUNING.hunt.killed
    for (const e of this.enemies) this.stepEnemy(e, dt)
    this.separate()
    this.stepFireballs(dt)
    this.stepMeteors(dt)
    this.stepLoot(dt)
    this.stepCrystals(dt)
    this.stepPortal(dt)
    this.stepObelisks(dt)
    if ((this.exploreClock -= dt) <= 0) { this.exploreClock = TUNING.explore.every; this.explore() }
    if (!this.won && !this.player.dead && this.alive === 0) {
      this.won = true
      this.events.push({ type: 'win' })
      const item = this.level.reward
      const fresh = !this.player.items.some((i) => i.id === item.id)
      if (fresh) {
        this.player.items.push(item)
        this.player.armor = Math.round((this.player.armor + item.armor) * 100) / 100
      }
      this.events.push({ type: 'reward', item, fresh })
    }
  }

  private stepPlayer(dt: number, input: Input) {
    const p = this.player, T = TUNING.player
    p.px = p.x; p.pz = p.z
    let mx = 0, mz = 0
    const F = this.spells.flame
    p.channel = !p.dead && input.flame && p.mana >= (p.channel ? F.cost * dt : F.minMana)
    if (!p.dead) p.mana = Math.max(0, Math.min(this.maxMana, p.mana + (this.manaRegen - (p.channel ? F.cost : 0)) * dt))
    p.lightningCd = Math.max(0, p.lightningCd - dt)
    p.shieldCd = Math.max(0, p.shieldCd - dt)
    p.teleportCd = Math.max(0, p.teleportCd - dt)
    this.refuseClock -= dt
    if (p.poison > 0 && !p.dead) {
      p.poison = Math.max(0, p.poison - dt)
      p.sinceHurt = 0
      this.loseHp(TUNING.poisonDps * dt)
    }
    p.meteorCd = Math.max(0, p.meteorCd - dt)
    if (!p.dead) {
      const l = Math.hypot(input.moveX, input.moveZ)
      // Со струёй огня маг стоит на месте.
      const k = p.channel ? 0 : l > 1 ? 1 / l : 1
      mx = input.moveX * k * T.speed
      mz = input.moveZ * k * T.speed
      const ax = input.aimX - p.x, az = input.aimZ - p.z
      if (Math.hypot(ax, az) > 0.3) {
        const d = angleDelta(p.rot, heading(ax, az))
        p.rot += p.channel ? Math.max(-F.turn * dt, Math.min(F.turn * dt, d)) : d * Math.min(1, dt * 22)
      }
      p.sinceHurt += dt
      if (p.sinceHurt > T.regenDelay) p.hp = Math.min(T.hp, p.hp + T.regen * dt)
    }
    const a = Math.min(1, T.accel * dt)
    p.vx += (mx - p.vx) * a
    p.vz += (mz - p.vz) * a
    p.x += p.vx * dt
    p.z += p.vz * dt
    this.collide(p, T.radius)

    p.cooldown = Math.max(0, p.cooldown - dt)
    if (p.dead) return
    if (input.shield && p.shieldCd === 0 && p.shield < this.spells.shield.capacity && this.pay(this.spells.shield.cost)) this.castShield()
    if (input.teleport && p.teleportCd === 0) this.castTeleport(input)
    if (p.channel) this.burn(dt)
    else if (input.flame && p.mana < F.minMana) this.refuse('noMana')
    else if (input.meteor && p.meteorCd === 0) { if (this.pay(this.spells.meteor.cost)) this.castMeteor(input) }
    else if (input.lightning && p.lightningCd === 0) this.castLightning(input)
    else if (input.fire && p.cooldown === 0 && this.pay(this.spells.fireball.cost)) this.cast(input)
  }

  /** Списывает ману; если её не хватает, сообщает об этом и возвращает false. */
  private pay(cost: number): boolean {
    if (this.player.mana < cost) { this.refuse('noMana'); return false }
    this.player.mana -= cost
    return true
  }

  private refuse(type: 'noMana' | 'noTarget') {
    if (this.refuseClock > 0) return
    this.refuseClock = 0.6
    this.events.push({ type })
  }

  private castShield() {
    const S = this.spells.shield, p = this.player
    p.shieldCd = S.cooldown
    p.shield = S.capacity
    this.events.push({ type: 'shieldUp' })
  }

  /** Маг мгновенно оказывается под курсором; если там стена или темнота — у последней видимой точки перед ней. */
  private castTeleport(input: Input) {
    const T = this.spells.teleport, p = this.player, r = TUNING.player.radius
    const dx = input.aimX - p.x, dz = input.aimZ - p.z, d = Math.hypot(dx, dz) || 1
    const reach = Math.min(d, T.range, this.level.grid.raycast(p.x, p.z, dx / d, dz / d, T.range + 2) - r - 0.05)
    const spot = this.landing(dx / d, dz / d, reach, r)
    if (!spot || !this.pay(T.cost)) return
    const fromX = p.x, fromZ = p.z
    p.x = spot.x; p.z = spot.z
    // Прошлое положение тоже переносим, иначе картинка протащит мага по прямой.
    p.px = p.x; p.pz = p.z
    p.teleportCd = T.cooldown
    this.events.push({ type: 'teleport', wave: T.wave ? T.waveRadius : 0, fromX, fromZ, x: p.x, z: p.z })
    if (!T.wave) return
    for (const e of this.enemies) {
      const ex = e.x - p.x, ez = e.z - p.z, far = Math.hypot(ex, ez) || 1
      if (e.state !== 'dead' && far < T.waveRadius + TUNING.enemies[e.kind].radius && this.level.grid.lineOfSight(p.x, p.z, e.x, e.z)) this.hurtEnemy(e, T.wave, ex / far, ez / far)
    }
  }

  /** Свободное место в конце прыжка; если там тесно (мебель у стены), пробуем всё ближе к магу. */
  private landing(dx: number, dz: number, reach: number, r: number): { x: number; z: number } | null {
    const p = this.player
    for (let k = reach; k >= 0.5; k -= 0.3) {
      const q = { x: p.x + dx * k, z: p.z + dz * k }
      for (let i = 0; i < 4; i++) this.collide(q, r)
      const wall = { ...q }
      this.level.grid.collide(wall, r)
      const free = Math.hypot(wall.x - q.x, wall.z - q.z) < 0.01 && this.obstacles.every((c) => Math.hypot(c.x - q.x, c.z - q.z) > c.r + r - 0.02)
      if (free && this.level.grid.lineOfSight(p.x, p.z, q.x, q.z)) return q
    }
    return null
  }

  /** Молния бьёт видимого врага, ближайшего к курсору, и прыгает дальше по соседям. */
  private castLightning(input: Input) {
    const L = this.spells.lightning, p = this.player, { grid } = this.level
    const nearest = (x: number, z: number, max: number, fromX: number, fromZ: number, skip: Enemy[]) => {
      let best: Enemy | null = null, bestD = max
      for (const e of this.enemies) {
        if (e.state === 'dead' || skip.includes(e)) continue
        const d = Math.hypot(e.x - x, e.z - z)
        if (d < bestD && Math.hypot(e.x - fromX, e.z - fromZ) < L.range && grid.lineOfSight(fromX, fromZ, e.x, e.z)) { best = e; bestD = d }
      }
      return best
    }
    let next = nearest(input.aimX, input.aimZ, L.aim, p.x, p.z, [])
    // Цели нет — ману не тратим.
    if (!next) { this.refuse('noTarget'); return }
    if (!this.pay(L.cost)) return
    p.lightningCd = L.cooldown
    p.rot = heading(next.x - p.x, next.z - p.z)
    const chain: Enemy[] = []
    while (next && chain.length < L.targets) {
      chain.push(next)
      next = nearest(next.x, next.z, L.jump, next.x, next.z, chain)
    }
    this.events.push({ type: 'lightning', points: [{ x: p.x, z: p.z }, ...chain.map((e) => ({ x: e.x, z: e.z }))] })
    let from: { x: number; z: number } = { x: p.x, z: p.z }
    chain.forEach((e, i) => {
      const dx = e.x - from.x, dz = e.z - from.z, d = Math.hypot(dx, dz) || 1
      from = { x: e.x, z: e.z }
      this.hurtEnemy(e, L.damage * L.falloff ** i, dx / d, dz / d)
    })
  }

  private cast(input: Input) {
    const p = this.player, F = this.spells.fireball
    let dx = input.aimX - p.x, dz = input.aimZ - p.z
    const d = Math.hypot(dx, dz)
    if (d < 0.05) { dx = Math.sin(p.rot); dz = Math.cos(p.rot) } else { dx /= d; dz /= d }
    p.cooldown = F.cooldown
    p.rot = heading(dx, dz)
    // Старт из руки, но не сквозь стену.
    const off = Math.min(0.8, Math.max(0, this.level.grid.raycast(p.x, p.z, dx, dz, 2) - F.radius - 0.05))
    const x = p.x + dx * off, z = p.z + dz * off
    this.fireballs.push({ id: this.nextId++, x, z, px: x, pz: z, dx, dz, life: F.life })
    this.events.push({ type: 'cast', x, z })
  }

  /** Струя огня: наносит урон всем в расширяющейся полосе перед магом. */
  private burn(dt: number) {
    const F = this.spells.flame, p = this.player
    this.flameClock += dt
    if (this.flameClock < F.tick) return
    this.flameClock -= F.tick
    const dx = Math.sin(p.rot), dz = Math.cos(p.rot)
    const inside = (x: number, z: number, r: number) => {
      const rx = x - p.x, rz = z - p.z, t = rx * dx + rz * dz
      return t > 0 && t < F.range + r && Math.abs(rx * dz - rz * dx) < F.halfWidth + F.spread * t + r && this.level.grid.lineOfSight(p.x, p.z, x, z)
    }
    for (const c of [...this.chests]) if (c.ready && inside(c.x, c.z, TUNING.loot.chestRadius)) this.hurtChest(c, F.dps * F.tick)
    for (const e of this.enemies) {
      if (e.state === 'dead' || !inside(e.x, e.z, TUNING.enemies[e.kind].radius)) continue
      e.hp -= F.dps * F.tick
      if (e.hp <= 0) { this.kill(e, dx, dz, 5); continue }
      if (e.burn <= 0) this.alertNear(e)
      e.burn = 0.3
      e.unseen = 0
      if (e.state === 'idle' || e.state === 'wander' || e.state === 'notice') e.state = 'chase'
    }
  }

  /** Метеор падает туда, куда смотрит курсор, но только в видимую точку. */
  private castMeteor(input: Input) {
    const M = this.spells.meteor, p = this.player
    const dx = input.aimX - p.x, dz = input.aimZ - p.z, d = Math.hypot(dx, dz) || 1
    const reach = Math.max(0, Math.min(d, M.range, this.level.grid.raycast(p.x, p.z, dx / d, dz / d, M.range + 1) - 0.8))
    const x = p.x + (dx / d) * reach, z = p.z + (dz / d) * reach
    p.meteorCd = M.cooldown
    this.meteors.push({ id: this.nextId++, x, z, t: 0 })
    this.events.push({ type: 'meteorCast', x, z })
  }

  private stepMeteors(dt: number) {
    const M = this.spells.meteor
    this.meteors = this.meteors.filter((m) => {
      m.t += dt
      if (m.t < M.delay) return true
      this.events.push({ type: 'meteorLand', x: m.x, z: m.z })
      const cells = this.flood(m.x, m.z, Math.ceil((M.radius * 1.5) / CELL) + 1)
      const hit = (b: { x: number; z: number }, r: number) => Math.hypot(b.x - m.x, b.z - m.z) < M.radius + r && cells.has(this.cellOf(b.x, b.z))
      for (const c of [...this.chests]) if (c.ready && hit(c, 0)) this.hurtChest(c, Infinity)
      for (const e of this.enemies) {
        if (e.state === 'dead' || !hit(e, TUNING.enemies[e.kind].radius * 0.5)) continue
        const dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz) || 1
        this.kill(e, dx / d, dz / d, M.knock)
      }
      return false
    })
  }

  private cellOf(x: number, z: number) { return Math.floor(z / CELL) * this.level.grid.w + Math.floor(x / CELL) }

  /** Клетки, до которых взрыв дотягивается в обход колонн, но не сквозь стены. */
  private flood(x: number, z: number, steps: number): Set<number> {
    const { w, solid } = this.level.grid
    const seen = new Set([this.cellOf(x, z)])
    let edge = [...seen]
    for (let i = 0; i < steps; i++) {
      const next: number[] = []
      for (const c of edge) for (const n of [c - 1, c + 1, c - w, c + w]) if (!solid[n] && !seen.has(n)) { seen.add(n); next.push(n) }
      edge = next
    }
    return seen
  }

  /** Рядом с кристаллом мана быстро перетекает к магу, а сам кристалл потом медленно заряжается. */
  private stepCrystals(dt: number) {
    const C = TUNING.crystal, p = this.player, max = this.maxMana
    this.draining = -1
    this.crystals.forEach((c, i) => {
      const near = !p.dead && this.draining < 0 && Math.hypot(c.x - p.x, c.z - p.z) < C.range
      if (near && c.charge > 0.5 && p.mana < max - 0.5 && this.level.grid.lineOfSight(p.x, p.z, c.x, c.z)) {
        const amount = Math.min(C.rate * dt, c.charge, max - p.mana)
        p.mana += amount
        c.charge -= amount
        this.draining = i
      } else c.charge = Math.min(C.charge, c.charge + C.recharge * dt)
    })
  }

  private stepPortal(dt: number) {
    const P = TUNING.portal, p = this.player
    if (!this.won || !this.level.next || p.dead) return
    if (!this.portal) {
      this.portalClock += dt
      if (this.portalClock < P.delay) return
      this.portal = { ...this.portalSpot(), t: 0 }
      this.events.push({ type: 'portalOpen', x: this.portal.x, z: this.portal.z })
      return
    }
    this.portal.t += dt
    if (!this.entered && this.portal.t > P.ready && Math.hypot(this.portal.x - p.x, this.portal.z - p.z) < P.radius) {
      this.entered = true
      this.events.push({ type: 'portalEnter', to: this.level.next })
    }
  }

  /** Свободное место перед героем: сначала прямо по взгляду, затем всё дальше в стороны. */
  private portalSpot(): { x: number; z: number } {
    const p = this.player
    for (const dist of [4, 3, 5.5, 2.2]) {
      for (let i = 0; i < 16; i++) {
        const a = p.rot + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8)
        const x = p.x + Math.sin(a) * dist, z = p.z + Math.cos(a) * dist, q = { x, z }
        this.collide(q, 1.1)
        if (q.x === x && q.z === z && this.level.grid.clearPath(p.x, p.z, x, z, TUNING.player.radius)) return q
      }
    }
    return { x: p.x, z: p.z }
  }

  /** Наносит на карту пол, который герой видит вблизи. */
  private explore() {
    const { grid } = this.level, p = this.player, R = TUNING.explore.radius, n = Math.ceil(R / CELL)
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL)
    for (let j = Math.max(0, cz - n); j <= Math.min(grid.h - 1, cz + n); j++) {
      for (let i = Math.max(0, cx - n); i <= Math.min(grid.w - 1, cx + n); i++) {
        const c = j * grid.w + i, x = (i + 0.5) * CELL, z = (j + 0.5) * CELL
        if (this.explored[c] || grid.isSolid(i, j) || Math.hypot(x - p.x, z - p.z) > R || !grid.lineOfSight(p.x, p.z, x, z)) continue
        this.explored[c] = 1
        this.seen.push(c)
      }
    }
  }

  /** Герой у неиспользованного обелиска: предлагаем выбор, когда рядом спокойно. */
  private stepObelisks(dt: number) {
    const O = TUNING.obelisk, p = this.player, n = this.near
    const index = p.dead ? -1 : this.obelisks.findIndex((o) => !o.used && Math.hypot(o.x - p.x, o.z - p.z) < O.range)
    if (index !== n.index) this.near = { index, offered: false, warned: false, calm: 0 }
    if (index < 0 || this.near.offered) return
    const danger = this.enemies.some((e) => e.state !== 'dead' && e.state !== 'idle' && e.state !== 'wander' && Math.hypot(e.x - p.x, e.z - p.z) < O.danger && this.level.grid.lineOfSight(e.x, e.z, p.x, p.z))
    if (danger) {
      this.near.calm = 0
      if (!this.near.warned) { this.near.warned = true; this.events.push({ type: 'obeliskBusy' }) }
    } else if ((this.near.calm += dt) >= O.calm) {
      this.near.offered = true
      this.events.push({ type: 'obelisk', index })
    }
  }

  /** Тратит обелиск, у которого стоит герой, на заклинание. false — нельзя: обелиск далеко или пуст, либо уровень уже высший. */
  upgrade(index: number, spell: SpellId): boolean {
    const o = this.obelisks[index], p = this.player
    if (!o || o.used || p.dead || p.levels[spell] >= MAX_LEVEL || Math.hypot(o.x - p.x, o.z - p.z) >= TUNING.obelisk.range) return false
    o.used = true
    p.levels[spell]++
    this.spells = spellsAt(p.levels)
    this.events.push({ type: 'upgrade', spell, x: o.x, z: o.z })
    return true
  }

  private stepLoot(dt: number) {
    const L = TUNING.loot, p = this.player
    for (const c of this.chests) {
      c.t += dt
      if (!c.ready && c.t >= L.appear) {
        c.ready = true
        this.rebuildObstacles()
        this.events.push({ type: 'chestAppear', x: c.x, z: c.z })
      }
    }
    this.orbs = this.orbs.filter((o) => {
      o.t += dt
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz)
      if (o.t < 0.5 || p.dead) return true
      if (d < L.pickup) {
        p.orbs[o.kind]++
        this.events.push({ type: 'orbEaten', kind: o.kind, x: o.x, z: o.z })
        return false
      }
      if (d < L.magnet && this.level.grid.lineOfSight(o.x, o.z, p.x, p.z)) {
        const v = Math.min(1, (dt * (3 + 9 * (1 - d / L.magnet))) / d)
        o.x += dx * v; o.z += dz * v
      }
      return true
    })
  }

  private dropChest(x: number, z: number) {
    const at = { x, z }
    for (const c of this.chests) this.pushOut(at, c, TUNING.loot.chestRadius * 2 + 0.1)
    this.collide(at, TUNING.loot.chestRadius)
    this.chests.push({ id: this.nextId++, x: at.x, z: at.z, t: 0, hp: TUNING.loot.chestHp, ready: false })
  }

  private hurtChest(c: Chest, dmg: number) {
    c.hp -= dmg
    if (c.hp > 0) { this.events.push({ type: 'chestHit', x: c.x, z: c.z }); return }
    this.chests = this.chests.filter((q) => q !== c)
    this.rebuildObstacles()
    this.orbs.push({ id: this.nextId++, kind: ORB_KINDS[Math.floor(this.rand() * ORB_KINDS.length)], x: c.x, z: c.z, t: 0 })
    this.events.push({ type: 'chestBreak', x: c.x, z: c.z })
  }

  private rebuildObstacles() {
    const r = TUNING.loot.chestRadius, { w } = this.level.grid
    const ready = this.chests.filter((c) => c.ready)
    this.obstacles = [...this.level.colliders, ...ready.map((c) => ({ x: c.x, z: c.z, r }))]
    this.blocked = this.level.blocked.slice()
    for (const c of ready) {
      const cx = Math.floor(c.x / CELL), cz = Math.floor(c.z / CELL)
      for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
        if (Math.hypot((i + 0.5) * CELL - c.x, (j + 0.5) * CELL - c.z) < r + 0.45) this.blocked[j * w + i] = 1
      }
    }
    this.flowCell = -1
  }

  private stepFireballs(dt: number) {
    const F = this.spells.fireball
    this.fireballs = this.fireballs.filter((f) => {
      f.px = f.x; f.pz = f.z
      f.life -= dt
      const move = F.speed * dt, sub = 2
      for (let i = 0; i < sub; i++) {
        f.x += (f.dx * move) / sub
        f.z += (f.dz * move) / sub
        const target = this.enemies.find((e) => e.state !== 'dead' && Math.hypot(e.x - f.x, e.z - f.z) < TUNING.enemies[e.kind].radius + F.radius + 0.1)
        if (target || this.hitsObstacle(f.x, f.z, F.radius)) {
          this.explode(f, target)
          return false
        }
      }
      if (f.life <= 0) { this.explode(f); return false }
      return true
    })
  }

  private hitsObstacle(x: number, z: number, r: number): boolean {
    const q = { x, z }
    this.level.grid.collide(q, r)
    if (q.x !== x || q.z !== z) return true
    return this.obstacles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r * 0.5)
  }

  private explode(f: Fireball, direct?: Enemy) {
    const F = this.spells.fireball, k = this.power
    // Точка чуть позади снаряда, чтобы взрыв не оказался внутри стены.
    const x = f.x - f.dx * 0.3, z = f.z - f.dz * 0.3
    this.events.push({ type: 'explode', x, z })
    for (const c of [...this.chests]) {
      if (c.ready && Math.hypot(c.x - f.x, c.z - f.z) < TUNING.loot.chestRadius + F.radius + 0.3) this.hurtChest(c, F.damage * k)
    }
    for (const e of this.enemies) {
      if (e.state === 'dead') continue
      if (e === direct) { this.hurtEnemy(e, F.damage * k, f.dx, f.dz); continue }
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz)
      if (d < F.splashRadius * k && this.level.grid.lineOfSight(x, z, e.x, e.z)) {
        this.hurtEnemy(e, F.splash * k, dx / (d || 1), dz / (d || 1))
      }
    }
  }

  private hurtEnemy(e: Enemy, dmg: number, dx: number, dz: number) {
    const T = TUNING.enemies[e.kind], knock = this.spells.fireball.knock
    e.hp -= dmg
    if (e.hp <= 0) { this.kill(e, dx, dz, knock); return }
    e.vx = dx * knock * T.push
    e.vz = dz * knock * T.push
    e.unseen = 0
    // Замах крупных врагов попаданием не сбить.
    if (!T.poise || (e.state !== 'windup' && e.state !== 'recover')) { e.state = 'stagger'; e.timer = T.stagger }
    this.events.push({ type: 'enemyHit', id: e.id })
    this.alertNear(e)
  }

  private kill(e: Enemy, dx: number, dz: number, knock: number) {
    const T = TUNING.enemies[e.kind]
    e.hp = 0
    e.state = 'dead'; e.timer = 0
    // Большой враг падает на месте: там появится сундук.
    e.vx = T.loot ? 0 : dx * knock
    e.vz = T.loot ? 0 : dz * knock
    this.events.push({ type: 'enemyDead', id: e.id })
    if (T.loot) this.dropChest(e.x, e.z)
    this.alertNear(e)
  }

  private alertNear(src: Enemy) {
    for (const e of this.enemies) {
      if (e === src || (e.state !== 'idle' && e.state !== 'wander')) continue
      if (Math.hypot(e.x - src.x, e.z - src.z) < TUNING.enemies[src.kind].alertRadius && this.level.grid.lineOfSight(e.x, e.z, src.x, src.z)) {
        e.state = 'notice'; e.timer = TUNING.enemies[e.kind].react + this.rand() * 0.3; e.unseen = 0
      }
    }
  }

  private stepEnemy(e: Enemy, dt: number) {
    const T = TUNING.enemies[e.kind], p = this.player, grid = this.level.grid
    e.px = e.x; e.pz = e.z
    e.timer -= dt
    e.burn = Math.max(0, e.burn - dt)
    let mx = 0, mz = 0, face: number | null = null
    const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz)
    const sees = !p.dead && e.state !== 'dead' && dist < T.sight && grid.lineOfSight(e.x, e.z, p.x, p.z)

    if (this.hunting && !p.dead) e.unseen = 0
    switch (e.state) {
      case 'idle':
      case 'wander':
        if (sees || (this.hunting && !p.dead)) {
          e.state = 'notice'; e.timer = T.react
          this.events.push({ type: 'enemyNotice', id: e.id })
          break
        }
        if (e.state === 'wander') {
          const wx = e.tx - e.x, wz = e.tz - e.z, w = Math.hypot(wx, wz)
          if (w < 0.3 || e.timer <= 0) { e.state = 'idle'; e.timer = 1.5 + this.rand() * 4; break }
          mx = (wx / w) * T.walk; mz = (wz / w) * T.walk
          face = heading(wx, wz)
        } else if (e.timer <= 0) {
          const a = this.rand() * Math.PI * 2, r = 1 + this.rand() * 4
          const tx = e.homeX + Math.sin(a) * r, tz = e.homeZ + Math.cos(a) * r
          if (this.walkable(e, tx, tz)) { e.tx = tx; e.tz = tz; e.state = 'wander'; e.timer = 5 } else e.timer = 0.5
        }
        break
      case 'notice':
        face = heading(dx, dz)
        if (e.timer <= 0) { e.state = 'chase'; this.alertNear(e) }
        break
      case 'chase': {
        if (p.dead) { this.calm(e); break }
        e.unseen = sees || this.hunting ? 0 : e.unseen + dt
        if (e.unseen > T.forget) { this.calm(e); break }
        if (sees && dist < T.range) {
          e.state = 'windup'; e.timer = T.windup
          this.events.push({ type: 'enemyAttack', id: e.id })
          break
        }
        const dir = this.steer(e), v = T.run * (e.burn > 0 ? this.spells.flame.slow : 1)
        mx = dir.x * v; mz = dir.z * v
        if (dir.x || dir.z) face = heading(dir.x, dir.z)
        break
      }
      case 'windup':
        face = heading(dx, dz)
        if (e.timer <= 0) {
          e.state = 'recover'; e.timer = T.recover
          if (sees && dist < T.reach && Math.abs(angleDelta(e.rot, heading(dx, dz))) < 1.1) this.hurtPlayer(T.damage, T.poison, e)
        }
        break
      case 'recover':
      case 'stagger':
        if (e.timer <= 0) e.state = 'chase'
        break
    }
    if (face !== null) e.rot += angleDelta(e.rot, face) * Math.min(1, dt * 10)
    const a = Math.min(1, dt * (e.state === 'stagger' || e.state === 'dead' ? 6 : 10))
    e.vx += (mx - e.vx) * a
    e.vz += (mz - e.vz) * a
    e.x += e.vx * dt
    e.z += e.vz * dt
    this.collide(e, T.radius)
  }

  private calm(e: Enemy) {
    e.state = 'idle'; e.timer = 1 + this.rand() * 2; e.unseen = 0
    e.homeX = e.x; e.homeZ = e.z
  }

  /** Удар по герою: сначала часть гасит броня, затем остаток принимает силовое поле. */
  private hurtPlayer(dmg: number, poison: number, from: { x: number; z: number }) {
    const p = this.player
    if (p.dead) return
    let rest = dmg * (1 - p.armor)
    if (p.shield > 0) {
      const taken = Math.min(p.shield, rest)
      p.shield -= taken
      rest -= taken
      if (p.shield < 1e-6) p.shield = 0
      this.events.push({ type: p.shield > 0 ? 'shieldHit' : 'shieldBreak', x: from.x, z: from.z })
      if (rest < 1e-6) return
    }
    p.sinceHurt = 0
    this.events.push({ type: 'playerHit', x: from.x, z: from.z })
    if (poison > 0) {
      if (p.poison === 0) this.events.push({ type: 'poisoned' })
      p.poison = Math.max(p.poison, poison)
    }
    this.loseHp(rest)
  }

  private loseHp(amount: number) {
    const p = this.player
    p.hp -= amount
    if (p.hp <= 0) { p.hp = 0; p.dead = true; p.channel = false; p.shield = 0; this.events.push({ type: 'playerDead' }) }
  }

  /** Можно ли пройти по прямой, не задев стены и мебель. */
  private walkable(e: Enemy, bx: number, bz: number): boolean {
    const r = TUNING.enemies[e.kind].radius, ax = e.x, az = e.z
    if (!this.level.grid.clearPath(ax, az, bx, bz, r)) return false
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1
    return this.obstacles.every((c) => {
      const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2))
      return Math.hypot(ax + dx * t - c.x, az + dz * t - c.z) > c.r + r * 0.8
    })
  }

  private steer(e: Enemy): { x: number; z: number } {
    const p = this.player, { w } = this.level.grid
    let tx = p.x, tz = p.z
    if (!this.walkable(e, p.x, p.z)) {
      const cx = Math.floor(e.x / CELL), cz = Math.floor(e.z / CELL)
      let best = this.flow[cz * w + cx]
      if (best < 0) best = 1 << 30
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          if (!i && !j) continue
          const f = this.flowAt(cx + i, cz + j)
          if (f < 0 || f >= best) continue
          if (i && j && (this.flowAt(cx + i, cz) < 0 || this.flowAt(cx, cz + j) < 0)) continue
          best = f
          tx = (cx + i + 0.5) * CELL
          tz = (cz + j + 0.5) * CELL
        }
      }
    }
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz)
    return d < 0.05 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d }
  }

  private flowAt(cx: number, cz: number): number {
    const { w, h } = this.level.grid
    return cx < 0 || cz < 0 || cx >= w || cz >= h ? -1 : this.flow[cz * w + cx]
  }

  /** Поле расстояний до игрока: один обход в ширину на всех врагов сразу. */
  private updateFlow() {
    const { w } = this.level.grid
    const start = Math.floor(this.player.z / CELL) * w + Math.floor(this.player.x / CELL)
    if (start === this.flowCell) return
    this.flowCell = start
    this.flow.fill(-1)
    this.flow[start] = 0
    const queue = [start]
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q]
      for (const n of [c - 1, c + 1, c - w, c + w]) {
        if (this.flow[n] !== -1 || this.blocked[n]) continue
        this.flow[n] = this.flow[c] + 1
        queue.push(n)
      }
    }
  }

  private separate() {
    const list = this.enemies
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.state === 'dead') continue
      const r = TUNING.enemies[a.kind].radius
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (b.state === 'dead') continue
        this.push(a, b, r + TUNING.enemies[b.kind].radius + 0.15, 0.5)
      }
      if (!this.player.dead) this.push(a, this.player, r + TUNING.player.radius, 0.85)
      this.collide(a, r)
      this.keepOut(a)
    }
    this.collide(this.player, TUNING.player.radius)
    this.keepOut(this.player)
  }

  /** Толпа может вдавить крайнего в стену глубже, чем вытолкнет collide: тогда возвращаем его, где он стоял. */
  private keepOut(b: Body) {
    if (this.level.grid.isSolid(Math.floor(b.x / CELL), Math.floor(b.z / CELL))) { b.x = b.px; b.z = b.pz }
  }

  private push(a: Body, b: Body, min: number, share: number) {
    const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz)
    if (d >= min || d < 1e-5) return
    const k = (min - d) / d
    a.x += dx * k * share; a.z += dz * k * share
    b.x -= dx * k * (1 - share); b.z -= dz * k * (1 - share)
  }

  private pushOut(b: { x: number; z: number }, c: { x: number; z: number }, min: number) {
    const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz)
    if (d < min && d > 1e-5) { b.x = c.x + (dx / d) * min; b.z = c.z + (dz / d) * min }
  }

  private collide(b: { x: number; z: number }, r: number) {
    for (const c of this.obstacles) this.pushOut(b, c, c.r + r)
    this.level.grid.collide(b, r)
  }
}
