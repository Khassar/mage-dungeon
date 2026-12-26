import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { AIM_Y } from '../input.ts'
import type { EnemyKind, LevelId } from '../sim/level.ts'
import { SHOTS, TUNING, absent, angleDelta, boss, heavy, type Enemy, type GameEvent, type World } from '../sim/world.ts'
import { Actor, ClipLibrary, type Body } from './actor.ts'
import type { Assets } from './assets.ts'
import { TORCH_Y, buildDungeon } from './dungeon.ts'
import { Arachnid, Fount, Imp, type FountMood } from './demons.ts'
import { SHOT_LIGHT, makeShotMesh, BOLT_LIGHT, Effects, FIRE_LIGHT, RUNE_LIGHT, orbLight, makeFireballMesh, makeMeteorMesh, makeOrbMesh } from './effects.ts'
import { GOBLIN_SCALE } from './goblin.ts'
import { buildHellView } from './hell.ts'
import { buildJungleView } from './jungle.ts'
import { MANA_LIGHT, PORTAL_LIGHT, ForceField, PortalView, makeCrystal, makeDais, makeObelisk, wear } from './magic.ts'
import { adoptModel, withVision } from './materials.ts'
import { REPTILE_SCALE } from './reptile.ts'
import { Spider, Spitter, Xeno } from './aliens.ts'
import { buildShipView, makeSpaceChest, makeVentEyes, makeVentGrate, type Flicker } from './ship.ts'
import { Gorgon, Snake } from './snake.ts'
import { VisionMap, brokenLight, type LightSpec } from './vision.ts'

const PITCH = THREE.MathUtils.degToRad(50)
const DISTANCE = 36
const DIAGONAL = Math.PI / 4
/** Мелкие враги чуть меньше обычного человека. */
const SMALL = 0.84
const PAIN = new THREE.Color(1, 0.08, 0.04)
const PLAYER_GLOW = new THREE.Color(1, 0.86, 0.68)
const BAR_BACK = new THREE.MeshBasicMaterial({ color: 0x120806, depthTest: false, transparent: true })
const BAR_SHIELD = new THREE.MeshBasicMaterial({ color: 0x3f96ff, depthTest: false, transparent: true })
const HELL_LIGHT = new THREE.Color(1, 0.34, 0.12)
const BAR_FILL = new THREE.MeshBasicMaterial({ color: 0xc8321e, depthTest: false, transparent: true })

/** Имена движений у существ, которых мы гнём сами. */
const MADE = { idle: 'idle', walk: 'walk', run: 'run', attack: 'attack', hit: 'hit', death: 'death' }
/** Какие анимации за что отвечают; hitAt — доля клипа удара, на которой оружие достигает цели. */
const ANIMS = {
  skeleton: { idle: 'Idle_Combat', walk: 'Walking_D_Skeletons', run: 'Running_A', attack: '1H_Melee_Attack_Slice_Diagonal', hit: 'Hit_A', death: 'Death_C_Skeletons', hitAt: 0.46, barY: 2.35 },
  goblin: { idle: '2H_Melee_Idle', walk: 'Walking_A', run: 'Running_B', attack: '2H_Melee_Attack_Chop', hit: 'Hit_A', death: 'Death_A', hitAt: 0.45, barY: 3.1 },
  reptile: { idle: '2H_Melee_Idle', walk: 'Walking_A', run: 'Running_B', attack: '2H_Melee_Attack_Stab', hit: 'Hit_A', death: 'Death_B', hitAt: 0.42, barY: 3 },
  snake: { idle: 'idle', walk: 'walk', run: 'run', attack: 'attack', hit: 'hit', death: 'death', hitAt: 0.48, barY: 1.8 },
  spider: { ...MADE, hitAt: 0.45, barY: 1.7 },
  xeno: { ...MADE, hitAt: 0.42, barY: 2.6 },
  spitter: { ...MADE, hitAt: 0.52, barY: 3 },
  knight: { idle: '2H_Melee_Idle', walk: 'Walking_D_Skeletons', run: 'Running_B', attack: '2H_Melee_Attack_Slice', hit: 'Hit_A', death: 'Death_C_Skeletons', hitAt: 0.42, barY: 2.8 },
  imp: { ...MADE, hitAt: 0.45, barY: 2.3 },
  arachnid: { ...MADE, hitAt: 0.95, barY: 4.6 },
  brute: { ...MADE, hitAt: 0.42, barY: 5 },
  gorgon: { ...MADE, hitAt: 0.46, barY: 5.6 },
  source: { ...MADE, hitAt: 0.5, barY: 3.9 },
}
/** Общий свет уровня: в подземелье холодный полумрак, в джунглях тёплое солнце сквозь листву. */
const MOOD: Record<LevelId, { sky: number; ground: number; fill: number; sun: number; power: number }> = {
  dungeon: { sky: 0x98a2c4, ground: 0x3a2f28, fill: 0.6, sun: 0xb9c4ff, power: 0.55 },
  jungle: { sky: 0xb9dcae, ground: 0x35401f, fill: 1, sun: 0xffe0a3, power: 1.25 },
  ship: { sky: 0x7d979c, ground: 0x1c1416, fill: 0.17, sun: 0x9fb8bc, power: 0.13 },
  hell: { sky: 0xa890b4, ground: 0x4a2020, fill: 0.7, sun: 0xe0b0b8, power: 0.55 },
}

/** Модели с готовыми записями движений; остальные существа собраны из фигур. */
type Recorded = 'skeleton' | 'goblin' | 'reptile' | 'knight'
/** Как рыцарь выбирается из-под земли. */
const RISE = 'Spawn_Ground_Skeletons'
const CREATURES: Record<Exclude<EnemyKind, Recorded>, () => Body> = { snake: () => new Snake(), spider: () => new Spider(), xeno: () => new Xeno(), spitter: () => new Spitter(), imp: () => new Imp(), arachnid: () => new Arachnid(), brute: () => new Xeno(0.6), gorgon: () => new Gorgon(), source: () => new Fount() }
const isRecorded = (kind: EnemyKind): kind is Recorded => !(kind in CREATURES)
const SCALE: Record<EnemyKind, number> = { skeleton: SMALL, goblin: GOBLIN_SCALE, reptile: REPTILE_SCALE, snake: SMALL, spider: 0.74, xeno: 1.42, spitter: 1.24, knight: 0.98, imp: 1.12, arachnid: 1, brute: 2.5, gorgon: SMALL * 3, source: 1 }

