/** Размер клетки в мировых единицах. */
export const CELL = 2

/** Сетка «стена/пол»: столкновения, лучи и многоугольник видимости. Ничего не знает о графике. */
export class Grid {
  readonly w: number
  readonly h: number
  readonly solid: Uint8Array
  /** Углы стен: только через них проходят границы тени. */
  private corners: number[] = []

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.solid = new Uint8Array(w * h).fill(1)
  }

  get worldW() { return this.w * CELL }
  get worldH() { return this.h * CELL }

  isSolid(cx: number, cz: number): boolean {
    return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h || this.solid[cz * this.w + cx] === 1
  }

  carve(x: number, z: number, w: number, h: number) {
    for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) this.solid[j * this.w + i] = 0
  }

  fill(x: number, z: number, w = 1, h = 1) {
    for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) this.solid[j * this.w + i] = 1
  }

  /** Вызвать после любых изменений стен. */
  finalize() {
    this.corners = []
    for (let z = 0; z <= this.h; z++) {
      for (let x = 0; x <= this.w; x++) {
        const a = +this.isSolid(x - 1, z - 1), b = +this.isSolid(x, z - 1)
        const c = +this.isSolid(x - 1, z), d = +this.isSolid(x, z)
        const n = a + b + c + d
        if (n === 1 || n === 3 || (n === 2 && a === d)) this.corners.push(x * CELL, z * CELL)
      }
    }
  }

  /**
   * Длина луча до стены (не больше maxDist). Направление должно быть нормировано.
   * pen > 0 — насколько луч заходит внутрь стены, чтобы была видна и она сама;
   * с обратной стороны стены луч никогда не выходит.
   */
  raycast(ox: number, oz: number, dx: number, dz: number, maxDist: number, pen = 0): number {
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL)
    if (this.isSolid(cx, cz)) return 0
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1
    const ddx = dx === 0 ? Infinity : CELL / Math.abs(dx)
    const ddz = dz === 0 ? Infinity : CELL / Math.abs(dz)
    let tx = dx === 0 ? Infinity : ((dx > 0 ? (cx + 1) * CELL : cx * CELL) - ox) / dx
    let tz = dz === 0 ? Infinity : ((dz > 0 ? (cz + 1) * CELL : cz * CELL) - oz) / dz
    let limit = maxDist
    let inWall = false
    for (;;) {
      let t: number
      if (tx < tz) { t = tx; tx += ddx; cx += sx } else { t = tz; tz += ddz; cz += sz }
      if (t >= limit) return limit
      const s = this.isSolid(cx, cz)
      if (!inWall && s) {
        if (pen <= 0) return t
        inWall = true
        limit = t + pen
      } else if (inWall && !s) return t
    }
  }

  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az
    const d = Math.hypot(dx, dz)
    return d < 1e-6 || this.raycast(ax, az, dx / d, dz / d, d) >= d - 1e-6
  }

  /** Прямой проход для круга радиуса r: проверяются обе его кромки. */
  clearPath(ax: number, az: number, bx: number, bz: number, r: number): boolean {
    const dx = bx - ax, dz = bz - az
    const d = Math.hypot(dx, dz)
    if (d < 1e-6) return true
    const nx = (-dz / d) * r, nz = (dx / d) * r
    return this.lineOfSight(ax + nx, az + nz, bx + nx, bz + nz) && this.lineOfSight(ax - nx, az - nz, bx - nx, bz - nz)
  }

  /**
   * Точки [x, z, …] границы видимой области, упорядоченные по углу.
   * Уровень замкнут, поэтому лучи идут до стен: ограничение радиуса срезало бы дальние коридоры.
   * Затухание по дальности делает шейдер. reach — дальше этого всё равно темно, и углы стен там не важны.
   */
  visibility(ox: number, oz: number, pen = 0, reach = Infinity): Float32Array {
    const angles: number[] = []
    const BASE = 64
    for (let i = 0; i < BASE; i++) angles.push((i / BASE) * Math.PI * 2 - Math.PI)
    for (let i = 0; i < this.corners.length; i += 2) {
      const dx = this.corners[i] - ox, dz = this.corners[i + 1] - oz
      if (dx * dx + dz * dz > reach * reach) continue
      const a = Math.atan2(dz, dx)
      angles.push(a - 2e-4, a, a + 2e-4)
    }
    angles.sort((a, b) => a - b)
    const out = new Float32Array(angles.length * 2)
    for (let i = 0; i < angles.length; i++) {
      const dx = Math.cos(angles[i]), dz = Math.sin(angles[i])
      const t = this.raycast(ox, oz, dx, dz, 1e4, pen)
      out[i * 2] = ox + dx * t
      out[i * 2 + 1] = oz + dz * t
    }
    return out
  }

  /** Выталкивает круг из стен. */
  collide(p: { x: number; z: number }, r: number) {
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL)
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        if (!this.isSolid(i, j)) continue
        const nx = Math.max(i * CELL, Math.min(p.x, (i + 1) * CELL))
        const nz = Math.max(j * CELL, Math.min(p.z, (j + 1) * CELL))
        const dx = p.x - nx, dz = p.z - nz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r || d2 === 0) continue
        const d = Math.sqrt(d2)
        p.x = nx + (dx / d) * r
        p.z = nz + (dz / d) * r
      }
    }
  }
}
