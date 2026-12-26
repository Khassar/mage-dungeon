import { Minimap } from './minimap.ts'
import type { Reward } from './sim/level.ts'
import { MAX_LEVEL, SPELL_IDS, spellAt, type SpellId, type Spells } from './sim/spells.ts'
import { TUNING, type OrbKind, type World } from './sim/world.ts'

const $ = (id: string) => document.getElementById(id)!

const ICONS: Record<Reward['id'], string> = {
  bone_armor: `<svg viewBox="0 0 64 64" fill="none" stroke="#efe5c6" stroke-width="4" stroke-linecap="round"><path d="M32 12v42"/><path d="M29 20C16 17 11 24 13 32M35 20c13-3 18 4 16 12M29 30c-10-2-14 4-12 10M35 30c10-2 14 4 12 10M29 40c-7-1-9 3-8 7M35 40c7-1 9 3 8 7"/><path d="M14 13 7 4M20 10 17 2M50 13l7-9M44 10l3-8" stroke="#fff8df" stroke-width="3"/></svg>`,
  scale_cloak: `<svg viewBox="0 0 64 64" stroke="#0d3b31" stroke-width="2"><path d="M22 6h20l14 50q-24 8-48 0Z" fill="#2f9c7d"/><g fill="#5fcfa6"><path d="M24 16q4 7 8 0q4 7 8 0v-4H24ZM20 28q4 7 8 0q4 7 8 0q4 7 8 0v-5H20ZM17 41q5 7 10 0q5 7 10 0q5 7 10 0v-5H17Z"/></g><circle cx="32" cy="8" r="4" fill="#ffc93c"/></svg>`,
  xeno_carapace: `<svg viewBox="0 0 64 64" stroke="#0c1424" stroke-width="2"><path d="M32 4q20 8 20 30q-6 20-20 26q-14-6-20-26q0-22 20-30Z" fill="#33466c"/><path d="M32 4v56M14 26q18 10 36 0M16 42q16 8 32 0" fill="none"/><path d="M22 16q10 6 20 0M20 33q12 6 24 0M24 49q8 4 16 0" fill="none" stroke="#35ffd0" stroke-width="3" stroke-linecap="round"/></svg>`,
  demon_crown: `<svg viewBox="0 0 64 64" stroke="#1a0a08" stroke-width="2"><path d="M8 44q-4-22 4-36q2 16 10 24q2-18 10-28q8 10 10 28q8-8 10-24q8 14 4 36q-24 10-48 0Z" fill="#5a2a26"/><path d="M8 44q24 10 48 0v10q-24 10-48 0Z" fill="#8a5a2a"/><g fill="#ff6a1a" stroke="none"><circle cx="18" cy="52" r="3"/><circle cx="32" cy="54" r="4"/><circle cx="46" cy="52" r="3"/></g></svg>`,
}

/** Сколько миллисекунд окно выбора не принимает нажатий. */
const LOCK = 350
const num = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
type Rows<K extends SpellId> = [string, (s: Spells[K]) => string][]
/** Заклинания на экране: значок в панели, имя и строки, по которым видно, что даст улучшение. */
const SPELL: { [K in SpellId]: { slot: string; icon: string; name: string; rows: Rows<K> } } = {
  fireball: { slot: 'skill-fire', icon: '🔥', name: 'Фаербол', rows: [['Урон', (s) => num(s.damage)], ['Урон рядом', (s) => num(s.splash)], ['Радиус', (s) => num(s.splashRadius)]] },
  flame: { slot: 'skill-flame', icon: '🐉', name: 'Струя огня', rows: [['Урон в сек.', (s) => num(s.dps)], ['Длина', (s) => num(s.range)]] },
  meteor: { slot: 'skill-meteor', icon: '☄️', name: 'Метеор', rows: [['Радиус', (s) => num(s.radius)], ['Перезарядка', (s) => `${num(s.cooldown)} с`]] },
  lightning: { slot: 'skill-lightning', icon: '⚡', name: 'Молния', rows: [['Урон', (s) => num(s.damage)], ['Целей', (s) => num(s.targets)]] },
  shield: { slot: 'skill-shield', icon: '🛡️', name: 'Силовое поле', rows: [['Прочность', (s) => num(s.capacity)]] },
  teleport: { slot: 'skill-teleport', icon: '🌀', name: 'Телепорт', rows: [['Урон волны', (s) => (s.wave ? num(s.wave) : 'нет')], ['Радиус волны', (s) => (s.wave ? num(s.waveRadius) : 'нет')]] },
}
export const spellName = (id: SpellId) => SPELL[id].name

