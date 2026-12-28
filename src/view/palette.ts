import * as THREE from 'three'
import type { LevelId } from '../sim/level.ts'

type Rgb = [number, number, number]
/** Ряд оттенков одного цвета: тон в градусах, насыщенность, число ступеней, самый тёмный и самый светлый. */
type Ramp = [hue: number, chroma: number, steps: number, lo?: number, hi?: number]

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** Равномерное для глаза пространство: ближайший цвет в нём и правда похож. */
function toLab(r: number, g: number, b: number): Rgb {
  const R = linear(r), G = linear(g), B = linear(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function toRgb(L: number, C: number, hue: number): Rgb {
  const h = (hue * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => gamma(Math.min(1, Math.max(0, v)))) as Rgb
}
const toward = (h: number, to: number, k: number) => h + (((to - h + 540) % 360) - 180) * k

/** Тени уходят в холодный тон dusk, свет — в тёплый dawn: так ряд выглядит нарисованным, а не затемнённым. */
export const shades = ([hue, chroma, n, lo = 0.2, hi = 0.9]: Ramp, dusk: number, dawn: number): Rgb[] => Array.from({ length: n }, (_, i) => {
  const t = n > 1 ? i / (n - 1) : 0.5
  return toRgb(lo + (hi - lo) * t, chroma * (0.55 + 0.9 * Math.sin(Math.PI * (0.12 + 0.72 * t)) - 0.35 * t), toward(toward(hue, dusk, 0.28 * (1 - t) ** 1.5), dawn, 0.22 * t ** 2))
})

/** Персонажи, огонь и магия: одни и те же на всех уровнях, чтобы их узнавали сразу. */
const CAST: Ramp[] = [
  [75, 0.045, 6, 0.24, 0.95], [262, 0.03, 5, 0.22, 0.84], [27, 0.17, 6, 0.22, 0.72], [52, 0.155, 4, 0.42, 0.8], [92, 0.15, 4, 0.55, 0.95], [55, 0.07, 5, 0.22, 0.66],
  [140, 0.15, 5, 0.26, 0.86], [225, 0.12, 4, 0.42, 0.93], [264, 0.18, 5, 0.24, 0.7], [303, 0.15, 5, 0.24, 0.78], [350, 0.18, 4, 0.36, 0.8],
]
/** Краски самого места и два тона, к которым клонятся тень и свет. */
const PLACE: Record<LevelId, { dusk: number; dawn: number; ramps: Ramp[] }> = {
  dungeon: { dusk: 285, dawn: 85, ramps: [[70, 0.045, 9, 0.15, 0.84], [48, 0.075, 7, 0.2, 0.74], [280, 0.05, 6, 0.14, 0.6], [250, 0.055, 5, 0.25, 0.75]] },
  jungle: { dusk: 235, dawn: 105, ramps: [[130, 0.1, 9, 0.16, 0.84], [112, 0.12, 5, 0.42, 0.86], [70, 0.062, 7, 0.18, 0.66], [195, 0.07, 4, 0.22, 0.6]] },
  ship: { dusk: 260, dawn: 190, ramps: [[225, 0.028, 8, 0.12, 0.8], [185, 0.055, 6, 0.16, 0.66], [40, 0.07, 5, 0.18, 0.55]] },
  hell: { dusk: 330, dawn: 60, ramps: [[340, 0.04, 7, 0.13, 0.66], [20, 0.08, 6, 0.15, 0.6], [45, 0.2, 4, 0.5, 0.82], [300, 0.05, 4, 0.18, 0.5]] },
  city: { dusk: 290, dawn: 200, ramps: [[272, 0.055, 8, 0.13, 0.78], [205, 0.11, 6, 0.25, 0.88], [335, 0.17, 5, 0.28, 0.76], [300, 0.09, 5, 0.17, 0.55]] },
  hive: { dusk: 300, dawn: 350, ramps: [[335, 0.075, 8, 0.13, 0.7], [310, 0.07, 6, 0.14, 0.58], [15, 0.09, 5, 0.22, 0.66], [165, 0.1, 4, 0.28, 0.8]] },
  gauntlet: { dusk: 270, dawn: 80, ramps: [[255, 0.04, 8, 0.15, 0.9], [235, 0.055, 6, 0.2, 0.86], [28, 0.12, 5, 0.2, 0.6]] },
}

const SIZE = 64
const ready = new Map<LevelId, THREE.Data3DTexture>()

/** Куб «любой цвет → ближайший цвет палитры»: через него проходит весь кадр. */
export function paletteFor(look: LevelId): THREE.Data3DTexture {
  const old = ready.get(look)
  if (old) return old
  const { dusk, dawn, ramps } = PLACE[look]
  // Чистый красный держим отдельно: им отмечена опасность.
  const colors: Rgb[] = [[0, 0, 0], [0.05, 0.035, 0.08], [1, 1, 1], [0.95, 0.14, 0.12], [0.72, 0.07, 0.1], ...[...ramps, ...CAST].flatMap((r) => shades(r, dusk, dawn))], labs = colors.map((c) => toLab(...c)), data = new Uint8Array(SIZE ** 3 * 4)
  for (let b = 0, o = 0; b < SIZE; b++) for (let g = 0; g < SIZE; g++) for (let r = 0; r < SIZE; r++, o += 4) {
    const [L, A, B] = toLab(r / 63, g / 63, b / 63)
    let best = 0, far = 1e9
    // Чистый чёрный — только для невидимого и почти чёрного.
    for (let i = r + g + b > 4 ? 1 : 0; i < labs.length; i++) { const q = labs[i], d = (q[0] - L) ** 2 * 0.8 + (q[1] - A) ** 2 * 1.5 + (q[2] - B) ** 2 * 1.5; if (d < far) { far = d; best = i } }
    data.set([...colors[best].map((v) => Math.round(v * 255)), 255], o)
  }
  const tex = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE)
  tex.needsUpdate = true
  ready.set(look, tex)
  return tex
}