/** Из кого летят кости и у кого кровь красная; у остальных она зелёная. */
const BONY: EnemyKind[] = ['skeleton', 'knight'], RED: EnemyKind[] = ['goblin', 'imp', 'arachnid']

interface EnemyView {
  actor: Body; mats: { m: THREE.MeshLambertMaterial; base: THREE.Color; k: number }[]
  bar: THREE.Group; fill: THREE.Mesh; armor: THREE.Mesh | null; field: ForceField | null; flash: number; tint: THREE.Color; anim: string; deadFor: number
}

export class GameView {
  readonly camera = new THREE.PerspectiveCamera(33, 1, 1, 120)
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private composer: EffectComposer
  private vision!: VisionMap
  /** Собранные уровни: при повторном заходе строить заново не нужно. */
  private places = new Map<LevelId, { group: THREE.Group; vision: VisionMap }>()
  private place: THREE.Group | null = null
  private sky = new THREE.HemisphereLight()
  private effects = new Effects()
  private sun = new THREE.DirectionalLight(0xb9c4ff, 0.55)
  private assets: Assets
  private mage!: Actor
  private mageLib: ClipLibrary
  private libs: Record<Recorded, ClipLibrary>
  private world!: World
  private enemies = new Map<number, EnemyView>()
  private balls = new Map<number, THREE.Object3D>()
  private meteors = new Map<number, ReturnType<typeof makeMeteorMesh>>()
  private chests = new Map<number, THREE.Object3D>()
  /** Свет источников в этом кадре. */
  private founts: LightSpec[] = []
  private spits = new Map<number, THREE.Object3D>()
  /** Решётки шахт; v — скорость выбитой решётки. */
  private grates: { mesh: THREE.Object3D; eyes: THREE.Object3D; v: THREE.Vector3 | null }[] = []
  private orbs = new Map<number, THREE.Object3D>()
  private crystals: (ReturnType<typeof makeCrystal> & { x: number; z: number })[] = []
  private obelisks: (ReturnType<typeof makeObelisk> & { x: number; z: number; k: number })[] = []
  private field = new ForceField()
  private mageMats: { m: THREE.MeshLambertMaterial; base: THREE.Color; k: number }[] = []
  private pain = 0
  private portal = new PortalView()
  private gate = new PortalView()
  private dais = makeDais()
  private splashClock = 0
  private drainDebt = 0
  private staff!: THREE.Object3D
  private hands!: THREE.Object3D[]
  private channelling = false
  private focus = new THREE.Vector3()
  /** Поворот камеры вокруг вертикали: по диагонали, как в Nox, либо вдоль стен. */
  yaw = DIAGONAL
  private yawNow = DIAGONAL
  private shake = 0
  private castHold = 0
  private torchClock = 0
  private time = 0
  private bob = new THREE.Vector3()

  constructor(canvas: HTMLCanvasElement, world: World, assets: Assets) {
    this.assets = assets
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    this.renderer.shadowMap.enabled = true
    this.scene.background = new THREE.Color(0x010103)

    this.scene.add(this.sky, this.effects.group, this.field.mesh, this.portal.group, this.gate.group, this.dais)
    // Слабый верхний свет нужен ради формы и контактных теней; основной свет — карта факелов.
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const sc = this.sun.shadow.camera
    sc.left = sc.bottom = -28; sc.right = sc.top = 28; sc.near = 1; sc.far = 60
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.03
    this.scene.add(this.sun, this.sun.target)

    this.mageLib = new ClipLibrary(assets.mage, ['Idle', 'Running_A', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Spellcast_Shoot', 'Spellcast_Raise', '2H_Ranged_Aiming', 'Hit_A', 'Death_A'])
    const clips = (k: Recorded) => { const a = ANIMS[k]; return [...new Set([a.idle, a.walk, a.run, a.attack, a.hit, a.death, ...(k === 'knight' ? [RISE] : [])])] }
    this.libs = { skeleton: new ClipLibrary(assets.skeleton, clips('skeleton')), knight: new ClipLibrary(assets.knight, clips('knight')), goblin: new ClipLibrary(assets.goblin, clips('goblin')), reptile: new ClipLibrary(assets.reptile, clips('reptile')) }

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 1.1))
    this.composer.addPass(new OutputPass())
    this.setWorld(world)
    this.resize()
    this.warmUp()
    addEventListener('resize', () => this.resize())
  }

  /** Собираем все шейдеры заранее, чтобы первый выстрел не дёргал картинку. */
  private warmUp() {
    const warm = makeMeteorMesh(1), sample = new THREE.Group()
    sample.add(makeFireballMesh(), makeOrbMesh('fire'), warm.rock, warm.mark)
    this.scene.add(sample)
    this.renderer.setRenderTarget(this.composer.readBuffer)
    this.renderer.compile(this.scene, this.camera)
    this.renderer.setRenderTarget(null)
    this.scene.remove(sample)
  }