/** Строки «было → стало» для карточки выбора. */
function changes<K extends SpellId>(id: K, level: number): string {
  const now = spellAt(id, level), next = level < MAX_LEVEL ? spellAt(id, level + 1) : null
  const row = (label: string, f: (s: Spells[K]) => string, cls = '') => `<span class="row ${cls}">${label}<b>${f(now)}${next ? ` → ${f(next)}` : ''}</b></span>`
  return SPELL[id].rows.map(([label, f]) => row(label, f)).join('') + row('Мана', (s) => num(s.cost) + (id === 'flame' ? '/с' : ''), 'cost')
}

/** Что написать над подобранной сферой. */
const EFFECT: Record<OrbKind, string> = {
  fire: `+${Math.round(TUNING.orb.fire * 100)}% к силе фаербола`,
  mana: `+${TUNING.orb.mana} к запасу маны`,
  regen: `+${Math.round(TUNING.orb.regen * 100)}% к восстановлению маны`,
  life: `+${TUNING.orb.life} к запасу здоровья`,
}

/** Всё, что нарисовано поверх игры: полоски, умения, вещи, сообщения, выбор у обелиска. */
export class Hud {
  private toastTimer = 0
  private cardTimer = 0
  private shownItems = ''
  private shownLevels = ''
  private shownOrbs = ''
  private openedAt = 0
  /** Надписи над подобранными сферами: висят в той точке уровня, где сфера съедена. */
  private notes: { el: HTMLElement; x: number; z: number; row: number }[] = []
  readonly map = new Minimap($('map') as HTMLCanvasElement)
  private onPick: ((id: SpellId | null) => void) | null = null

  constructor() {
    for (const id of SPELL_IDS) $(SPELL[id].slot).insertAdjacentHTML('beforeend', '<div class="level"></div>')
    $('later').onclick = () => this.pick(null)
  }

  /** Открыт ли выбор у обелиска: в это время игра стоит. */
  get choosing() { return this.onPick !== null }

  /** Показать выбор; done получит заклинание или null, если игрок отложил. */
  choose(world: World, done: (id: SpellId | null) => void) {
    const { levels } = world.player
    $('choices').replaceChildren(...SPELL_IDS.map((id, i) => {
      const b = document.createElement('button'), level = levels[id], top = level >= MAX_LEVEL
      b.disabled = top
      b.innerHTML = `<span class="key">${i + 1}</span><span class="icon">${SPELL[id].icon}</span><span>${SPELL[id].name}</span><span class="rank">${top ? `Уровень ${level} — высший` : `Уровень ${level} → ${level + 1}`}</span>${changes(id, level)}`
      b.onclick = () => this.pick(id)
      return b
    }))
    this.onPick = done
    this.openedAt = performance.now()
    $('obelisk').hidden = false
    // Первые мгновения окно не слушает мышь: вдруг игрок ещё стрелял.
    $('obelisk').classList.add('locked')
    setTimeout(() => $('obelisk').classList.remove('locked'), LOCK)
  }

  /** Выбор клавишей: номер карточки или 0 — отложить. */
  pickNumber(n: number) {
    if (n === 0) this.pick(null)
    else if (SPELL_IDS[n - 1]) this.pick(SPELL_IDS[n - 1])
  }

  private pick(id: SpellId | null) {
    const done = this.onPick
    if (!done || performance.now() - this.openedAt < LOCK) return
    if (id && ($('choices').children[SPELL_IDS.indexOf(id)] as HTMLButtonElement).disabled) return
    this.closeChoice()
    done(id)
  }

  closeChoice() {
    this.onPick = null
    $('obelisk').hidden = true
  }

