import * as THREE from 'three'
import { TUNING, type OrbKind, Shot } from '../sim/world.ts'
import { Blasts, FACE } from './blast.ts'
import { withVision } from './materials.ts'
import { PPM, snap, snapY } from './pixel.ts'
import type { LightSpec } from './vision.ts'

interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  life: number; max: number; size: number; grow: number; drag: number; gravity: number; spin: number; from: THREE.Color; to: THREE.Color
}

const MAX = 4200
const MAX_STAINS = 500
/** Крупнее стольких пикселей частица — кружок, мельче — квадратик. */
const ROUND = 4
const HOT = new THREE.Color(5, 1.9, 0.3)
const FIRE = new THREE.Color(3, 0.55, 0.04)
const EMBER = new THREE.Color(0.5, 0.06, 0.01)
const SMOKE = new THREE.Color(0.05, 0.045, 0.05)
const BONE = new THREE.Color(0.55, 0.5, 0.4)
const STONE = new THREE.Color(0.09, 0.075, 0.065)
const WOOD = new THREE.Color(0.32, 0.12, 0.05)
const GOLD = new THREE.Color(1.1, 0.65, 0.12)
const RUNE = new THREE.Color(2.2, 0.9, 4.2)
const DUSK = new THREE.Color(0.2, 0.02, 0.5)
/** Цвета сфер: ядро, оболочка и свет вокруг. */
const ORBS: Record<OrbKind, { core: THREE.Color; shell: THREE.Color; light: THREE.Color }> = {
  fire: { core: new THREE.Color(2, 0.12, 0.6), shell: new THREE.Color(1.6, 0.2, 0.7), light: new THREE.Color(1, 0.3, 0.55) },
  mana: { core: new THREE.Color(0.12, 0.6, 2.4), shell: new THREE.Color(0.15, 0.6, 2), light: new THREE.Color(0.3, 0.55, 1) },
  regen: { core: new THREE.Color(2, 1.1, 0.06), shell: new THREE.Color(1.5, 0.9, 0.08), light: new THREE.Color(1, 0.75, 0.25) },
  life: { core: new THREE.Color(0.25, 2.4, 0.25), shell: new THREE.Color(0.02, 0.5, 0.04), light: new THREE.Color(0.25, 1, 0.3) },
}
const MANA = new THREE.Color(0.5, 1.6, 4.5)
const DEEP = new THREE.Color(0.02, 0.06, 0.5)
const BOLT = new THREE.Color(1.6, 2.6, 6), GLOW = new THREE.Color(0.06, 0.24, 1)
const VENOM = new THREE.Color(0.5, 1.6, 0.1)
const ICHOR = new THREE.Color(0.05, 0.2, 0.05)
const SPARK = new THREE.Color(4, 2.6, 1.1)
const PLASMA = new THREE.Color(3.6, 0.5, 2.8)
const PLASMA_DARK = new THREE.Color(0.3, 0.02, 0.35)
const HELL = new THREE.Color(4, 0.7, 0.08)
const SOIL = new THREE.Color(0.13, 0.075, 0.035)
const TURF = new THREE.Color(0.07, 0.13, 0.03)
const WATER = new THREE.Color(0.35, 0.6, 0.62)
const SLIME = new THREE.Color(0.22, 0.6, 0.04)
const STEAM = new THREE.Color(0.32, 0.36, 0.4)
const METAL = new THREE.Color(0.25, 0.3, 0.38)
const ACID_LIGHT = new THREE.Color(0.5, 1, 0.15)
const HELL_LIGHT = new THREE.Color(1, 0.36, 0.12)
export const SHOT_LIGHT: Record<Shot, THREE.Color> = { bauble: new THREE.Color(1, 0.75, 0.35), acid: ACID_LIGHT, fire: HELL_LIGHT, plasma: new THREE.Color(1, 0.25, 0.8), arrow: new THREE.Color(0.55, 1, 0.25), bullet: new THREE.Color(1, 0.2, 0.14), shell: new THREE.Color(1, 0.42, 0.24), spine: new THREE.Color(0.6, 1, 0.25) }
/** Блёстки и обрывки подарочной бумаги. */
const TINSEL = new THREE.Color(3, 2, 0.7), CONFETTI = [new THREE.Color(0.7, 0.04, 0.05), new THREE.Color(0.05, 0.5, 0.14), new THREE.Color(0.08, 0.2, 0.8), new THREE.Color(0.75, 0.78, 0.85)]
const TRACER = new THREE.Color(4, 0.5, 0.32), TRACER_DARK = new THREE.Color(0.4, 0.02, 0.05)
const BANE = new THREE.Color(1.2, 2.6, 0.4), BANE_DARK = new THREE.Color(0.1, 0.4, 0.04)
const BLOOD = new THREE.Color(0.32, 0.01, 0.01)
export const BOLT_LIGHT = new THREE.Color(0.55, 0.72, 1)
export const FIRE_LIGHT = new THREE.Color(1, 0.48, 0.16)
export const orbLight = (kind: OrbKind) => ORBS[kind].light
export const RUNE_LIGHT = new THREE.Color(0.62, 0.34, 1)
const RING = new THREE.RingGeometry(0.92, 1, 56).rotateX(-Math.PI / 2)
const DISC = new THREE.CircleGeometry(1, 11).rotateX(-Math.PI / 2)

const MAX_LINKS = 700
const BOLT_TIME = 0.42
interface Bolt { points: THREE.Vector3[]; t: number; next: number; links: { a: THREE.Vector3; b: THREE.Vector3; w: number; from: number }[] }

