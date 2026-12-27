import { FIREBALL_SOUNDS, Sfx, type Sound } from './audio.ts'
import { Hud, spellName } from './hud.ts'
import { Controls } from './input.ts'
import { LEVELS, lookAt, type EnemyKind, type LevelId } from './sim/level.ts'
import type { SpellId } from './sim/spells.ts'
import { TUNING, World, type Carry, type Difficulty, type GameEvent } from './sim/world.ts'
import { loadAssets } from './view/assets.ts'
import { GameView } from './view/view.ts'

const $ = (id: string) => document.getElementById(id)!
const STEP = 1 / 60
const FADE = 450

const screen = $('screen'), title = $('screen-title'), text = $('screen-text')
const show = (h: string, t: string) => { title.textContent = h; text.textContent = t; screen.classList.remove('off') }

const VOICE: Record<EnemyKind, { notice: Sound; hit: Sound; death: Sound }> = {
  skeleton: { notice: 'growl', hit: 'bone_hit', death: 'bone_death' },
  goblin: { notice: 'goblin_growl', hit: 'goblin_hit', death: 'goblin_death' },
  reptile: { notice: 'reptile_growl', hit: 'reptile_hit', death: 'reptile_death' },
  snake: { notice: 'snake_hiss', hit: 'reptile_hit', death: 'snake_death' },
  spider: { notice: 'spider', hit: 'xeno_hit', death: 'spider_death' },
  xeno: { notice: 'xeno_screech', hit: 'xeno_hit', death: 'xeno_death' },
  spitter: { notice: 'spitter_growl', hit: 'xeno_hit', death: 'xeno_death' },
  knight: { notice: 'growl', hit: 'bone_hit', death: 'bone_death' },
  imp: { notice: 'imp_growl', hit: 'goblin_hit', death: 'imp_death' },
  arachnid: { notice: 'arachnid', hit: 'xeno_hit', death: 'arachnid_death' },
  brute: { notice: 'brute', hit: 'xeno_hit', death: 'xeno_death' },
  gorgon: { notice: 'gorgon', hit: 'reptile_hit', death: 'gorgon_death' },
  source: { notice: 'source_wake', hit: 'bone_hit', death: 'source_break' },
  trooper: { notice: 'trooper', hit: 'goblin_hit', death: 'trooper_death' },
  sergeant: { notice: 'trooper', hit: 'goblin_hit', death: 'trooper_death' },
  turret: { notice: 'turret_rise', hit: 'container', death: 'container' },
  tank: { notice: 'tank_wake', hit: 'container', death: 'tank_death' },
  gnawer: { notice: 'gnawer', hit: 'xeno_hit', death: 'gnawer_death' },
  quill: { notice: 'quill', hit: 'reptile_hit', death: 'xeno_death' },
  hulk: { notice: 'hulk', hit: 'xeno_hit', death: 'hulk_death' },
  santa: { notice: 'santa', hit: 'container', death: 'santa_death' },
}
const BACKGROUND: Record<LevelId, Sound> = { dungeon: 'ambience', jungle: 'jungle', ship: 'ship', hell: 'hell', city: 'city', hive: 'hive', gauntlet: 'gauntlet' }