  toast(s: string, ms = 1600) {
    $('toast').textContent = s
    $('toast').classList.add('on')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => $('toast').classList.remove('on'), ms)
  }

  /** Эффект сферы — прямо там, где её подобрали. Если подобрали сразу несколько, строки встают друг над другом. */
  orbNote(kind: OrbKind, x: number, z: number) {
    const el = document.createElement('div'), busy = new Set(this.notes.map((n) => n.row))
    let row = 0
    while (busy.has(row)) row++
    const note = { el, x, z, row }
    el.className = `note ${kind}`
    el.innerHTML = `<span>${EFFECT[kind]}</span>`
    el.onanimationend = () => { el.remove(); this.notes = this.notes.filter((n) => n !== note) }
    this.notes.push(note)
    $('notes').append(el)
  }

  clearNotes() { this.notes = []; $('notes').replaceChildren() }

  /** Большая карточка с наградой за уровень. */
  reward(item: Reward, fresh: boolean, cleared: string, last: boolean) {
    $('card-title').textContent = last ? `${cleared}. Вы победили!` : cleared
    $('card-icon').innerHTML = ICONS[item.id]
    $('card-name').textContent = item.name
    $('card-text').textContent = item.text
    $('card-bonus').textContent = fresh ? `Броня +${Math.round(item.armor * 100)}%` : 'Эта вещь у вас уже есть'
    $('card-next').textContent = last ? 'Enter — начать новую игру' : 'Перед вами открывается портал — войдите в него'
    $('card').classList.add('on')
    clearTimeout(this.cardTimer)
    if (!last) this.cardTimer = window.setTimeout(() => this.hideCard(), 7000)
  }

  hideCard() { $('card').classList.remove('on') }

  update(world: World, hurt: number, yaw: number, toScreen: (x: number, y: number, z: number) => { x: number; y: number }) {
    for (const n of this.notes) { const at = toScreen(n.x, 2.4, n.z); n.el.style.transform = `translate(${at.x.toFixed(1)}px, ${(at.y - n.row * 26).toFixed(1)}px)` }
    this.map.draw(world, yaw)
    const p = world.player, S = world.spells
    const bar = (id: string, value: number, max: number) => {
      $(`${id}-fill`).style.transform = `scaleX(${value / max})`
      $(`${id}-text`).textContent = `${Math.round(value)}`
    }
    bar('health', Math.ceil(p.hp), world.maxHp)
    $('health-text').textContent = `${Math.ceil(p.hp)} / ${world.maxHp}`
    bar('mana', p.mana, world.maxMana)
    $('mana-text').textContent = `${Math.round(p.mana)} / ${world.maxMana}`
    $('health').classList.toggle('poisoned', p.poison > 0)
    $('shield').hidden = p.shield <= 0
    bar('shield', Math.ceil(p.shield), S.shield.capacity)
    const { total } = world
    $('foes').textContent = `Врагов убито: ${total - world.alive} / ${total}`
    const left = world.obelisks.filter((o) => !o.used).length, springs = world.sources.length, hell = world.level.springs.length > 0
    $('shrines').textContent = [springs ? `Источников осталось: ${springs}` : '', left ? `${hell ? 'Улучшений ждёт' : 'Обелисков осталось'}: ${left}` : ''].filter(Boolean).join(' · ')

    // Шторка закрывает умение, пока оно не остыло или пока не накопилась мана.
    const skill = (id: string, cost: number, cd = 0, full = 1, active = false) => {
      const el = $(id), wait = active ? 0 : Math.max(cd / full, p.mana < cost ? 1 - p.mana / cost : 0)
      ;(el.firstElementChild as HTMLElement).style.transform = `scaleY(${wait.toFixed(3)})`
      el.classList.toggle('ready', wait === 0)
      el.classList.toggle('poor', !active && p.mana < cost)
    }
    skill('skill-fire', S.fireball.cost)
    skill('skill-flame', S.flame.minMana, 0, 1, p.channel)
    skill('skill-meteor', S.meteor.cost, p.meteorCd, S.meteor.cooldown)
    skill('skill-lightning', S.lightning.cost, p.lightningCd, S.lightning.cooldown)
    skill('skill-shield', S.shield.cost, p.shieldCd, S.shield.cooldown)
    skill('skill-teleport', S.teleport.cost, p.teleportCd, S.teleport.cooldown)

    const levels = Object.values(p.levels).join()
    if (levels !== this.shownLevels) {
      this.shownLevels = levels
      for (const id of SPELL_IDS) {
        const el = $(SPELL[id].slot)
        el.querySelector('em')!.textContent = `${S[id].cost}${id === 'flame' ? '/с' : ''}`
        el.querySelector<HTMLElement>('.level')!.style.setProperty('--level', `${(p.levels[id] / MAX_LEVEL) * 100}%`)
      }
    }
    const orbs = Object.values(p.orbs).join()
    if (orbs !== this.shownOrbs) {
      this.shownOrbs = orbs
      const parts = [['fire', `Фаербол +${this.bonus(world, 'fire')}%`], ['mana', `Запас маны +${this.bonus(world, 'mana')}`], ['regen', `Приток маны +${this.bonus(world, 'regen')}%`], ['life', `Здоровье +${this.bonus(world, 'life')}`]] as const
      $('power').innerHTML = parts.filter(([k]) => p.orbs[k]).map(([k, t]) => `<span class="${k}">${t}</span>`).join(' · ')
    }

    // Броня появляется в игре только после первой награды.
    $('gear').hidden = p.items.length === 0
    const items = p.items.map((i) => i.id).join()
    if (items !== this.shownItems) {
      this.shownItems = items
      $('items').innerHTML = p.items.map((i) => `<span title="${i.name}">${ICONS[i.id]}</span>`).join('')
      $('armor').textContent = `Броня ${Math.round(p.armor * 100)}%`
    }
    $('hurt').style.opacity = String(Math.min(1, hurt))
  }

  /** Сколько дали съеденные сферы: проценты, а для запаса маны и здоровья — единицы. */
  bonus(world: World, kind: OrbKind) { return Math.round(world.player.orbs[kind] * TUNING.orb[kind] * (kind === 'mana' || kind === 'life' ? 1 : 100)) }
}
