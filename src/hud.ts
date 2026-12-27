import { Minimap } from './minimap.ts'
import { LEVELS as PLACES, type Reward } from './sim/level.ts'
import { MAX_LEVEL, SPELLS, SPELL_IDS, spellAt, type Learned, type SpellId, type Spells } from './sim/spells.ts'
import { DIFFICULTY, TUNING, type Difficulty, type OrbKind, type World } from './sim/world.ts'

const $ = (id: string) => document.getElementById(id)!

const ICONS: Record<Reward['id'], string> = {
  demon_heart: `<svg viewBox="0 0 64 64" stroke="#2a0508" stroke-width="2"><path d="M12 14 5 4l13 5M52 14l7-10-13 5" fill="#3a2226"/><path d="M32 58Q6 38 8 22q3-12 14-11 7 1 10 8 3-7 10-8 11-1 14 11 2 16-24 36Z" fill="#c0141e"/><path d="M32 19v12l-7 7 6 4-3 9M32 31l9 6" fill="none" stroke="#ff9a3a" stroke-width="3" stroke-linecap="round"/><path d="M15 22q2-6 7-6" fill="none" stroke="#ff8a8a" stroke-width="3" stroke-linecap="round"/></svg>`,
  mage_mantle: `<svg viewBox="0 0 64 64" stroke="#0a1238" stroke-width="2"><path d="M20 10q12 8 24 0l14 46q-26 9-52 0Z" fill="#2b49d8"/><path d="M20 10 14 3l12 3q6 4 12 0l12-3-6 7q-12 9-24 0Z" fill="#f2c14a"/><path d="M6 56q26 9 52 0l-1-5q-25 8-50 0Z" fill="#f2c14a"/><path d="m32 22 3 8 8 .5-6 5 2 8-7-4.500-7 4.500 2-8-6-5 8-.5Z" fill="#8fd4ff" stroke="none"/></svg>`,
  swift_boots: `<svg viewBox="0 0 64 64" stroke="#2a1408" stroke-width="2"><path d="M26 6h18v30q12 3 14 12v8H24Z" fill="#8a4a20"/><path d="M24 56h34v4H24ZM25 6h20v7H25Z" fill="#f2c14a"/><path d="M28 34Q8 34 3 14q9 7 16 6-6-4-8-10 9 6 17 8Z" fill="#fff0b8"/></svg>`,
}

const LEVELS: [Difficulty, string][] = [['easy', '🍼'], ['normal', '💻'], ['hard', '🤝']]