/** Частицы — квадратики и кружки из целых пикселей, лицом к камере: две отрисовки на всех. */
export class Effects {
  readonly group = new THREE.Group()
  private parts: Particle[] = []
  private dots: THREE.InstancedMesh
  private discs: THREE.InstancedMesh
  private blasts = new Blasts()
  private flashes: { x: number; z: number; t: number; power: number; color: THREE.Color }[] = []
  private rings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number; life: number; size: number }[] = []
  private scorches: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number }[] = []
  private flameDebt = 0
  private bolts: Bolt[] = []
  /** Пятна крови на полу: самые старые уступают место новым. */
  private stains: THREE.InstancedMesh
  private stainNext = 0
  private fresh: { i: number; x: number; z: number; size: number; turn: number; t: number }[] = []
  /** Молния: белая жила в пиксель и синяя кайма вокруг. */
  private wires: [THREE.BufferGeometry, THREE.BufferGeometry]
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private c = new THREE.Color()

  constructor() {
    const paint = withVision(new THREE.MeshBasicMaterial(), 'actor'), pool = (geo: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geo, paint, MAX)
      mesh.setColorAt(0, HOT)
      mesh.count = 0
      mesh.frustumCulled = false
      return mesh
    }
    this.dots = pool(new THREE.PlaneGeometry(1 / PPM, 1 / PPM))
    this.discs = pool(new THREE.CircleGeometry(0.5 / PPM, 14))
    const wire = (color: THREE.Color, shifts: [number, number][]) => {
      const geo = new THREE.BufferGeometry(), mat = withVision(new THREE.LineBasicMaterial({ color }), 'actor')
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_LINKS * 6), 3).setUsage(THREE.DynamicDrawUsage))
      geo.setDrawRange(0, 0)
      for (const [x, y] of shifts) {
        const line = new THREE.LineSegments(geo, mat)
        line.position.set(x / PPM, y / PPM, color === GLOW ? -0.05 : 0).applyQuaternion(FACE)
        line.frustumCulled = false
        this.group.add(line)
      }
      return geo
    }
    this.wires = [wire(BOLT, [[0, 0]]), wire(GLOW, [[1, 0], [-1, 0], [0, 1], [0, -1]])]
    const blot = new THREE.CircleGeometry(1, 13).rotateX(-Math.PI / 2), bp = blot.attributes.position
    for (let i = 1; i < bp.count; i++) { const k = 0.6 + 0.45 * Math.abs(Math.sin(i * 2.7)); bp.setXYZ(i, bp.getX(i) * k, 0, bp.getZ(i) * k) }
    // Первая и последняя точки обода совпадают — иначе в пятне будет щель.
    bp.setXYZ(bp.count - 1, bp.getX(1), 0, bp.getZ(1))
    this.stains = new THREE.InstancedMesh(blot, withVision(new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), 'world'), MAX_STAINS)
    this.stains.setColorAt(0, BLOOD)
    this.stains.count = 0
    this.stains.frustumCulled = false
    this.group.add(this.dots, this.discs, this.stains, this.blasts.group)
  }

  clear() {
    this.parts = []; this.flashes = []; this.bolts = []; this.blasts.clear()
    this.stains.count = 0; this.stainNext = 0; this.fresh = []
    for (const r of [...this.rings, ...this.scorches]) this.group.remove(r.mesh)
    this.rings = []; this.scorches = []
  }

  private emit(p: Partial<Particle> & { x: number; y: number; z: number; max: number; size: number; from: THREE.Color; to: THREE.Color }) {
    if (this.parts.length >= MAX) return
    this.parts.push({ vx: 0, vy: 0, vz: 0, life: p.max, grow: 0, drag: 0, gravity: 0, spin: Math.random() * 6, ...p })
  }

  torch(x: number, y: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.16
    this.emit({ x: x + r(), y, z: z + r(), vx: r(), vy: 1.1 + Math.random() * 0.6, vz: r(), max: 0.45 + Math.random() * 0.25, size: 0.16 + Math.random() * 0.08, from: HOT, to: EMBER })
  }

  trail(x: number, y: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.3
    this.emit({ x: x + r(), y: y + r(), z: z + r(), vx: r() * 3, vy: 0.4 + r() * 2, vz: r() * 3, max: 0.25 + Math.random() * 0.25, size: 0.15 + Math.random() * 0.16, from: FIRE, to: EMBER })
  }

  explode(x: number, y: number, z: number) {
    this.flashes.push({ x, z, t: 0, power: 0.5, color: FIRE_LIGHT })
    this.blasts.add('small', x, y, z)
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, up = Math.random(), v = 3 + Math.random() * 8
      this.emit({ x, y, z, vx: Math.cos(a) * v, vy: up * 5 - 0.5, vz: Math.sin(a) * v, max: 0.3 + Math.random() * 0.45, size: 0.14 + Math.random() * 0.34, drag: 5, gravity: 3, from: i % 3 ? FIRE : HOT, to: EMBER })
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2
      this.emit({ x: x + Math.cos(a) * 0.4, y, z: z + Math.sin(a) * 0.4, vx: Math.cos(a), vy: 1 + Math.random(), vz: Math.sin(a), max: 0.6 + Math.random() * 0.5, size: 0.12 + Math.random() * 0.14, drag: 1, from: SMOKE, to: SMOKE })
    }
  }

  bones(x: number, z: number) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 3.5
      this.emit({ x, y: 0.8 + Math.random(), z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 3, vz: Math.sin(a) * v, max: 0.7 + Math.random() * 0.4, size: 0.06 + Math.random() * 0.09, drag: 1, gravity: 14, from: BONE, to: BONE })
    }
  }

  /** Струя из ладони: частицы летят вперёд, раздуваясь, и гаснут у стены или на пределе дальности. */
  flame(hands: THREE.Vector3[], rot: number, range: number, spread: number, dt: number, reach: (angle: number) => number) {
    this.flameDebt += dt * 560
    for (; this.flameDebt >= 1; this.flameDebt--) {
      const h = hands[Math.floor(Math.random() * hands.length)]
      const a = rot + (Math.random() + Math.random() - 1) * spread, v = 17 + Math.random() * 5
      const dist = Math.min(range, reach(a)) * (0.75 + Math.random() * 0.25)
      const q = Math.random() * 0.5
      this.emit({
        x: h.x + Math.sin(a) * q, y: h.y + (Math.random() - 0.5) * 0.12, z: h.z + Math.cos(a) * q,
        vx: Math.sin(a) * v, vy: (Math.random() - 0.35) * 1.4, vz: Math.cos(a) * v,
        max: Math.max(0.05, dist / v), size: 0.12 + Math.random() * 0.08, grow: 3.4, from: Math.random() < 0.3 ? HOT : FIRE, to: EMBER,
      })
    }
  }

  /** Хвост падающего метеора. */
  meteorTrail(x: number, y: number, z: number) {
    for (let i = 0; i < 4; i++) {
      const r = () => (Math.random() - 0.5) * 1.5
      this.emit({ x: x + r(), y: y + r(), z: z + r(), vx: r(), vy: 3 + Math.random() * 4, vz: r(), max: 0.3 + Math.random() * 0.35, size: 0.25 + Math.random() * 0.3, from: i ? FIRE : HOT, to: EMBER })
    }
  }

  meteor(x: number, z: number, radius: number) {
    this.flashes.push({ x, z, t: 0, power: 2.4, color: FIRE_LIGHT })
    this.blasts.add('huge', x, 0.9, z)
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 17
      this.emit({ x, y: 0.5, z, vx: Math.cos(a) * v, vy: Math.random() * 9, vz: Math.sin(a) * v, max: 0.35 + Math.random() * 0.65, size: 0.2 + Math.random() * 0.45, drag: 3.6, gravity: 5, from: i % 3 ? FIRE : HOT, to: EMBER })
    }
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 8
      this.emit({ x, y: 0.4, z, vx: Math.cos(a) * v, vy: 5 + Math.random() * 8, vz: Math.sin(a) * v, max: 0.9 + Math.random() * 0.7, size: 0.1 + Math.random() * 0.22, drag: 0.6, gravity: 20, from: STONE, to: STONE })
    }
    this.ring(x, z, radius * 1.25, FIRE)
    const scorch = new THREE.Mesh(DISC, withVision(new THREE.MeshBasicMaterial({ color: 0x050302, transparent: true, depthWrite: false }), 'world'))
    scorch.position.set(x, 0.05 + Math.random() * 0.01, z)
    scorch.rotation.y = Math.random() * 6
    scorch.scale.setScalar(radius * 0.72)
    this.scorches.push({ mesh: scorch, t: 0 })
    this.group.add(scorch)
  }

  /** Кольцо, разбегающееся по полу. */
  private ring(x: number, z: number, size: number, color: THREE.Color) {
    const mesh = new THREE.Mesh(RING, withVision(new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor'))
    mesh.position.set(x, 0.25, z)
    this.rings.push({ mesh, t: 0, life: 0.5, size })
    this.group.add(mesh)
  }

  /** Ударная волна улучшенного телепорта. */
  wave(x: number, z: number, radius: number) {
    this.ring(x, z, radius, MANA)
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2
      this.emit({ x, y: 0.4, z, vx: Math.cos(a) * radius * 5, vy: 1 + Math.random() * 2, vz: Math.sin(a) * radius * 5, max: 0.3 + Math.random() * 0.15, size: 0.12 + Math.random() * 0.1, drag: 3, from: MANA, to: DEEP })
    }
  }

  /** Огоньки, поднимающиеся от действующего обелиска. */
  rune(x: number, z: number) {
    const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 0.9
    this.emit({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vy: 0.8 + Math.random() * 1.2, max: 1 + Math.random() * 0.8, size: 0.04 + Math.random() * 0.06, from: RUNE, to: DUSK })
  }

  /** Искры, поднимающиеся над навыком. */
  glint(x: number, z: number, color: THREE.Color) {
    const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 0.6
    this.emit({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vy: 1 + Math.random() * 1.4, max: 0.8 + Math.random() * 0.7, size: 0.04 + Math.random() * 0.06, from: color, to: DUSK })
  }

  /** Навык вошёл в героя. */
  learn(x: number, z: number, color: THREE.Color) {
    this.flashes.push({ x, z, t: 0, power: 0.8, color })
    this.ring(x, z, 2.6, color)
    for (let i = 0; i < 30; i++) this.glint(x, z, color)
  }

  /** Сила обелиска перетекает к герою. */
  upgrade(fromX: number, fromZ: number, x: number, z: number) {
    this.flashes.push({ x, z, t: 0, power: 1.3, color: RUNE_LIGHT })
    this.ring(x, z, 3.2, RUNE)
    for (let i = 0; i < 90; i++) {
      const life = 0.35 + Math.random() * 0.5, y = 0.6 + Math.random() * 3
      this.emit({ x: fromX + (Math.random() - 0.5) * 0.8, y, z: fromZ + (Math.random() - 0.5) * 0.8, vx: (x - fromX) / life, vy: (1.2 - y) / life, vz: (z - fromZ) / life, max: life, size: 0.07 + Math.random() * 0.1, from: RUNE, to: DUSK })
    }
    this.sparks(x, 1.2, z, 40, RUNE, 6, DUSK)
  }

  /** Цепная молния: первая точка — рука мага, остальные — цели по порядку. */
  lightning(points: { x: number; z: number }[]) {
    this.bolts.push({ points: points.map((p, i) => new THREE.Vector3(p.x, i ? 1.2 : 1.7, p.z)), t: 0, next: 0, links: [] })
    points.slice(1).forEach((p, i) => {
      this.flashes.push({ x: p.x, z: p.z, t: 0, power: i ? 0.55 : 0.8, color: BOLT_LIGHT })
      this.sparks(p.x, 1.2, p.z, 16, MANA, 7)
    })
  }

  /** Короткий разряд из шаровой молнии. */
  zap(x: number, y: number, z: number, toX: number, toY: number, toZ: number) {
    this.bolts.push({ points: [new THREE.Vector3(x, y, z), new THREE.Vector3(toX, toY, toZ)], t: BOLT_TIME * 0.55, next: 0, links: [] })
    this.sparks(toX, toY, toZ, 3, MANA, 4)
  }

  globeEnd(x: number, z: number, size: number) {
    this.flashes.push({ x, z, t: 0, power: 0.5 + size, color: BOLT_LIGHT })
    this.ring(x, z, 1.5 + size * 3, MANA)
    this.sparks(x, 1.6, z, 24 + Math.round(size * 50), MANA, 5 + size * 5)
  }

  private sparks(x: number, y: number, z: number, n: number, color: THREE.Color, speed: number, to = DEEP) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7)
      this.emit({ x, y, z, vx: Math.cos(a) * v, vy: Math.random() * speed * 0.8, vz: Math.sin(a) * v, max: 0.25 + Math.random() * 0.35, size: 0.05 + Math.random() * 0.09, drag: 3, gravity: 9, from: color, to })
    }
  }

  /** Ломаная заново изгибается много раз в секунду, поэтому молния дрожит. */
  private bend(bolt: Bolt) {
    bolt.links = []
    const jitter = (k: number) => (Math.random() - 0.5) * k
    const run = (a: THREE.Vector3, b: THREE.Vector3, wild: number, w: number, from: number, forks: boolean) => {
      const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.65))
      let prev = a
      for (let i = 1; i <= n; i++) {
        const p = a.clone().lerp(b, i / n)
        if (i < n) p.add(new THREE.Vector3(jitter(wild), jitter(wild), jitter(wild)))
        bolt.links.push({ a: prev, b: p, w, from })
        if (forks && i < n && Math.random() < 0.22) run(p, p.clone().add(new THREE.Vector3(jitter(3), jitter(1.6), jitter(3))), 0.5, w * 0.5, from, false)
        prev = p
      }
    }
    for (let i = 1; i < bolt.points.length; i++) {
      run(bolt.points[i - 1], bolt.points[i], 0.75, 1, (i - 1) * 0.045, true)
      run(bolt.points[i - 1], bolt.points[i], 1.1, 0.4, (i - 1) * 0.045, false)
    }
  }

  private updateBolts(dt: number) {
    const n = [0, 0], put = [0, 1].map((k) => this.wires[k].attributes.position as THREE.BufferAttribute)
    this.bolts = this.bolts.filter((b) => (b.t += dt) < BOLT_TIME)
    for (const b of this.bolts) {
      if (b.t >= b.next) { this.bend(b); b.next = b.t + 0.07 }
      for (const l of b.links) {
        if (b.t < l.from) continue
        // Тонкие ветви — только синие, а к концу гаснет и белая жила.
        for (const k of l.w < 0.6 || b.t > BOLT_TIME * 0.8 ? [1] : [0, 1]) if (n[k] < MAX_LINKS * 2) { put[k].setXYZ(n[k]++, l.a.x, l.a.y, l.a.z); put[k].setXYZ(n[k]++, l.b.x, l.b.y, l.b.z) }
      }
    }
    put.forEach((a, k) => { a.needsUpdate = true; this.wires[k].setDrawRange(0, n[k]) })
  }

  /** Мана струится от кристалла к магу. */
  drain(x: number, z: number, px: number, pz: number) {
    const r = () => (Math.random() - 0.5) * 0.7, sx = x + r(), sz = z + r(), sy = 0.8 + Math.random() * 1.2, life = 0.35 + Math.random() * 0.2
    this.emit({ x: sx, y: sy, z: sz, vx: (px - sx) / life, vy: (1.2 - sy) / life, vz: (pz - sz) / life, max: life, size: 0.1 + Math.random() * 0.08, from: MANA, to: MANA })
  }

  shieldHit(x: number, z: number, broken: boolean) { this.sparks(x, 1.2, z, broken ? 46 : 14, MANA, broken ? 9 : 5) }

  venom(x: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.9
    this.emit({ x: x + r(), y: 0.6 + Math.random(), z: z + r(), vy: 0.8 + Math.random() * 0.7, max: 0.5 + Math.random() * 0.3, size: 0.05 + Math.random() * 0.06, from: VENOM, to: VENOM })
  }

  /** Хвост плевка кислотой. */
  acidTrail(x: number, y: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.35
    this.emit({ x: x + r(), y: y + r(), z: z + r(), vx: r() * 2, vy: r(), vz: r() * 2, max: 0.25 + Math.random() * 0.25, size: 0.08 + Math.random() * 0.12, gravity: 5, from: VENOM, to: ICHOR })
  }

  /** Плевок разбился: брызги, вспышка и лужа. */
  acid(x: number, y: number, z: number) {
    this.flashes.push({ x, z, t: 0, power: 0.45, color: ACID_LIGHT })
    this.sparks(x, y, z, 26, VENOM, 6, ICHOR)
    this.stain(x, z, 0.5 + Math.random() * 0.35, SLIME)
    for (let i = 0; i < 6; i++) this.emit({ x: x + (Math.random() - 0.5), y: 0.15, z: z + (Math.random() - 0.5), vy: 0.7 + Math.random() * 0.8, max: 0.6 + Math.random() * 0.6, size: 0.05 + Math.random() * 0.08, from: VENOM, to: ICHOR })
  }

  /** След вражеского снаряда. */
  shotTrail(shot: Shot, x: number, y: number, z: number) {
    if (shot === 'bauble') { if (Math.random() < 0.25) this.emit({ x, y, z, max: 0.3, size: 0.06, from: TINSEL, to: EMBER }); return }
    if (shot === 'acid') { this.acidTrail(x, y, z); return }
    if (shot === 'bullet') { if (Math.random() < 0.4) this.emit({ x, y, z, max: 0.12, size: 0.06, from: TRACER, to: TRACER_DARK }); return }
    if (shot === 'shell') { for (let i = 0; i < 4; i++) this.emit({ x: x + (Math.random() - 0.5) * 0.9, y: y + (Math.random() - 0.5) * 0.2, z: z + (Math.random() - 0.5) * 0.9, vy: 0.5, max: 0.35 + Math.random() * 0.25, size: 0.12 + Math.random() * 0.1, from: TRACER, to: STEAM }); return }
    if (shot === 'arrow' || shot === 'spine') { this.emit({ x, y, z, max: 0.22, size: 0.07, from: BANE, to: BANE_DARK }); return }
    const r = () => (Math.random() - 0.5) * 0.25, fire = shot === 'fire'
    this.emit({ x: x + r(), y: y + r(), z: z + r(), vx: r(), vy: fire ? 0.8 : 0, vz: r(), max: fire ? 0.35 : 0.16, size: fire ? 0.16 : 0.1, from: fire ? HELL : PLASMA, to: fire ? EMBER : PLASMA_DARK })
  }

  shotHit(shot: Shot, x: number, y: number, z: number) {
    if (shot === 'bauble') { this.sparks(x, y, z, 7, TINSEL, 4.5, EMBER); return }
    if (shot === 'acid') { this.acid(x, y, z); return }
    if (shot === 'bullet') { this.sparks(x, y, z, 5, TRACER, 4, TRACER_DARK); return }
    if (shot === 'shell') { this.explode(x, y, z); this.ring(x, z, TUNING.shell.blast, TRACER); this.sparks(x, y, z, 24, TRACER, 9, TRACER_DARK); return }
    if (shot === 'arrow' || shot === 'spine') { this.sparks(x, y, z, 8, BANE, 4, BANE_DARK); return }
    const fire = shot === 'fire'
    this.flashes.push({ x, z, t: 0, power: fire ? 0.35 : 0.2, color: SHOT_LIGHT[shot] })
    if (fire) this.blasts.add('small', x, y, z)
    this.sparks(x, y, z, fire ? 22 : 9, fire ? HELL : PLASMA, fire ? 6 : 4.5, fire ? EMBER : PLASMA_DARK)
  }

  /** Огонь, разгорающийся в ладони беса. */
  handful(x: number, y: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.2
    this.emit({ x: x + r(), y: y + r(), z: z + r(), vy: 1.2, max: 0.18 + Math.random() * 0.12, size: 0.14 + Math.random() * 0.1, from: HELL, to: EMBER })
  }

  /** Столб пламени: из-под земли лезет новый враг. */
  summon(x: number, z: number) {
    this.flashes.push({ x, z, t: 0, power: 0.7, color: HELL_LIGHT })
    this.ring(x, z, 1.5, FIRE)
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.3, r = Math.random() * 0.7
      this.emit({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vy: 2 + Math.random() * 5, max: 0.35 + Math.random() * 0.4, size: 0.14 + Math.random() * 0.2, drag: 1, from: i % 3 ? HELL : HOT, to: EMBER })
    }
  }

  /** Комья земли: из-под ног вырывается зверь. */
  erupt(x: number, z: number) {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * 6.3, v = 1 + Math.random() * 3.5, from = i % 4 ? SOIL : TURF
      this.emit({ x: x + Math.cos(a) * 0.3, y: 0.1, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: 3 + Math.random() * 6, vz: Math.sin(a) * v, max: 0.6 + Math.random() * 0.5, size: 0.09 + Math.random() * 0.17, drag: 1, gravity: 16, from, to: from })
    }
  }

  /** Брызги из-под ног в луже. */
  splash(x: number, z: number) {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.3, v = 0.8 + Math.random() * 1.8
      this.emit({ x, y: 0.1, z, vx: Math.cos(a) * v, vy: 1.5 + Math.random() * 2.2, vz: Math.sin(a) * v, max: 0.3 + Math.random() * 0.2, size: 0.04 + Math.random() * 0.05, gravity: 13, from: WATER, to: WATER })
    }
  }

  /** Пламя над чашей действующего источника. */
  fount(x: number, z: number) {
    const a = Math.random() * 6.3, r = Math.random() * 0.9
    this.emit({ x: x + Math.cos(a) * r, y: 0.75, z: z + Math.sin(a) * r, vx: -Math.cos(a) * 0.5, vy: 2 + Math.random() * 2.6, vz: -Math.sin(a) * 0.5, max: 0.5 + Math.random() * 0.5, size: 0.14 + Math.random() * 0.16, from: Math.random() < 0.3 ? HOT : HELL, to: EMBER })
  }

  /** Источник раскалывается: взрыв огня, а затем сиреневое сияние. */
  purify(x: number, z: number) {
    this.flashes.push({ x, z, t: 0, power: 2.2, color: RUNE_LIGHT })
    this.ring(x, z, 9, RUNE)
    this.sparks(x, 1.6, z, 90, HELL, 12, EMBER)
    this.sparks(x, 1.6, z, 90, RUNE, 9, DUSK)
    for (let i = 0; i < 40; i++) this.rune(x, z)
  }

  /** Вспышка у ствола. */
  muzzle(x: number, y: number, z: number, big = false) {
    if (big) this.flashes.push({ x, z, t: 0, power: 0.6, color: SHOT_LIGHT.shell })
    this.sparks(x, y, z, big ? 26 : 3, TRACER, big ? 8 : 3, TRACER_DARK)
  }

  /** Разбитая техника: искры и обломки. */
  wreck(x: number, z: number, big = false) {
    this.explode(x, 1.2, z)
    if (big) this.blasts.add('middle', x, 1.2, z)
    this.splinters(x, z, true)
    this.sparks(x, 1.4, z, big ? 60 : 22, SPARK, big ? 11 : 7, EMBER)
  }

  /** Удар лап арахнида о пол. */
  stomp(x: number, z: number, radius: number) {
    this.ring(x, z, radius, FIRE)
    for (let i = 0; i < 50; i++) {
      const a = Math.random() * 6.3, v = 4 + Math.random() * 7
      this.emit({ x: x + Math.cos(a) * 1.5, y: 0.2, z: z + Math.sin(a) * 1.5, vx: Math.cos(a) * v, vy: 1 + Math.random() * 5, vz: Math.sin(a) * v, max: 0.4 + Math.random() * 0.4, size: 0.08 + Math.random() * 0.14, drag: 2, gravity: 14, from: STONE, to: STONE })
    }
  }

  /** Яйцо шлёпнулось на пол. */
  eggLand(x: number, z: number) {
    this.ring(x, z, 1.8, SLIME)
    this.sparks(x, 0.4, z, 18, VENOM, 5, ICHOR)
    this.stain(x, z, 1.1, SLIME)
  }

  /** Яйцо взорвалось: слизь во все стороны и вспышка. */
  eggBurst(x: number, z: number, radius: number) {
    this.flashes.push({ x, z, t: 0, power: 0.55, color: ACID_LIGHT })
    this.ring(x, z, radius, VENOM)
    this.gore(x, z, true, true)
    this.blasts.add('acid', x, 0.8, z)
    this.sparks(x, 1, z, 46, VENOM, 9, ICHOR)
    this.stain(x, z, 2, SLIME)
  }

  /** Подарок Санты взорвался: огонь, обрывки бумаги и блёстки. */
  giftBurst(x: number, z: number, radius: number) {
    this.explode(x, 0.8, z)
    this.blasts.add('middle', x, 0.8, z)
    this.ring(x, z, radius, FIRE)
    this.sparks(x, 1, z, 26, TINSEL, 9, EMBER)
    for (const c of CONFETTI) this.sparks(x, 1.2, z, 9, c, 7, c)
  }

  /** Искра, медленно плывущая вверх. */
  cinder(x: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.8
    this.emit({ x, y: 0.1 + Math.random(), z, vx: r(), vy: 0.7 + Math.random() * 0.9, vz: r(), max: 1.6 + Math.random() * 1.6, size: 0.035 + Math.random() * 0.03, from: HOT, to: EMBER })
  }

  /** Искры из неисправной лампы сыплются на пол. */
  short(x: number, y: number, z: number) {
    this.sparks(x, y, z, 14, SPARK, 3.5, EMBER)
    this.flashes.push({ x, z, t: 0, power: 0.25, color: BOLT_LIGHT })
  }

  /** Пар из вентиляции: dx, dz — куда дует. */
  steam(x: number, z: number, dx: number, dz: number, force = 1) {
    this.emit({ x: x + dx * 0.3 - dz * (Math.random() - 0.5) * 1.3, y: 0.4 + Math.random(), z: z + dz * 0.3 + dx * (Math.random() - 0.5) * 1.3, vx: dx * (0.6 + Math.random()) * force, vy: 0.3 + Math.random() * 0.4, vz: dz * (0.6 + Math.random()) * force, max: 0.5 + Math.random() * 0.7, size: 0.05 + Math.random() * 0.08, grow: 1.2, drag: 1, from: STEAM, to: SMOKE })
  }

  portal(x: number, z: number) {
    const a = Math.random() * Math.PI * 2, r = 1.1 + Math.random() * 0.4
    this.emit({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 1.5, vy: 1.6 + Math.random() * 2, vz: Math.cos(a) * 1.5, max: 0.6 + Math.random() * 0.5, size: 0.06 + Math.random() * 0.07, from: MANA, to: DEEP })
  }

  teleport(x: number, z: number, power = 1.4) {
    this.flashes.push({ x, z, t: 0, power, color: BOLT_LIGHT })
    this.sparks(x, 1.2, z, 45, MANA, 8)
    for (let i = 0; i < 12; i++) this.portal(x, z)
  }

  /** Брызги крови; у смертельного удара их больше, и на полу остаётся лужа. */
  gore(x: number, z: number, green: boolean, dead: boolean, dx = 0, dz = 0) {
    const color = green ? ICHOR : BLOOD
    for (let i = 0; i < (dead ? 26 : 7); i++) {
      const a = Math.random() * Math.PI * 2, v = (dead ? 5.5 : 3.5) * (0.2 + Math.random() * 0.8)
      this.emit({ x, y: 0.7 + Math.random() * 0.4, z, vx: Math.cos(a) * v + dx * 5, vy: 1 + Math.random() * 4.5, vz: Math.sin(a) * v + dz * 5, max: 0.45 + Math.random() * 0.4, size: 0.07 + Math.random() * (dead ? 0.15 : 0.08), drag: 1.5, gravity: 17, from: color, to: color })
    }
    if (!dead) return
    this.stain(x + dx * 0.6, z + dz * 0.6, 0.75 + Math.random() * 0.5, color)
    for (let i = 0; i < 3; i++) this.stain(x + dx * (1 + i) + (Math.random() - 0.5) * 2.2, z + dz * (1 + i) + (Math.random() - 0.5) * 2.2, 0.16 + Math.random() * 0.22, color)
  }

  private stain(x: number, z: number, size: number, color: THREE.Color) {
    const i = this.stainNext
    this.stainNext = (i + 1) % MAX_STAINS
    this.stains.count = Math.max(this.stains.count, i + 1)
    this.stains.setColorAt(i, color)
    this.stains.instanceColor!.needsUpdate = true
    this.fresh.push({ i, x, z, size, turn: Math.random() * 6.3, t: 0 })
    this.spread(this.fresh[this.fresh.length - 1])
  }

  private spread(s: { i: number; x: number; z: number; size: number; turn: number; t: number }) {
    const k = s.size * (0.35 + 0.65 * (1 - (1 - s.t) ** 3))
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.turn)
    this.stains.setMatrixAt(s.i, this.m.compose(new THREE.Vector3(s.x, 0.045 + s.i * 0.00004, s.z), this.q, new THREE.Vector3(k, 1, k)))
    this.stains.instanceMatrix.needsUpdate = true
  }

  /** Светлячки над поляной. */
  firefly(x: number, z: number) {
    const r = () => (Math.random() - 0.5) * 0.9
    this.emit({ x, y: 0.5 + Math.random() * 1.8, z, vx: r(), vy: r() * 0.4, vz: r(), max: 1.5 + Math.random() * 1.5, size: 0.045, from: new THREE.Color(1.6, 2.2, 0.4), to: new THREE.Color(0.8, 1, 0.2) })
  }

  splinters(x: number, z: number, metal = false) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 5
      this.emit({ x, y: 0.4 + Math.random() * 0.6, z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 5, vz: Math.sin(a) * v, max: 0.6 + Math.random() * 0.5, size: 0.08 + Math.random() * 0.14, drag: 1, gravity: 15, from: i % 4 ? (metal ? METAL : WOOD) : metal ? MANA : GOLD, to: i % 4 ? (metal ? METAL : WOOD) : metal ? DEEP : GOLD })
    }
  }

  absorb(x: number, z: number, kind: OrbKind = 'fire') {
    const { core, light } = ORBS[kind]
    // После мини-босса сферы съедаются разом: вспышки не должны сложиться в слепящую.
    this.flashes.push({ x, z, t: 0, power: 0.5 / (1 + this.flashes.length), color: light })
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2
      this.emit({ x: x + Math.cos(a) * 0.9, y: 0.1 + Math.random() * 0.5, z: z + Math.sin(a) * 0.9, vx: -Math.cos(a) * 1.2, vy: 2.5 + Math.random() * 3, vz: -Math.sin(a) * 1.2, max: 0.5 + Math.random() * 0.4, size: 0.09 + Math.random() * 0.08, from: core, to: kind === 'fire' ? EMBER : DEEP })
    }
  }

  /** Вспышки взрывов как источники света. */
  lights(): LightSpec[] {
    return this.flashes.map((f) => ({ x: f.x, z: f.z, color: f.color, intensity: 5.5 * f.power * (1 - f.t) ** 2, radius: 13 * Math.sqrt(f.power) }))
  }

  update(dt: number) {
    for (const f of this.flashes) f.t += dt / (0.4 * f.power)
    this.flashes = this.flashes.filter((f) => f.t < 1)
    this.parts = this.parts.filter((p) => (p.life -= dt) > 0)
    let dots = 0, discs = 0
    this.m.makeRotationFromQuaternion(FACE)
    const e = this.m.elements, turn = [...e]
    for (const p of this.parts) {
      const k = Math.exp(-p.drag * dt)
      p.vx *= k; p.vz *= k
      p.vy = p.vy * k - p.gravity * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.y < 0.06) { p.y = 0.06; p.vy *= -0.35 }
      const t = p.life / p.max, s = p.size * (1 + p.grow * (1 - t)) * Math.min(1, t * 1.6), px = Math.max(1, Math.round(s * PPM * 1.7)), round = px >= ROUND
      for (let j = 0; j < 8; j++) e[j] = turn[j] * px
      // Встаёт ровно на пиксели: у нечётных размеров центр посередине пикселя.
      const [sx, sz] = snap(p.x, p.z), half = px % 2 ? 0.5 / PPM : 0, i = round ? discs++ : dots++, mesh = round ? this.discs : this.dots
      this.m.setPosition(sx + turn[0] * half + turn[4] * half, snapY(p.y) + turn[5] * half, sz + turn[2] * half + turn[6] * half)
      mesh.setMatrixAt(i, this.m)
      // Остывает ступенями, как в покадровом рисунке.
      mesh.setColorAt(i, this.c.lerpColors(p.to, p.from, (Math.ceil(t * 4) / 4) ** 2))
    }
    this.updateBolts(dt)
    this.fresh = this.fresh.filter((s) => { s.t = Math.min(1, s.t + dt * 1.6); this.spread(s); return s.t < 1 })
    this.rings = this.rings.filter((r) => {
      r.t += dt / r.life
      if (r.t >= 1) { this.group.remove(r.mesh); r.mesh.material.dispose(); return false }
      r.mesh.scale.setScalar(r.size * (1 - (1 - r.t) ** 3))
      r.mesh.material.opacity = (1 - r.t) ** 2
      return true
    })
    this.scorches = this.scorches.filter((r) => {
      r.t += dt / 14
      if (r.t >= 1) { this.group.remove(r.mesh); r.mesh.material.dispose(); return false }
      r.mesh.material.opacity = 0.45 * Math.min(1, (1 - r.t) * 3)
      return true
    })
    this.blasts.update(dt)
    for (const [mesh, count] of [[this.dots, dots], [this.discs, discs]] as const) { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true }
  }
}

