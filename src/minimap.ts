import { CELL } from './sim/grid.ts'
import type { World } from './sim/world.ts'

type Mode = 'small' | 'large'
/** Наклон карты такой же, как у камеры: направления на карте и на экране совпадают. */
const TILT = 0.75
const FLOOR = [122, 88, 52, 96]

/** Карта в духе Diablo: золотые линии стен там, где герой уже был. */
export class Minimap {
  mode: Mode = 'small'
  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private world: World | null = null
  private drawn = 0
  private floor = new Path2D()
  private walls = new Path2D()
  private frontier = new Path2D()

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d', { willReadFrequently: true })!
    canvas.className = this.mode
  }

  toggle() { this.mode = this.mode === 'small' ? 'large' : 'small'; this.canvas.className = this.mode }

  /** Контуры в клетках: пол, стены вокруг него и граница, за которой герой ещё не был. */
  private rebuild(world: World) {
    this.world = world
    this.drawn = world.seen.length
    this.floor = new Path2D(); this.walls = new Path2D(); this.frontier = new Path2D()
    const { grid } = world.level
    for (const c of world.seen) {
      const x = c % grid.w, z = Math.floor(c / grid.w)
      // Небольшой нахлёст, чтобы между клетками не просвечивали щели.
      this.floor.rect(x - 0.02, z - 0.02, 1.04, 1.04)
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const path = grid.isSolid(x + dx, z + dz) ? this.walls : world.explored[c + dx + dz * grid.w] ? null : this.frontier
        if (!path) continue
        const ex = x + (dx > 0 ? 1 : 0), ez = z + (dz > 0 ? 1 : 0)
        path.moveTo(ex, ez)
        path.lineTo(ex + (dz ? 1 : 0), ez + (dx ? 1 : 0))
      }
    }
  }

  /** Масштаб большой карты и место героя на ней: всё разведанное целиком помещается на экран. */
  private fit(world: World, yaw: number, w: number, h: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw), { grid } = world.level, px = world.player.x / CELL, pz = world.player.z / CELL
    let left = 0, right = 0, top = 0, bottom = 0
    for (const q of world.seen) {
      const dx = (q % grid.w) + 0.5 - px, dz = Math.floor(q / grid.w) + 0.5 - pz, x = dx * c - dz * s, y = (dx * s + dz * c) * TILT
      left = Math.min(left, x - 1); right = Math.max(right, x + 1); top = Math.min(top, y - 1); bottom = Math.max(bottom, y + 1)
    }
    // Снизу оставляем место под панель умений.
    const side = 30, up = 30, down = h - 90
    const k = Math.min(11, (w - side * 2) / (right - left), (down - up) / (bottom - top))
    const place = (mid: number, lo: number, hi: number, a: number, b: number) => Math.max(a - lo * k, Math.min(b - hi * k, mid))
    return { k, cx: place(w / 2, left, right, side, w - side), cy: place(h / 2, top, bottom, up, down) }
  }

  /** Убирает сглаживание: каждый пиксель либо закрашен целиком, либо это пол, либо пусто. */
  private crisp() {
    const { width, height } = this.canvas, img = this.g.getImageData(0, 0, width, height), d = new Uint32Array(img.data.buffer)
    const floor = (FLOOR[3] << 24) | (FLOOR[2] << 16) | (FLOOR[1] << 8) | FLOOR[0], brown = (255 << 24) | (FLOOR[2] << 16) | (FLOOR[1] << 8) | FLOOR[0]
    for (let i = 0; i < d.length; i++) { const v = d[i], a = v >>> 24; if (a && a !== FLOOR[3]) d[i] = a < 110 ? 0 : (v | 0) === brown ? floor : v | 0xff000000 }
    this.g.putImageData(img, 0, 0)
  }

  draw(world: World, yaw: number) {
    if (world !== this.world || world.seen.length !== this.drawn) this.rebuild(world)
    const { canvas, g } = this, large = this.mode === 'large', dpr = 1 / (parseFloat(document.documentElement.style.getPropertyValue('--px')) || 1)
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr) }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)

    // Герой в центре, «вверх» на карте — это вверх на экране.
    const { player: p, level } = world, px = p.x / CELL, pz = p.z / CELL
    const { k, cx, cy } = large ? this.fit(world, yaw, w, h) : { k: 5, cx: w / 2, cy: h / 2 }
    const c = Math.cos(yaw) * k, s = Math.sin(yaw) * k
    const view = new DOMMatrix([c, s * TILT, -s, c * TILT, cx - px * c + pz * s, cy - (px * s + pz * c) * TILT])
    const shape = (path: Path2D) => { const q = new Path2D(); q.addPath(path, view); return q }
    g.fillStyle = '#7a5834'
    g.fill(shape(this.floor))
    const walls = shape(this.walls)
    // Тёмная обводка отделяет линии от пёстрого пола под большой картой.
    const dot = 1 / dpr
    if (large) { g.lineWidth = 3 * dot; g.strokeStyle = '#000'; g.stroke(walls) }
    g.lineWidth = dot * 1.3
    g.strokeStyle = '#ffc85a'
    g.stroke(walls)
    g.strokeStyle = '#82c8ff'
    g.setLineDash([2 * dot, 2 * dot])
    g.stroke(shape(this.frontier))
    g.setLineDash([])
    this.crisp()

    const known = (o: { x: number; z: number }) => world.explored[Math.floor(o.z / CELL) * level.grid.w + Math.floor(o.x / CELL)] === 1
    const mark = (o: { x: number; z: number }, size: number, color: string, hollow = false) => {
      if (!known(o)) return
      const { x, y } = view.transformPoint({ x: o.x / CELL, y: o.z / CELL }), r = size * (large ? 1.6 : 1.15)
      g.beginPath()
      g.moveTo(x, y - r); g.lineTo(x + r * 0.8, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.8, y)
      g.closePath()
      if (hollow) { g.lineWidth = 1; g.strokeStyle = color; g.stroke() } else { g.fillStyle = color; g.fill() }
    }
    for (const o of world.crystals) mark(o, 2.6, '#58b4ff')
    for (const o of world.chests) mark(o, 3.4, '#ff9a3c')
    for (const o of world.orbs) mark(o, 2.6, '#ff7ab0')
    for (const o of world.skills) mark(o, 5, '#ffe27a')
    for (const o of world.obelisks) mark(o, 5, o.used ? '#8a7aa0' : '#c58cff', o.used)
    for (const o of world.sources) mark(o, 6, '#ff4a2a', o.state !== 'active')
    for (const o of [world.portal, world.gate]) if (o) mark(o, 6, '#7fc4ff')
    level.doors?.forEach((d, i) => { if (!d.arena) mark({ x: d.x + Math.sin(d.rot), z: d.z + Math.cos(d.rot) }, 3.4, '#ffb03a', world.doors[i].open) })
    // Закрытые ворота на площадь: сами они — стена, поэтому отмечаем обе стороны.
    const shut = world.gates.map((g) => ({ x: g.x + (g.x < world.player.x ? CELL : -CELL), z: g.z }))
    for (const g of shut) mark(g, 5, '#ff3a5a')

    // Указатели по краю карты: в какой стороне обелиски и источники, которых на ней пока не видно. Чем ближе, тем крупнее.
    const edge = large ? { l: 26, t: 26, r: w - 26, b: h - 100 } : { l: 11, t: 11, r: w - 11, b: h - 11 }
    const point = (o: { x: number; z: number }, color: string) => {
      const at = view.transformPoint({ x: o.x / CELL, y: o.z / CELL })
      if (known(o) && at.x > edge.l && at.x < edge.r && at.y > edge.t && at.y < edge.b) return
      const dx = at.x - cx, dy = at.y - cy, far = Math.hypot(dx, dy) || 1, ux = dx / far, uy = dy / far
      const t = Math.min(ux > 0 ? (edge.r - cx) / ux : ux < 0 ? (edge.l - cx) / ux : 1e9, uy > 0 ? (edge.b - cy) / uy : uy < 0 ? (edge.t - cy) / uy : 1e9)
      const x = cx + ux * t, y = cy + uy * t, r = (large ? 15 : 9) * (1.25 - 0.5 * Math.min(1, Math.hypot(o.x - p.x, o.z - p.z) / 120))
      g.beginPath()
      g.moveTo(x + ux * r, y + uy * r)
      g.lineTo(x - ux * r - uy * r * 0.7, y - uy * r + ux * r * 0.7)
      g.lineTo(x - ux * r * 0.45, y - uy * r * 0.45)
      g.lineTo(x - ux * r + uy * r * 0.7, y - uy * r - ux * r * 0.7)
      g.closePath()
      g.fillStyle = color
      g.strokeStyle = '#000'
      g.lineWidth = 2 * dot
      g.stroke()
      g.fill()
    }
    for (const o of world.obelisks) if (!o.used && world.reached(o)) point(o, '#c58cff')
    for (const o of world.sources) if (world.reached(o)) point(o, '#ff4a2a')
    for (const g of shut) point(g, '#ff3a5a')

    // Стрелка героя показывает, куда он смотрит.
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot), dx = (fx * c - fz * s) / k, dy = ((fx * s + fz * c) / k) * TILT, l = Math.hypot(dx, dy)
    const r = large ? 9 : 6, ux = (dx / l) * r, uy = (dy / l) * r, x = cx, y = cy
    g.beginPath()
    g.moveTo(x + ux, y + uy)
    g.lineTo(x - ux * 0.7 - uy * 0.65, y - uy * 0.7 + ux * 0.65)
    g.lineTo(x - ux * 0.25, y - uy * 0.25)
    g.lineTo(x - ux * 0.7 + uy * 0.65, y - uy * 0.7 - ux * 0.65)
    g.closePath()
    g.fillStyle = '#fff'
    g.strokeStyle = '#000'
    g.lineWidth = 2 * dot
    g.stroke()
    g.fill()
    this.crisp()
  }
}
