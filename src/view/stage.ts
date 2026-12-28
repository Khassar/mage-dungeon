import * as THREE from 'three'
import { CELL, type Grid } from '../sim/grid.ts'
import { CUT_HEIGHT, withVision, type Paint, type VisionKind } from './materials.ts'

type V = [number, number, number]
const WHITE = new THREE.Color(1, 1, 1)

/** Плоские прямоугольники, собранные в одну сетку: пол, стены и всё, что расписано по пикселям. */
export class Quads {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private tile: number[] = []
  /** a → b → c → d против часовой стрелки, если смотреть на лицо. */
  add(a: V, b: V, c: V, d: V, n: V, color = WHITE, tile = 0) {
    for (const p of [a, b, c, a, c, d]) { this.pos.push(...p); this.nor.push(...n); this.col.push(color.r, color.g, color.b); this.tile.push(tile) }
  }
  floor(x: number, y: number, z: number, w: number, d: number, color?: THREE.Color) { this.add([x, y, z + d], [x + w, y, z + d], [x + w, y, z], [x, y, z], [0, 1, 0], color) }
  mesh(mat: THREE.Material) {
    const g = new THREE.BufferGeometry()
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['tile', this.tile, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n))
    return new THREE.Mesh(g, mat)
  }
}

export const painted = (kind: VisionKind, paint: Paint) => withVision(new THREE.MeshLambertMaterial({ vertexColors: true }), kind, { paint })

export interface Shell {
  height: number
  /** Расписанные столбцы по 24 пикселя: по одному на каждый вид стены. */
  wall: THREE.Texture
  /** Верх стен. */
  top: THREE.Texture
  tile: (cx: number, cz: number, dx: number, dz: number) => number
  tint?: (cx: number, cz: number) => THREE.Color
  solid?: (cx: number, cz: number) => boolean
}

/** Стены уровня: низ стоит всегда, верх срезается, когда заслоняет пол. Видны только грани, обращённые к камере. */
export function buildShell(group: THREE.Group, grid: Grid, { height, wall, top, tile, tint = () => WHITE, solid = (x, z) => grid.isSolid(x, z) }: Shell) {
  const low = new Quads(), high = new Quads(), step = new Quads(), roof = new Quads()
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) {
    if (!solid(cx, cz)) continue
    let near = false
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near ||= !solid(cx + i, cz + j)
    if (!near) continue
    const x = cx * CELL, z = cz * CELL, X = x + CELL, Z = z + CELL, c = tint(cx, cz)
    step.floor(x, CUT_HEIGHT, z, CELL, CELL, c)
    roof.floor(x, height, z, CELL, CELL, c)
    for (const [q, a, b] of [[low, 0, CUT_HEIGHT], [high, CUT_HEIGHT, height]] as const) {
      if (!solid(cx, cz + 1)) q.add([x, a, Z], [X, a, Z], [X, b, Z], [x, b, Z], [0, 0, 1], c, tile(cx, cz, 0, 1))
      if (!solid(cx + 1, cz)) q.add([X, a, Z], [X, a, z], [X, b, z], [X, b, Z], [1, 0, 0], c, tile(cx, cz, 1, 0))
    }
  }
  const face: Paint = { mode: 'wall', tex: wall }, cap: Paint = { mode: 'floor', tex: top }
  group.add(low.mesh(painted('world', face)), high.mesh(painted('wall', face)), step.mesh(painted('world', cap)), roof.mesh(painted('wall', cap)))
}

/** Пол по клеткам; оттенок у каждой свой. */
export function buildFloor(group: THREE.Group, grid: Grid, paint: Paint, tint: (cx: number, cz: number) => THREE.Color = () => WHITE, open = (cx: number, cz: number) => !grid.isSolid(cx, cz)) {
  const q = new Quads()
  for (let cz = 0; cz < grid.h; cz++) for (let cx = 0; cx < grid.w; cx++) if (open(cx, cz)) q.floor(cx * CELL, 0, cz * CELL, CELL, CELL, tint(cx, cz))
  group.add(q.mesh(painted('world', paint)))
}

/** Тень: умножает то, что уже нарисовано, и не трогает номер предмета. */
export const shadeMat = (k = 0.55) => new THREE.MeshBasicMaterial({
  color: new THREE.Color(k * 0.95, k * 0.95, k * 1.1), transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
})

/** Полоска тени у подножия стен: без неё стены будто приклеены к полу. */
export function footShade(group: THREE.Group, solid: (cx: number, cz: number) => boolean, grid: Grid, wide = 0.42) {
  const q = new Quads()
  for (let cz = 1; cz < grid.h - 1; cz++) for (let cx = 1; cx < grid.w - 1; cx++) {
    if (solid(cx, cz)) continue
    const x = cx * CELL, z = cz * CELL, a = solid(cx, cz - 1), b = solid(cx - 1, cz)
    if (a) q.floor(x, 0.012, z, CELL, wide)
    if (b) q.floor(x, 0.012, z + (a ? wide : 0), wide, CELL - (a ? wide : 0))
  }
  const m = q.mesh(shadeMat(0.62))
  m.renderOrder = -2
  group.add(m)
}
