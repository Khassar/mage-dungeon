import * as THREE from 'three'
import type { Level } from '../sim/level.ts'
import type { Assets } from './assets.ts'
import { Art, brickWall, cellHash, slabFloor, tones } from './paint.ts'
import { buildFloor, buildShell, footShade } from './stage.ts'

const HEIGHT = 3
export const TORCH_Y = 1.65
const STONE = tones(68, 0.035, 9, 0.24, 0.74), BLOCK = tones(75, 0.045, 7, 0.27, 0.84), ROOF = tones(280, 0.045, 5, 0.2, 0.42)

const FLOOR = slabFloor(7, STONE, { base: 5, chips: 0.03, cracks: 34 }).tex()
const TOP = slabFloor(3, ROOF, { base: 2, chips: 0.02, cracks: 20 }).tex()
/** Кладка: чистая, со мхом, с выпавшим камнем, с решёткой стока. */
const WALLS = (() => {
  const n = 5, high = 34, art = new Art(24 * n, high, 5), moss = tones(135, 0.09, 4, 0.34, 0.62)
  for (let i = 0; i < n; i++) brickWall(art, i * 24, high, BLOCK, { high: i === 4 ? 9 : 7, long: 12 })
  for (let i = 0; i < 40; i++) { const x = 24 + Math.floor(art.rand() * 24), y = Math.floor(art.rand() ** 2 * 16); for (let k = 0; k < 3; k++) art.set(24 + ((x + k) % 24), y, moss[1 + Math.floor(art.rand() * 3)]) }
  art.rect(54, 15, 8, 6, BLOCK[0]); art.rect(55, 15, 7, 5, 0x120c18); art.rect(54, 14, 9, 1, BLOCK[5])
  art.stamp(77, 6, ['.dddddddd.', 'dkkkkkkkkd', 'dkmkmkmkkd', 'dkmkmkmkkd', 'dkmkmkmkkd', 'dkmkmkmkkd', 'dddddddddd'], { d: BLOCK[1], k: 0x0c0812, m: 0x6a7080 })
  return art.tex()
})()

/** Подземелье: плиты и кладка расписаны по пикселям, мебель — готовые модели. */
export function buildDungeon(level: Level, assets: Assets): THREE.Group {
  const group = new THREE.Group(), { grid } = level, plain = new THREE.Color(0x8a8378)
  const tint = (cx: number, cz: number) => {
    const r = level.rooms.find((q) => cx >= q.x && cx < q.x + q.w && cz >= q.z && cz < q.z + q.h), c = new THREE.Color(r ? r.tint : 0x77746e)
    // Комнаты различаются тоном, а не яркостью.
    return new THREE.Color(c.r / plain.r, c.g / plain.g, c.b / plain.b).multiplyScalar(0.95)
  }
  buildFloor(group, grid, { mode: 'floor', tex: FLOOR }, tint)
  buildShell(group, grid, { height: HEIGHT, wall: WALLS, top: TOP, tile: (cx, cz) => { const k = cellHash(cx, cz, 9); return k < 0.62 ? 0 : k < 0.78 ? 1 : k < 0.84 ? 2 : k < 0.88 ? 3 : 4 } })
  footShade(group, (x, z) => grid.isSolid(x, z), grid)

  for (const p of level.props) {
    const o = assets.props.get(p.model)!.clone()
    o.position.set(p.x, 0, p.z)
    o.rotation.y = p.rot
    o.scale.setScalar(p.scale)
    group.add(o)
  }
  for (const t of level.torches) {
    const o = assets.torch.clone()
    o.position.set(t.x, TORCH_Y, t.z)
    o.rotation.y = t.rot
    group.add(o)
  }
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