const ballMat = (color: THREE.Color, opacity: number) =>
  withVision(new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }), 'actor')
const BALL = [
  { geo: new THREE.IcosahedronGeometry(0.24), mat: ballMat(HOT, 1) },
  { geo: new THREE.IcosahedronGeometry(0.4), mat: ballMat(FIRE, 0.6) },
  { geo: new THREE.IcosahedronGeometry(0.62), mat: ballMat(new THREE.Color(1.6, 0.22, 0.02), 0.35) },
]

/** Светящийся гранёный шар: раскалённое ядро и две оболочки. */
export function makeFireballMesh(): THREE.Object3D {
  const g = new THREE.Group()
  BALL.forEach(({ geo, mat }, i) => {
    const m = new THREE.Mesh(geo, mat)
    m.rotation.set(i, i * 2, 0)
    m.renderOrder = i
    g.add(m)
  })
  return g
}

const ACID_BALL = [
  { geo: new THREE.IcosahedronGeometry(0.2), mat: ballMat(new THREE.Color(1.6, 3.2, 0.4), 1) },
  { geo: new THREE.IcosahedronGeometry(0.36), mat: ballMat(new THREE.Color(0.3, 1.3, 0.06), 0.55) },
]
const HELL_BALL = [
  { geo: new THREE.IcosahedronGeometry(0.19), mat: ballMat(new THREE.Color(5, 2.2, 0.4), 1) },
  { geo: new THREE.IcosahedronGeometry(0.36), mat: ballMat(new THREE.Color(2.4, 0.3, 0.03), 0.55) },
]
const PLASMA_BALL = [
  { geo: new THREE.IcosahedronGeometry(0.13).scale(1, 1, 2.2), mat: ballMat(new THREE.Color(4.5, 1.8, 4), 1) },
  { geo: new THREE.IcosahedronGeometry(0.24).scale(1, 1, 2), mat: ballMat(new THREE.Color(1.8, 0.15, 1.4), 0.5) },
]
/** Стрела горгоны: древко, ядовитый наконечник и оперение; летит вдоль +Z. */
const ARROW = (() => {
  const wood = ballMat(new THREE.Color(0.85, 0.7, 0.42), 1), tip = ballMat(new THREE.Color(1.6, 3.2, 0.5), 1), plume = ballMat(new THREE.Color(0.2, 0.75, 0.3), 1)
  plume.side = THREE.DoubleSide
  return [
    { geo: new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5).rotateX(Math.PI / 2).translate(0, 0, -0.35), mat: wood },
    { geo: new THREE.ConeGeometry(0.11, 0.38, 4).rotateX(Math.PI / 2).translate(0, 0, 0.45), mat: tip },
    { geo: new THREE.PlaneGeometry(0.34, 0.36).rotateX(Math.PI / 2).translate(0, 0, -0.85), mat: plume },
    { geo: new THREE.PlaneGeometry(0.34, 0.36).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0, -0.85), mat: plume },
  ]
})()
/** Пуля — короткий красный штрих, снаряд танка — раскалённая болванка. Летят вдоль +Z. */
const BULLET = [{ geo: new THREE.BoxGeometry(0.09, 0.09, 0.75), mat: ballMat(new THREE.Color(5, 1.6, 1.2), 1) }, { geo: new THREE.IcosahedronGeometry(0.17).scale(1, 1, 2.8), mat: ballMat(new THREE.Color(2.2, 0.12, 0.08), 0.45) }]
const SHELL = [{ geo: new THREE.IcosahedronGeometry(0.2).scale(1, 1, 3.4), mat: ballMat(new THREE.Color(6, 4, 2.6), 1) }, { geo: new THREE.IcosahedronGeometry(0.42).scale(1, 1, 5), mat: ballMat(new THREE.Color(3, 0.5, 0.2), 0.5) }]
/** Шип: светящаяся костяная игла вдоль +Z. */
const SPINE = [{ geo: new THREE.ConeGeometry(0.1, 1.25, 4).rotateX(Math.PI / 2), mat: ballMat(new THREE.Color(1.5, 1.9, 0.75), 1) }, { geo: new THREE.IcosahedronGeometry(0.19).scale(1, 1, 3.2), mat: ballMat(new THREE.Color(0.35, 1.5, 0.15), 0.35) }]
/** Ёлочные шары: четыре цвета, у каждого золотая петелька. */
const BAUBLES = [[3.2, 0.25, 0.2], [0.3, 2.6, 0.5], [0.4, 0.9, 3.6], [3, 2, 0.4]].map(([r, g, b]) => [{ geo: new THREE.IcosahedronGeometry(0.3, 1), mat: ballMat(new THREE.Color(r, g, b), 1) }, { geo: new THREE.CylinderGeometry(0.09, 0.09, 0.14, 6).translate(0, 0.34, 0), mat: ballMat(new THREE.Color(2.4, 1.8, 0.7), 1) }])
export function makeShotMesh(shot: Shot, id = 0): THREE.Object3D {
  const g = new THREE.Group()
  ;({ bauble: BAUBLES[id % BAUBLES.length], acid: ACID_BALL, fire: HELL_BALL, plasma: PLASMA_BALL, arrow: ARROW, bullet: BULLET, shell: SHELL, spine: SPINE })[shot].forEach(({ geo, mat }, i) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = i; g.add(m) })
  return g
}

