import { CELL } from './grid.ts'
import { buildJungle } from './jungle.ts'
import { FIRST_LEVELS, LEARNED, MAX_LEVEL, SPELLS, SPELL_IDS, foundBy, spellsAt, type Levels, type SpellId, type Spells } from './spells.ts'
import { buildShip } from './ship.ts'
import { buildHell } from './hell.ts'
import { buildCity } from './city.ts'
import { buildGauntlet } from './gauntlet.ts'
import { buildHive } from './hive.ts'
import { BOSSES, LEVELS, buildDungeon, zoneAt, type Collider, type EnemyKind, type Level, type LevelId, type Reward, type Room } from './level.ts'

/** Все числа баланса в одном месте. */
export const TUNING = {
  player: { hp: 100, speed: 8.8, accel: 14, radius: 0.55, regenDelay: 4, regen: 8, mana: 100, manaRegen: 10 },
  /** Поле, которое плащ ткёт с нуля, проступает вокруг мага, когда наберёт столько прочности. */
  faintField: 10,
  /** Сколько гидр может стоять сразу; first — через сколько секунд после появления первый выстрел; look — как часто она ищет цель. */
  hydras: { max: 3, first: 0.6, look: 0.1, radius: 0.8 },
  /** С какого расстояния место считается разведанным и попадает на карту. */
  explore: { radius: 25, every: 0.1 },
  // Числа заклинаний и их рост по уровням — в spells.ts.
  ...SPELLS,
  crystal: { charge: 100, range: 3.6, rate: 70, recharge: 5 },
  /** notice — с какого расстояния герой узнаёт о портале посреди карты. */
  portal: { delay: 1.6, ready: 0.9, radius: 1.15, notice: 14 },
  /** Засада: count врагов вырывается из-под земли на расстоянии min…max от героя; big — доля крупных. */
  ambush: { count: 26, min: 4.5, max: 14, big: 0.12 },
  /** Во сколько раз герой медленнее в луже. */
  puddle: { slow: 0.5 },
  loot: { chestHp: 45, chestRadius: 0.8, appear: 0.7, magnet: 5, pickup: 0.95 },
  /** Что даёт одна сфера: доля к силе фаербола, единицы к запасу маны, доля к скорости её восстановления, единицы к здоровью. */
  orb: { fire: 0.01, mana: 3, regen: 0.02, life: 10 },
  /** Как часто выпадает каждая сфера относительно других: фаербол — одна из пяти. */
  orbOdds: { fire: 1, mana: 2, regen: 2 },
  /** Обелиск открывается, если calm секунд рядом (ближе danger) никто не нападает. */
  obelisk: { range: 3.4, spring: 4.2, calm: 0.5, danger: 20 },
  /** Когда врагов почти не осталось, последние сами идут к герою: искать их по всей карте скучно. */
  hunt: { left: 12, killed: 20 },
  // Все враги бегают быстро, но медленнее героя.
  // sight — откуда замечают героя; alertRadius — кого поднимает на ноги раненый или заметивший. С большими числами одна стычка будит полкарты.
  enemies: {
    skeleton: {
      hp: 50, radius: 0.46, walk: 2, run: 7.8, sight: 21, react: 0.2, forget: 8, alertRadius: 11,
      range: 1.6, windup: 0.38, recover: 0.6, reach: 2.1, damage: 6, stagger: 0.14, push: 0.45, loot: false, poise: false, poison: 0,
    },
    // В 2,5 раза больше здоровья и урона; удар медленнее, чтобы от него можно было отскочить.
    goblin: {
      hp: 120, radius: 0.62, walk: 2.1, run: 7.5, sight: 21, react: 0.3, forget: 9, alertRadius: 11,
      range: 1.9, windup: 0.55, recover: 0.7, reach: 2.5, damage: 15, stagger: 0.06, push: 0.2, loot: true, poise: true, poison: 0,
    },
    // Быстрый копейщик: достаёт дальше гоблина, но бьёт слабее.
    reptile: {
      hp: 165, radius: 0.56, walk: 2.1, run: 8.2, sight: 23, react: 0.25, forget: 9, alertRadius: 13,
      range: 2.2, windup: 0.42, recover: 0.6, reach: 2.8, damage: 13.6, stagger: 0.06, push: 0.28, loot: true, poise: true, poison: 0,
    },
    // Слабый укус, зато яд: poison — секунды действия.
    snake: {
      hp: 50, radius: 0.42, walk: 1.8, run: 8.3, sight: 21, react: 0.2, forget: 7, alertRadius: 12,
      range: 1.6, windup: 0.3, recover: 0.75, reach: 2, damage: 4.8, stagger: 0.14, push: 0.55, loot: false, poise: false, poison: 2.4,
    },
    // Корабль. Пауков просто много: ведут себя как скелеты.
    spider: {
      hp: 79, radius: 0.44, walk: 2, run: 8.2, sight: 22, react: 0.15, forget: 8, alertRadius: 13,
      range: 1.6, windup: 0.32, recover: 0.55, reach: 2.05, damage: 8, stagger: 0.12, push: 0.6, loot: false, poise: false, poison: 0,
    },
    // Ксеноморф быстрее героя: от него не убежать, только убить или отбросить. Повадки — в TUNING.xeno.
    xeno: {
      hp: 152, radius: 0.55, walk: 2.4, run: 10.6, sight: 26, react: 0.1, forget: 6, alertRadius: 8,
      range: 1.9, windup: 0.24, recover: 0.4, reach: 2.4, damage: 40, stagger: 0.16, push: 0.5, loot: false, poise: false, poison: 0,
    },
    // Жирный ксеноморф вдвое медленнее героя: range — дальность плевка, damage и poison — кислота.
    spitter: {
      hp: 436, radius: 0.85, walk: 1.6, run: 4.4, sight: 26, react: 0.3, forget: 12, alertRadius: 14,
      range: 21, windup: 0.6, recover: 1.5, reach: 0, damage: 32, stagger: 0.05, push: 0.1, loot: true, poise: true, poison: 5,
    },
    // Цитадель. Скелет-рыцарь с двуручным мечом: крепче обычного скелета и бьёт вдвое больнее.
    knight: {
      hp: 143, radius: 0.5, walk: 2, run: 8, sight: 22, react: 0.2, forget: 9, alertRadius: 11,
      range: 1.9, windup: 0.42, recover: 0.6, reach: 2.5, damage: 13, stagger: 0.12, push: 0.4, loot: false, poise: false, poison: 0,
    },
    // Бес: издалека швыряет огненные шары, вблизи дерёт когтями (reach). damage — и то и другое.
    imp: {
      hp: 126, radius: 0.48, walk: 2.2, run: 7, sight: 24, react: 0.3, forget: 9, alertRadius: 11,
      range: 16, windup: 0.5, recover: 1.4, reach: 2.1, damage: 12, stagger: 0.16, push: 0.5, loot: false, poise: false, poison: 0,
    },
    // Мини-босс: очередь плазмы издалека (damage — один заряд), вблизи — удар лапами. Повадки и поле — в TUNING.arachnid.
    arachnid: {
      hp: 1200, radius: 1.4, walk: 1.8, run: 5.6, sight: 27, react: 0.5, forget: 14, alertRadius: 14,
      range: 19, windup: 0.75, recover: 1.3, reach: 4, damage: 10, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Большой ксеноморф: не прячется, а идёт напролом и прыгает. Чуть медленнее героя, но прыжок сокращает расстояние.
    brute: {
      hp: 2600, radius: 1.05, walk: 2, run: 8, sight: 26, react: 0.35, forget: 14, alertRadius: 13,
      range: 3, windup: 0.5, recover: 0.8, reach: 3.7, damage: 36, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Горгона: издалека выпускает по три стрелы сразу; damage — одна стрела. Разлёт — в TUNING.fans.
    gorgon: {
      hp: 6600, radius: 1.1, walk: 1.8, run: 6, sight: 26, react: 0.4, forget: 14, alertRadius: 13,
      range: 21, windup: 0.75, recover: 1.2, reach: 0, damage: 41.6, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Неоновая улица. Солдат корпорации: мало здоровья, издалека бьёт короткими очередями; damage — одна пуля. Очереди — в TUNING.guns.
    trooper: {
      hp: 85, radius: 0.46, walk: 2, run: 6.6, sight: 26, react: 0.35, forget: 9, alertRadius: 11,
      range: 17, windup: 0.5, recover: 1.5, reach: 0, damage: 6, stagger: 0.16, push: 0.5, loot: false, poise: false, poison: 0,
    },
    // Сержант в полтора раза крупнее, очередь длиннее, и его прикрывает силовое поле (TUNING.fields).
    sergeant: {
      hp: 328, radius: 0.7, walk: 1.9, run: 5.8, sight: 27, react: 0.35, forget: 10, alertRadius: 13,
      range: 18, windup: 0.6, recover: 1.7, reach: 0, damage: 12, stagger: 0.06, push: 0.15, loot: true, poise: true, poison: 0,
    },
    // Турель сидит в люке, пока герой не подойдёт на sight; windup — сколько она поднимается.
    turret: {
      hp: 480, radius: 0.75, walk: 0, run: 0, sight: 17, react: 0, forget: 0, alertRadius: 0,
      range: 21, windup: 1.1, recover: 1.3, reach: 0, damage: 7, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Последний босс, шестиногий робот-танк: damage — прямое попадание снаряда. Повадки — в TUNING.tank.
    tank: {
      hp: 9000, radius: 2.2, walk: 2.4, run: 3.6, sight: 60, react: 0, forget: 0, alertRadius: 0,
      range: 60, windup: 1.5, recover: 1.1, reach: 5, damage: 84, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Улей. Грызун: крошечный и самый быстрый в толпе, берёт числом.
    gnawer: {
      hp: 60, radius: 0.36, walk: 2.4, run: 8.7, sight: 23, react: 0.12, forget: 8, alertRadius: 11,
      range: 1.45, windup: 0.24, recover: 0.42, reach: 1.9, damage: 14, stagger: 0.12, push: 0.6, loot: false, poise: false, poison: 0,
    },
    // Шипострел: живучий, раны затягиваются (TUNING.regrow); damage — один шип из веера (TUNING.fans).
    quill: {
      hp: 492, radius: 0.68, walk: 1.9, run: 6.2, sight: 26, react: 0.3, forget: 10, alertRadius: 12,
      range: 18, windup: 0.5, recover: 1.1, reach: 0, damage: 36, stagger: 0.06, push: 0.15, loot: true, poise: true, poison: 0,
    },
    // Громила, мини-босс: издалека швыряет яйца, вблизи бьёт о землю (damage). Повадки — в TUNING.hulk.
    hulk: {
      hp: 5000, radius: 1.7, walk: 1.6, run: 4.8, sight: 27, react: 0.15, forget: 14, alertRadius: 13,
      range: 27, windup: 0.75, recover: 0.8, reach: 4.4, damage: 70, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Механический Санта, последний босс: damage — один ёлочный шар. Повадки и поле — в TUNING.santa.
    santa: {
      hp: 50000, radius: 2.3, walk: 2.2, run: 5.4, sight: 90, react: 0, forget: 0, alertRadius: 0,
      range: 60, windup: 0.8, recover: 1.1, reach: 5.8, damage: 24, stagger: 0, push: 0, loot: true, poise: true, poison: 0,
    },
    // Источник: стоит на месте. Числа — в TUNING.source.
    source: {
      hp: 2400, radius: 1.35, walk: 0, run: 0, sight: 0, react: 0, forget: 0, alertRadius: 0,
      range: 0, windup: 0, recover: 0, reach: 0, damage: 0, stagger: 0, push: 0, loot: false, poise: true, poison: 0,
    },
  },
  poisonDps: 2,
  /** Плевок: летит туда, где герой окажется, но с ошибкой — lead меньше единицы. close — ближе жирный не подходит. */
  acid: { speed: 17, radius: 0.35, life: 2, lead: 0.7, close: 6 },
  /** Огненный шар беса и заряд плазмы арахнида: те же правила, что у плевка. */
  impFire: { speed: 15, radius: 0.34, life: 2.4, lead: 0.55, close: 8 },
  arrow: { speed: 23, radius: 0.28, life: 1.5, lead: 0, close: 9 },
  plasma: { speed: 25, radius: 0.28, life: 1.4, lead: 0, close: 7 },
  /** shield — силовое поле мини-босса: после calm секунд без ран оно восстанавливается по refill в секунду. burst — длина очереди, every — между зарядами, turn — как быстро он доворачивает за героем. */
  arachnid: { shield: 330, calm: 5, refill: 100, burst: 1.5, every: 0.11, turn: 1.5, spread: 0.07, stomp: 29 },
  /** Очереди: shots выстрелов через every секунд, разброс spread; turn — как быстро стрелок доворачивает за героем. */
  guns: {
    trooper: { shots: 3, every: 0.12, turn: 2.2, spread: 0.05 },
    sergeant: { shots: 5, every: 0.11, turn: 2.2, spread: 0.06 },
    turret: { shots: 8, every: 0.1, turn: 2, spread: 0.05 },
  },
  /** Силовые поля врагов: сколько держат, через сколько секунд покоя восстанавливаются и как быстро. */
  fields: { sergeant: { shield: 250, calm: 5, refill: 60 } },
  bullet: { speed: 24, radius: 0.24, life: 1.2, lead: 0, close: 9 },
  /** Снаряд танка: blast — радиус взрыва, внутри него достаётся доля splash от прямого попадания. */
  shell: { speed: 72, radius: 0.4, life: 1.2, lead: 0.95, close: 0, blast: 2.4, splash: 0.45 },
  /**
   * Танк: лазер ведёт героя windup секунд, потом shells снарядов через every; на половине здоровья — rage снарядов.
   * turn — скорость поворота, track — она же во время стрельбы: за бегущим пушка успевает, а за телепортом нет. stomp — удар лапами вблизи.
   */
  tank: { shells: 2, rage: 4, every: 0.42, turn: 2.4, track: 0.9, stomp: 68, rear: 0.55, wake: 2.2 },
  /** Дверь распахивается, когда герой ближе range; из неё выбегают troopers солдат и sergeants сержантов, по одному через every. */
  door: { range: 11, troopers: 20, sergeants: 2, every: 0.12, dash: 0.75 },
  /** Подкрепления на площади: каждые every секунд из очередной двери выбегают squad бойцов, пока их не наберётся brood; sergeants из них — сержанты. */
  barracks: { doors: 4, first: 5, every: 3.5, squad: 8, sergeants: 2, brood: 32 },
  /** Ворота: с какого расстояния открываются и сколько секунд разъезжаются. */
  barrier: { range: 3.4, slide: 1.1 },
  /** Веер: сразу count снарядов в разные стороны, между соседними — угол spread. */
  fans: { gorgon: { shot: 'arrow', count: 3, spread: 0.15 }, quill: { shot: 'spine', count: 3, spread: 0.21 } } as const,
  spine: { speed: 20, radius: 0.26, life: 1.4, lead: 0, close: 8 },
  /** Какую долю здоровья враг медленно возвращает себе каждую секунду. */
  regrow: { quill: 0.015, hulk: 0.006 } as Partial<Record<EnemyKind, number>>,
  /**
   * Яйцо летит flight секунд, лежит fuse секунд и взрывается: ранит героя ближе blast, а из него вылезает brood грызунов, по spill за шаг.
   * swarm — больше стольких вылупившихся на поле новых яиц не бросают.
   */
  egg: { flight: [0.75, 1.25], fuse: 2, brood: 20, spill: 4, blast: 3.2, damage: 55, swarm: 160 },
  /** Громила бросает яйцо раз в every секунд, пока живых из его яиц меньше brood; miss — насколько он промахивается. Пока видит героя, с места не сходит. */
  hulk: { every: 3.5, brood: 60, miss: 2.2 },
  /** Гнездо просыпается, когда герой ближе wake: сразу first яиц вокруг себя, потом по одному раз в every секунд, пока живых меньше brood. */
  nest: { hp: 4800, wake: 17, first: 3, every: 3, brood: 60, min: 4.5, max: 10.5 },
  /**
   * Санта. shield — поле, как у мини-босса. По очереди кидает gifts подарков (каждый лежит fuse секунд и взрывается: blow — урон ближе blast)
   * и ring секунд сыплет ёлочными шарами: count штук во все стороны каждые every секунд, каждый круг повёрнут на twist. Вплотную топает: stomp.
   * На половине здоровья злится: подарков rage, а передышки короче в haste раз.
   */
  santa: { shield: 20000, calm: 8, refill: 600, wake: 2.4, turn: 2.6, gifts: 5, rage: 9, fuse: 1.1, blast: 3.4, blow: 45, spread: 9, ring: 1.9, every: 0.27, count: 14, twist: 0.17, stomp: 60, haste: 0.55 },
  bauble: { speed: 12, radius: 0.36, life: 2.8, lead: 0, close: 0 },
  /** Залы последнего уровня: за сколько секунд просыпается вся толпа, через сколько уходят в землю тела и с какого расстояния закрытые ворота напоминают, кто ещё жив. */
  halls: { rouse: 1.6, bury: 7, warn: 5 },
  /** Прыжок большого ксеноморфа: windup — сколько он приседает, предупреждая. */
  brute: { leap: { min: 4, max: 12, windup: 0.55, speed: 19, cooldown: 3.5, reach: 2.9 } },
  /** Сколько обычных сфер остаётся от мини-босса; к ним всегда добавляется одна сфера здоровья. */
  bossOrbs: 3,
  /** Источник каждые every секунд рождает batch врагов, пока рядом не наберётся brood; first — сколько вылезает сразу; imps — доля бесов. */
  source: { every: 0.45, batch: 2, brood: 36, first: 12, imps: 0.35, rise: 0.8, bury: 7 },
  /** Навык, лежащий в начале уровня: gap — как далеко от героя; first — то же для самого первого: он сам подлетает к герою. magnet и pickup — откуда тянется и где подбирается. */
  skill: { gap: 6.5, first: 3.4, apart: 4, magnet: 4, pickup: 1.1, wait: 0.7 },
  /**
   * hear — за сколько метров пути чует героя сквозь стены; hunters — сколько охотятся одновременно.
   * vent — с какого расстояния выскакивает из шахты; patience — сколько секунд ждёт в засаде, прежде чем напасть открыто;
   * retreat — как часто после укуса снова прячется.
   */
  xeno: { hear: 30, hunters: 8, vent: 9, patience: 5, retreat: 0.65, leap: { min: 2.6, max: 9.5, windup: 0.28, speed: 20, cooldown: 1.8, reach: 1.9 } },
}

/** Виды сфер: сила фаербола, запас маны, восстановление маны, запас здоровья. Последняя выпадает только из мини-боссов. */
export type OrbKind = 'fire' | 'mana' | 'regen' | 'life'
export const ORB_KINDS = ['fire', 'mana', 'regen'] as const satisfies OrbKind[]
export type Orbs = Record<OrbKind, number>

/** То, что герой уносит с собой на следующий уровень. */
export interface Carry { orbs: Orbs; levels: Levels; items: Reward[] }
export const NEW_HERO: Carry = { orbs: { fire: 0, mana: 0, regen: 0, life: 0 }, levels: FIRST_LEVELS, items: [] }

/** Кнопки заклинаний. */
const SPELL_KEYS = ['fire', 'flame', 'meteor', 'lightning', 'shield', 'teleport', 'hydra', 'globe'] as const
type SpellKey = (typeof SPELL_KEYS)[number]
export interface Input { moveX: number; moveZ: number; aimX: number; aimZ: number; fire: boolean; flame: boolean; meteor: boolean; lightning: boolean; shield: boolean; teleport: boolean; hydra?: boolean; globe?: boolean }

export interface Body { x: number; z: number; px: number; pz: number; vx: number; vz: number; rot: number }
export interface Player extends Body {
  hp: number; cooldown: number; sinceHurt: number; dead: boolean
  mana: number
  /** Идёт ли сейчас струя огня. */
  channel: boolean
  meteorCd: number; lightningCd: number; shieldCd: number; teleportCd: number; hydraCd: number; globeCd: number
  /** Поле видно и при разрушении лопается. Крохи, которые едва наткал плащ, — ещё нет. */
  fieldUp: boolean
  /** Сколько урона ещё примет силовое поле. */
  shield: number
  /** Секунды до конца отравления. */
  poison: number
  /** Доля урона, которую гасит броня: 0…1. В игре её ничто не даёт, она нужна проверкам. */
  armor: number
  items: Reward[]
  /** Сколько сфер каждого вида съедено. */
  orbs: Orbs
  /** Уровни заклинаний: 1…MAX_LEVEL, 0 — ещё не открыто. */
  levels: Levels
}
export type EnemyState = 'idle' | 'wander' | 'notice' | 'chase' | 'windup' | 'recover' | 'stagger' | 'dead' | 'hidden' | 'lurk' | 'stalk' | 'crouch' | 'leap' | 'burst' | 'rise' | 'dormant' | 'active' | 'sortie' | 'aim'
export interface Enemy extends Body {
  id: number; kind: EnemyKind; hp: number; burn: number; shock: number; state: EnemyState; timer: number; unseen: number
  homeX: number; homeZ: number; tx: number; tz: number
  /** Шахта, в которой сидит ксеноморф, или -1. */
  vent: number
  /** Охотится ли ксеноморф, сколько ещё согласен ждать, путь к укрытию по клеткам и отдых между прыжками. */
  awake: boolean; wait: number; path: number[]; leapCd: number
  /** Длительность текущего прыжка: по ней картинка рисует дугу. */
  span: number
  /** Силовое поле мини-босса и сколько секунд его не ранили. */
  shield: number; sinceHurt: number
  /** Номер источника: у самого источника и у тех, кого он породил; у вылупившихся из яиц громилы — BROOD + его номер; у остальных -1. */
  spring: number
  /** Зал, в котором враг ждёт героя; -1 — на уровне нет залов. */
  hall: number
}
/** Сторона квадрата, по которым раскладывается толпа, чтобы искать соседей. */
const CROWD = 5
/** С этого числа начинаются номера выводков, которые принадлежат громилам, а не гнёздам. */
const BROOD = 1000
/** Мини-боссы, источники и турели: толпа и взрывы их не сдвигают. */
export const boss = (kind: EnemyKind) => BOSSES.includes(kind)
export const heavy = (kind: EnemyKind) => boss(kind) || kind === 'source' || kind === 'turret'
/** Железо в счёт врагов не идёт: источники и турели. */
const counted = (e: Enemy) => e.kind !== 'source' && e.kind !== 'turret'
/** Силовое поле врага этого вида, если оно ему положено. */
export const fieldOf = (kind: EnemyKind): { shield: number; calm: number; refill: number } | null => kind === 'arachnid' ? TUNING.arachnid : kind === 'santa' ? TUNING.santa : kind === 'sergeant' ? TUNING.fields.sergeant : null
export type Shot = 'acid' | 'fire' | 'plasma' | 'arrow' | 'bullet' | 'shell' | 'spine' | 'bauble'
export const SHOTS = { bauble: TUNING.bauble, spine: TUNING.spine, arrow: TUNING.arrow, acid: TUNING.acid, fire: TUNING.impFire, plasma: TUNING.plasma, bullet: TUNING.bullet, shell: TUNING.shell }
/** Врага нет на поле: он мёртв или ещё сидит в шахте. */
export const absent = (e: Enemy) => e.state === 'dead' || e.state === 'hidden'
export interface Spit { id: number; shot: Shot; damage: number; poison: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; life: number }
/** Яйцо летит из (fromX, fromZ) в (x, z) за flight секунд. left — сколько грызунов ещё не вылезло, -1 — не взорвалось; owner — чей это выводок; gift — это подарок Санты: внутри только взрывчатка. */
export interface Egg { id: number; x: number; z: number; fromX: number; fromZ: number; t: number; flight: number; left: number; owner: number; gift?: true }
export interface Fireball { id: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; life: number; damage: number; splash: number; splashRadius: number }
/** t — сколько гидра уже живёт, wait — сколько осталось до выстрела, rot — куда смотрят головы. */
export interface Hydra { id: number; x: number; z: number; t: number; wait: number; rot: number }
/** left — сколько урона шаровая молния ещё может нанести из full; clock — до следующего разряда. */
export interface Globe { id: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; t: number; clock: number; left: number; full: number }
/** Размер шара: 1 у нового, 0,3 у почти истраченного. */
export const globeSize = (g: Globe) => 0.3 + (0.7 * g.left) / g.full
export interface Meteor { id: number; x: number; z: number; t: number }
export interface Chest { id: number; x: number; z: number; t: number; hp: number; ready: boolean }
/** Навык, который можно подобрать. */
export interface Skill { spell: SpellId; x: number; z: number; t: number }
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
  | { type: 'ventBurst'; index: number; x: number; z: number }
  | { type: 'leap' | 'spit'; id: number }
  | { type: 'acidHit'; shot: Shot; x: number; z: number }
  /** Поле мини-босса приняло удар; dx, dz — откуда он пришёл. */
  | { type: 'bossShield'; id: number; broken: boolean; dx: number; dz: number }
  | { type: 'stomp'; id: number; x: number; z: number }
  /** Яйцо упало; взорвалось. */
  | { type: 'eggLand' | 'eggBurst'; gift: boolean; x: number; z: number }
  /** Источник: проснулся, породил врага id, разрушен. bury — тело порождённого врага убрано с поля. */
  | { type: 'sourceWake' | 'sourceHit' | 'sourceBreak'; id: number }
  | { type: 'spawn' | 'bury'; id: number }
  | { type: 'win' }
  /** Дверь распахнулась; ворота поехали в стороны; турель поднимается; босс проснулся, навёл лазер, выстрелил. */
  | { type: 'doorOpen' | 'gateOpen'; index: number; x: number; z: number }
  | { type: 'turretRise' | 'bossWake' | 'aim' | 'shell'; id: number }
  /** Зал открыт, и его толпа пошла на героя; ворота не открываются: в пройденных залах ещё left врагов; зал зачищен. */
  | { type: 'hallStart'; index: number }
  | { type: 'gateLocked'; left: number }
  | { type: 'hallClear'; index: number }
  /** Засада: земля вокруг героя расступается. */
  | { type: 'ambush'; x: number; z: number }
  /** Герой впервые увидел портал посреди карты. */
  | { type: 'gateSeen'; last: boolean }
  | { type: 'meteorCast'; x: number; z: number }
  | { type: 'meteorLand'; x: number; z: number }
  | { type: 'chestAppear' | 'chestHit' | 'chestBreak'; x: number; z: number }
  | { type: 'orbEaten'; kind: OrbKind; x: number; z: number }
  /** Герой подошёл к обелиску: можно выбирать улучшение. obeliskBusy — мешают враги. */
  | { type: 'obelisk'; index: number }
  | { type: 'obeliskBusy' }
  /** Герой подобрал навык; locked — пытается применить тот, которого у него ещё нет. */
  | { type: 'skill'; spell: SpellId; x: number; z: number }
  | { type: 'locked'; spell: SpellId }
  | { type: 'upgrade'; spell: SpellId; x: number; z: number }
  | { type: 'lightning'; points: { x: number; z: number }[] }
  | { type: 'shieldUp' | 'noMana' | 'noTarget' | 'poisoned' }
  /** wave — радиус ударной волны, 0 — волны нет. */
  | { type: 'teleport'; wave: number; fromX: number; fromZ: number; x: number; z: number }
  /** fresh — вещь получена впервые; при повторной зачистке второй такой не дают. */
  | { type: 'reward'; item: Reward | null; teaches: SpellId | null; fresh: boolean }
  | { type: 'globeCast'; x: number; z: number }
  | { type: 'globeEnd'; x: number; z: number; size: number }
  | { type: 'hydraRise' | 'hydraShot'; hydra: number; x: number; z: number }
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

/** Преграды разложены по квадратам: врагу незачем проверять мебель на другом конце уровня. MARGIN — с запасом на радиус тела. */
const BIN = 4, MARGIN = 1.7
function byPlace(list: Collider[]) {
  const map = new Map<number, Collider[]>()
  for (const c of list) {
    const r = c.r + MARGIN
    for (let i = Math.floor((c.x - r) / BIN); i <= Math.floor((c.x + r) / BIN); i++) for (let j = Math.floor((c.z - r) / BIN); j <= Math.floor((c.z + r) / BIN); j++) {
      const k = i * 1000 + j, bin = map.get(k)
      if (bin) bin.push(c); else map.set(k, [c])
    }
  }
  return map
}

const BUILD: Record<LevelId, () => Level> = { dungeon: buildDungeon, jungle: buildJungle, ship: buildShip, hell: buildHell, city: buildCity, hive: buildHive, gauntlet: buildGauntlet }

/** Уровни сложности: во сколько раз больше здоровья у врагов (hp), крепче их силовые поля (shield) и больнее они бьют (damage). */
export const DIFFICULTY = {
  easy: { name: 'Маменькин сосунок', hp: 0.5, shield: 0.5, damage: 0.5 },
  normal: { name: 'Уверенный пользователь Microsoft Word', hp: 1, shield: 1, damage: 1 },
  hard: { name: 'Не стыдно поздороваться за руку', hp: 1.25, shield: 1, damage: 1.25 },
}
export type Difficulty = keyof typeof DIFFICULTY

export class World {
  readonly level: Level
  readonly difficulty: Difficulty
  player: Player
  enemies: Enemy[]
  fireballs: Fireball[] = []
  meteors: Meteor[] = []
  hydras: Hydra[] = []
  globes: Globe[] = []
  spits: Spit[] = []
  eggs: Egg[] = []
  /** Выбитые решётки вентиляции. */
  openVents: boolean[]
  chests: Chest[] = []
  orbs: Orb[] = []
  /** Навыки, которые лежат в начале уровня. */
  skills: Skill[] = []
  /** Сколько врагов герой убил в этом мире. */
  slain = 0
  crystals: { x: number; z: number; charge: number }[]
  /** Номер кристалла, из которого маг сейчас тянет ману, или -1. */
  draining = -1
  obelisks: { x: number; z: number; used: boolean; range?: number }[]
  /** Разведанные клетки пола: метка по номеру клетки и они же в порядке открытия. */
  explored: Uint8Array
  seen: number[] = []
  private exploreClock = 0
  /** Числа заклинаний с учётом их уровней. */
  spells: Spells
  portal: { x: number; z: number; t: number } | null = null
  /** Портал посреди карты. */
  gate: { x: number; z: number; t: number } | null
  private gateSeen = false
  /** Двери: открыта ли, кто ещё не выбежал. Ворота: сколько секунд открываются, -1 — закрыты. */
  doors: { open: boolean; squad: EnemyKind[]; clock: number }[]
  barriers: { t: number }[]
  /** Последний зал, куда герой открыл ворота, и зачищен ли он; -1 — ещё ни один. */
  hall = -1
  private hallDone = true
  private lockClock = 0
  private barracksClock = 0
  private nextBarrack = 0
  /** Какие засады уже сработали и сколько врагов ещё вылезает. */
  private sprung: boolean[]
  private emerging = 0
  events: GameEvent[] = []
  time = 0
  won = false
  private nextId = 1
  private seed: number
  private flow: Int32Array
  private flowCell = -1
  private hunting = false
  private hunters = 0
  /** Клетки, которые герой сейчас видит: ксеноморфы их обходят. */
  private watched = new Uint8Array(0)
  private sightClock = 0
  private flameClock = 0
  private portalClock = 0
  private entered = false
  /** Порождённые источниками враги, чьи тела уже убраны. */
  private buried = 0
  /** Сколько прошло с последнего отказа («не хватает маны» и подобные). */
  private sinceRefuse = 99
  /** Кнопки заклинаний, зажатые на прошлом шаге, и те, что нажаты только что. */
  private down = new Set<SpellKey>()
  private pressed = new Set<SpellKey>()
  /** Обелиск, у которого стоит герой; открыт ли он уже и сколько длится затишье. */
  private near = { index: -1, offered: false, warned: false, calm: 0 }
  /** Мебель и стоящие сундуки: всё, что мешает ходить, кроме стен. */
  private obstacles: Collider[] = []
  private bins = new Map<number, Collider[]>()
  private blocked: Uint8Array

  constructor(seed = 1, level: LevelId | Level = 'dungeon', carry: Carry = NEW_HERO, difficulty: Difficulty = 'normal') {
    this.seed = seed
    this.difficulty = difficulty
    this.level = typeof level === 'object' ? level : BUILD[level]()
    this.crystals = this.level.crystals.map((c) => ({ ...c, charge: TUNING.crystal.charge }))
    this.gate = this.level.gate && { ...this.level.gate, t: 9 }
    this.sprung = this.level.ambushes.map(() => false)
    this.openVents = this.level.vents.map(() => false)
    this.doors = (this.level.doors ?? []).map(() => ({ open: false, squad: [], clock: 0 }))
    this.barriers = (this.level.barriers ?? []).map(() => ({ t: -1 }))
    this.barracksClock = TUNING.barracks.first
    for (const b of this.level.barriers ?? []) this.level.grid.fill(b.x, b.z, b.w, b.h)
    if (this.barriers.length) this.level.grid.finalize()
    this.obelisks = this.level.obelisks.map((o) => ({ ...o, used: false }))
    this.spells = spellsAt(carry.levels)
    const s = this.level.spawn
    this.player = { x: s.x, z: s.z, px: s.x, pz: s.z, vx: 0, vz: 0, rot: Math.PI, hp: TUNING.player.hp, cooldown: 0, sinceHurt: 99, dead: false, mana: TUNING.player.mana,
      channel: false, meteorCd: 0, lightningCd: 0, shieldCd: 0, teleportCd: 0, hydraCd: 0, globeCd: 0, fieldUp: false, shield: 0, poison: 0,
      orbs: { ...NEW_HERO.orbs, ...carry.orbs }, levels: { ...carry.levels }, armor: 0, items: [...carry.items] }
    this.player.mana = this.maxMana
    this.player.hp = this.maxHp
    this.enemies = this.level.enemies.map(({ x, z, kind, vent }) => this.make(kind, x, z, vent))
    this.level.springs.forEach((s, i) => this.enemies.push({ ...this.make('source', s.x, s.z), state: 'dormant', spring: i, rot: 0, hp: this.hpAt('source', i) }))
    if (this.level.halls) for (const e of this.enemies) e.hall = zoneAt(this.level, e.x, e.z)
    this.explored = new Uint8Array(this.level.grid.w * this.level.grid.h)
    this.flow = new Int32Array(this.level.grid.w * this.level.grid.h)
    this.blocked = this.level.blocked
    for (const c of this.level.chests) this.chests.push({ id: this.nextId++, x: c.x, z: c.z, t: 9, hp: TUNING.loot.chestHp, ready: true })
    this.rebuildObstacles()
    this.placeSkills()
  }

  /**
   * Для проверки поздних уровней: герой получает всё, что дали бы предыдущие, — навыки, вещи, сферы и улучшения обелисков.
   * Виды сфер и улучшения случайны. Добавляется только недостающее, поэтому повторный вызов ничего не удвоит. null — добавлять нечего.
   */
  catchUp(): { orbs: number; life: number; upgrades: number } | null {
    const p = this.player, before = LEVELS.slice(0, Math.max(0, LEVELS.indexOf(this.level.id))), due = { orbs: 0, life: 0, upgrades: 0 }
    if (p.dead) return null
    let changed = false
    for (const id of before) {
      const l = BUILD[id]()
      due.upgrades += l.obelisks.length + l.springs.length
      due.orbs += l.chests.length + Math.round(l.ambushes.length * TUNING.ambush.count * TUNING.ambush.big)
      for (const { kind } of l.enemies) {
        if (boss(kind)) { due.life++; due.orbs += TUNING.bossOrbs } else if (kind === 'turret' || kind === 'sergeant') due.orbs += 2
        else if (TUNING.enemies[kind].loot) due.orbs++
      }
      due.orbs += (l.doors ?? []).filter((d) => !d.arena).length * TUNING.door.sergeants * 2
      if (l.reward && this.take(l.reward)) changed = true
      if (l.teaches && !p.levels[l.teaches]) { p.levels[l.teaches] = 1; changed = true }
    }
    for (const spell of foundBy(before.length)) if (!p.levels[spell]) { p.levels[spell] = 1; changed = true }
    this.skills = this.skills.filter((k) => !p.levels[k.spell])
    const orbs = Math.max(0, due.orbs - ORB_KINDS.reduce((n, k) => n + p.orbs[k], 0)), life = Math.max(0, due.life - p.orbs.life)
    for (let i = 0; i < orbs; i++) p.orbs[this.anyOrb()]++
    p.orbs.life += life
    let upgrades = 0
    for (let left = due.upgrades - SPELL_IDS.reduce((n, s) => n + Math.max(0, p.levels[s] - 1), 0); left > 0; left--) {
      const open = SPELL_IDS.filter((s) => p.levels[s] > 0 && p.levels[s] < MAX_LEVEL)
      if (!open.length) break
      p.levels[open[Math.floor(this.rand() * open.length)]]++
      upgrades++
    }
    if (!changed && !orbs && !life && !upgrades) return null
    this.spells = spellsAt(p.levels)
    p.hp = this.maxHp
    p.mana = this.maxMana
    return { orbs, life, upgrades }
  }

  /** Для проверки: все заклинания открыты и прокачаны до предела. false — уже так и есть. */
  maxOut(): boolean {
    const p = this.player
    if (p.dead || SPELL_IDS.every((s) => p.levels[s] === MAX_LEVEL)) return false
    for (const s of SPELL_IDS) p.levels[s] = MAX_LEVEL
    this.skills = []
    this.spells = spellsAt(p.levels)
    p.mana = this.maxMana
    return true
  }

  /** Герой надевает вещь. false — такая у него уже есть. */
  private take(item: Reward): boolean {
    const p = this.player
    if (p.items.some((i) => i.id === item.id)) return false
    p.items.push(item)
    return true
  }

  /** Сколько свойства дают все надетые вещи вместе. */
  private worn(trait: 'heal' | 'field' | 'speed') { return this.player.items.reduce((n, i) => n + (i[trait] ?? 0), 0) }
  /** Скорость бега с учётом вещей. */
  get speed() { return TUNING.player.speed * (1 + this.worn('speed')) }

  /** У входа лежит навык этого уровня и все прежние, которые герой пропустил. */
  private placeSkills() {
    const T = TUNING.skill, { spawn: s, grid, colliders, crystals, puddles, pools } = this.level
    const clear = (x: number, z: number) => [0, 1, 2, 3, 4, 5, 6, 7].every((i) => !grid.isSolid(Math.floor((x + Math.sin(i * 0.785) * 1.4) / CELL), Math.floor((z + Math.cos(i * 0.785) * 1.4) / CELL)))
      && !this.blocked[this.cellOf(x, z)] && grid.lineOfSight(s.x, s.z, x, z)
      && ![...colliders, ...puddles, ...pools].some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1.3) && !crystals.some((c) => Math.hypot(c.x - x, c.z - z) < 3)
    for (const spell of foundBy(LEVELS.indexOf(this.level.id) + 1)) {
      if (this.player.levels[spell]) continue
      const gap = this.level.id === LEVELS[0] ? T.first : T.gap
      let at: { x: number; z: number } | null = null
      // Ищем место, начиная с верха экрана и расходясь в обе стороны; не нашлось — ближе к герою.
      for (let r = gap; r > 1 && !at; r -= 1) for (let i = 0; i < 24 && !at; i++) {
        const a = Math.PI * -0.75 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12), x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r
        if (clear(x, z) && this.skills.every((q) => Math.hypot(q.x - x, q.z - z) >= T.apart)) at = { x, z }
      }
      this.skills.push({ spell, ...(at ?? { x: s.x, z: s.z }), t: 0 })
    }
  }

  private stepSkills(dt: number) {
    const T = TUNING.skill, p = this.player
    this.skills = this.skills.filter((k) => {
      k.t += dt
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz)
      if (k.t < T.wait || p.dead) return true
      if (d < T.pickup) {
        p.levels[k.spell] = Math.max(1, p.levels[k.spell])
        this.spells = spellsAt(p.levels)
        this.events.push({ type: 'skill', spell: k.spell, x: k.x, z: k.z })
        return false
      }
      if (d < T.magnet && this.level.grid.lineOfSight(k.x, k.z, p.x, p.z)) {
        const v = Math.min(1, (dt * (2 + 8 * (1 - d / T.magnet))) / d)
        k.x += dx * v; k.z += dz * v
      }
      return true
    })
  }

  /** Полное здоровье врага на выбранной сложности. */
  fullHp(e: Pick<Enemy, 'kind' | 'spring'>) { return this.hpAt(e.kind, e.spring) }
  private hpAt(kind: EnemyKind, spring = -1) { return (kind === 'source' && this.nested(spring) ? TUNING.nest.hp : TUNING.enemies[kind].hp) * DIFFICULTY[this.difficulty].hp }
  /** Этот источник — гнездо: он не рождает врагов сам, а вышвыривает яйца. */
  nested(spring: number) { return !!this.level.eggs || !!this.level.springs[spring]?.nest }

  /** Полное силовое поле врага на выбранной сложности; 0 — поля нет. */
  fullShield(kind: EnemyKind) { return (fieldOf(kind)?.shield ?? 0) * DIFFICULTY[this.difficulty].shield }

  private make(kind: EnemyKind, x: number, z: number, vent = -1): Enemy {
    return {
      id: this.nextId++, kind, burn: 0, shock: 0, x, z, px: x, pz: z, vx: 0, vz: 0, rot: this.rand() * Math.PI * 2, hp: this.hpAt(kind),
      state: vent >= 0 || kind === 'turret' ? 'hidden' : kind === 'tank' || kind === 'santa' ? 'dormant' : kind === 'xeno' ? 'lurk' : 'idle', timer: 1 + this.rand() * 4, vent, awake: false, wait: this.rand() * 0.9, path: [], leapCd: 0, span: 1, unseen: 0, homeX: x, homeZ: z, tx: x, tz: z,
      shield: this.fullShield(kind), sinceHurt: 99, spring: -1, hall: this.level.halls ? this.hall : -1,
    }
  }

  /** Множитель силы фаербола от съеденных сфер. */
  get power() { return 1 + this.player.orbs.fire * TUNING.orb.fire }
  get maxHp() { return TUNING.player.hp + this.player.orbs.life * TUNING.orb.life }
  get maxMana() { return TUNING.player.mana + this.player.orbs.mana * TUNING.orb.mana }
  get manaRegen() { return TUNING.player.manaRegen * (1 + this.player.orbs.regen * TUNING.orb.regen) }

  /** Герой стоит в луже. */
  get wet() { const p = this.player; return this.level.puddles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r) }

  get carry(): Carry { const { orbs, levels, items } = this.player; return { orbs: { ...orbs }, levels: { ...levels }, items: [...items] } }

  /** Живые враги; источники считаются отдельно. */
  get alive() { return this.enemies.reduce((n, e) => n + (e.state === 'dead' || !counted(e) ? 0 : 1), 0) }
  /** Сколько врагов было всего, вместе с порождёнными источниками. */
  /** Ворота, которые ещё закрыты. */
  get gates() { return (this.level.barriers ?? []).map((g) => ({ x: (g.x + g.w / 2) * CELL, z: (g.z + g.h / 2) * CELL })).filter((_, i) => this.barriers[i].t < 0 && (!this.level.halls || i === this.hall + 1)) }
  /** Герой уже открыл зал, в котором это место (или залов на уровне нет). */
  reached(o: { x: number; z: number }) { return !this.level.halls || zoneAt(this.level, o.x, o.z) <= this.hall }
  /** Сколько врагов, источников и яиц ещё не дают открыть следующий зал. */
  get hallLeft() { return this.enemies.reduce((n, e) => n + (e.hall <= this.hall && e.state !== 'dead' && e.kind !== 'turret' ? 1 : 0), 0) + this.eggs.length }

  get total() { return this.buried + this.enemies.reduce((n, e) => n + (counted(e) ? 1 : 0), 0) }
  /** Источники, которые ещё не разрушены. */
  get sources() { return this.enemies.filter((e) => e.kind === 'source' && e.state !== 'dead') }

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
    // Пока ворота закрыты, те, кто за ними, на охоту не выходят.
    const sealed = this.barriers.length > 0 && this.barriers.every((b) => b.t < TUNING.barrier.slide)
    this.hunting = !sealed && !this.level.halls && left <= TUNING.hunt.left && this.total - left >= TUNING.hunt.killed
    this.hunters = this.enemies.reduce((n, e) => n + (e.awake && !absent(e) ? 1 : 0), 0)
    this.sightClock -= dt
    this.stepAmbush()
    this.stepBarriers(dt)
    this.stepDoors(dt)
    // Толпа за закрытыми воротами ждёт и времени не занимает.
    for (const e of this.enemies) if (e.hall <= this.hall) this.stepEnemy(e, dt)
    this.bury()
    this.separate()
    this.stepSpits(dt)
    this.stepEggs(dt)
    this.stepHydras(dt)
    this.stepFireballs(dt)
    this.stepGlobes(dt)
    this.stepMeteors(dt)
    this.stepLoot(dt)
    this.stepSkills(dt)
    this.stepCrystals(dt)
    this.stepPortal(dt)
    this.stepObelisks(dt)
    if ((this.exploreClock -= dt) <= 0) { this.exploreClock = TUNING.explore.every; this.explore() }
    if (!this.won && !this.player.dead && this.alive === 0 && !this.sources.length && !this.eggs.length) {
      this.won = true
      this.events.push({ type: 'win' })
      const { reward: item = null, teaches = null } = this.level, p = this.player
      const fresh = item ? this.take(item) : !!teaches && !p.levels[teaches]
      if (teaches && !p.levels[teaches]) {
        p.levels[teaches] = 1
        this.spells = spellsAt(p.levels)
        this.events.push({ type: 'skill', spell: teaches, x: p.x, z: p.z })
      }
      this.events.push({ type: 'reward', item, teaches, fresh })
      // Посреди последнего зала открывается портал на новый круг.
      if (this.level.halls) this.openGate(this.level.halls[this.level.halls.length - 1])
    }
  }

  private stepPlayer(dt: number, input: Input) {
    const p = this.player, T = TUNING.player
    p.px = p.x; p.pz = p.z
    let mx = 0, mz = 0
    const F = this.spells.flame
    this.pressed = new Set(SPELL_KEYS.filter((k) => input[k] && !this.down.has(k)))
    this.down = new Set(SPELL_KEYS.filter((k) => input[k]))
    for (const spell of LEARNED) {
      if (!input[spell] || p.levels[spell]) continue
      input = { ...input, [spell]: false }
      if (p.dead || !this.mayRefuse()) continue
      this.events.push({ type: 'locked', spell })
    }
    p.channel = !p.dead && input.flame && p.mana >= (p.channel ? F.cost * dt : F.minMana)
    if (!p.dead) p.mana = Math.max(0, Math.min(this.maxMana, p.mana + (this.manaRegen - (p.channel ? F.cost : 0)) * dt))
    p.lightningCd = Math.max(0, p.lightningCd - dt)
    p.shieldCd = Math.max(0, p.shieldCd - dt)
    p.teleportCd = Math.max(0, p.teleportCd - dt)
    p.hydraCd = Math.max(0, p.hydraCd - dt)
    p.globeCd = Math.max(0, p.globeCd - dt)
    this.sinceRefuse += dt
    if (p.poison > 0 && !p.dead) {
      p.poison = Math.max(0, p.poison - dt)
      p.sinceHurt = 0
      this.loseHp(TUNING.poisonDps * DIFFICULTY[this.difficulty].damage * dt)
    }
    p.meteorCd = Math.max(0, p.meteorCd - dt)
    if (!p.dead) {
      const l = Math.hypot(input.moveX, input.moveZ)
      // Со струёй огня маг стоит на месте.
      const k = (p.channel ? 0 : l > 1 ? 1 / l : 1) * (this.wet ? TUNING.puddle.slow : 1)
      mx = input.moveX * k * this.speed
      mz = input.moveZ * k * this.speed
      const ax = input.aimX - p.x, az = input.aimZ - p.z
      if (Math.hypot(ax, az) > 0.3) {
        const d = angleDelta(p.rot, heading(ax, az))
        p.rot += p.channel ? Math.max(-F.turn * dt, Math.min(F.turn * dt, d)) : d * Math.min(1, dt * 22)
      }
      p.sinceHurt += dt
      // Сердце демона лечит всегда, а собственные раны затягиваются только в покое.
      p.hp = Math.min(this.maxHp, p.hp + (this.worn('heal') + (p.sinceHurt > T.regenDelay ? T.regen : 0)) * dt)
      const { capacity } = this.spells.shield
      if (p.shield < capacity) p.shield = Math.min(capacity, p.shield + this.worn('field') * dt)
      if (p.shield >= TUNING.faintField) p.fieldUp = true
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
    // Клавишу можно держать: заклинание повторится, как только остынет. Но впустую ману не тратим: маг, уже стоящий под курсором, не прыгает на месте, а живых гидр новые не вытесняют — для этого нужно нажать заново.
    if (input.teleport && p.teleportCd === 0 && (this.pressed.has('teleport') || Math.hypot(input.aimX - p.x, input.aimZ - p.z) > 2)) this.castTeleport(input)
    if (input.hydra && p.hydraCd === 0 && (this.pressed.has('hydra') || this.hydras.length < TUNING.hydras.max) && this.pay(this.spells.hydra.cost)) this.castHydra(input)
    if (input.globe && p.globeCd === 0 && this.pay(this.spells.globe.cost)) this.castGlobe(input)
    if (p.channel) this.burn(dt)
    else if (input.flame && p.mana < F.minMana) this.refuse('noMana')
    // Пока на них копится мана, фаербол молчит — иначе он съедал бы её всю.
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
    if (this.mayRefuse()) this.events.push({ type })
  }

  /** На новое нажатие отвечаем сразу, а пока клавишу просто держат — изредка, чтобы не жужжать. */
  private mayRefuse(): boolean {
    if (this.sinceRefuse < (this.pressed.size ? 0.6 : 3)) return false
    this.sinceRefuse = 0
    return true
  }

  private castShield() {
    const S = this.spells.shield, p = this.player
    p.shieldCd = S.cooldown
    p.shield = S.capacity
    p.fieldUp = true
    this.events.push({ type: 'shieldUp' })
  }

  /** Гидра вырастает под курсором; если там стена или мебель — ближе к герою. Лишняя сменяет самую старую. */
  private castHydra(input: Input) {
    const H = this.spells.hydra, T = TUNING.hydras, p = this.player
    const dx = input.aimX - p.x, dz = input.aimZ - p.z, d = Math.hypot(dx, dz) || 1
    const reach = Math.min(d, H.reach, this.level.grid.raycast(p.x, p.z, dx / d, dz / d, H.reach + 2) - T.radius - 0.05)
    const { x, z } = this.landing(dx / d, dz / d, reach, T.radius) ?? p
    p.hydraCd = H.cooldown
    if (this.hydras.length >= T.max) this.hydras.shift()
    const hydra: Hydra = { id: this.nextId++, x, z, t: 0, wait: T.first, rot: heading(dx, dz) }
    this.hydras.push(hydra)
    this.events.push({ type: 'hydraRise', hydra: hydra.id, x, z })
  }

  private stepHydras(dt: number) {
    const H = this.spells.hydra
    this.hydras = this.hydras.filter((h) => {
      h.t += dt
      h.wait -= dt
      if (h.t >= H.life) return false
      if (h.wait > 0) return true
      const e = this.prey(h, H.range)
      if (!e) { h.wait = TUNING.hydras.look; return true }
      h.wait += H.every
      // Бьёт на упреждение: туда, где враг окажется к прилёту шара.
      const lead = Math.hypot(e.x - h.x, e.z - h.z) / this.spells.fireball.speed / dt
      let tx = e.x + (e.x - e.px) * lead, tz = e.z + (e.z - e.pz) * lead
      if (!this.level.grid.lineOfSight(h.x, h.z, tx, tz)) { tx = e.x; tz = e.z }
      const d = Math.hypot(tx - h.x, tz - h.z)
      const dx = d > 0.05 ? (tx - h.x) / d : Math.sin(h.rot), dz = d > 0.05 ? (tz - h.z) / d : Math.cos(h.rot)
      h.rot = heading(dx, dz)
      this.launch(h, dx, dz, H)
      this.events.push({ type: 'hydraShot', hydra: h.id, x: h.x, z: h.z })
      return true
    })
  }

  /** Ближайший враг, до которого шар долетит; если все за мебелью — просто ближайший видимый. Спящих гидра не будит. */
  private prey(from: { x: number; z: number }, range: number): Enemy | null {
    const seen = this.enemies
      .map((e) => ({ e, d: Math.hypot(e.x - from.x, e.z - from.z) }))
      .filter(({ e, d }) => d < range && !absent(e) && e.state !== 'dormant' && this.level.grid.lineOfSight(from.x, from.z, e.x, e.z))
      .sort((a, b) => a.d - b.d)
    const clear = ({ e, d }: (typeof seen)[number]) => {
      const ux = (e.x - from.x) / (d || 1), uz = (e.z - from.z) / (d || 1), end = d - TUNING.enemies[e.kind].radius
      return !this.obstacles.some((c) => {
        const along = (c.x - from.x) * ux + (c.z - from.z) * uz
        return !c.low && along > 0 && along < end && Math.abs((c.x - from.x) * uz - (c.z - from.z) * ux) < c.r + this.spells.fireball.radius * 0.5
      })
    }
    return (seen.find(clear) ?? seen[0])?.e ?? null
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
      if (!absent(e) && far < T.waveRadius + TUNING.enemies[e.kind].radius && this.level.grid.lineOfSight(p.x, p.z, e.x, e.z)) this.hurtEnemy(e, T.wave, ex / far, ez / far)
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
        if (absent(e) || skip.includes(e)) continue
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
    this.events.push({ type: 'cast', ...this.launch(p, dx, dz, F) })
  }

  /** Выпускает огненный шар: старт чуть впереди стрелка, но не сквозь стену. */
  private launch(from: { x: number; z: number }, dx: number, dz: number, { damage, splash, splashRadius }: { damage: number; splash: number; splashRadius: number }) {
    const F = this.spells.fireball
    const off = Math.min(0.8, Math.max(0, this.level.grid.raycast(from.x, from.z, dx, dz, 2) - F.radius - 0.05))
    const x = from.x + dx * off, z = from.z + dz * off
    this.fireballs.push({ id: this.nextId++, x, z, px: x, pz: z, dx, dz, life: F.life, damage, splash, splashRadius })
    return { x, z }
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
      if (absent(e) || !inside(e.x, e.z, TUNING.enemies[e.kind].radius)) continue
      if (this.sear(e, F.dps * F.tick, dx, dz)) e.burn = 0.3
    }
  }

  /** Непрерывный урон огнём или током: не отбрасывает, но замедляет. true — враг живой и продолжает гореть. */
  private sear(e: Enemy, dmg: number, dx: number, dz: number): boolean {
    e.hp -= this.guard(e, dmg, dx, dz)
    if (e.hp <= 0) { this.kill(e, dx, dz, 5); return false }
    if (e.kind === 'source') { this.wake(e); return false }
    if (e.burn <= 0 && e.shock <= 0) this.alertNear(e)
    e.unseen = 0
    if (e.state === 'idle' || e.state === 'wander' || e.state === 'notice' || e.state === 'lurk' || e.state === 'stalk') this.rouse(e)
    return true
  }

  private castGlobe(input: Input) {
    const G = this.spells.globe, p = this.player
    const dx = input.aimX - p.x, dz = input.aimZ - p.z, d = Math.hypot(dx, dz)
    const ux = d < 0.05 ? Math.sin(p.rot) : dx / d, uz = d < 0.05 ? Math.cos(p.rot) : dz / d
    p.globeCd = G.cooldown
    p.rot = heading(ux, uz)
    const globe: Globe = { id: this.nextId++, x: p.x, z: p.z, px: p.x, pz: p.z, dx: ux, dz: uz, t: 0, clock: 0, left: G.power, full: G.power }
    this.globes.push(globe)
    this.events.push({ type: 'globeCast', x: p.x, z: p.z })
  }

  /** Шар пролетает над мебелью и гаснет о стену, по времени или истратив весь запас. */
  private stepGlobes(dt: number) {
    const G = this.spells.globe, { grid } = this.level
    this.globes = this.globes.filter((g) => {
      g.px = g.x; g.pz = g.z
      g.t += dt
      g.x += g.dx * G.speed * dt
      g.z += g.dz * G.speed * dt
      g.clock += dt
      if (g.clock >= G.tick) {
        g.clock -= G.tick
        const near = (b: { x: number; z: number }, r: number) => Math.hypot(b.x - g.x, b.z - g.z) < G.radius * globeSize(g) + r && grid.lineOfSight(g.px, g.pz, b.x, b.z)
        for (const c of [...this.chests]) if (c.ready && near(c, 0)) this.hurtChest(c, G.dps * G.tick)
        for (const e of this.enemies) {
          if (g.left <= 0) break
          if (absent(e) || e.state === 'dormant' || !near(e, TUNING.enemies[e.kind].radius)) continue
          // Из запаса уходит только нанесённый урон, лишнее на добивании не пропадает.
          const dmg = Math.min(G.dps * G.tick, g.left, e.hp + e.shield)
          g.left = Math.max(0, g.left - dmg)
          if (this.sear(e, dmg, g.dx, g.dz)) e.shock = 0.3
        }
      }
      if (g.left > 0 && g.t < G.life && !grid.isSolid(Math.floor((g.x + g.dx * 0.5) / CELL), Math.floor((g.z + g.dz * 0.5) / CELL))) return true
      this.events.push({ type: 'globeEnd', x: g.px, z: g.pz, size: globeSize(g) })
      return false
    })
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
        if (absent(e) || !hit(e, TUNING.enemies[e.kind].radius * 0.5)) continue
        const dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz) || 1
        this.hurtEnemy(e, M.damage, dx / d, dz / d, M.knock)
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
    if (p.dead) return
    const { gate } = this, away = gate ? Math.hypot(gate.x - p.x, gate.z - p.z) : Infinity
    if (gate) {
      gate.t += dt
      if (!this.gateSeen && away < P.notice && this.level.grid.lineOfSight(p.x, p.z, gate.x, gate.z)) { this.gateSeen = true; this.events.push({ type: 'gateSeen', last: !this.level.next }) }
      // С последнего уровня он ведёт в начало: всё собранное остаётся у героя.
      if (away < P.radius && (this.level.next || gate.t > 3)) this.enterPortal(this.level.next ?? 'dungeon')
    }
    if (!this.won || !this.level.next) return
    if (!this.portal) {
      // Рядом с уже открытым порталом второй не нужен.
      if (away < P.notice) return
      this.portalClock += dt
      if (this.portalClock < P.delay) return
      this.portal = { ...this.portalSpot(), t: 0 }
      this.events.push({ type: 'portalOpen', x: this.portal.x, z: this.portal.z })
      return
    }
    this.portal.t += dt
    if (this.portal.t > P.ready && Math.hypot(this.portal.x - p.x, this.portal.z - p.z) < P.radius) this.enterPortal(this.level.next)
  }

  private enterPortal(to: LevelId) {
    if (this.entered) return
    this.entered = true
    this.events.push({ type: 'portalEnter', to })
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
    const index = p.dead ? -1 : this.obelisks.findIndex((o) => !o.used && Math.hypot(o.x - p.x, o.z - p.z) < (o.range ?? O.range))
    if (index !== n.index) this.near = { index, offered: false, warned: false, calm: 0 }
    if (index < 0 || this.near.offered) return
    const danger = this.enemies.some((e) => !absent(e) && e.kind !== 'source' && e.state !== 'idle' && e.state !== 'wander' && (e.kind !== 'xeno' || e.awake) && Math.hypot(e.x - p.x, e.z - p.z) < O.danger && this.level.grid.lineOfSight(e.x, e.z, p.x, p.z))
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
    if (!o || o.used || p.dead || !p.levels[spell] || p.levels[spell] >= MAX_LEVEL || Math.hypot(o.x - p.x, o.z - p.z) >= (o.range ?? TUNING.obelisk.range)) return false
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
        if (o.kind === 'life') p.hp += TUNING.orb.life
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

  /** Сфера появляется на полу рядом с точкой, но не в стене и не в мебели. from — откуда она выпала: если за точкой стена, сфера ложится ближе к нему. */
  private dropOrb(kind: OrbKind, x: number, z: number, from = { x, z }) {
    const at = { x, z }
    for (let k = 1; k >= 0 && !this.level.grid.lineOfSight(from.x, from.z, at.x, at.z); k -= 0.25) { at.x = from.x + (x - from.x) * k; at.z = from.z + (z - from.z) * k }
    this.collide(at, 0.5)
    this.orbs.push({ id: this.nextId++, kind, x: at.x, z: at.z, t: 0 })
  }
  private anyOrb() {
    const odds = TUNING.orbOdds
    let at = this.rand() * ORB_KINDS.reduce((n, k) => n + odds[k], 0)
    return ORB_KINDS.find((k) => (at -= odds[k]) < 0) ?? 'mana'
  }

  private hurtChest(c: Chest, dmg: number) {
    c.hp -= dmg
    if (c.hp > 0) { this.events.push({ type: 'chestHit', x: c.x, z: c.z }); return }
    this.chests = this.chests.filter((q) => q !== c)
    this.rebuildObstacles()
    this.dropOrb(this.anyOrb(), c.x, c.z)
    this.events.push({ type: 'chestBreak', x: c.x, z: c.z })
  }

  private rebuildObstacles() {
    const r = TUNING.loot.chestRadius, { w } = this.level.grid
    const ready = this.chests.filter((c) => c.ready)
    this.obstacles = [...this.level.colliders, ...ready.map((c) => ({ x: c.x, z: c.z, r }))]
    this.bins = byPlace(this.obstacles)
    this.blocked = this.level.blocked.slice()
    // Закрытые ворота — та же стена.
    this.barriers.forEach((b, i) => {
      if (b.t >= TUNING.barrier.slide) return
      const g = this.level.barriers![i]
      for (let j = 0; j < g.h; j++) for (let k = 0; k < g.w; k++) this.blocked[(g.z + j) * w + g.x + k] = 1
    })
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
        const target = this.enemies.find((e) => !absent(e) && Math.hypot(e.x - f.x, e.z - f.z) < TUNING.enemies[e.kind].radius + F.radius + 0.1)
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
    return this.obstacles.some((c) => !c.low && Math.hypot(c.x - x, c.z - z) < c.r + r * 0.5)
  }

  private explode(f: Fireball, direct?: Enemy) {
    const F = this.spells.fireball, k = this.power
    // Точка чуть позади снаряда, чтобы взрыв не оказался внутри стены.
    const x = f.x - f.dx * 0.3, z = f.z - f.dz * 0.3
    this.events.push({ type: 'explode', x, z })
    for (const c of [...this.chests]) {
      if (c.ready && Math.hypot(c.x - f.x, c.z - f.z) < TUNING.loot.chestRadius + F.radius + 0.3) this.hurtChest(c, f.damage * k)
    }
    for (const e of this.enemies) {
      if (absent(e)) continue
      if (e === direct) { this.hurtEnemy(e, f.damage * k, f.dx, f.dz); continue }
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz)
      if (d < f.splashRadius * k && this.level.grid.lineOfSight(x, z, e.x, e.z)) {
        this.hurtEnemy(e, f.splash * k, dx / (d || 1), dz / (d || 1))
      }
    }
  }

  private hurtEnemy(e: Enemy, dmg: number, dx: number, dz: number, knock = this.spells.fireball.knock) {
    const T = TUNING.enemies[e.kind], rest = this.guard(e, dmg, dx, dz)
    e.hp -= rest
    if (e.hp <= 0) { this.kill(e, dx, dz, knock); return }
    if (e.kind === 'source') { this.wake(e); this.events.push({ type: 'sourceHit', id: e.id }); return }
    if (heavy(e.kind)) {
      e.unseen = 0
      if (e.state === 'idle' || e.state === 'wander' || e.state === 'notice') this.rouse(e)
      if (rest > 0) this.events.push({ type: 'enemyHit', id: e.id })
      this.alertNear(e)
      return
    }
    e.vx = dx * knock * T.push
    e.vz = dz * knock * T.push
    e.unseen = 0
    e.awake = true
    // Замах крупных врагов попаданием не сбить.
    if (e.state !== 'leap' && (!T.poise || (e.state !== 'windup' && e.state !== 'recover'))) { e.state = 'stagger'; e.timer = T.stagger }
    this.events.push({ type: 'enemyHit', id: e.id })
    this.alertNear(e)
  }

  /** Сколько урона дойдёт до тела: сперва его принимает силовое поле, если оно есть. */
  private guard(e: Enemy, dmg: number, dx: number, dz: number): number {
    e.sinceHurt = 0
    if (e.shield <= 0) return dmg
    const taken = Math.min(e.shield, dmg)
    e.shield -= taken
    if (e.shield < 1e-6) e.shield = 0
    this.events.push({ type: 'bossShield', id: e.id, broken: e.shield === 0, dx: -dx, dz: -dz })
    return dmg - taken
  }

  private kill(e: Enemy, dx: number, dz: number, knock: number) {
    const T = TUNING.enemies[e.kind]
    e.hp = 0
    if (e.kind === 'source') {
      // Разрушенный источник служит обелиском.
      e.state = 'dead'; e.timer = 0
      this.obelisks.push({ x: e.x, z: e.z, used: false, range: TUNING.obelisk.spring })
      this.events.push({ type: 'sourceBreak', id: e.id })
      return
    }
    if (counted(e)) this.slain++
    e.state = 'dead'; e.timer = 0
    // Большой враг падает на месте: там появится сфера.
    e.vx = T.loot ? 0 : dx * knock
    e.vz = T.loot ? 0 : dz * knock
    this.events.push({ type: 'enemyDead', id: e.id })
    if (boss(e.kind)) for (let i = 0; i <= TUNING.bossOrbs; i++) {
      const a = (i / (TUNING.bossOrbs + 1)) * Math.PI * 2
      this.dropOrb(i ? this.anyOrb() : 'life', e.x + Math.sin(a) * 1.5, e.z + Math.cos(a) * 1.5, e)
    } else if (e.kind === 'turret' || (e.kind === 'sergeant' && e.spring < 0)) for (const s of [-0.8, 0.8]) this.dropOrb(this.anyOrb(), e.x + s, e.z - s, e)
    // Подкрепления бесконечны, поэтому бонусов с них нет: иначе силу можно копить без предела.
    else if (T.loot && e.spring < 0) this.dropOrb(this.anyOrb(), e.x, e.z)
    if (e.kind === 'tank' && this.arenaOf(e) === this.level.arena) this.freeCity()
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
    e.shock = Math.max(0, e.shock - dt)
    if (e.kind === 'source') { this.stepSource(e); return }
    const grow = TUNING.regrow[e.kind], full = this.fullHp(e)
    if (grow && e.state !== 'dead' && e.hp < full) e.hp = Math.min(full, e.hp + full * grow * dt)
    const field = fieldOf(e.kind)
    if (field && e.state !== 'dead') {
      e.sinceHurt += dt
      if (e.sinceHurt > field.calm) e.shield = Math.min(this.fullShield(e.kind), e.shield + field.refill * dt)
    }
    if (e.kind === 'turret') { this.stepTurret(e, dt); return }
    if (e.kind === 'tank') { this.stepTank(e, dt); return }
    if (e.kind === 'santa') { this.stepSanta(e, dt); return }
    let mx = 0, mz = 0, face: number | null = null
    const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz)
    const sees = !p.dead && e.state !== 'dead' && dist < T.sight && grid.lineOfSight(e.x, e.z, p.x, p.z)

    // В залах герою не спрятаться: толпа идёт за ним, пока жива.
    const chased = this.hunting || e.hall >= 0
    if (chased && !p.dead) e.unseen = 0
    e.leapCd -= dt
    // Большой ксеноморф берёт у обычного только прыжок.
    const own = e.kind === 'xeno' || (e.kind === 'brute' && (e.state === 'chase' || e.state === 'crouch' || e.state === 'leap')) ? this.stepXeno(e, dt, sees, dist) : null
    if (own) { mx = own.mx; mz = own.mz; face = own.face } else switch (e.state) {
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
        e.unseen = sees || chased ? 0 : e.unseen + dt
        if (e.unseen > T.forget) { this.calm(e); break }
        // Громила к герою, которого видит, не идёт: бросает яйцо или ждёт, пока созреет следующее. Бьёт, только если подошли к нему.
        const empty = e.kind === 'hulk' && dist > T.reach - 0.4 && !this.canThrow(e)
        if (empty && sees && e.hall < 0) { face = heading(dx, dz); break }
        // В залах последнего уровня он между бросками идёт на героя.
        if (sees && dist < T.range && !empty) {
          e.state = 'windup'; e.timer = T.windup
          this.events.push({ type: 'enemyAttack', id: e.id })
          break
        }
        const dir = this.steer(e), v = T.run * (e.burn > 0 || e.shock > 0 ? this.spells.flame.slow : 1)
        mx = dir.x * v; mz = dir.z * v
        if (dir.x || dir.z) face = heading(dir.x, dir.z)
        break
      }
      case 'windup':
        face = heading(dx, dz)
        if (e.timer <= 0) {
          e.state = 'recover'; e.timer = T.recover
          const close = dist < T.reach
          if (e.kind === 'spitter') { if (!p.dead) this.spit(e) }
          else if (e.kind === 'imp' && !close) { if (!p.dead) this.spit(e) }
          else if (e.kind === 'gorgon' || e.kind === 'quill') { if (!p.dead) this.volley(e, TUNING.fans[e.kind]) }
          else if (e.kind === 'hulk') {
            if (close) {
              this.events.push({ type: 'stomp', id: e.id, x: e.x, z: e.z })
              if (sees) this.hurtPlayer(T.damage, 0, e)
            } else if (!p.dead && this.canThrow(e)) {
              const H = TUNING.hulk, a = this.rand() * Math.PI * 2, r = this.rand() * H.miss
              e.leapCd = H.every
              this.throwEgg(e, BROOD + e.id, p.x + p.vx * 0.5 + Math.sin(a) * r, p.z + p.vz * 0.5 + Math.cos(a) * r)
            }
          }
          else if (e.kind === 'trooper' || e.kind === 'sergeant') this.openFire(e)
          else if (e.kind === 'arachnid') {
            if (!close) { e.state = 'burst'; e.timer = TUNING.arachnid.burst; e.wait = 0; break }
            this.events.push({ type: 'stomp', id: e.id, x: e.x, z: e.z })
            if (sees) this.hurtPlayer(TUNING.arachnid.stomp, 0, e)
          } else if (sees && dist < T.reach && Math.abs(angleDelta(e.rot, heading(dx, dz))) < 1.1) this.hurtPlayer(T.damage, T.poison, e)
        }
        break
      case 'sortie':
        // Выбегает из двери прямо, не глядя по сторонам.
        mx = e.tx * T.run; mz = e.tz * T.run
        face = heading(e.tx, e.tz)
        if (e.timer <= 0) e.state = 'chase'
        break
      case 'burst': {
        if (e.kind !== 'arachnid') { this.stepBurst(e, dt); break }
        // Очередь идёт туда, куда смотрит корпус, а он поворачивается медленно: от неё можно убежать вбок.
        const A = TUNING.arachnid, turn = A.turn * dt
        e.rot += Math.max(-turn, Math.min(turn, angleDelta(e.rot, heading(dx, dz))))
        if (e.timer <= 0 || p.dead) { e.state = 'recover'; e.timer = T.recover; break }
        if ((e.wait -= dt) <= 0) { e.wait += A.every; this.spit(e, e.rot + (this.rand() - 0.5) * 2 * A.spread) }
        break
      }
      case 'rise':
        if (e.timer <= 0) e.state = p.dead ? 'idle' : 'chase'
        break
      case 'recover':
      case 'stagger':
        if (e.timer <= 0) e.state = 'chase'
        // Бес между бросками мечется из стороны в сторону, арахнид надвигается.
        else if (e.state === 'recover' && !p.dead && (e.kind === 'imp' || e.kind === 'arachnid' || e.kind === 'gorgon' || e.kind === 'quill')) {
          const near = dist < (e.kind === 'imp' ? TUNING.impFire : e.kind === 'gorgon' ? TUNING.arrow : e.kind === 'quill' ? TUNING.spine : TUNING.plasma).close, side = (e.id % 2 ? 1 : -1) * (e.timer > T.recover / 2 ? 1 : -1)
          const dir = near && dist > 0.1 ? { x: (dz / dist) * side, z: (-dx / dist) * side } : this.steer(e), v = T.run * (e.kind === 'imp' ? 0.85 : 0.6)
          mx = dir.x * v; mz = dir.z * v
          face = heading(dx, dz)
        }
        // Солдаты между очередями держат дистанцию: подходят на выстрел, расходятся вбок, а вплотную пятятся.
        else if (e.state === 'recover' && !p.dead && (e.kind === 'trooper' || e.kind === 'sergeant')) {
          const side = e.id % 2 ? 1 : -1, back = dist < 5 ? 1 : 0.15
          const dir = dist < TUNING.bullet.close && dist > 0.1 ? { x: (dz / dist) * side - (dx / dist) * back, z: (-dx / dist) * side - (dz / dist) * back } : this.steer(e)
          mx = dir.x * T.run * 0.65; mz = dir.z * T.run * 0.65
          face = heading(dx, dz)
        }
        // Между плевками жирный понемногу подбирается ближе.
        else if (e.kind === 'spitter' && e.state === 'recover' && !p.dead && dist > TUNING.acid.close) {
          const dir = this.steer(e)
          mx = dir.x * T.run; mz = dir.z * T.run
          face = heading(dx, dz)
        }
        break
    }
    if (face !== null) e.rot += angleDelta(e.rot, face) * Math.min(1, dt * 10)
    // Прыжок не разгоняется: он сразу летит с полной скоростью.
    const a = e.state === 'leap' ? 1 : Math.min(1, dt * (e.state === 'stagger' || e.state === 'dead' ? 6 : 10))
    e.vx += (mx - e.vx) * a
    e.vz += (mz - e.vz) * a
    e.x += e.vx * dt
    e.z += e.vz * dt
    this.collide(e, T.radius)
  }

  private openFire(e: Enemy) {
    const G = TUNING.guns[e.kind as keyof typeof TUNING.guns]
    e.state = 'burst'; e.timer = G.shots * G.every - 0.02; e.wait = 0
  }

  /** Очередь летит туда, куда смотрит ствол, а доворачивает он не мгновенно. */
  private stepBurst(e: Enemy, dt: number) {
    const G = TUNING.guns[e.kind as keyof typeof TUNING.guns], p = this.player
    this.turnTo(e, p.x, p.z, G.turn * dt)
    if (e.timer <= 0 || p.dead) { e.state = 'recover'; e.timer = TUNING.enemies[e.kind].recover * (0.8 + this.rand() * 0.5); return }
    if ((e.wait -= dt) <= 0) { e.wait += G.every; this.spit(e, e.rot + (this.rand() - 0.5) * 2 * G.spread) }
  }

  /** Поворачивает врага к точке не больше чем на max; возвращает, сколько ещё осталось. */
  private turnTo(e: Enemy, x: number, z: number, max: number): number {
    const d = angleDelta(e.rot, heading(x - e.x, z - e.z))
    e.rot += Math.max(-max, Math.min(max, d))
    return Math.max(0, Math.abs(d) - max)
  }

  /** Турель: ждёт в люке, поднимается, наводится и бьёт очередями. С места не сходит. */
  private stepTurret(e: Enemy, dt: number) {
    const T = TUNING.enemies.turret, G = TUNING.guns.turret, p = this.player, dist = Math.hypot(p.x - e.x, p.z - e.z)
    if (e.state === 'dead' || p.dead) return
    const sees = dist < T.range && this.level.grid.lineOfSight(e.x, e.z, p.x, p.z)
    switch (e.state) {
      case 'hidden':
        if (this.won || !sees || dist > T.sight) return
        e.state = 'rise'; e.timer = T.windup
        e.rot = heading(p.x - e.x, p.z - e.z)
        this.events.push({ type: 'turretRise', id: e.id })
        return
      case 'burst': this.stepBurst(e, dt); return
      default: {
        if (e.state === 'rise' && e.timer > 0) return
        const left = this.turnTo(e, p.x, p.z, G.turn * dt)
        if (e.timer <= 0 && sees && left < 0.15 && !this.won) this.openFire(e)
        else if (e.timer <= 0) e.state = 'aim'
      }
    }
  }

  /** Где хозяйничает этот босс: в своём зале или на площади. */
  private arenaOf(e: Enemy): Room | undefined { return e.hall < 0 ? this.level.arena : this.level.halls![e.hall] }
  private inArena(r: Room | undefined, x: number, z: number, gap = 0) {
    return !!r && x > r.x * CELL + gap && x < (r.x + r.w) * CELL - gap && z > r.z * CELL + gap && z < (r.z + r.h) * CELL - gap
  }

  /** Танк бродит по площади, наводит лазер и бьёт почти мгновенными снарядами; вплотную топчет лапами. */
  private stepTank(e: Enemy, dt: number) {
    const T = TUNING.enemies.tank, K = TUNING.tank, S = TUNING.shell, p = this.player, arena = this.arenaOf(e), dist = Math.hypot(p.x - e.x, p.z - e.z)
    if (e.state === 'dead') return
    const sees = !p.dead && this.level.grid.lineOfSight(e.x, e.z, p.x, p.z)
    let speed = 0
    if (e.state === 'dormant') {
      if (p.dead || !this.inArena(arena, p.x, p.z)) return
      e.state = 'rise'; e.timer = K.wake
      this.events.push({ type: 'bossWake', id: e.id })
      return
    }
    // Упреждение: по бегущему прямо он не промахнётся.
    const t = (dist / S.speed) * S.lead, ax = p.x + p.vx * t, az = p.z + p.vz * t
    switch (e.state) {
      case 'aim':
        this.turnTo(e, ax, az, K.turn * dt)
        speed = 0.3
        if (e.timer > 0) break
        if (!sees) { e.state = 'recover'; e.timer = 0.5; break }
        e.state = 'burst'; e.wait = 0
        e.timer = (e.hp < this.fullHp(e) / 2 ? K.rage : K.shells) * K.every - 0.02
        break
      case 'burst':
        this.turnTo(e, ax, az, K.track * dt)
        if (e.timer <= 0 || p.dead) { e.state = 'recover'; e.timer = T.recover; break }
        if ((e.wait -= dt) <= 0) { e.wait += K.every; this.shoot(e, 'shell', e.rot); this.events.push({ type: 'shell', id: e.id }) }
        break
      case 'windup':
        if (e.timer > 0) break
        this.events.push({ type: 'stomp', id: e.id, x: e.x, z: e.z })
        if (sees && dist < T.reach) this.hurtPlayer(K.stomp, 0, e)
        e.state = 'recover'; e.timer = T.recover * 0.6
        break
      default:
        speed = 1
        if (e.state === 'rise') speed = 0
        if (!p.dead) this.turnTo(e, p.x, p.z, K.turn * 0.6 * dt)
        if (e.timer > 0) break
        if (e.state !== 'chase') { e.state = 'chase'; e.timer = 0.3 + this.rand() * 0.6; break }
        if (sees && dist < T.reach - 0.4) { e.state = 'windup'; e.timer = K.rear; this.events.push({ type: 'enemyAttack', id: e.id }) }
        else if (sees) { e.state = 'aim'; e.timer = T.windup; this.events.push({ type: 'aim', id: e.id }) }
    }
    // Ходит от точки к точке по площади, держась в десятке метров от героя.
    let mx = 0, mz = 0
    const wx = e.tx - e.x, wz = e.tz - e.z, far = Math.hypot(wx, wz)
    if (far < 0.8 || Math.hypot(e.x - e.px, e.z - e.pz) < 0.002) {
      for (let i = 0; i < 8; i++) {
        const a = this.rand() * Math.PI * 2, r = 6 + this.rand() * 12, x = e.x + Math.sin(a) * r, z = e.z + Math.cos(a) * r, d = Math.hypot(x - p.x, z - p.z)
        if (this.inArena(arena, x, z, 4) && d > 7 && this.walkable(e, x, z)) { e.tx = x; e.tz = z; if (d < 24) break }
      }
    } else if (speed > 0) { mx = (wx / far) * T.run * speed; mz = (wz / far) * T.run * speed }
    const k = Math.min(1, dt * 5)
    e.vx += (mx - e.vx) * k; e.vz += (mz - e.vz) * k
    e.x += e.vx * dt; e.z += e.vz * dt
    this.collide(e, T.radius)
  }

  /** Санта идёт на героя и по очереди кидает подарки и сыплет ёлочными шарами, а вплотную топает. leapCd у него — номер приёма. */
  private stepSanta(e: Enemy, dt: number) {
    const T = TUNING.enemies.santa, K = TUNING.santa, p = this.player, dist = Math.hypot(p.x - e.x, p.z - e.z)
    if (e.state === 'dead') return
    if (e.state === 'dormant') {
      if (p.dead || !this.inArena(this.arenaOf(e), p.x, p.z)) return
      e.state = 'rise'; e.timer = K.wake; e.leapCd = 0
      this.events.push({ type: 'bossWake', id: e.id })
      return
    }
    const sees = !p.dead && this.level.grid.lineOfSight(e.x, e.z, p.x, p.z), angry = e.hp < this.fullHp(e) / 2
    const rest = () => { e.state = 'recover'; e.timer = T.recover * (angry ? K.haste : 1) }
    let speed = angry ? 1.2 : 1
    if (!p.dead) this.turnTo(e, p.x, p.z, K.turn * dt)
    switch (e.state) {
      case 'aim':
        speed *= 0.35
        if (e.timer > 0) break
        if (!p.dead) for (let i = 0, n = angry ? K.rage : K.gifts; i < n; i++) {
          // Один подарок летит точно в героя, остальные перекрывают ему путь.
          const a = (i / n) * Math.PI * 2 + this.rand(), r = i ? 2.5 + this.rand() * K.spread : 0
          this.throwEgg(e, -2, p.x + p.vx * 0.6 + Math.sin(a) * r, p.z + p.vz * 0.6 + Math.cos(a) * r, true)
        }
        rest()
        break
      case 'burst':
        speed *= 0.5
        if (e.timer <= 0 || p.dead) { rest(); break }
        if ((e.wait -= dt) > 0) break
        e.wait += K.every
        e.span += K.twist
        for (let i = 0; i < K.count; i++) this.shoot(e, 'bauble', e.span + (i / K.count) * Math.PI * 2)
        this.events.push({ type: 'spit', id: e.id })
        break
      case 'windup':
        speed = 0
        if (e.timer > 0) break
        this.events.push({ type: 'stomp', id: e.id, x: e.x, z: e.z })
        if (sees && dist < T.reach) this.hurtPlayer(K.stomp, 0, e)
        rest()
        break
      default:
        if (e.state === 'rise') speed = 0
        if (e.timer > 0) break
        if (e.state !== 'chase') { e.state = 'chase'; e.timer = 0.3; break }
        // Два раза подряд он не топает: иначе рядом с ним было бы безопаснее, чем вдали. wait −1 — только что топал.
        if (sees && dist < T.reach - 0.6 && e.wait !== -1) { e.state = 'windup'; e.timer = T.windup; e.wait = -1; this.events.push({ type: 'enemyAttack', id: e.id }) }
        else if (sees && e.leapCd++ % 2 === 0) { e.state = 'aim'; e.timer = T.windup; e.wait = 0; this.events.push({ type: 'aim', id: e.id }) }
        else if (sees) { e.state = 'burst'; e.timer = K.ring; e.wait = 0.25 }
    }
    const dir = p.dead || dist < 3.6 ? { x: 0, z: 0 } : this.steer(e), k = Math.min(1, dt * 5)
    e.vx += (dir.x * T.run * speed - e.vx) * k; e.vz += (dir.z * T.run * speed - e.vz) * k
    e.x += e.vx * dt; e.z += e.vz * dt
    this.collide(e, T.radius)
  }

  /** Босс повержен: подкреплений больше не будет, а на площади открывается портал. Если за ней ещё есть залы, портала нет. */
  private freeCity() {
    this.doors.forEach((d, i) => { if (this.level.doors![i].arena) { d.squad = []; d.open = false } })
    if (!this.level.halls) this.openGate(this.level.arena!)
  }

  private openGate(r: Room) {
    const p = this.player, c = { x: (r.x + r.w / 2) * CELL, z: (r.z + r.h / 2) * CELL }
    if (Math.hypot(c.x - p.x, c.z - p.z) < 7) c.z += p.z > c.z ? -12 : 12
    this.gate = { ...c, t: 0 }
    this.events.push({ type: 'portalOpen', ...c })
  }

  /** Ворота открываются, только когда герой подошёл вплотную, и остаются открытыми. */
  private stepBarriers(dt: number) {
    const B = TUNING.barrier, p = this.player, halls = this.level.halls
    this.lockClock -= dt
    if (halls && !this.hallDone && !this.hallLeft) { this.hallDone = true; this.events.push({ type: 'hallClear', index: this.hall }) }
    this.barriers.forEach((b, i) => {
      const g = this.level.barriers![i]
      if (b.t < 0) {
        const dx = p.x - Math.max(g.x * CELL, Math.min((g.x + g.w) * CELL, p.x)), dz = p.z - Math.max(g.z * CELL, Math.min((g.z + g.h) * CELL, p.z))
        if (p.dead || Math.hypot(dx, dz) > B.range) return
        // В следующий зал не пускают, пока жив хоть кто-то в этом.
        if (halls && !this.hallDone) {
          if (this.lockClock <= 0) { this.lockClock = TUNING.halls.warn; this.events.push({ type: 'gateLocked', left: this.hallLeft }) }
          return
        }
        b.t = 0
        this.events.push({ type: 'gateOpen', index: i, x: (g.x + g.w / 2) * CELL, z: (g.z + g.h / 2) * CELL })
      } else if (b.t < B.slide) {
        b.t += dt
        if (b.t < B.slide) return
        this.level.grid.carve(g.x, g.z, g.w, g.h)
        this.level.grid.finalize()
        this.rebuildObstacles()
        if (halls) this.startHall(i)
      }
    })
  }

  /** Ворота открылись: вся толпа зала бросается на героя. */
  private startHall(index: number) {
    this.hall = index
    this.hallDone = false
    for (const e of this.enemies) if (e.hall === index && (e.state === 'idle' || e.state === 'lurk')) { e.state = 'notice'; e.awake = true; e.timer = 0.1 + this.rand() * TUNING.halls.rouse }
    this.events.push({ type: 'hallStart', index })
  }

  /** Двери: уличная один раз выпускает отряд, двери площади — подкрепления, пока жив босс. */
  private stepDoors(dt: number) {
    const D = TUNING.door, A = TUNING.barracks, p = this.player, list = this.level.doors
    if (!list || p.dead) return
    const open = (i: number, squad: EnemyKind[]) => {
      const d = this.doors[i], { x, z } = list[i]
      if (!d.open) this.events.push({ type: 'doorOpen', index: i, x, z })
      d.open = true; d.squad.push(...squad); d.clock = 0.35
    }
    const tank = this.enemies.find((e) => e.kind === 'tank' && this.arenaOf(e) === this.level.arena)
    if (tank && tank.state !== 'dormant' && tank.state !== 'dead' && (this.barracksClock -= dt) <= 0) {
      // Числа в TUNING.barracks — на четыре двери: где их больше, там и подкреплений больше.
      const inside = list.map((d, i) => (d.arena ? i : -1)).filter((i) => i >= 0), k = inside.length / A.doors, brood = A.brood * k
      this.barracksClock = A.every / k
      const busy = this.enemies.reduce((n, e) => n + (e.spring === 0 && e.state !== 'dead' ? 1 : 0), 0)
      // Сержанты живучее, поэтому копились бы на площади: держим их не больше той же доли, что и в отряде.
      const chiefs = this.enemies.reduce((n, e) => n + (e.spring === 0 && e.kind === 'sergeant' && e.state !== 'dead' ? 1 : 0), 0)
      const lead = Math.min(A.sergeants, Math.max(0, (brood * A.sergeants) / A.squad - chiefs))
      if (inside.length && busy + A.squad <= brood) open(inside[this.nextBarrack++ % inside.length], [...Array<EnemyKind>(A.squad - lead).fill('trooper'), ...Array<EnemyKind>(lead).fill('sergeant')])
    }
    this.doors.forEach((d, i) => {
      const { x, z, rot, arena } = list[i], nx = Math.sin(rot), nz = Math.cos(rot)
      if (!d.open && !arena && Math.hypot(x + nx - p.x, z + nz - p.z) < D.range && this.level.grid.lineOfSight(x + nx * 0.5, z + nz * 0.5, p.x, p.z)) {
        const squad = Array<EnemyKind>(D.troopers).fill('trooper')
        for (let k = 0; k < D.sergeants; k++) squad.splice(4 + k * 9, 0, 'sergeant')
        open(i, squad)
      }
      if ((d.clock -= dt) > 0) return
      if (!d.squad.length) { if (arena && d.open && d.clock < -1.2) d.open = false; return }
      const side = (this.rand() - 0.5) * 2.2, ex = x + nx * 0.9 + nz * side, ez = z + nz * 0.9 - nx * side
      if (this.enemies.some((o) => !absent(o) && Math.hypot(o.x - ex, o.z - ez) < 0.8)) return
      d.clock = D.every
      const a = rot + (this.rand() - 0.5) * 1.5, e = this.make(d.squad.shift()!, ex, ez)
      Object.assign(e, { state: 'sortie', timer: D.dash * (0.6 + this.rand()), rot, tx: Math.sin(a), tz: Math.cos(a), awake: true, spring: arena ? 0 : -1 })
      this.enemies.push(e)
      this.events.push({ type: 'spawn', id: e.id })
    })
  }

  /** Источник просыпается, когда герой входит в его зал, и рожает врагов, пока его не разрушат. */
  private stepSource(e: Enemy) {
    const S = TUNING.source, p = this.player
    e.burn = e.shock = 0
    if (p.dead || e.state === 'dead') return
    if (this.nested(e.spring)) { this.stepNest(e); return }
    if (e.state === 'dormant') {
      const r = this.level.springs[e.spring].room
      if (p.x > r.x * CELL && p.x < (r.x + r.w) * CELL && p.z > r.z * CELL && p.z < (r.z + r.h) * CELL) this.wake(e)
      return
    }
    if (e.timer > 0) return
    e.timer = S.every
    if (this.enemies.reduce((n, o) => n + (o.spring === e.spring && o !== e && o.state !== 'dead' ? 1 : 0), 0) < S.brood) for (let i = 0; i < S.batch; i++) this.breed(e)
  }

  /** Сколько живых и ещё не вылупившихся в этом выводке; без номера — во всех сразу. */
  private brood(owner?: number) {
    const mine = (n: number) => (owner === undefined ? n >= 0 : n === owner)
    return this.enemies.reduce((n, e) => n + (e.kind === 'gnawer' && e.state !== 'dead' && mine(e.spring) ? 1 : 0), 0) + this.eggs.reduce((n, g) => n + (mine(g.owner) ? (g.left < 0 ? TUNING.egg.brood : g.left) : 0), 0)
  }

  private canThrow(e: Enemy) { return e.leapCd <= 0 && this.brood(BROOD + e.id) < TUNING.hulk.brood && this.brood() < TUNING.egg.swarm }

  /** Яйцо летит к точке (x, z); если там стена или растение — в ближайшее свободное место, видное бросающему. */
  private throwEgg(e: Enemy, owner: number, x: number, z: number, gift = false) {
    const [quick, slow] = TUNING.egg.flight
    for (let i = 0; i < 40; i++) {
      const r = i * 0.12, tx = x + Math.sin(i * 2.4) * r, tz = z + Math.cos(i * 2.4) * r
      if (![[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([a, b]) => !this.blocked[this.cellOf(tx + a, tz + b)]) || !this.level.grid.lineOfSight(e.x, e.z, tx, tz)) continue
      const flight = Math.min(slow, quick + Math.hypot(tx - e.x, tz - e.z) * 0.02)
      this.eggs.push({ id: this.nextId++, x: tx, z: tz, fromX: e.x, fromZ: e.z, t: 0, flight, left: -1, owner, ...(gift ? { gift } : {}) })
      this.events.push({ type: 'spit', id: e.id })
      return
    }
  }

  private stepEggs(dt: number) {
    const p = this.player
    this.eggs = this.eggs.filter((g) => {
      const before = g.t, G = TUNING.egg, { fuse, blast, damage } = g.gift ? { ...TUNING.santa, damage: TUNING.santa.blow } : G
      g.t += dt
      if (before < g.flight && g.t >= g.flight) this.events.push({ type: 'eggLand', gift: !!g.gift, x: g.x, z: g.z })
      if (g.t < g.flight + fuse) return true
      if (g.left < 0) {
        g.left = g.gift ? 0 : G.brood
        this.events.push({ type: 'eggBurst', gift: !!g.gift, x: g.x, z: g.z })
        if (Math.hypot(p.x - g.x, p.z - g.z) < blast && this.level.grid.lineOfSight(g.x, g.z, p.x, p.z)) this.hurtPlayer(damage, 0, g)
      }
      for (let i = 0; i < G.spill && g.left > 0; i++) this.hatch(g, --g.left)
      return g.left > 0
    })
  }

  /** Грызун номер n вылетает из яйца в свою сторону и бросается на героя. */
  private hatch(g: Egg, n: number) {
    const a = n * 2.4 + this.rand() * 0.4
    let r = 0.5 + Math.sqrt(n) * 0.42
    while (r > 0 && (this.blocked[this.cellOf(g.x + Math.sin(a) * r, g.z + Math.cos(a) * r)] || !this.level.grid.lineOfSight(g.x, g.z, g.x + Math.sin(a) * r, g.z + Math.cos(a) * r))) r -= 0.4
    // Совсем нет места — вылезает на месте самого яйца: оно всегда лежит на свободном.
    const k = Math.max(0, r), e = this.make('gnawer', g.x + Math.sin(a) * k, g.z + Math.cos(a) * k)
    Object.assign(e, { state: 'sortie', timer: 0.15 + this.rand() * 0.2, rot: a, tx: Math.sin(a), tz: Math.cos(a), awake: true, spring: g.owner })
    this.enemies.push(e)
    this.events.push({ type: 'spawn', id: e.id })
  }

  /** Гнездо спит, пока герой далеко, а потом раскидывает вокруг себя яйца. */
  private stepNest(e: Enemy) {
    const N = TUNING.nest, p = this.player
    if (e.state === 'dormant') {
      if (Math.hypot(p.x - e.x, p.z - e.z) < N.wake && this.level.grid.lineOfSight(p.x, p.z, e.x, e.z)) this.wake(e)
      return
    }
    if (e.timer > 0) return
    e.timer = N.every
    if (this.brood(e.spring) < N.brood && this.brood() < TUNING.egg.swarm) this.fling(e)
  }

  private fling(e: Enemy, a = this.rand() * Math.PI * 2) {
    const N = TUNING.nest, r = N.min + this.rand() * (N.max - N.min)
    this.throwEgg(e, e.spring, e.x + Math.sin(a) * r, e.z + Math.cos(a) * r)
  }

  private wake(e: Enemy) {
    if (e.state !== 'dormant') return
    e.state = 'active'
    e.timer = TUNING.source.every * 2
    this.events.push({ type: 'sourceWake', id: e.id })
    if (this.nested(e.spring)) {
      const a = this.rand() * 6
      e.timer = TUNING.nest.every
      for (let i = 0; i < TUNING.nest.first; i++) this.fling(e, a + (i / TUNING.nest.first) * Math.PI * 2)
      return
    }
    for (let i = 0; i < TUNING.source.first; i++) this.breed(e)
  }

  /** Новый враг вылезает из-под земли рядом с источником. */
  private breed(e: Enemy) {
    for (let i = 0; i < 12; i++) {
      const a = this.rand() * Math.PI * 2, r = 2.6 + this.rand() * 4.4, x = e.x + Math.sin(a) * r, z = e.z + Math.cos(a) * r
      if (this.blocked[this.cellOf(x, z)] || Math.hypot(x - this.player.x, z - this.player.z) < 2 || this.enemies.some((o) => !absent(o) && Math.hypot(o.x - x, o.z - z) < 1)) continue
      this.emerge(this.rand() < TUNING.source.imps ? 'imp' : 'knight', x, z, e.spring)
      return
    }
  }

  /** Враг вылезает из-под земли и сразу бросается на героя. */
  private emerge(kind: EnemyKind, x: number, z: number, spring = -1) {
    const n = this.make(kind, x, z)
    Object.assign(n, { state: 'rise', timer: TUNING.source.rise, spring, rot: heading(this.player.x - x, this.player.z - z) })
    this.enemies.push(n)
    this.events.push({ type: 'spawn', id: n.id })
  }

  /** Герой вышел на поляну — из земли вокруг него вырывается толпа: по одному за шаг, всего за полсекунды. */
  private stepAmbush() {
    const A = TUNING.ambush, p = this.player
    if (p.dead) return
    this.level.ambushes.forEach((a, i) => {
      if (this.sprung[i] || Math.hypot(a.x - p.x, a.z - p.z) > a.r) return
      this.sprung[i] = true
      this.emerging += A.count
      this.events.push({ type: 'ambush', x: p.x, z: p.z })
    })
    if (this.emerging <= 0) return
    this.emerging--
    for (let i = 0; i < 20; i++) {
      const a = this.rand() * Math.PI * 2, r = A.min + this.rand() * (A.max - A.min), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r
      if (this.blocked[this.cellOf(x, z)] || !this.level.grid.lineOfSight(p.x, p.z, x, z) || this.enemies.some((o) => !absent(o) && Math.hypot(o.x - x, o.z - z) < 1)) continue
      this.emerge(this.rand() < A.big ? 'reptile' : 'snake', x, z)
      return
    }
  }

  /** Источник рожает без конца, поэтому тела его выводка через несколько секунд уходят в землю; в залах — вообще все тела. */
  private bury() {
    this.enemies = this.enemies.filter((e) => {
      if (e.state !== 'dead' || e.kind === 'source' || (e.spring < 0 && e.hall < 0) || e.timer > -(e.hall < 0 ? TUNING.source.bury : TUNING.halls.bury)) return true
      this.buried++
      this.events.push({ type: 'bury', id: e.id })
      return false
    })
  }

  /** Раненый зверь бросается в открытую. */
  private rouse(e: Enemy) { e.awake = true; e.state = 'chase' }

  /** Веер стрел или шипов: средняя летит в героя, остальные — по сторонам; на бегу вбок от него можно уйти. */
  private volley(e: Enemy, F: { shot: Shot; count: number; spread: number }) {
    const A = SHOTS[F.shot], p = this.player, t = (Math.hypot(p.x - e.x, p.z - e.z) / A.speed) * A.lead
    const aim = heading(p.x + p.vx * t - e.x, p.z + p.vz * t - e.z)
    for (let i = 0; i < F.count; i++) this.shoot(e, F.shot, aim + (i - (F.count - 1) / 2) * F.spread)
    this.events.push({ type: 'spit', id: e.id })
  }

  /** Выстрел: angle — точно в эту сторону, иначе в героя с упреждением. */
  private spit(e: Enemy, angle?: number) {
    const shot: Shot = e.kind in TUNING.guns ? 'bullet' : e.kind === 'imp' ? 'fire' : e.kind === 'arachnid' ? 'plasma' : 'acid'
    const A = SHOTS[shot], p = this.player, d = Math.hypot(p.x - e.x, p.z - e.z), t = (d / A.speed) * A.lead
    const tx = p.x + p.vx * t - e.x, tz = p.z + p.vz * t - e.z
    this.shoot(e, shot, angle ?? heading(tx, tz))
    this.events.push({ type: 'spit', id: e.id })
  }

  private shoot(e: Enemy, shot: Shot, angle: number) {
    const A = SHOTS[shot], T = TUNING.enemies[e.kind], dx = Math.sin(angle), dz = Math.cos(angle)
    const off = Math.min(Math.max(1, T.radius + 0.3), Math.max(0, this.level.grid.raycast(e.x, e.z, dx, dz, 2) - A.radius - 0.05))
    const x = e.x + dx * off, z = e.z + dz * off
    this.spits.push({ id: this.nextId++, shot, damage: T.damage, poison: T.poison, x, z, px: x, pz: z, dx, dz, life: A.life })
  }

  private stepSpits(dt: number) {
    const p = this.player
    this.spits = this.spits.filter((s) => {
      const A = SHOTS[s.shot]
      s.px = s.x; s.pz = s.z
      s.life -= dt
      // Быстрый снаряд проходит шаг по частям, чтобы не проскочить сквозь цель.
      let hit = false, wall = false
      for (let n = Math.ceil((A.speed * dt) / 0.45), i = 0; i < n && !hit && !wall; i++) {
        s.x += (s.dx * A.speed * dt) / n; s.z += (s.dz * A.speed * dt) / n
        hit = !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < TUNING.player.radius + A.radius
        wall = !hit && this.hitsObstacle(s.x, s.z, A.radius * 0.6)
      }
      if (hit) this.hurtPlayer(s.damage, s.poison, { x: s.x - s.dx, z: s.z - s.dz })
      if (!hit && s.life > 0 && !wall) return true
      if (s.shot === 'shell' && !hit && Math.hypot(p.x - s.x, p.z - s.z) < TUNING.shell.blast) this.hurtPlayer(s.damage * TUNING.shell.splash, 0, s)
      this.events.push({ type: 'acidHit', shot: s.shot, x: s.x - s.dx * 0.3, z: s.z - s.dz * 0.3 })
      return false
    })
  }

  /**
   * Повадки ксеноморфа. Он чует героя сквозь стены, обходит его взгляд и ждёт за углом (stalk → lurk),
   * затем приседает и прыгает (crouch → leap), кусает и часто снова прячется. null — ведёт себя как обычный враг.
   */
  private stepXeno(e: Enemy, dt: number, sees: boolean, dist: number): { mx: number; mz: number; face: number | null } | null {
    const X = TUNING.xeno, L = this.pounce(e), T = TUNING.enemies[e.kind], p = this.player, { grid } = this.level
    const toHero = heading(p.x - e.x, p.z - e.z), stay = { mx: 0, mz: 0, face: toHero as number | null }
    const canLeap = sees && e.leapCd <= 0 && dist < L.max && dist > L.min
    const crouch = () => {
      e.state = 'crouch'; e.timer = L.windup
      this.events.push({ type: 'enemyNotice', id: e.id })
      return stay
    }
    switch (e.state) {
      case 'hidden': {
        if (p.dead) return stay
        const near = dist < X.vent && sees && this.hunters < X.hunters + 3
        if (!near && !this.hunting) return stay
        e.wait -= dt
        if (e.wait > 0) return stay
        if (!this.openVents[e.vent]) { this.openVents[e.vent] = true; this.events.push({ type: 'ventBurst', index: e.vent, ...this.level.vents[e.vent] }) }
        this.hunters++
        e.awake = true
        e.rot = this.level.vents[e.vent].rot
        // Следующий из той же шахты вылезет чуть позже.
        for (const o of this.enemies) if (o !== e && o.state === 'hidden' && o.vent === e.vent) o.wait = Math.max(o.wait, 0.45)
        if (sees && dist < L.max + 2) this.leap(e); else e.state = 'chase'
        return stay
      }
      case 'lurk':
        if (p.dead) return { ...stay, face: null }
        if (!e.awake) {
          const c = this.flow[this.cellOf(e.x, e.z)]
          const smells = c >= 0 && c * CELL < X.hear && this.hunters < X.hunters
          if (!sees && !smells && !this.hunting) return { ...stay, face: null }
          e.awake = true
          this.hunters++
          e.wait = X.patience * (0.6 + this.rand() * 0.8)
          if (!sees && !this.hunting && this.plan(e)) return stay
          e.state = 'chase'
          return stay
        }
        e.wait -= dt
        if (canLeap) return crouch()
        if (e.wait <= 0 || (sees && dist < L.min)) { e.state = 'chase'; return stay }
        // Герой ушёл или заметил засаду — ищем место получше.
        if (e.timer <= 0 && (sees || dist > 15)) { if (!this.plan(e)) e.state = 'chase' }
        return stay
      case 'stalk': {
        if (p.dead) { this.calm(e); return stay }
        e.wait -= dt
        if (canLeap && dist < L.max * 0.8) return crouch()
        if (e.wait <= 0) { e.state = 'chase'; return stay }
        const next = e.path[0]
        if (next === undefined) { e.state = 'lurk'; e.timer = 0.9; return stay }
        const dx = ((next % grid.w) + 0.5) * CELL - e.x, dz = (Math.floor(next / grid.w) + 0.5) * CELL - e.z, d = Math.hypot(dx, dz) || 1
        if (d < 0.6) e.path.shift()
        const v = T.run * (e.burn > 0 || e.shock > 0 ? this.spells.flame.slow : 1)
        return { mx: (dx / d) * v, mz: (dz / d) * v, face: heading(dx, dz) }
      }
      case 'chase':
        // Прыгаем только по чистой прямой, иначе врежемся в угол.
        if (canLeap && this.walkable(e, p.x, p.z)) return crouch()
        return null
      case 'crouch':
        if (e.timer <= 0) { if (p.dead) this.calm(e); else this.leap(e) }
        return stay
      case 'leap': {
        const reach = dist < TUNING.player.radius + T.radius + 0.35
        if (e.timer > 0 && !reach) return { mx: Math.sin(e.rot) * L.speed, mz: Math.cos(e.rot) * L.speed, face: null }
        if (!p.dead && dist < L.reach && grid.lineOfSight(e.x, e.z, p.x, p.z)) this.hurtPlayer(T.damage, T.poison, e)
        if (e.kind === 'brute') this.events.push({ type: 'stomp', id: e.id, x: e.x, z: e.z })
        e.state = 'recover'; e.timer = T.recover; e.leapCd = L.cooldown
        return stay
      }
      case 'recover':
        if (e.timer > 0) return stay
        e.wait = X.patience * (0.4 + this.rand() * 0.5)
        if (p.dead || this.hunting || this.rand() > X.retreat || !this.plan(e)) e.state = 'chase'
        return stay
    }
    return null
  }

  private pounce(e: Enemy) { return e.kind === 'brute' ? TUNING.brute.leap : TUNING.xeno.leap }

  private leap(e: Enemy) {
    const L = this.pounce(e), p = this.player, t = Math.hypot(p.x - e.x, p.z - e.z) / L.speed
    const dx = p.x + p.vx * t * 0.6 - e.x, dz = p.z + p.vz * t * 0.6 - e.z
    e.rot = heading(dx, dz)
    e.state = 'leap'
    e.span = e.timer = Math.max(0.16, Math.min(0.6, Math.hypot(dx, dz) / L.speed + 0.03))
    this.events.push({ type: 'leap', id: e.id })
  }

  /** Ищет укрытие: клетку, которую герой не видит, но в шаге от той, которую видит. Путь ведёт в обход его взгляда. */
  private plan(e: Enemy): boolean {
    const { grid } = this.level, { w } = grid, p = this.player, R = 18
    if (this.sightClock <= 0 || this.watched.length === 0) {
      this.sightClock = 0.25
      this.watched = new Uint8Array(w * grid.h)
      const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL)
      for (let j = Math.max(0, cz - R); j <= Math.min(grid.h - 1, cz + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(w - 1, cx + R); i++) {
        if (!grid.isSolid(i, j) && grid.lineOfSight(p.x, p.z, (i + 0.5) * CELL, (j + 0.5) * CELL)) this.watched[j * w + i] = 1
      }
    }
    const { watched } = this, start = this.cellOf(e.x, e.z), from = new Map([[start, -1]]), queue = [start], depth = [0], found: { c: number; far: number }[] = []
    const others = this.enemies.filter((o) => o !== e && o.kind === 'xeno' && o.awake && !absent(o))
    for (let q = 0; q < queue.length && q < 1200 && found.length < 40; q++) {
      const c = queue[q], x = ((c % w) + 0.5) * CELL, z = (Math.floor(c / w) + 0.5) * CELL, d = Math.hypot(x - p.x, z - p.z)
      if (!watched[c] && d > 4 && d < 22 && [c - 1, c + 1, c - w, c + w, c - w - 1, c - w + 1, c + w - 1, c + w + 1].some((n) => watched[n])
        && others.every((o) => { const g = o.path.length ? o.path[o.path.length - 1] : this.cellOf(o.x, o.z); return Math.abs((g % w) - (c % w)) + Math.abs(Math.floor(g / w) - Math.floor(c / w)) > 1 })) found.push({ c, far: Math.abs(d - 8) })
      for (const n of [c - 1, c + 1, c - w, c + w]) {
        // Уходя из-под взгляда, можно пробежать несколько клеток на виду.
        if (this.blocked[n] || from.has(n) || (watched[n] && depth[q] > 4)) continue
        from.set(n, c); queue.push(n); depth.push(depth[q] + 1)
      }
    }
    if (!found.length) return false
    // Лучшие засады — на расстоянии прыжка; среди них выбираем случайно, чтобы место нельзя было угадать.
    found.sort((a, b) => a.far - b.far)
    e.path = []
    for (let c = found[Math.floor(this.rand() * Math.min(5, found.length))].c; c !== start && c >= 0; c = from.get(c)!) e.path.unshift(c)
    e.state = 'stalk'
    return true
  }

  private calm(e: Enemy) {
    e.state = e.kind === 'xeno' ? 'lurk' : 'idle'; e.timer = 1 + this.rand() * 2; e.unseen = 0
    e.awake = false; e.path = []
    e.homeX = e.x; e.homeZ = e.z
  }

  /** Удар по герою: сначала часть гасит броня, затем остаток принимает силовое поле. */
  private hurtPlayer(dmg: number, poison: number, from: { x: number; z: number }) {
    const p = this.player
    if (p.dead) return
    let rest = dmg * DIFFICULTY[this.difficulty].damage * (1 - p.armor)
    if (p.shield > 0) {
      const taken = Math.min(p.shield, rest)
      p.shield -= taken
      rest -= taken
      if (p.shield < 1e-6) p.shield = 0
      if (p.fieldUp) this.events.push({ type: p.shield > 0 ? 'shieldHit' : 'shieldBreak', x: from.x, z: from.z })
      if (p.shield === 0) p.fieldUp = false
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
      if (best < 0) return this.escape(e, cx, cz)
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
    return d < 0.05 ? { x: 0, z: 0 } : this.skirt(e, dx / d, dz / d)
  }

  /** Толпа вдавила врага в клетку, занятую преградой: он обходит преграду и выбирается к ближайшей свободной клетке. */
  private escape(e: Enemy, cx: number, cz: number): { x: number; z: number } {
    let x = 0, z = 0, near = Infinity
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      if (this.flowAt(cx + i, cz + j) < 0) continue
      const dx = (cx + i + 0.5) * CELL - e.x, dz = (cz + j + 0.5) * CELL - e.z, d = Math.hypot(dx, dz)
      if (d < near && this.level.grid.lineOfSight(e.x, e.z, e.x + dx, e.z + dz)) { near = d; x = dx / d; z = dz / d }
    }
    return this.skirt(e, x, z)
  }

  /** Направление (x, z), а если враг упёрся в преграду лбом — вдоль неё, время от времени меняя сторону. */
  private skirt(e: Enemy, x: number, z: number): { x: number; z: number } {
    const r = TUNING.enemies[e.kind].radius + 0.1
    for (const c of this.bins.get(Math.floor(e.x / BIN) * 1000 + Math.floor(e.z / BIN)) ?? []) {
      const nx = e.x - c.x, nz = e.z - c.z, d = Math.hypot(nx, nz)
      if (d > c.r + r || nx * x + nz * z > -0.85 * d) continue
      const side = Math.floor(this.time / 1.5 + e.id) % 2 ? 1 : -1
      return { x: (-nz / d) * side, z: (nx / d) * side }
    }
    return { x, z }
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

  /** Враги не стоят друг в друге. */
  private separate() {
    // Сравниваем каждого только с теми, кто в соседних квадратах: квадрат больше самой крупной пары.
    const list = this.enemies.filter((e) => !absent(e) && e.hall <= this.hall), squares = new Map<number, number[]>(), square = (x: number, z: number) => Math.floor(x / CROWD) * 1000 + Math.floor(z / CROWD)
    list.forEach((e, i) => { const k = square(e.x, e.z), s = squares.get(k); if (s) s.push(i); else squares.set(k, [i]) })
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      // Источник и турель — просто преграды, их никто не сдвинет.
      if (a.kind === 'source' || a.kind === 'turret') continue
      const r = TUNING.enemies[a.kind].radius, home = square(a.x, a.z)
      for (let n = 0; n < 9; n++) for (const j of squares.get(home + (((n / 3) | 0) - 1) * 1000 + (n % 3) - 1) ?? []) {
        if (j <= i) continue
        const b = list[j]
        if (b.kind === 'source') continue
        if (b.kind === 'turret') { this.pushOut(a, b, r + TUNING.enemies.turret.radius); continue }
        this.push(a, b, r + TUNING.enemies[b.kind].radius + 0.15, boss(a.kind) ? (boss(b.kind) ? 0.5 : 0.05) : boss(b.kind) ? 0.95 : 0.5)
      }
      if (!this.player.dead) this.push(a, this.player, r + TUNING.player.radius, boss(a.kind) ? 0.3 : 0.85)
      this.collide(a, r)
      this.keepOut(a)
    }
    for (const t of list) if (t.kind === 'turret') this.pushOut(this.player, t, TUNING.player.radius + TUNING.enemies.turret.radius)
    this.collide(this.player, TUNING.player.radius)
    this.keepOut(this.player)
  }

  /** Толпа может вдавить крайнего в стену глубже, чем вытолкнет collide: тогда возвращаем его, где он стоял. */
  private keepOut(b: Body) {
    if (this.level.grid.isSolid(Math.floor(b.x / CELL), Math.floor(b.z / CELL))) { b.x = b.px; b.z = b.pz }
  }

  private push(a: Body, b: Body, min: number, share: number) {
    const dx = a.x - b.x, dz = a.z - b.z
    if (dx >= min || dx <= -min || dz >= min || dz <= -min) return
    const d = Math.hypot(dx, dz)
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
    for (const c of this.bins.get(Math.floor(b.x / BIN) * 1000 + Math.floor(b.z / BIN)) ?? []) this.pushOut(b, c, c.r + r)
    this.level.grid.collide(b, r)
  }
}