  private resize() {
    this.composer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.composer.setSize(innerWidth, innerHeight)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  private enter(level: World['level']) {
    let place = this.places.get(level.id)
    if (!place) {
      const torch = level.id === 'hell' ? new THREE.Color(1, 0.36, 0.15) : new THREE.Color(1, 0.52, 0.2)
      place = {
        group: { dungeon: () => buildDungeon(level, this.assets), jungle: () => buildJungleView(level), ship: () => buildShipView(level), hell: () => buildHellView(level) }[level.id](),
        vision: new VisionMap(level.grid, [
          ...level.torches.map((t) => ({ x: t.lx, z: t.lz, color: torch, intensity: 2.4, radius: 21 })),
          ...level.lamps.filter((l) => l.intensity > 0).map((l) => ({ ...l, color: new THREE.Color(l.color), steady: true })),
        ]),
      }
      // На корабле темнота начинается ближе.
      if (level.id === 'ship') place.vision.sightRadius = 31
      this.places.set(level.id, place)
    }
    if (this.place !== place.group) {
      if (this.place) this.scene.remove(this.place)
      this.scene.add(place.group)
      this.place = place.group
      const m = MOOD[level.id]
      this.sky.color.set(m.sky); this.sky.groundColor.set(m.ground); this.sky.intensity = m.fill
      this.sun.color.set(m.sun); this.sun.intensity = m.power
    }
    this.vision = place.vision
    this.vision.activate()
    this.dais.visible = !!level.gate
    if (level.gate) this.dais.position.set(level.gate.x, 0, level.gate.z)
    for (const c of [...this.crystals, ...this.obelisks]) this.scene.remove(c.mesh)
    this.obelisks = level.obelisks.map((o) => {
      const v = { ...makeObelisk(), ...o, k: 1 }
      v.mesh.position.set(o.x, 0, o.z)
      this.scene.add(v.mesh)
      return v
    })
    this.crystals = level.crystals.map((c, i) => {
      const v = { ...makeCrystal(), ...c }
      v.mesh.position.set(c.x, 0, c.z)
      v.mesh.rotation.y = i * 1.9
      this.scene.add(v.mesh)
      return v
    })
  }

  /** Показать новый мир: старт, рестарт или переход на другой уровень. */
  setWorld(world: World) {
    this.world = world
    this.effects.clear()
    this.enter(world.level)
    for (const m of this.meteors.values()) this.scene.remove(m.rock, m.mark)
    this.meteors.clear()
    for (const g of this.grates) this.scene.remove(g.mesh, g.eyes)
    this.grates = world.level.vents.map((v) => {
      const mesh = makeVentGrate()
      mesh.position.set(v.x, 0, v.z)
      mesh.rotation.y = v.rot
      const eyes = makeVentEyes()
      eyes.position.copy(mesh.position)
      eyes.rotation.y = v.rot
      eyes.visible = false
      this.scene.add(mesh, eyes)
      return { mesh, eyes, v: null }
    })
    for (const set of [this.balls, this.chests, this.orbs, this.spits]) {
      for (const o of set.values()) this.scene.remove(o)
      set.clear()
    }
    for (const id of [...this.enemies.keys()]) this.forget(id)
    this.enemies.clear()
    if (this.mage) { this.scene.remove(this.mage.root); this.mage.dispose() }

    this.mage = new Actor(this.assets.mage.scene, this.mageLib)
    this.mage.root.traverse((o) => { if (['1H_Wand', 'Spellbook_open', 'Spellbook'].includes(o.name)) o.visible = false })
    for (const item of world.player.items) wear(this.mage.root, item)
    adoptModel(this.mage.root, 'player')
    this.collectMage()
    this.staff = this.mage.root.getObjectByName('2H_Staff')!
    this.hands = ['handslotl', 'handslotr'].map((n) => this.mage.root.getObjectByName(n)!)
    this.channelling = false
    this.mage.play('Idle')
    this.scene.add(this.mage.root)
    for (const e of world.enemies) this.enemies.set(e.id, this.makeEnemy(e.kind))
    this.castHold = 0
    this.focus.set(world.player.x, 0, world.player.z)
  }

  private forget(id: number) {
    const v = this.enemies.get(id)
    if (!v) return
    this.scene.remove(v.actor.root, v.bar)
    if (v.field) this.scene.remove(v.field.mesh)
    v.actor.dispose()
    this.enemies.delete(id)
  }

  /** Материалы мага — чтобы он вспыхивал от боли. */
  private collectMage() {
    const mats = new Set<THREE.MeshLambertMaterial>()
    this.mage.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) mats.add((o as THREE.Mesh).material as THREE.MeshLambertMaterial) })
    this.mageMats = [...mats].map((m) => ({ m, base: m.emissive.clone(), k: m.emissiveIntensity }))
    this.pain = 0
  }

  private makeEnemy(kind: EnemyKind): EnemyView {
    const actor: Body = isRecorded(kind) ? new Actor(this.assets[kind].scene, this.libs[kind]) : CREATURES[kind]()
    actor.root.scale.setScalar(SCALE[kind])
    // У источника свои материалы: его чаша видна и в тени, как мебель.
    if (kind !== 'source') adoptModel(actor.root, 'actor')
    const mats = new Set<THREE.MeshLambertMaterial>()
    if (kind !== 'source') actor.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) mats.add((o as THREE.Mesh).material as THREE.MeshLambertMaterial) })
    const bar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.17), BAR_BACK)
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.1), BAR_FILL)
    back.renderOrder = 10; fill.renderOrder = 11
    bar.add(back, fill)
    let armor: THREE.Mesh | null = null, field: ForceField | null = null
    if (kind === 'arachnid') {
      // У мини-босса две полоски: поле сверху, здоровье под ним.
      const under = new THREE.Mesh(back.geometry, BAR_BACK)
      armor = new THREE.Mesh(fill.geometry, BAR_SHIELD)
      under.position.y = armor.position.y = 0.2
      under.renderOrder = 10; armor.renderOrder = 11
      bar.add(under, armor)
      field = new ForceField(2)
      this.scene.add(field.mesh)
    }
    if (heavy(kind)) bar.scale.set(2.3, 1.6, 1)
    else if (TUNING.enemies[kind].loot) bar.scale.set(1.2, 1, 1)
    else bar.scale.set(0.75, 0.8, 1)
    bar.visible = false
    return { actor, bar, fill, armor, field, flash: 0, tint: FIRE_LIGHT, anim: '', deadFor: 0, mats: [...mats].map((m) => ({ m, base: m.emissive.clone(), k: m.emissiveIntensity })) }
  }

  handle(events: GameEvent[]) {
    // Раненные молнией вспыхивают голубым, а не оранжевым.
    let tint = FIRE_LIGHT
    const p = this.world.player
    for (const ev of events) {
      if (ev.type === 'lightning') {
        tint = BOLT_LIGHT
        this.effects.lightning(ev.points)
        this.mage.play('Spellcast_Shoot', { speed: 1.7, from: 0.25, once: true, fade: 0.05, restart: true }, ['upper'])
        this.castHold = 0.4
        this.shake = Math.max(this.shake, 0.3)
      } else if (ev.type === 'shieldUp') {
        this.field.raise()
        this.mage.play('Spellcast_Raise', { speed: 2.6, from: 0.35, once: true, fade: 0.08, restart: true }, ['upper'])
        this.castHold = 0.5
      } else if (ev.type === 'shieldHit' || ev.type === 'shieldBreak') {
        const dx = ev.x - p.x, dz = ev.z - p.z, d = Math.hypot(dx, dz) || 1
        this.field.hit(dx, dz)
        if (ev.type === 'shieldBreak') { this.field.shatter(); this.shake = Math.max(this.shake, 0.5) } else this.shake = Math.max(this.shake, 0.14)
        this.effects.shieldHit(p.x + (dx / d) * 1.3, p.z + (dz / d) * 1.3, ev.type === 'shieldBreak')
      } else if (ev.type === 'reward') {
        if (ev.fresh) { wear(this.mage.root, ev.item); adoptModel(this.mage.root, 'player'); this.collectMage() }
        this.effects.absorb(p.x, p.z)
      } else if (ev.type === 'teleport') {
        this.effects.teleport(ev.fromX, ev.fromZ, 0.15)
        this.effects.teleport(ev.x, ev.z, 0.3)
        if (ev.wave) { this.effects.wave(ev.x, ev.z, ev.wave); this.shake = Math.max(this.shake, 0.3) }
      } else if (ev.type === 'upgrade') {
        this.effects.upgrade(ev.x, ev.z, p.x, p.z)
        this.mage.play('Spellcast_Raise', { speed: 1.8, from: 0.2, once: true, fade: 0.1, restart: true }, ['upper'])
        this.castHold = 0.9
      } else if (ev.type === 'portalEnter') {
        this.effects.teleport(p.x, p.z)
        this.mage.root.visible = false
      } else if (ev.type === 'cast') {
        this.mage.play('Spellcast_Shoot', { speed: 1.9, from: 0.25, once: true, fade: 0.05, restart: true }, ['upper'])
        this.castHold = 0.36
      } else if (ev.type === 'explode') {
        this.effects.explode(ev.x, AIM_Y, ev.z)
        const d = Math.hypot(ev.x - this.world.player.x, ev.z - this.world.player.z)
        this.shake = Math.max(this.shake, 0.22 * Math.max(0, 1 - d / 22))
      } else if (ev.type === 'enemyHit') {
        const v = this.enemies.get(ev.id)!
        v.flash = 1
        v.tint = tint
        // Замах важнее вздрагивания: игрок должен видеть, что удар ещё летит.
        const e = this.enemy(ev.id)
        if (!BONY.includes(e.kind)) this.effects.gore(e.x, e.z, !RED.includes(e.kind), false)
        if (e.state === 'stagger') {
          v.actor.play(ANIMS[e.kind].hit, { once: true, speed: 1.7, fade: 0.04, restart: true })
          v.anim = 'hit'
        }
      } else if (ev.type === 'enemyAttack') {
        const v = this.enemies.get(ev.id)!
        const { kind } = this.enemy(ev.id), a = ANIMS[kind]
        const speed = (v.actor.duration(a.attack) * a.hitAt) / TUNING.enemies[kind].windup
        v.actor.play(a.attack, { once: true, speed, fade: 0.08, restart: true })
        v.anim = 'attack'
      } else if (ev.type === 'enemyDead') {
        const v = this.enemies.get(ev.id)!, e = this.enemy(ev.id)
        v.flash = 1
        v.tint = tint
        v.actor.play(ANIMS[e.kind].death, { once: true, speed: 1.6, fade: 0.05 })
        const away = Math.hypot(e.x - p.x, e.z - p.z) || 1
        if (e.kind === 'arachnid') {
          for (let i = 0; i < 3; i++) { this.effects.explode(e.x + Math.sin(i * 2.1), 1 + i * 0.7, e.z + Math.cos(i * 2.1)); this.effects.splinters(e.x, e.z, true) }
          v.field?.shatter()
          this.shake = Math.max(this.shake, 0.9)
        } else if (boss(e.kind)) {
          for (let i = 0; i < 3; i++) this.effects.gore(e.x + Math.sin(i * 2.1) * 1.2, e.z + Math.cos(i * 2.1) * 1.2, true, true, Math.sin(i * 2.1), Math.cos(i * 2.1))
          this.shake = Math.max(this.shake, 0.7)
        }
        if (BONY.includes(e.kind)) this.effects.bones(e.x, e.z)
        else this.effects.gore(e.x, e.z, !RED.includes(e.kind), true, (e.x - p.x) / away, (e.z - p.z) / away)
      } else if (ev.type === 'meteorCast') {
        this.mage.play('Spellcast_Raise', { speed: 2.4, from: 0.35, once: true, fade: 0.08, restart: true }, ['upper'])
        this.castHold = 0.7
      } else if (ev.type === 'meteorLand') {
        this.effects.meteor(ev.x, ev.z, this.world.spells.meteor.radius)
        this.shake = 0.95
      } else if (ev.type === 'chestHit' || ev.type === 'chestBreak') {
        this.effects.splinters(ev.x, ev.z, this.world.level.id === 'ship')
      } else if (ev.type === 'acidHit') {
        this.effects.shotHit(ev.shot, ev.x, AIM_Y, ev.z)
      } else if (ev.type === 'spawn') {
        const e = this.enemy(ev.id)
        this.enemies.set(e.id, this.makeEnemy(e.kind))
        if (this.world.level.id === 'hell') this.effects.summon(e.x, e.z)
        else this.effects.erupt(e.x, e.z)
      } else if (ev.type === 'bury') {
        this.forget(ev.id)
      } else if (ev.type === 'ambush') {
        this.shake = Math.max(this.shake, 0.8)
      } else if (ev.type === 'sourceWake') {
        this.shake = Math.max(this.shake, 0.6)
      } else if (ev.type === 'sourceHit') {
        const v = this.enemies.get(ev.id)!, e = this.enemy(ev.id)
        v.flash = 1
        this.effects.stomp(e.x, e.z, 0.5)
      } else if (ev.type === 'sourceBreak') {
        const e = this.enemy(ev.id)
        this.effects.purify(e.x, e.z)
        this.shake = 0.95
      } else if (ev.type === 'bossShield') {
        const v = this.enemies.get(ev.id)!, e = this.enemy(ev.id)
        v.field?.hit(ev.dx, ev.dz)
        if (ev.broken) { v.field?.shatter(); this.shake = Math.max(this.shake, 0.5) }
        this.effects.shieldHit(e.x + ev.dx * 2.4, e.z + ev.dz * 2.4, ev.broken)
      } else if (ev.type === 'stomp') {
        this.effects.stomp(ev.x, ev.z, TUNING.enemies.arachnid.reach * (this.enemy(ev.id).kind === 'brute' ? 0.75 : 1) + 0.6)
        this.shake = Math.max(this.shake, 0.5)
      } else if (ev.type === 'ventBurst') {
        const { rot } = this.world.level.vents[ev.index], sin = Math.sin(rot), cos = Math.cos(rot), side = Math.random() - 0.5
        this.grates[ev.index].v = new THREE.Vector3(sin * 7 + cos * side * 4, 4, cos * 7 - sin * side * 4)
        for (let i = 0; i < 24; i++) this.effects.steam(ev.x, ev.z, sin, cos, 4)
        this.shake = Math.max(this.shake, 0.3)
        this.vision.surge = 0.9
      } else if (ev.type === 'orbEaten') {
        this.effects.absorb(p.x, p.z, ev.kind)
      } else if (ev.type === 'playerHit') {
        this.shake = Math.max(this.shake, 0.3)
        // Мага дёргает, он вспыхивает красным, а кровь летит от удара.
        this.pain = 0.75
        const dx = p.x - ev.x, dz = p.z - ev.z, d = Math.hypot(dx, dz) || 1
        this.effects.gore(p.x, p.z, false, false, dx / d, dz / d)
        if (this.castHold <= 0 && !p.channel && !p.dead) {
          this.mage.play('Hit_A', { once: true, speed: 2.2, fade: 0.04, restart: true }, ['upper'])
          this.castHold = 0.22
        }
      } else if (ev.type === 'playerDead') {
        this.mage.play('Death_A', { once: true, fade: 0.1 })
      }
    }
  }

  private enemy(id: number) { return this.world.enemies.find((e) => e.id === id)! }

  /** alpha — доля шага симуляции, на которую надо сдвинуть картинку. */
  render(dt: number, alpha: number, pointer: THREE.Vector2, zoom: number) {
    this.time += dt
    const { player: p } = this.world
    const px = p.px + (p.x - p.px) * alpha, pz = p.pz + (p.z - p.pz) * alpha
    this.updateMage(dt, px, pz)
    this.updateCamera(dt, px, pz, pointer, zoom)
    this.founts = []
    for (const e of this.world.enemies) this.updateEnemy(e, this.enemies.get(e.id)!, dt, alpha)
    const lights = this.updateBalls(dt, alpha)
    const gloom = this.world.level.id === 'ship'
    lights.push({ x: px, z: pz, color: PLAYER_GLOW, intensity: gloom ? 0.6 : 0.75, radius: gloom ? 11.5 : 13 }, ...this.founts, ...this.updateFlame(dt), ...this.updateSpits(alpha), ...this.updateMeteors(), ...this.updateLoot(), ...this.updateMagic(dt, px, pz), ...this.effects.lights())

    this.torchClock += dt
    if (this.torchClock > 0.05) {
      this.torchClock = 0
      if (p.poison > 0) this.effects.venom(px, pz)
      if (this.world.level.id === 'jungle' && Math.random() < 0.5) this.effects.firefly(px + (Math.random() - 0.5) * 26, pz + (Math.random() - 0.5) * 26)
      if (this.world.level.id === 'hell') {
        this.effects.cinder(px + (Math.random() - 0.5) * 30, pz + (Math.random() - 0.5) * 30)
        for (const l of this.world.level.pools) if (Math.random() < 0.35 && Math.hypot(l.x - px, l.z - pz) < 28) { const a = Math.random() * 6.3, r = Math.random() * l.r * 0.9; this.effects.cinder(l.x + Math.sin(a) * r, l.z + Math.cos(a) * r) }
      }
      for (const t of this.world.level.torches) {
        if (Math.hypot(t.x - px, t.z - pz) < 30) this.effects.torch(t.x + (t.lx - t.x) * 0.52, TORCH_Y + 0.55, t.z + (t.lz - t.z) * 0.52)
      }
    }
    if ((this.splashClock -= dt) < 0 && Math.hypot(p.vx, p.vz) > 1 && this.world.wet) { this.splashClock = 0.14; this.effects.splash(px, pz) }
    this.updateGrates(dt, px, pz)
    this.updateLamps(dt, px, pz)
    this.effects.update(dt)
    this.vision.update(this.renderer, px, pz, this.time, lights)
    this.composer.render(dt)
  }

  private updateMage(dt: number, x: number, z: number) {
    const p = this.world.player, root = this.mage.root
    root.position.set(x, 0, z)
    root.rotation.y = p.rot
    this.castHold -= dt
    if (this.pain > 0) {
      this.pain = Math.max(0, this.pain - dt * 5)
      for (const { m, base, k } of this.mageMats) { m.emissive.copy(base).lerp(PAIN, this.pain); m.emissiveIntensity = k + (1 - k) * this.pain }
    }
    if (p.channel !== this.channelling) {
      this.channelling = p.channel
      this.staff.visible = !p.channel
    }
    if (p.channel) this.mage.play('2H_Ranged_Aiming', { fade: 0.08 })
    else if (!p.dead) {
      const speed = Math.hypot(p.vx, p.vz)
      let name = 'Idle', rate = 1
      if (speed > 0.8) {
        const rel = angleDelta(p.rot, Math.atan2(p.vx, p.vz)), a = Math.abs(rel)
        name = a < 0.9 ? 'Running_A' : a > 2.3 ? 'Walking_Backwards' : rel > 0 ? 'Running_Strafe_Left' : 'Running_Strafe_Right'
        rate = (speed / TUNING.player.speed) * (name === 'Walking_Backwards' ? 1.9 : 1.25)
      }
      this.mage.play(name, { speed: rate }, this.castHold > 0 ? ['lower'] : ['upper', 'lower'])
    }
    this.mage.mixer.update(dt)
  }

  /** Поворот камеры прямо сейчас, с учётом плавного разворота. */
  get heading() { return this.yawNow }

  toggleYaw() { this.yaw = this.yaw ? 0 : DIAGONAL }

  private updateCamera(dt: number, x: number, z: number, pointer: THREE.Vector2, zoom: number) {
    // Камера чуть выглядывает в сторону прицела.
    const k = 1 - Math.exp(-dt * 7)
    this.yawNow += (this.yaw - this.yawNow) * k
    const c = Math.cos(this.yawNow), n = Math.sin(this.yawNow)
    const ax = pointer.x * 2.6, az = -pointer.y * 2
    this.focus.x += (x + ax * c + az * n - this.focus.x) * k
    this.focus.z += (z - ax * n + az * c - this.focus.z) * k
    this.shake *= Math.exp(-dt * 9)
    const s = this.shake, t = this.time * 55
    this.bob.set(Math.sin(t) * s, 0, Math.cos(t * 1.3) * s)
    const d = DISTANCE * zoom
    this.camera.position.set(this.focus.x + Math.cos(PITCH) * d * n, Math.sin(PITCH) * d, this.focus.z + Math.cos(PITCH) * d * c).add(this.bob)
    this.camera.lookAt(this.focus.x + this.bob.x, 0.6, this.focus.z + this.bob.z)
    this.camera.updateMatrixWorld()
    this.sun.target.position.set(this.focus.x, 0, this.focus.z)
    this.sun.position.set(this.focus.x + 5, 30, this.focus.z + 7)
  }

  /** Источник: спит, пылает, очищен или исчерпан — от этого зависит его свет. */
  private updateSource(e: Enemy, v: EnemyView, dt: number) {
    const { player: p, level } = this.world, shrine = this.world.obelisks.find((o) => o.x === e.x && o.z === e.z)
    const mood: FountMood = e.state === 'dead' ? (shrine && !shrine.used ? 'pure' : 'spent') : e.state === 'active' ? 'active' : 'dormant'
    const root = v.actor.root, d = Math.hypot(e.x - p.x, e.z - p.z)
    v.flash = Math.max(0, v.flash - dt * 6)
    root.position.set(e.x, 0, e.z)
    ;(v.actor as Fount).glow(mood, this.time, dt, v.flash)
    root.visible = d < 45
    if (root.visible !== (root.parent !== null)) { if (root.visible) this.scene.add(root, v.bar); else this.scene.remove(root, v.bar) }
    v.bar.visible = mood === 'active' && level.grid.lineOfSight(p.x, p.z, e.x, e.z)
    this.updateBar(e, v, e.x, e.z)
    if (d > 38 || mood === 'spent') return
    if (mood === 'active' && Math.random() < dt * 60) this.effects.fount(e.x, e.z)
    if (mood === 'pure' && Math.random() < dt * 16) this.effects.rune(e.x, e.z)
    this.founts.push({ x: e.x, z: e.z, color: mood === 'pure' ? RUNE_LIGHT : HELL_LIGHT, intensity: { active: 2.8 + 0.7 * Math.sin(this.time * 6) ** 2, pure: 2.2, dormant: 0.9 }[mood], radius: mood === 'active' ? 17 : 13 })
  }

  private updateBar(e: Enemy, v: EnemyView, x: number, z: number) {
    if (!v.bar.visible) return
    v.bar.position.set(x, ANIMS[e.kind].barY, z)
    v.bar.quaternion.copy(this.camera.quaternion)
    const fit = (m: THREE.Mesh, f: number) => { m.scale.x = Math.max(0.0001, f); m.position.x = -0.61 * (1 - f) }
    fit(v.fill, e.hp / TUNING.enemies[e.kind].hp)
    if (v.armor) fit(v.armor, e.shield / TUNING.arachnid.shield)
  }

  private updateEnemy(e: Enemy, v: EnemyView, dt: number, alpha: number) {
    if (e.kind === 'source') { this.updateSource(e, v, dt); return }
    const { player: p, level } = this.world
    const x = e.px + (e.x - e.px) * alpha, z = e.pz + (e.z - e.pz) * alpha
    const root = v.actor.root
    const dead = e.state === 'dead', a = ANIMS[e.kind], T = TUNING.enemies[e.kind]
    if (dead) v.deadFor += dt
    // Полностью скрытых не рисуем: точную границу тени обрезает шейдер.
    const los = (ox: number, oz: number) => level.grid.lineOfSight(p.x, p.z, x + ox, z + oz)
    root.visible = e.state !== 'hidden' && !(T.loot && v.deadFor > (boss(e.kind) ? 2.4 : 1.3)) && Math.hypot(x - p.x, z - p.z) < 40 && (los(0, 0) || los(1, 0) || los(-1, 0) || los(0, 1) || los(0, -1))
    // Тело гоблина уходит под пол, уступая место сундуку.
    // Прыжок летит дугой.
    const arc = e.state === 'leap' ? Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - e.timer / e.span))) * (0.5 + e.span * 1.6) : 0
    // Выводок источника сам уходит в землю, а бес из неё вырастает.
    const sunk = e.spring >= 0 ? Math.max(0, v.deadFor - 5) * 0.8 : 0, rising = e.state === 'rise' && e.kind !== 'knight' ? (e.timer / TUNING.source.rise) * 1.9 : 0
    root.position.set(x, arc - sunk - rising + (T.loot ? -Math.max(0, v.deadFor - 0.45) * 2 : 0), z)
    root.rotation.y = e.rot

    if (!dead) {
      let name = v.anim, speed = 1
      if (e.state === 'chase' || e.state === 'stalk') { name = a.run; speed = e.burn > 0 ? 0.6 : 1.05 }
      else if (e.state === 'wander') name = a.walk
      else if (e.state === 'crouch' || e.state === 'leap' || e.state === 'burst') name = e.state
      else if (e.state === 'rise') { if (e.kind === 'knight') { name = RISE; speed = v.actor.duration(RISE) / TUNING.source.rise } else name = a.idle }
      else if (e.state === 'idle' || e.state === 'notice' || e.state === 'lurk' || ((e.kind === 'xeno' || e.kind === 'brute') && e.state === 'recover' && v.anim === 'leap')) name = a.idle
      // Стрелки переступают и между выстрелами.
      else if ((e.kind === 'spitter' || e.kind === 'arachnid' || e.kind === 'gorgon') && e.state === 'recover' && e.timer < T.recover - 0.35) name = a.walk
      else if (e.kind === 'imp' && e.state === 'recover' && e.timer < T.recover - 0.4) name = a.run
      if (name !== v.anim || e.state === 'chase') { v.actor.play(name, { speed }); v.anim = name }
    }
    // Скрытых убираем из сцены совсем: иначе движок каждый кадр пересчитывает кости всей толпы.
    if (root.visible !== (root.parent !== null)) { if (root.visible) this.scene.add(root, v.bar); else this.scene.remove(root, v.bar) }
    if (dead ? v.deadFor < 2.5 : root.visible) v.actor.update(dt)

    if (v.field) {
      if (v.field.mesh.visible === false && e.shield > 0) v.field.raise()
      v.field.update(dt, this.time, x, z, dead ? 0 : e.shield / TUNING.arachnid.shield)
      if (!root.visible) v.field.mesh.visible = false
    }
    if (e.kind === 'imp' && e.state === 'windup' && root.visible && Math.random() < dt * 90) {
      const s = Math.sin(e.rot), c = Math.cos(e.rot)
      this.effects.handful(x + c * -0.55 - s * 0.1, 2.2, z + s * 0.55 - c * 0.1)
    }
    if (e.burn > 0) { v.flash = 0.55 + Math.random() * 0.3; v.tint = FIRE_LIGHT }
    if (v.flash > 0) {
      v.flash = Math.max(0, v.flash - dt * 6)
      for (const { m, base, k } of v.mats) { m.emissive.copy(base).lerp(v.tint, v.flash * 0.8); m.emissiveIntensity = k + v.flash * 1.2 }
    }
    // У мини-босса полоски видны всегда, у остальных — когда ранены.
    v.bar.visible = !absent(e) && (boss(e.kind) || e.hp < T.hp) && level.grid.lineOfSight(p.x, p.z, x, z)
    this.updateBar(e, v, x, z)
  }

  /** Огонь из обеих ладоней и свет вдоль струи. */
  private updateFlame(dt: number): LightSpec[] {
    const p = this.world.player, F = this.world.spells.flame, { grid } = this.world.level
    if (!p.channel) return []
    this.mage.root.updateWorldMatrix(true, true)
    const reach = (a: number) => grid.raycast(p.x, p.z, Math.sin(a), Math.cos(a), F.range + 2)
    this.effects.flame(this.hands.map((h) => h.getWorldPosition(new THREE.Vector3())), p.rot, F.range, F.spread * 1.6, dt, reach)
    this.shake = Math.max(this.shake, 0.05)
    const len = Math.min(F.range, reach(p.rot) - 0.4), flicker = 0.85 + Math.random() * 0.3
    return [0.18, 0.5, 0.85].map((k) => ({ x: p.x + Math.sin(p.rot) * len * k, z: p.z + Math.cos(p.rot) * len * k, color: FIRE_LIGHT, intensity: 1.7 * flicker, radius: 9 }))
  }

  /** Щиты, кристаллы маны, обелиски и портал. */
  private updateMagic(dt: number, px: number, pz: number): LightSpec[] {
    const { player: p, crystals, draining, level } = this.world, lights: LightSpec[] = []
    this.field.update(dt, this.time, px, pz, p.dead ? 0 : p.shield / this.world.spells.shield.capacity)
    if (p.shield > 0) lights.push({ x: px, z: pz, color: MANA_LIGHT, intensity: 0.5, radius: 7 })

    this.crystals.forEach((c, i) => {
      const k = crystals[i].charge / TUNING.crystal.charge, pulse = i === draining ? 0.75 + 0.5 * Math.sin(this.time * 22) : 1 + 0.12 * Math.sin(this.time * 2 + i)
      c.glow(k * pulse)
      if (Math.hypot(c.x - px, c.z - pz) < 36) lights.push({ x: c.x, z: c.z, color: MANA_LIGHT, intensity: (0.25 + 1.7 * k * pulse) * (level.id === 'ship' ? 0.5 : 1), radius: 9 })
    })
    this.obelisks.forEach((o, i) => {
      const { used } = this.world.obelisks[i]
      o.k = Math.max(0, Math.min(1, o.k + (used ? -dt : dt)))
      o.glow(o.k, this.time)
      if (Math.hypot(o.x - px, o.z - pz) > 38 || o.k === 0) return
      lights.push({ x: o.x, z: o.z, color: RUNE_LIGHT, intensity: (2 + 0.3 * Math.sin(this.time * 2.4)) * o.k, radius: 12 })
      if (!used && Math.random() < dt * 14) this.effects.rune(o.x, o.z)
    })
    if (draining >= 0) {
      const c = this.crystals[draining]
      for (this.drainDebt += dt * 70; this.drainDebt >= 1; this.drainDebt--) this.effects.drain(c.x, c.z, px, pz)
    }

    for (const [portal, shown] of [[this.world.portal, this.portal], [this.world.gate, this.gate]] as const) {
      const near = !!portal && Math.hypot(portal.x - px, portal.z - pz) < 40
      const seen = near && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => level.grid.lineOfSight(p.x, p.z, portal.x + a, portal.z + b))
      shown.update(portal, this.time, this.yawNow, seen)
      if (!portal || !near) continue
      if (Math.random() < dt * 40) this.effects.portal(portal.x, portal.z)
      lights.push({ x: portal.x, z: portal.z, color: PORTAL_LIGHT, intensity: 2.4 * Math.min(1, portal.t) + 0.2 * Math.sin(this.time * 9), radius: 12 })
    }
    return lights
  }

  private updateMeteors(): LightSpec[] {
    const M = this.world.spells.meteor, live = this.world.meteors
    for (const m of live) {
      let v = this.meteors.get(m.id)
      if (!v) {
        v = makeMeteorMesh(M.radius)
        v.mark.position.x = m.x; v.mark.position.z = m.z
        this.meteors.set(m.id, v)
        this.scene.add(v.rock, v.mark)
      }
      const k = Math.min(1, m.t / M.delay)
      // Летит из-за верхнего края экрана, разгоняясь.
      const h = 1 - k * k, away = h * 7
      const x = m.x - Math.sin(this.yawNow) * away, y = 0.7 + h * 17, z = m.z - Math.cos(this.yawNow) * away
      v.rock.position.set(x, y, z)
      v.rock.rotation.set(this.time * 5, this.time * 3, 0)
      v.fill.scale.setScalar(Math.max(0.01, M.radius * k))
      this.effects.meteorTrail(x, y + 0.6, z)
    }
    for (const [id, v] of this.meteors) if (!live.some((m) => m.id === id)) { this.scene.remove(v.rock, v.mark); this.meteors.delete(id) }
    return live.map((m) => ({ x: m.x, z: m.z, color: FIRE_LIGHT, intensity: 0.4 + 4 * (m.t / M.delay) ** 3, radius: 14 }))
  }

  /** Где точка мира видна на экране, в пикселях. */
  toScreen(x: number, y: number, z: number) {
    const p = new THREE.Vector3(x, y, z).project(this.camera)
    return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }
  }

  private updateLoot(): LightSpec[] {
    const { chests, orbs } = this.world
    for (const c of chests) {
      let o = this.chests.get(c.id)
      if (!o) {
        o = this.world.level.id === 'ship' ? makeSpaceChest() : this.assets.props.get('chest_gold')!.clone()
        o.position.set(c.x, 0, c.z)
        o.rotation.y = this.yaw
        this.chests.set(c.id, o)
        this.scene.add(o)
      }
      // Сундук вырастает из пола с лёгким отскоком, а повреждённый дрожит.
      const k = Math.min(1, Math.max(0, (c.t - 0.35) / 0.4))
      const hurt = c.hp < TUNING.loot.chestHp ? Math.sin(this.time * 38) * 0.02 : 0
      o.scale.setScalar(Math.max(0.001, k + Math.sin(k * Math.PI) * 0.25))
      o.rotation.z = hurt
    }
    for (const [id, o] of this.chests) if (!chests.some((c) => c.id === id)) { this.scene.remove(o); this.chests.delete(id) }
    for (const b of orbs) {
      let o = this.orbs.get(b.id)
      if (!o) { o = makeOrbMesh(b.kind); this.orbs.set(b.id, o); this.scene.add(o) }
      const k = Math.min(1, b.t / 0.4)
      o.position.set(b.x, 0.5 + k * 0.6 + Math.sin(this.time * 3 + b.id) * 0.12, b.z)
      o.rotation.set(this.time, this.time * 1.7, 0)
      o.scale.setScalar(k * (1 + Math.sin(this.time * 6) * 0.08))
    }
    for (const [id, o] of this.orbs) if (!orbs.some((b) => b.id === id)) { this.scene.remove(o); this.orbs.delete(id) }
    return orbs.map((b) => ({ x: b.x, z: b.z, color: orbLight(b.kind), intensity: 0.9 + Math.sin(this.time * 6) * 0.15, radius: 7 }))
  }

  private updateSpits(alpha: number): LightSpec[] {
    const { spits } = this.world, lights: LightSpec[] = []
    for (const s of spits) {
      let o = this.spits.get(s.id)
      if (!o) { o = makeShotMesh(s.shot); this.spits.set(s.id, o); this.scene.add(o) }
      const x = s.px + (s.x - s.px) * alpha, z = s.pz + (s.z - s.pz) * alpha
      // Стрелы вылетают из пасти горгоны и снижаются к герою.
      const y = AIM_Y + (s.shot === 'arrow' ? 1.9 * Math.max(0, 1 - (SHOTS.arrow.life - s.life) / 0.35) : 0)
      o.position.set(x, y, z)
      if (s.shot === 'plasma' || s.shot === 'arrow') o.rotation.y = Math.atan2(s.dx, s.dz)
      else o.rotation.set(this.time * 7, this.time * 5, 0)
      if (s.shot !== 'arrow') o.scale.setScalar(1 + Math.sin(this.time * 30 + s.id) * 0.12)
      this.effects.shotTrail(s.shot, x, y, z)
      // Свет от каждого заряда считать дорого: у очереди светится каждый третий, и не больше десяти сразу.
      if (lights.length < 10 && ((s.shot !== 'plasma' && s.shot !== 'arrow') || s.id % 3 === 0)) lights.push({ x, z, color: SHOT_LIGHT[s.shot], intensity: s.shot === 'arrow' ? 0.9 : 1.8, radius: 8 })
    }
    for (const [id, o] of this.spits) if (!spits.some((s) => s.id === id)) { this.scene.remove(o); this.spits.delete(id) }
    return lights
  }

  /** Из целых шахт сочится пар, а выбитые решётки отлетают и остаются на полу. */
  private updateGrates(dt: number, px: number, pz: number) {
    const lairs = new Set(this.world.enemies.filter((e) => e.state === 'hidden').map((e) => e.vent))
    this.grates.forEach(({ mesh, eyes, v }, i) => {
      const { x, z, rot } = this.world.level.vents[i], o = mesh.position
      // Из обитаемой шахты изредка кто-то смотрит.
      eyes.visible = lairs.has(i) && Math.sin(this.time * 0.7 + i * 2.1) > 0.45 && Math.sin(this.time * 2.9 + i) > -0.9 && Math.hypot(x - px, z - pz) < 24
      if (!v) { if (Math.random() < dt * 5 && Math.hypot(x - px, z - pz) < 26) this.effects.steam(x, z, Math.sin(rot), Math.cos(rot)); return }
      if (v.lengthSq() === 0) return
      o.addScaledVector(v, dt)
      v.y -= 22 * dt
      mesh.rotation.x = Math.min(Math.PI / 2, mesh.rotation.x + dt * 6)
      // Дальше стены не улетит.
      if (this.world.level.grid.lineOfSight(x + Math.sin(rot) * 0.5, z + Math.cos(rot) * 0.5, o.x, o.z)) { if (o.y < 0.02 && v.y < 0) { o.y = 0.02; mesh.rotation.x = Math.PI / 2; v.set(0, 0, 0) } } else { v.x = 0; v.z = 0; if (o.y < 0.02) v.set(0, 0, 0) }
    })
  }

  /** Неисправные лампы: трубка гаснет и вспыхивает вместе со светом, иногда искрит. */
  private updateLamps(dt: number, px: number, pz: number) {
    this.vision.surge = Math.max(0, this.vision.surge - dt)
    for (const { mesh, lamp } of (this.place?.userData.flicker ?? []) as Flicker[]) {
      const on = brokenLight(this.time, lamp) > 0.5
      if (on && !mesh.visible && Math.random() < 0.06 && Math.hypot(lamp.x - px, lamp.z - pz) < 26) this.effects.short(lamp.x, 2.2, lamp.z)
      mesh.visible = on
    }
  }

  private updateBalls(dt: number, alpha: number): LightSpec[] {
    const lights: LightSpec[] = []
    const alive = new Set<number>()
    for (const f of this.world.fireballs) {
      alive.add(f.id)
      let b = this.balls.get(f.id)
      if (!b) { b = makeFireballMesh(); this.balls.set(f.id, b); this.scene.add(b) }
      const x = f.px + (f.x - f.px) * alpha, z = f.pz + (f.z - f.pz) * alpha
      b.position.set(x, AIM_Y, z)
      b.rotation.set(this.time * 9, this.time * 13, 0)
      b.scale.setScalar(this.world.power * Math.sqrt(this.world.spells.fireball.damage / TUNING.fireball.damage))
      const n = Math.random() < dt * 90 - 1 ? 2 : 1
      for (let i = 0; i < n; i++) this.effects.trail(x - f.dx * 0.3 * (i + 1), AIM_Y, z - f.dz * 0.3 * (i + 1))
      lights.push({ x, z, color: FIRE_LIGHT, intensity: 3.6, radius: 12 })
    }
    for (const [id, b] of this.balls) if (!alive.has(id)) { this.scene.remove(b); this.balls.delete(id) }
    return lights
  }
}

// Полоски здоровья рисуются без общего света, но тоже подчиняются полю зрения.
withVision(BAR_BACK, 'actor')
withVision(BAR_FILL, 'actor')
withVision(BAR_SHIELD, 'actor')