/** Сколько миллисекунд окно выбора не принимает нажатий. */
const LOCK = 350
const num = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
type Rows<K extends SpellId> = [string, (s: Spells[K]) => string][]
/** Заклинания на экране: значок в панели, имя и строки, по которым видно, что даст улучшение. */
const SPELL: { [K in SpellId]: { slot: string; icon: string; name: string; rows: Rows<K> } } = {
  fireball: { slot: 'skill-fire', icon: '🔥', name: 'Фаербол', rows: [['Урон', (s) => num(s.damage)], ['Урон рядом', (s) => num(s.splash)], ['Радиус', (s) => num(s.splashRadius)]] },
  flame: { slot: 'skill-flame', icon: '🐉', name: 'Огненное дыхание', rows: [['Урон в сек.', (s) => num(s.dps)], ['Длина', (s) => num(s.range)]] },
  meteor: { slot: 'skill-meteor', icon: '☄️', name: 'Метеор', rows: [['Урон', (s) => num(s.damage)], ['Радиус', (s) => num(s.radius)], ['Перезарядка', (s) => `${num(s.cooldown)} с`]] },
  lightning: { slot: 'skill-lightning', icon: '⚡', name: 'Молния', rows: [['Урон', (s) => num(s.damage)], ['Целей', (s) => num(s.targets)]] },
  shield: { slot: 'skill-shield', icon: '🛡️', name: 'Силовое поле', rows: [['Прочность', (s) => num(s.capacity)]] },
  teleport: { slot: 'skill-teleport', icon: '🌀', name: 'Телепорт', rows: [['Урон волны', (s) => (s.wave ? num(s.wave) : 'нет')], ['Радиус', (s) => (s.wave ? num(s.waveRadius) : 'нет')]] },
  hydra: { slot: 'skill-hydra', icon: '🐲', name: 'Огненная гидра', rows: [['Урон', (s) => num(s.damage)], ['Урон рядом', (s) => num(s.splash)], ['Раз в', (s) => `${num(s.every)} с`]] },
  globe: { slot: 'skill-globe', icon: '🔮', name: 'Шаровая молния', rows: [['Запас урона', (s) => num(s.power)], ['Урон в сек.', (s) => num(s.dps)], ['Радиус', (s) => num(s.radius)]] },
}
/** Знакомство с найденным навыком: клавиша, что делает и против кого хорош. */
const LESSON: Record<Learned, { key: string; code: string; text: string; against: string }> = {
  flame: { key: 'Держите Q', code: 'KeyQ', text: 'Маг стоит на месте и поливает всё перед собой огнём. Пламя бьёт сразу всех, кто в него попал.', against: 'толпы, бегущей прямо на вас' },
  meteor: { key: 'Нажмите E', code: 'KeyE', text: 'На место курсора падает горящий камень. Обычных врагов он убивает сразу, а с прокачкой — и самых крепких.', against: 'больших скоплений врагов' },
  globe: { key: 'Нажмите C', code: 'KeyC', text: `Шар энергии медленно летит туда, куда вы целитесь, и бьёт током всех рядом. Его запас — ${SPELLS.globe.power} урона: чем больше он потратил, тем меньше становится.`, against: 'толпы, растянувшейся вдоль улицы' },
  hydra: { key: 'Нажмите R', code: 'KeyR', text: `Под курсором на ${SPELLS.hydra.life} секунд вырастает гидра и сама бросает фаерболы в ближайшего врага. Одновременно их может быть до ${TUNING.hydras.max}.`, against: 'волн врагов, пока вы уворачиваетесь' },
  lightning: { key: 'Нажмите F', code: 'KeyF', text: `Разряд бьёт врага у курсора и перескакивает на соседних, всего до ${spellAt('lightning', 1).targets} целей.`, against: 'небольших групп' },
}
export const spellName = (id: SpellId) => SPELL[id].name

/** Строки «было → стало» для карточки выбора. У ещё не открытого навыка — что даст первое улучшение после находки. */
function changes<K extends SpellId>(id: K, has: number): string {
  const level = Math.max(1, has)
  const now = spellAt(id, level), next = level < MAX_LEVEL ? spellAt(id, level + 1) : null
  const row = (label: string, f: (s: Spells[K]) => string, cls = '') => `<span class="row ${cls}">${label}<b>${f(now)}${next ? ` → ${f(next)}` : ''}</b></span>`
  return SPELL[id].rows.map(([label, f]) => row(label, f)).join('') + row('Мана', (s) => num(s.cost) + (id === 'flame' ? '/с' : ''), 'cost')
}