async function main() {
  const canvas = $('view') as HTMLCanvasElement
  const seed = () => (Math.random() * 1e9) | 0
  let world = new World()
  /** С чем герой вошёл на уровень: после гибели он начинает уровень заново с этим же. */
  let entry: Carry = world.carry
  let difficulty: Difficulty = 'normal'
  const assets = await loadAssets([...world.level.props.map((p) => p.model), 'chest_gold'], (k) => { text.textContent = `Загрузка… ${Math.round(k * 100)}%` })
  const view = new GameView(canvas, world, assets)
  const controls = new Controls(canvas)
  const sfx = new Sfx()
  const hud = new Hud()
  void sfx.load()
  let hurt = 0
  let travel = 0

  const start = (id: LevelId, carry?: Carry) => {
    clearTimeout(travel)
    travel = 0
    world = new World(seed(), id, carry, difficulty)
    entry = world.carry
    view.setWorld(world)
    sfx.setBackground(BACKGROUND[id])
    sfx.sustain('heartbeat', false, 0.8)
    document.body.dataset.level = id
    hurt = 0
    hud.hideCard()
    hud.closeChoice()
    hud.closeLesson()
    afterLesson = null
    hud.clearNotes()
    screen.classList.add('off')
    $('fade').classList.remove('on')
  }
  /** Новая игра начинается с выбора сложности. */
  const newGame = () => {
    hush()
    hud.hideCard()
    hud.askDifficulty((d) => { difficulty = d; controls.forget(); start('dungeon') })
  }
  controls.onRestart = () => {
    // Посреди боя Enter ничего не делает: только после гибели или победы на последнем уровне.
    if (world.player.dead) start(world.level.id, entry)
    else if (world.won && !world.level.next) newGame()
  }
  /** Экран темнеет, и в темноте меняется уровень. */
  const goTo = (id: LevelId) => {
    const { carry } = world
    $('fade').classList.add('on')
    travel = window.setTimeout(() => { start(id, carry); hud.toast(world.level.name) }, FADE)
  }

  controls.onToggleView = () => { view.toggleYaw(); hud.toast(view.yaw ? 'Ракурс: по диагонали' : 'Ракурс: прямо') }
  controls.onMute = () => { sfx.toggleMute(); hud.toast(sfx.muted ? 'Звук выключен' : 'Звук включён') }
  controls.onKey = (code) => hud.lessonKey(code)
  controls.onMap = () => { if (!hud.choosing) hud.map.toggle() }
  controls.onEscape = () => hud.pickNumber(0)
  controls.onDigit = (n) => {
    if (hud.choosing) hud.pickNumber(n)
  }
  // Для проверки: F1…F7 переносят прямо на уровень; собранные сферы и вещи остаются у героя.
  controls.onLevel = (n) => {
    const id = LEVELS[n - 1]
    if (!id || hud.paused) return
    start(id, world.carry)
    hud.toast(world.level.name)
  }
  // Для проверки поздних уровней: всё, что герой собрал бы на предыдущих.
  controls.onCatchUp = () => {
    if (travel || hud.paused || world.player.dead) return
    if (world.level.id === LEVELS[0]) { hud.toast('Это первый уровень: прошлых бонусов нет'); return }
    const got = world.catchUp()
    if (!got) { hud.toast('Бонусы прошлых уровней уже получены'); return }
    // После гибели они остаются.
    entry = world.carry
    view.dress()
    sfx.play('reward', { pitch: 0 })
    hud.toast(`Бонусы прошлых уровней: сфер ${got.orbs + got.life}, улучшений ${got.upgrades}`, 3500)
  }
  // Тоже для проверки: все заклинания сразу на последнем уровне.
  controls.onMaxOut = () => {
    if (travel || hud.paused || world.player.dead) return
    if (!world.maxOut()) { hud.toast('Все заклинания уже прокачаны на максимум'); return }
    entry = world.carry
    sfx.play('upgrade', { pitch: 0 })
    hud.toast('Все заклинания прокачаны на максимум', 3500)
  }
  controls.onNextSound = () => {
    sfx.fireball = (sfx.fireball + 1) % FIREBALL_SOUNDS.length
    const s = FIREBALL_SOUNDS[sfx.fireball]
    sfx.play(s.set)
    hud.toast(`Звук фаербола ${sfx.fireball + 1}: ${s.label}`)
  }

  let walked = 0
  const sounds = (events: GameEvent[]) => {
    const p = world.player
    sfx.listen(p.x, p.z, view.yaw, (x, z) => !world.level.grid.lineOfSight(p.x, p.z, x, z))
    walked += Math.hypot(p.x - p.px, p.z - p.pz)
    if (walked > 2.9) { walked = 0; sfx.play(world.wet ? 'splash' : 'step', { pitch: 0.12 }) }
    sfx.sustain('flame', p.channel)
    sfx.sustain('globe_hum', world.globes.length > 0, 0.3)
    sfx.sustain('crystal', world.draining >= 0, 0.25)
    const crate = world.level.id === 'ship' ? 'container' : 'chest_break'
    for (const ev of events) {
      const at = 'id' in ev ? world.enemies.find((e) => e.id === ev.id) : undefined
      const pos = at ? { x: at.x, z: at.z } : 'x' in ev ? { x: ev.x, z: ev.z } : {}
      const voice = VOICE[at?.kind ?? 'skeleton']
      switch (ev.type) {
        case 'cast': sfx.play(FIREBALL_SOUNDS[sfx.fireball].set); break
        case 'explode': sfx.play('explosion', { ...pos, pitch: 0.1 }); break
        case 'enemyNotice': sfx.play(voice.notice, { ...pos, pitch: 0.14 }); break
        case 'enemyHit': sfx.play(voice.hit, { ...pos, pitch: 0.1 }); break
        case 'enemyDead': sfx.play(voice.death, pos); break
        case 'enemyAttack': at?.kind === 'snake' ? sfx.play('snake_hiss', { ...pos, pitch: 0.2, volume: 0.7 }) : at?.kind === 'spitter' || at?.kind === 'imp' || at?.kind === 'gorgon' || at?.kind === 'trooper' || at?.kind === 'sergeant' || at?.kind === 'quill' ? undefined : at?.kind === 'hulk' ? sfx.play('hulk', { ...pos, volume: 0.7, pitch: 0.12 }) : at?.kind === 'arachnid' || at?.kind === 'tank' ? sfx.play('servo', { ...pos, volume: 1.6 }) : sfx.play('swing', { ...pos, delay: 0.22, pitch: 0.1 }); break
        case 'playerHit': sfx.play('hurt'); break
        case 'ventBurst': sfx.play('vent', pos); break
        case 'leap': sfx.play('swing', { ...pos, volume: 1.3 }); break
        case 'spit': sfx.play(at?.kind === 'santa' ? 'plasma' : at?.kind === 'imp' ? 'imp_throw' : at?.kind === 'arachnid' ? 'plasma' : at?.kind === 'gorgon' ? 'arrows' : at?.kind === 'quill' ? 'spines' : at && at.kind in TUNING.guns ? 'rifle' : 'spit', { ...pos, pitch: 0.12 }); break
        case 'acidHit': if (ev.shot === 'bullet') { sfx.play('bone_hit', { ...pos, volume: 0.15, pitch: 0.25 }); break } if (ev.shot === 'shell') { sfx.play('explosion', { ...pos, pitch: 0.12 }); break } if (ev.shot === 'arrow' || ev.shot === 'spine') { sfx.play('bone_hit', { ...pos, volume: 0.3, pitch: 0.2 }); break } ev.shot === 'acid' ? sfx.play('acid', { ...pos, pitch: 0.12 }) : sfx.play('explosion', { ...pos, pitch: 0.2, volume: ev.shot === 'fire' ? 0.4 : ev.shot === 'bauble' ? 0.08 : 0.15 }); break
        case 'bossShield': sfx.play('shield_hit', { ...pos, volume: ev.broken ? 1.5 : 0.6, pitch: 0.12 }); break
        case 'stomp': sfx.play('meteor_hit', { ...pos, volume: 0.45 }); break
        case 'doorOpen': sfx.play('door_burst', pos); break
        case 'gateOpen': sfx.play('city_gate', pos); break
        case 'turretRise': sfx.play('turret_rise', pos); break
        case 'bossWake': sfx.play(voice.notice, { ...pos, pitch: 0 }); break
        case 'aim': if (at?.kind === 'santa') { if (Math.random() < 0.35) sfx.play('santa', { ...pos, volume: 0.8 }); else sfx.play('servo', { ...pos, volume: 1.6 }) } else sfx.play('lock', { ...pos, pitch: 0 }); break
        case 'shell': sfx.play('cannon', { ...pos, pitch: 0.08 }); break
        case 'hallStart': if (ev.index < world.level.halls!.length - 1) sfx.play('ambush', { pitch: 0.08, volume: 0.8 }); break
        case 'hallClear': sfx.play('power_up', { pitch: 0 }); break
        case 'gateLocked': sfx.play('fizzle'); break
        case 'eggLand': sfx.play(ev.gift ? 'container' : 'egg_land', { ...pos, pitch: 0.12 }); break
        case 'eggBurst': sfx.play(ev.gift ? 'gift' : 'egg_burst', { ...pos, pitch: 0.1 }); break
        case 'sourceWake': sfx.play(world.nested(at!.spring) ? 'nest' : 'source_wake', pos); break
        case 'sourceHit': sfx.play(world.nested(at!.spring) ? 'xeno_hit' : 'chest_break', { ...pos, volume: 0.35, pitch: 0.2 }); break
        case 'sourceBreak': sfx.play('source_break', pos); if (world.nested(at!.spring)) sfx.play('egg_burst', pos); break
        case 'ambush': sfx.play('ambush', { pitch: 0.08 }); break
        case 'spawn': if (at && lookAt(world.level, at.x, at.z) === 'hell') sfx.play('spawn', { ...pos, pitch: 0.12 }); break
        case 'playerDead': sfx.play('defeat', { pitch: 0 }); break
        case 'globeCast': sfx.play('globe', { pitch: 0.08 }); break
        case 'globeEnd': sfx.play('lightning', { ...pos, volume: 0.5, pitch: 0.15 }); break
        case 'hydraRise': sfx.play('hydra', { ...pos, pitch: 0.08 }); break
        case 'hydraShot': sfx.play(FIREBALL_SOUNDS[sfx.fireball].set, { ...pos, volume: 0.6, pitch: 0.1 }); break
        case 'meteorCast': sfx.play('meteor_fall', pos); break
        case 'meteorLand': sfx.play('meteor_hit', pos); break
        case 'chestHit': sfx.play(crate, { ...pos, volume: 0.35, pitch: 0.2 }); break
        case 'chestBreak': sfx.play(crate, pos); break
        case 'orbEaten': sfx.play('power_up'); break
        case 'upgrade': case 'skill': sfx.play('upgrade', { pitch: 0 }); break
        case 'lightning': sfx.play('lightning', { pitch: 0.1 }); break
        case 'shieldUp': sfx.play('shield_up'); break
        case 'shieldHit': sfx.play('shield_hit', { volume: 0.8, pitch: 0.12 }); break
        case 'shieldBreak': sfx.play('shield_hit', { volume: 1.4 }); break
        case 'noMana': case 'noTarget': case 'locked': sfx.play('fizzle'); break
        case 'reward': sfx.play('reward', { pitch: 0 }); break
        case 'portalOpen': sfx.play('portal_open', pos); break
        case 'portalEnter': case 'teleport': sfx.play('portal_enter'); break
      }
    }
  }

  /** Звуки, которые держат в напряжении на корабле: сердце, вой вдалеке, возня в шахтах, треск ламп. */
  let moan = 9, crawl = 4, buzz = 3, servo = 0
  const dread = (dt: number) => {
    const { player: p, level, enemies } = world, ship = level.id === 'ship' && !world.won && !p.dead
    const near = (o: { x: number; z: number }, d: number) => Math.hypot(o.x - p.x, o.z - p.z) < d
    // Сердце колотится, когда ксеноморф вышел на охоту и он рядом, — даже если его ещё не видно.
    sfx.sustain('heartbeat', ship && (p.hp < 35 || enemies.some((e) => (e.kind === 'xeno' ? e.awake : e.kind === 'brute' && e.state !== 'idle' && e.state !== 'wander') && e.state !== 'dead' && near(e, 24))), 0.8)
    // Шаги арахнида слышно издалека.
    if ((servo -= dt) < 0) {
      servo = 0.42
      const boss = enemies.find((e) => (e.kind === 'arachnid' || e.kind === 'tank' || e.kind === 'santa') && e.state !== 'dead' && Math.hypot(e.vx, e.vz) > 1 && near(e, 32))
      if (boss) sfx.play('servo', { x: boss.x, z: boss.z, pitch: 0.12 })
    }
    if (!ship) return
    moan -= dt; crawl -= dt; buzz -= dt
    if (moan < 0) { const a = Math.random() * 6.3; moan = 16 + Math.random() * 18; sfx.play('moan', { x: p.x + Math.sin(a) * 16, z: p.z + Math.cos(a) * 16, pitch: 0.15 }) }
    if (crawl < 0) {
      crawl = 7 + Math.random() * 9
      const lairs = enemies.filter((e) => e.state === 'hidden' && near(e, 26))
      if (lairs.length) sfx.play('crawl', { ...level.vents[lairs[Math.floor(Math.random() * lairs.length)].vent], pitch: 0.12 })
    }
    if (buzz < 0) { buzz = 3 + Math.random() * 6; const l = level.lamps.find((q) => q.broken && near(q, 18)); if (l) sfx.play('buzz', { x: l.x, z: l.z, pitch: 0.1 }) }
  }

  /** Игра встаёт на паузу: длящиеся звуки замолкают. */
  const hush = () => {
    sfx.sustain('flame', false)
    sfx.sustain('globe_hum', false, 0.3)
    sfx.sustain('crystal', false, 0.25)
    sfx.sustain('heartbeat', false, 0.8)
  }
  let afterLesson: (() => void) | null = null
  const learn = (spell: SpellId) => {
    // Найденный навык остаётся и после гибели.
    entry = { ...entry, levels: { ...entry.levels, [spell]: world.player.levels[spell] } }
    hush()
    hud.teach(spell, () => { controls.forget(); afterLesson?.(); afterLesson = null })
  }
  const openObelisk = (index: number) => {
    hush()
    hud.choose(world, (id) => {
      controls.forget()
      if (id) world.upgrade(index, id)
      else hud.toast('Подождёт: отойдите и подойдите снова')
    })
  }

  const nest = (id: number) => world.nested(world.enemies.find((q) => q.id === id)!.spring)
  const messages = (events: GameEvent[]) => {
    for (const e of events) {
      switch (e.type) {
        case 'playerHit': hurt = Math.min(1, hurt + 0.3); break
        case 'playerDead': hud.hideCard(); show('Вы погибли', 'Нажмите Enter, чтобы начать уровень заново'); break
        case 'noMana': hud.toast('Не хватает маны'); break
        case 'noTarget': hud.toast('Рядом с курсором нет врага'); break
        case 'poisoned': hud.toast('Вы отравлены!'); break
        case 'orbEaten': hud.orbNote(e.kind, e.x, e.z); break
        case 'skill': learn(e.spell); break
        case 'locked': hud.toast(`Навык «${spellName(e.spell)}» ещё не открыт`); break
        case 'obeliskBusy': hud.toast('Улучшение откроется, когда рядом не будет врагов'); break
        case 'ambush': hud.toast('Засада! Они лезут из-под земли'); break
        case 'gateSeen': hud.toast(e.last ? 'Портал: войдите, чтобы пойти на новый круг со всеми вещами' : 'Портал ведёт на следующий уровень. Награду дают только за полную зачистку', 4000); break
        case 'gateOpen': hud.toast('Ворота открываются'); break
        case 'gateLocked': hud.toast(`Ворота закрыты: сначала уничтожьте всех в этом зале. Осталось: ${e.left}`, 2600); break
        case 'hallStart': hud.toast(`Зал ${e.index + 1} из ${world.level.halls!.length}: ${world.level.halls![e.index].name}`, 2600); break
        case 'hallClear': if (!world.won) hud.toast('Зал зачищен: ворота впереди откроются, когда вы подойдёте', 3000); break
        case 'bossWake': hud.toast(world.enemies.find((q) => q.id === e.id)?.kind === 'santa' ? 'Механический Санта проснулся! Держитесь подальше от красных кругов' : 'Боевой робот проснулся! От красного луча уходите телепортом', 3500); break
        case 'sourceWake': hud.toast(nest(e.id) ? 'Гнездо проснулось! Уничтожьте его, пока оно не закидало всё яйцами' : 'Источник пробудился! Разрушьте его'); break
        case 'sourceBreak': hud.toast(nest(e.id) ? 'Гнездо уничтожено, под ним обелиск: подойдите и улучшите заклинание' : 'Источник разрушен: подойдите и улучшите заклинание'); break
        case 'obelisk': openObelisk(e.index); break
        case 'upgrade': hud.toast(`${spellName(e.spell)}: уровень ${world.player.levels[e.spell]}`); break
        // Если открылось знакомство с заклинанием, карточка подождёт, пока его закроют.
        case 'reward': { const card = () => hud.reward(e, world.level.cleared, !world.level.next); if (hud.paused) afterLesson = card; else card(); break }
        case 'portalEnter': goTo(e.to); break
      }
    }
  }

  const advance = (dt: number) => {
    // Пока экран темнеет или открыто окно, уровень стоит.
    if (travel || hud.paused) return
    world.step(dt, controls.read(view.camera, view.yaw, world.player.x, world.player.z))
    const { events } = world
    world.events = []
    view.handle(events)
    sounds(events)
    dread(dt)
    messages(events)
  }

  const toScreen = (x: number, y: number, z: number) => view.toScreen(x, y, z)
  let last = performance.now(), acc = 0
  const frame = (now: number) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    // На паузе последний кадр просто остаётся на экране.
    if (hud.paused) { acc = 0; return }
    acc += dt
    while (acc >= STEP) { advance(STEP); acc -= STEP }
    hurt *= Math.exp(-dt * 3)
    view.render(dt, acc / STEP, controls.pointer, controls.zoom)
    hud.update(world, hurt, view.heading, toScreen)
  }

  addEventListener('resize', () => { if (hud.paused) view.render(0, 1, controls.pointer, controls.zoom) })
  $('hud').hidden = false
  screen.classList.add('off')

  // Доступ для автоматических проверок (только в режиме разработки).
  if (import.meta.env.DEV) {
    Object.assign(window, {
      game: {
        view, sfx, hud, start, newGame, get world() { return world },
        run(seconds: number, frames = 1) {
          const n = Math.round(seconds / STEP)
          for (let f = 0, i = 0; f < frames; f++) {
            for (; i < Math.round((n * (f + 1)) / frames); i++) advance(STEP)
            view.render(seconds / frames, 1, controls.pointer, controls.zoom)
          }
          hud.update(world, hurt, view.heading, toScreen)
        },
      },
    })
    // ?manual — время идёт только по вызову game.run().
    if (new URLSearchParams(location.search).has('manual')) return
  }
  // Подземелье видно за окном выбора.
  view.render(0, 1, controls.pointer, controls.zoom)
  newGame()
  view.renderer.setAnimationLoop(frame)
}

main().catch((e) => { console.error(e); show('Ошибка запуска', String(e?.message ?? e)) })
