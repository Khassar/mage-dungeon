import * as THREE from 'three'
import { rng } from '../sim/crowd.ts'
import { ACROSS, DOWN } from './pixel.ts'
import { shades } from './palette.ts'

/** Ряд красок от тёмной к светлой. */
export type Tones = number[]
export const tones = (hue: number, chroma: number, n: number, lo: number, hi: number, dusk = 285, dawn = 85): Tones => shades([hue, chroma, n, lo, hi], dusk, dawn).map(([r, g, b]) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255))

/** Холст, который расписывают по пикселям. Начало внизу слева, как на экране у шейдера; узоры пола замкнуты по краям. */
export class Art {
  readonly w: number
  readonly h: number
  readonly rand: () => number
  private data: Uint8Array
  constructor(w: number, h: number, seed = 1) { this.w = w; this.h = h; this.rand = rng(seed); this.data = new Uint8Array(w * h * 4) }

  private index(x: number, y: number) { return ((((y % this.h) + this.h) % this.h) * this.w + (((x % this.w) + this.w) % this.w)) * 4 }
  /** glow — насколько пиксель светится сам, 0…1. */
  set(x: number, y: number, color: number, glow = 0) { const i = this.index(x, y); this.data[i] = color >> 16; this.data[i + 1] = (color >> 8) & 255; this.data[i + 2] = color & 255; this.data[i + 3] = glow * 255 }
  /** То, что лежит в альфе, без цвета: у второго узора это порог, с которым он проступает. */
  alpha(x: number, y: number, a: number) { this.data[this.index(x, y) + 3] = a * 255 }
  each(f: (x: number, y: number) => void) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) f(x, y) }
  rect(x: number, y: number, w: number, h: number, color: number, glow = 0) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color, glow) }
  /** Рисунок строками сверху вниз; буквы — цвета, точка — пропуск. */
  stamp(x: number, y: number, rows: string[], colors: Record<string, number>, glow: Record<string, number> = {}) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch in colors) this.set(x + i, y + rows.length - 1 - j, colors[ch], glow[ch] ?? 0) }))
  }
  /** Блуждающая линия: трещина, корень, жила. */
  crack(x: number, y: number, length: number, color: number, down = 0.5, glow = 0) {
    for (let i = 0; i < length; i++) { this.set(x, y, color, glow); if (this.rand() < down) y--; else x += this.rand() < 0.5 ? 1 : -1 }
  }
  tex() {
    const t = new THREE.DataTexture(this.data, this.w, this.h)
    t.needsUpdate = true
    return t
  }
}

/** Узор пола повторяется каждые 16 клеток: реже, чем успевает заметить глаз. */
export const FLOOR_W = 384, FLOOR_H = 288
/** Точка пола под пикселем узора. */
export const spot = (px: number, py: number): [number, number] => { const a = (px + 0.5) / ACROSS, b = -(py + 0.5) / DOWN; return [(b + a) / 2, (b - a) / 2] }
/** Случайное число клетки, одинаковое у всех её повторов в узоре. */
export const cellHash = (cx: number, cz: number, seed = 0) => { const a = ((cx + cz) % 16 + 16) % 16, b = ((cx - cz) % 16 + 16) % 16, s = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s) }

/** Плиты, уложенные как в клетке 2×2: целая, две половины или четыре четверти. Возвращает номер плиты под точкой. */
export const slabs = (seed: number) => (x: number, z: number): number => {
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2), i = x - cx * 2 < 1 ? 0 : 1, j = z - cz * 2 < 1 ? 0 : 1, k = cellHash(cx, cz, seed)
  const part = k < 0.35 ? 0 : k < 0.55 ? i : k < 0.75 ? 2 + j : 4 + i + j * 2
  return cellHash(cx, cz, seed + 1 + part)
}

/** Пол из плит: тёмный шов в один пиксель по нижним краям, светлая кромка по верхним, щербины внутри. */
export function slabFloor(seed: number, ramp: Tones, { slab = slabs(seed), chips = 0.05, cracks = 60, base = 3 }: { slab?: (x: number, z: number) => number; chips?: number; cracks?: number; base?: number } = {}) {
  const art = new Art(FLOOR_W, FLOOR_H, seed), id = (px: number, py: number) => slab(...spot(px, py)), top = ramp.length - 1
  const tone = (k: number) => ramp[Math.max(0, Math.min(top, k))]
  art.each((px, py) => {
    const me = id(px, py), shade = base + (me < 0.2 ? -1 : me > 0.8 ? 1 : 0)
    if (id(px, py - 1) !== me) art.set(px, py, tone(0))
    else if (id(px, py + 1) !== me) art.set(px, py, tone(shade + 1))
    else art.set(px, py, tone(shade))
  })
  // Щербины — короткие горизонтальные мазки: точки по одной читались бы как грязь.
  for (let n = FLOOR_W * FLOOR_H * chips / 3; n > 0; n--) {
    const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), me = id(x, y), shade = base + (me < 0.2 ? -1 : me > 0.8 ? 1 : 0), up = art.rand() < 0.4, len = 1 + Math.floor(art.rand() * 3)
    for (let i = 0; i < len; i++) if (id(x + i, y - 1) === me && id(x + i, y + 1) === me) art.set(x + i, y, tone(shade + (up ? 1 : -1)))
  }
  for (let n = 0; n < cracks; n++) {
    let x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H)
    const me = id(x, y)
    for (let i = 4 + art.rand() * 9; i > 0 && id(x, y) === me; i--) { art.set(x, y, tone(1)); if (art.rand() < 0.5) y--; else x += n % 2 ? 1 : -1 }
  }
  return art
}

/** Кладка: ряды кирпичей с перевязкой, свет на верхней кромке, тень на нижней. */
export function brickWall(art: Art, x0: number, rows: number, ramp: Tones, { high = 6, long = 12, base = 3 } = {}) {
  const tone = (k: number) => ramp[Math.max(0, Math.min(ramp.length - 1, k))]
  for (let r = 0; r * high < rows; r++) {
    const shift = r % 2 ? long / 2 : 0
    for (let b = 0; b < ACROSS * 2 / long; b++) {
      const dark = art.rand(), shade = base + (dark < 0.25 ? -1 : dark > 0.8 ? 1 : 0)
      for (let i = 0; i < long; i++) for (let j = 0; j < high && r * high + j < rows; j++) {
        const x = x0 + ((b * long + shift + i) % (ACROSS * 2)), y = r * high + j
        art.set(x, y, i === long - 1 || j === 0 ? tone(0) : j === high - 1 ? tone(shade + 1) : j === 1 ? tone(shade - 1) : tone(shade))
      }
      if (art.rand() < 0.5) { const i = 1 + Math.floor(art.rand() * (long - 4)), j = 2 + Math.floor(art.rand() * 2); for (let k = 0; k < 2; k++) art.set(x0 + ((b * long + shift + i + k) % (ACROSS * 2)), Math.min(rows - 1, r * high + j), tone(shade - 1)) }
    }
  }
}