/** Особое свойство вещи словами. */
const trait = (i: Reward) => [i.heal ? `+${i.heal} к здоровью каждую секунду` : '', i.field ? `+${i.field} к силовому полю каждую секунду` : '', i.speed ? `+${Math.round(i.speed * 100)}% к скорости бега` : ''].filter(Boolean).join(', ')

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
  private shownDifficulty = ''
  private openedAt = 0
  /** Надписи над подобранными сферами: висят в той точке уровня, где сфера съедена. */
  private notes: { el: HTMLElement; x: number; z: number; row: number }[] = []
  readonly map = new Minimap($('map') as HTMLCanvasElement)
  private onPick: ((id: SpellId | null) => void) | null = null
  /** Открытое знакомство с навыком: какая клавиша, кроме общих, его закрывает и что сделать потом. */
  private lesson: { code: string; done: () => void } | null = null
  private onDifficulty: ((d: Difficulty) => void) | null = null
  private labels = new Map<string, HTMLElement>()

  constructor() {
    for (const id of SPELL_IDS) $(SPELL[id].slot).insertAdjacentHTML('beforeend', '<div class="level"></div>')
    $('later').onclick = () => this.pick(null)
    $('lesson-ok').onclick = () => this.endLesson()
  }

  /** Открыт ли выбор у обелиска: в это время игра стоит. */
  get choosing() { return this.onPick !== null }

  /** Игра стоит, пока открыт выбор или знакомство с навыком. */
  get paused() { return this.choosing || this.lesson !== null || this.onDifficulty !== null }

  /** Начало игры: выбор сложности. Пока он открыт, игра стоит. */
  askDifficulty(done: (d: Difficulty) => void) {
    const percent = (k: number) => (k === 1 ? 'обычные' : `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`)
    $('difficulties').replaceChildren(...LEVELS.map(([id, icon], i) => {
      const b = document.createElement('button'), D = DIFFICULTY[id]
      b.innerHTML = `<span class="key">${i + 1}</span><span class="icon">${icon}</span><span class="name">${D.name}</span><span class="row">Здоровье врагов<b>${percent(D.hp)}</b></span><span class="row">Урон врагов<b>${percent(D.damage)}</b></span>`
      b.onclick = () => this.pickDifficulty(i)
      return b
    }))
    this.onDifficulty = done
    this.openedAt = performance.now()
    $('menu').hidden = false
  }

  private pickDifficulty(i: number) {
    const done = this.onDifficulty
    if (!done || !LEVELS[i] || performance.now() - this.openedAt < LOCK) return
    this.onDifficulty = null
    $('menu').hidden = true
    done(LEVELS[i][0])
  }

  /** Новый навык: что он делает и против кого хорош. */
  teach(spell: SpellId, done: () => void) {
    const L = LESSON[spell as keyof typeof LESSON]
    $('lesson-icon').textContent = SPELL[spell].icon
    $('lesson-name').textContent = SPELL[spell].name
    $('lesson-key').textContent = L.key
    $('lesson-text').textContent = L.text
    $('lesson-against').textContent = L.against
    this.lesson = { code: L.code, done }
    this.openedAt = performance.now()
    $('lesson').hidden = false
  }

  /** Клавиша, нажатая во время выбора сложности или знакомства с навыком. true — игре её отдавать не нужно. */
  lessonKey(code: string): boolean {
    if (this.onDifficulty) {
      const n = /^(?:Digit|Numpad)([1-3])$/.exec(code)
      if (n) this.pickDifficulty(+n[1] - 1)
      return true
    }
    if (!this.lesson) return false
    if (['Enter', 'NumpadEnter', 'Space', 'Escape', this.lesson.code].includes(code)) this.endLesson()
    return true
  }

  private endLesson() {
    const { lesson } = this
    if (!lesson || performance.now() - this.openedAt < LOCK) return
    this.closeLesson()
    lesson.done()
  }

  closeLesson() { this.lesson = null; $('lesson').hidden = true }

  /** Показать выбор; done получит заклинание или null, если игрок отложил. */
  choose(world: World, done: (id: SpellId | null) => void) {
    const { levels } = world.player
    $('choices').replaceChildren(...SPELL_IDS.map((id, i) => {
      const b = document.createElement('button'), level = levels[id], top = level >= MAX_LEVEL
      b.disabled = top || !level
      b.innerHTML = `<span class="key">${i + 1}</span><span class="icon">${SPELL[id].icon}</span><span>${SPELL[id].name}</span><span class="rank">${!level ? 'Ещё не открыто' : top ? `Уровень ${level} — высший` : `Уровень ${level} → ${level + 1}`}</span>${changes(id, level)}`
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

  clearNotes() { this.notes = []; $('notes').replaceChildren(); this.labels.clear() }

  /** Имена над навыками, которые лежат на полу и видны герою. */
  private labelSkills(world: World, toScreen: (x: number, y: number, z: number) => { x: number; y: number }) {
    const { player: p, level, skills } = world
    for (const [id, el] of this.labels) if (!skills.some((k) => k.spell === id)) { el.remove(); this.labels.delete(id) }
    for (const k of skills) {
      let el = this.labels.get(k.spell)
      if (!el) {
        el = document.createElement('div')
        el.className = 'label'
        el.innerHTML = `<span>${SPELL[k.spell].name}</span>`
        this.labels.set(k.spell, el)
        $('notes').append(el)
      }
      const at = toScreen(k.x, 3.1, k.z)
      el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
      el.hidden = !level.grid.lineOfSight(p.x, p.z, k.x, k.z)
    }
  }

  /** Большая карточка с наградой за уровень. */
  reward({ item, teaches, fresh }: { item: Reward | null; teaches: SpellId | null; fresh: boolean }, cleared: string, last: boolean) {
    $('card-title').textContent = last ? `${cleared}. Вы победили!` : cleared
    $('card-gift').hidden = !item && !teaches
    if (item) {
      $('card-icon').innerHTML = ICONS[item.id]
      $('card-name').textContent = item.name
      $('card-text').textContent = item.text
      $('card-bonus').textContent = fresh ? trait(item) : 'Эта вещь у вас уже есть'
    } else if (teaches) {
      $('card-icon').textContent = SPELL[teaches].icon
      $('card-name').textContent = SPELL[teaches].name
      $('card-text').textContent = 'Клавиша R'
      $('card-bonus').textContent = fresh ? 'Новое заклинание' : 'Это заклинание у вас уже есть'
    }
    $('card-next').textContent = last ? 'Enter — начать новую игру' : 'Перед вами открывается портал — войдите в него'
    $('card').classList.add('on')
    clearTimeout(this.cardTimer)
    if (!last) this.cardTimer = window.setTimeout(() => this.hideCard(), 7000)
  }

  hideCard() { $('card').classList.remove('on') }

  /** Сколько врагов убито за эту игру до нынешнего захода на уровень. */
  slainBefore = 0

  update(world: World, hurt: number, yaw: number, toScreen: (x: number, y: number, z: number) => { x: number; y: number }) {
    for (const n of this.notes) { const at = toScreen(n.x, 2.4, n.z); n.el.style.transform = `translate(${at.x.toFixed(1)}px, ${(at.y - n.row * 26).toFixed(1)}px)` }
    this.labelSkills(world, toScreen)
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
    if (this.shownDifficulty !== world.difficulty) { this.shownDifficulty = world.difficulty; $('difficulty').textContent = DIFFICULTY[world.difficulty].name }
    $('place').textContent = `Уровень ${PLACES.indexOf(world.level.id) + 1} из ${PLACES.length}: ${world.level.name}`
    $('slain').textContent = String(this.slainBefore + world.slain)
    const { total } = world
    const { halls } = world.level
    $('foes').textContent = halls && world.hall >= 0 ? `Зал ${world.hall + 1} из ${halls.length}. Врагов осталось: ${world.hallLeft}` : `Врагов убито: ${total - world.alive} / ${total}`
    const left = world.obelisks.filter((o) => !o.used && world.reached(o)).length, sources = world.sources.filter((o) => world.reached(o)), springs = sources.length, hell = world.level.springs.length > 0
    $('shrines').textContent = [springs ? `${springs && world.nested(sources[0].spring) ? 'Гнёзд' : 'Источников'} осталось: ${springs}` : '', left ? `${hell ? 'Улучшений ждёт' : 'Обелисков осталось'}: ${left}` : ''].filter(Boolean).join(' · ')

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
    skill('skill-hydra', S.hydra.cost, p.hydraCd, S.hydra.cooldown)
    skill('skill-globe', S.globe.cost, p.globeCd, S.globe.cooldown)

    const levels = Object.values(p.levels).join()
    if (levels !== this.shownLevels) {
      this.shownLevels = levels
      for (const id of SPELL_IDS) {
        const el = $(SPELL[id].slot)
        el.classList.toggle('locked', !p.levels[id])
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

    $('gear').hidden = p.items.length === 0
    const items = p.items.map((i) => i.id).join()
    if (items !== this.shownItems) {
      this.shownItems = items
      $('items').innerHTML = p.items.map((i) => `<span title="${i.name}: ${trait(i)}">${ICONS[i.id]}</span>`).join('')
    }
    $('hurt').style.opacity = String(Math.min(1, hurt))
  }

  /** Сколько дали съеденные сферы: проценты, а для запаса маны и здоровья — единицы. */
  bonus(world: World, kind: OrbKind) { return Math.round(world.player.orbs[kind] * TUNING.orb[kind] * (kind === 'mana' || kind === 'life' ? 1 : 100)) }
}
