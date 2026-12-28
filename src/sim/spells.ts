export type SpellId = 'fireball' | 'flame' | 'meteor' | 'lightning' | 'shield' | 'teleport' | 'hydra' | 'globe'
export const SPELL_IDS: SpellId[] = ['fireball', 'flame', 'meteor', 'lightning', 'shield', 'teleport', 'hydra', 'globe']
export const MAX_LEVEL = 5

/** Заклинания первого уровня. cost — расход маны; у струи он посекундный. */
export const SPELLS = {
  fireball: { cost: 4, cooldown: 0.336, speed: 39, radius: 0.32, life: 2, damage: 24, splash: 12, splashRadius: 1.25, knock: 8 },
  flame: { cost: 39, minMana: 8, dps: 150, range: 10.5, halfWidth: 0.75, spread: 0.11, tick: 0.1, turn: 5.5, slow: 0.4 },
  /** Метеор ранит всех в круге radius одинаково: damage, хоть по обычному врагу, хоть по боссу. */
  meteor: { cost: 60, damage: 220, cooldown: 3, delay: 0.85, radius: 5.6, range: 28, knock: 15 },
  /** Каждая следующая цель получает 90% от предыдущей. */
  lightning: { cost: 25, cooldown: 0.7, damage: 156, falloff: 0.9, targets: 6, range: 22, aim: 6, jump: 7.5 },
  /** Силовое поле держится, пока не примет capacity урона. */
  shield: { cost: 30, cooldown: 4, capacity: 80 },
  /** Перенос к курсору, но не дальше range и не сквозь стены. wave — урон волны в точке прибытия: появляется со второго уровня. */
  teleport: { cost: 20, cooldown: 0.6, range: 30, wave: 0, waveRadius: 2.5 },
  /** Огненная гидра стоит на месте life секунд и раз в every секунд бросает фаербол в ближайшего врага не дальше range. reach — как далеко её можно призвать. */
  hydra: { cost: 60, cooldown: 1, damage: 30, splash: 15, splashRadius: 2.5, every: 0.5, life: 40, range: 20, reach: 26 },
  /** Шаровая молния летит по прямой и бьёт всех ближе radius: каждому dps урона в секунду. power — весь её запас урона: чем меньше осталось, тем меньше шар и радиус. */
  globe: { cost: 120, cooldown: 2.66, power: 2520, dps: 403, radius: 5, speed: 5.7, life: 8, tick: 0.1 },
}
export type Spells = typeof SPELLS

/** Что прибавляет каждый следующий уровень. Стоимость растёт у всех. Список — прибавка на 2-м, 3-м, 4-м и 5-м уровнях. */
const GROWTH: { [K in SpellId]: { cost: number | number[] } & Partial<Record<keyof Spells[K], number | number[]>> } = {
  fireball: { cost: 1, damage: [6, 7, 6, 7], splash: [3, 3, 4, 3], splashRadius: 0.125 },
  /** Струя с уровнем длиннее, но расходится под чуть меньшим углом. */
  flame: { cost: [5, 5, 6, 5], dps: [48, 80, 112, 144], range: 2.31, halfWidth: 0.056875, spread: -0.004125 },
  meteor: { cost: [20, 20, 25, 25], damage: [100, 130, 190, 260], radius: 0.6, cooldown: -0.25 },
  lightning: { cost: 4, damage: 33, targets: 3 },
  shield: { cost: 5, capacity: [40, 70, 115, 150] },
  teleport: { cost: 3, wave: 25, waveRadius: 0.6, cooldown: -0.08 },
  hydra: { cost: [12, 13, 12, 13], damage: 10, splash: 5, every: -0.0625 },
  /** Каждый следующий уровень даёт больше предыдущего. */
  globe: { cost: 16, power: [840, 1120, 1400, 1680], dps: [67, 90, 112, 134], radius: [0.3, 0.4, 0.5, 0.6] },
}

export type Levels = Record<SpellId, number>
/** С чем начинает новый герой. 0 — навык ещё не открыт: он лежит в начале одного из уровней. */
export const FIRST_LEVELS: Levels = { fireball: 1, flame: 0, meteor: 0, lightning: 0, shield: 1, teleport: 1, hydra: 0, globe: 0 }
/** Навыки, которые нужно найти, и номер уровня, в начале которого каждый лежит: подземелье, джунгли, корабль, город. */
export const FOUND = ['flame', 'meteor', 'lightning', 'globe'] as const
const FOUND_AT = { flame: 1, meteor: 2, lightning: 3, globe: 5 }
/** Навыки, лежащие на первых n уровнях. */
export const foundBy = (n: number) => FOUND.filter((s) => FOUND_AT[s] <= n)
/** Все навыки, которых нет у нового героя. Гидру дают за полную зачистку корабля. */
export const LEARNED = [...FOUND, 'hydra'] as const
export type Learned = (typeof LEARNED)[number]

/** Числа заклинания на данном уровне; у неоткрытого — как на первом. */
export function spellAt<K extends SpellId>(id: K, level: number): Spells[K] {
  const s: Record<string, number> = { ...SPELLS[id] }, up = Math.max(0, level - 1)
  for (const [k, add] of Object.entries(GROWTH[id])) {
    const more = Array.isArray(add) ? add.slice(0, up).reduce((a, b) => a + b, 0) : add * up
    s[k] = Math.round((s[k] + more) * 1e4) / 1e4
  }
  return s as Spells[K]
}

export const spellsAt = (l: Levels): Spells => ({
  fireball: spellAt('fireball', l.fireball), flame: spellAt('flame', l.flame), meteor: spellAt('meteor', l.meteor),
  lightning: spellAt('lightning', l.lightning), shield: spellAt('shield', l.shield), teleport: spellAt('teleport', l.teleport), hydra: spellAt('hydra', l.hydra), globe: spellAt('globe', l.globe),
})