const rockMat = withVision(new THREE.MeshLambertMaterial({ color: 0x2b1a12, emissive: 0xff3a04, emissiveIntensity: 0.22, flatShading: true }), 'player')
const rockGeo = (() => {
  const g = new THREE.IcosahedronGeometry(1.25, 1), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    // Одинаковые вершины сдвигаются одинаково, поэтому камень остаётся цельным.
    const k = 0.86 + 0.28 * Math.abs(Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 9.7))
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  return g
})()
const rockGlow = withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.3, 0.03), transparent: true, opacity: 0.16, depthWrite: false }), 'player')
const markMat = (opacity: number) => withVision(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.03, 0.03), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }), 'actor')
const MARK_RING = new THREE.RingGeometry(0.965, 1, 56).rotateX(-Math.PI / 2)
const MARK_DISC = new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2)
const markRing = markMat(0.9), markFill = markMat(0.22)

/** Метеор и круг на полу, который показывает зону удара. */
export function makeMeteorMesh(radius: number) {
  const rock = new THREE.Group()
  rock.add(new THREE.Mesh(rockGeo, rockMat), new THREE.Mesh(new THREE.IcosahedronGeometry(1.75), rockGlow))
  const mark = new THREE.Group()
  const ring = new THREE.Mesh(MARK_RING, markRing), fill = new THREE.Mesh(MARK_DISC, markFill)
  ring.scale.setScalar(radius)
  mark.add(ring, fill)
  mark.position.y = 0.08
  return { rock, mark, fill }
}

