export type SpellId = 'fireball' | 'flame' | 'meteor' | 'lightning' | 'shield' | 'teleport'
export const SPELL_IDS: SpellId[] = ['fireball', 'flame', 'meteor', 'lightning', 'shield', 'teleport']
export const MAX_LEVEL = 5

/** Заклинания первого уровня. cost — расход маны; у струи он посекундный. */
export const SPELLS = {
  fireball: { cost: 4, cooldown: 0.28, speed: 39, radius: 0.32, life: 2, damage: 30, splash: 15, splashRadius: 2.5, knock: 8 },
  flame: { cost: 30, minMana: 8, dps: 150, range: 10.5, halfWidth: 0.75, spread: 0.11, tick: 0.1, turn: 5.5, slow: 0.4 },
  meteor: { cost: 40, cooldown: 3, delay: 0.85, radius: 5.6, range: 28, knock: 15 },
  /** Каждая следующая цель получает 90% от предыдущей. */
  lightning: { cost: 25, cooldown: 0.7, damage: 120, falloff: 0.9, targets: 6, range: 22, aim: 6, jump: 7.5 },
  /** Силовое поле держится, пока не примет capacity урона. */
  shield: { cost: 30, cooldown: 1, capacity: 80 },
  /** Перенос к курсору, но не дальше range и не сквозь стены. wave — урон волны в точке прибытия: появляется со второго уровня. */
  teleport: { cost: 20, cooldown: 0.6, range: 30, wave: 0, waveRadius: 2.5 },
}
export type Spells = typeof SPELLS

/** Что прибавляет каждый следующий уровень. Стоимость растёт у всех. Список — прибавка на 2-м, 3-м, 4-м и 5-м уровнях. */
const GROWTH: { [K in SpellId]: { cost: number } & Partial<Record<keyof Spells[K], number | number[]>> } = {
  fireball: { cost: 1, damage: 8, splash: 4, splashRadius: 0.25 },
  flame: { cost: 4, dps: 45, range: 0.9, halfWidth: 0.1 },
  meteor: { cost: 5, radius: 0.6, cooldown: -0.25 },
  lightning: { cost: 4, damage: 25, targets: 3 },
  shield: { cost: 5, capacity: [40, 60, 80, 100] },
  teleport: { cost: 3, wave: 25, waveRadius: 0.6, cooldown: -0.08 },
}

export type Levels = Record<SpellId, number>
export const FIRST_LEVELS: Levels = { fireball: 1, flame: 1, meteor: 1, lightning: 1, shield: 1, teleport: 1 }

/** Числа заклинания на данном уровне. */
export function spellAt<K extends SpellId>(id: K, level: number): Spells[K] {
  const s: Record<string, number> = { ...SPELLS[id] }
  for (const [k, add] of Object.entries(GROWTH[id])) {
    const more = Array.isArray(add) ? add.slice(0, level - 1).reduce((a, b) => a + b, 0) : add * (level - 1)
    s[k] = Math.round((s[k] + more) * 100) / 100
  }
  return s as Spells[K]
}

export const spellsAt = (l: Levels): Spells => ({
  fireball: spellAt('fireball', l.fireball), flame: spellAt('flame', l.flame), meteor: spellAt('meteor', l.meteor),
  lightning: spellAt('lightning', l.lightning), shield: spellAt('shield', l.shield), teleport: spellAt('teleport', l.teleport),
})