const orbMat = (color: THREE.Color, opacity = 1) => withVision(new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }), 'actor')
const ORB_CORE = new THREE.IcosahedronGeometry(0.24, 1), ORB_SHELL = new THREE.IcosahedronGeometry(0.42)
const orbMats = ({ core, shell }: { core: THREE.Color; shell: THREE.Color }) => [orbMat(core), orbMat(shell, 0.4)]
const ORB_MATS: Record<OrbKind, THREE.Material[]> = { fire: orbMats(ORBS.fire), mana: orbMats(ORBS.mana), regen: orbMats(ORBS.regen), life: orbMats(ORBS.life) }
/** Крест внутри сферы здоровья: её не спутать с обычными. */
const CROSS = [new THREE.BoxGeometry(0.62, 0.2, 0.2), new THREE.BoxGeometry(0.2, 0.62, 0.2), new THREE.BoxGeometry(0.2, 0.2, 0.62)]
export function makeOrbMesh(kind: OrbKind): THREE.Object3D {
  const g = new THREE.Group(), [core, shell] = ORB_MATS[kind]
  if (kind === 'life') {
    const outer = new THREE.Mesh(ORB_SHELL, shell)
    outer.scale.setScalar(1.5)
    g.add(...CROSS.map((geo) => new THREE.Mesh(geo, core)), outer)
  } else g.add(new THREE.Mesh(ORB_CORE, core), new THREE.Mesh(ORB_SHELL, shell))
  return g
}
