import * as THREE from 'three'
import { CELL, Grid } from '../sim/grid.ts'
import { zoneAt, type Level } from '../sim/level.ts'
import type { Assets } from './assets.ts'
import { buildCityView, type CityParts } from './city.ts'
import { buildDungeon } from './dungeon.ts'
import { buildHellView } from './hell.ts'
import { buildHiveView } from './hive.ts'
import { buildJungleView } from './jungle.ts'
import { withVision } from './materials.ts'
import { limb } from './rig.ts'
import { sculpt, tinted, type Part } from './shapes.ts'
import { buildShipView, type Flicker } from './ship.ts'

type V = [number, number, number]
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1)
const b = (color: number, at: V, scale: V, glow = 0, rot: V = [0, 0, 0]): Part => ({ geo: box, color, at, scale, glow, rot })
/** На сколько клеток соседний зал виден строителю: лишнее потом срезается, зато на стыке не вырастает стена. */
const OVERLAP = 3

/** Уровень, в котором остался только один зал со своими проходами. */
function only(level: Level, hall: number): Level {
  const { grid } = level, zones = level.zones!.filter((o) => o.hall === hall), part = new Grid(grid.w, grid.h)
  const leaf = (cx: number, cz: number) => level.barriers!.some((g) => cx >= g.x && cx < g.x + g.w && cz >= g.z && cz < g.z + g.h)
  for (const o of zones) for (let cz = Math.max(0, o.z - OVERLAP); cz < Math.min(grid.h, o.z + o.h + OVERLAP); cz++) for (let cx = Math.max(0, o.x - OVERLAP); cx < Math.min(grid.w, o.x + o.w + OVERLAP); cx++) {
    if (!grid.isSolid(cx, cz) || leaf(cx, cz)) part.carve(cx, cz, 1, 1)
  }
  part.finalize()
  const mine = <T extends { x: number; z: number }>(list: T[]) => list.filter((q) => zoneAt(level, q.x + 0.01, q.z + 0.01) === hall)
  return {
    ...level, grid: part, rooms: [level.halls![hall]], props: mine(level.props).filter((p) => p.model !== 'fir'), torches: mine(level.torches.map((t) => ({ ...t }))), lamps: mine(level.lamps),
    pools: mine(level.pools), puddles: mine(level.puddles), springs: mine(level.springs), enemies: mine(level.enemies), obelisks: mine(level.obelisks), crystals: mine(level.crystals), doors: hall === 4 ? level.doors : [], barriers: [],
  }
}

/** Срезает всё, что строитель поставил за границей зала. */
function trim(group: THREE.Group, level: Level, hall: number) {
  const mine = (x: number, z: number) => zoneAt(level, x, z) === hall, m = new THREE.Matrix4(), c = new THREE.Color()
  for (const o of [...group.children]) {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) continue
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const list = mesh as THREE.InstancedMesh
      let n = 0
      for (let i = 0; i < list.count; i++) {
        list.getMatrixAt(i, m)
        if (!mine(m.elements[12], m.elements[14])) continue
        if (n !== i) { list.setMatrixAt(n, m); if (list.instanceColor) { list.getColorAt(i, c); list.setColorAt(n, c) } }
        n++
      }
      list.count = n
      if (!n) group.remove(list)
      continue
    }
    const { position: p } = mesh.geometry.attributes
    if (p.count === 4) {
      // Сплошная подложка на всю карту: вместо неё — по куску на каждый участок зала.
      group.remove(mesh)
      for (const z of level.zones!) if (z.hall === hall) {
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(z.w * CELL, z.h * CELL).rotateX(-Math.PI / 2), mesh.material)
        plate.position.set((z.x + z.w / 2) * CELL, mesh.position.y, (z.z + z.h / 2) * CELL)
        plate.updateMatrix(); plate.matrixAutoUpdate = false
        group.add(plate)
      }
    } else if (mesh.position.x === 0 && mesh.position.z === 0 && !mesh.geometry.index) {
      // Земля одним куском: оставляем только свои треугольники.
      const keep: number[] = [], old = mesh.geometry
      for (let i = 0; i < p.count; i += 3) if (mine((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3)) keep.push(i, i + 1, i + 2)
      const geo = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(old.attributes)) {
        const to = new Float32Array(keep.length * a.itemSize)
        keep.forEach((k, i) => { for (let j = 0; j < a.itemSize; j++) to[i * a.itemSize + j] = a.array[k * a.itemSize + j] })
        geo.setAttribute(name, new THREE.BufferAttribute(to, a.itemSize))
      }
      old.dispose()
      mesh.geometry = geo
    }
  }
}

/** Ёлка с огнями: живая посреди железной мастерской. */
const FIR = sculpt([
  limb([0, 0, 0], [0, 1, 0], 0.3, 0.22, 0x4a3120, 0, 7), { geo: new THREE.CylinderGeometry(0.7, 0.85, 0.4, 9), color: 0x7a1218, at: [0, 0.2, 0] },
  ...[0, 1, 2, 3].map((i): Part => ({ geo: new THREE.ConeGeometry(1.75 - i * 0.38, 1.7, 9), color: [0x1f5a34, 0x24693c][i % 2], at: [0, 1.5 + i * 0.95, 0], rot: [0, i * 0.5, 0] })),
  ...[0, 1, 2].map((i): Part => ({ geo: new THREE.ConeGeometry(1.2 - i * 0.36, 0.5, 9), color: 0xa9b6c4, at: [0, 2.2 + i * 0.95, 0], rot: [0, i * 0.5, 0] })),
  ...Array.from({ length: 22 }, (_, i): Part => { const k = i / 22, r = 1.6 * (1 - k * 0.8), a = i * 2.4; return { geo: ball, color: [0xff3a3a, 0x3dff7a, 0xffc23a, 0x4a9dff][i % 4], at: [Math.sin(a) * r, 1 + k * 3.6, Math.cos(a) * r], scale: [0.11, 0.11, 0.11], glow: 2.4 } }),
  { geo: new THREE.OctahedronGeometry(0.34), color: 0xffd040, at: [0, 5.35, 0], glow: 2.6 },
])
/** Половина ворот: кованые листы, засов и горящие полосы. */
const PANEL = (len: number) => sculpt([
  b(0x4a4650, [0, 1.75, 0], [0.62, 3.5, len]), b(0x25222a, [0, 0.25, 0], [0.86, 0.5, len]), b(0x25222a, [0, 3.35, 0], [0.86, 0.34, len]), b(0x25222a, [0, 1.75, 0], [0.8, 0.26, len]),
  ...[-0.38, 0, 0.38].map((k) => b(0x6d6672, [0, 1.75, k * len], [0.76, 3.3, 0.2])),
  ...[-1, 1].flatMap((s) => [b(0xff2f3a, [s * 0.4, 2.45, 0], [0.06, 0.12, len * 0.84], 2), ...[0.75, 1.3, 2.9].flatMap((y) => [-0.19, 0.19].map((k): Part => ({ geo: ball, color: 0x8d8794, at: [s * 0.36, y, k * len], scale: [0.09, 0.09, 0.09] })))]),
])

/** Последний уровень: каждый зал строит тот же строитель, что и уровень, на который зал похож. */
export function buildGauntletView(level: Level, assets: Assets): THREE.Group {
  const group = new THREE.Group(), zones: THREE.Group[] = [], flicker: Flicker[] = [], parts: CityParts = { doors: [], gates: [], covers: [] }
  level.halls!.forEach((h, i) => {
    const part = only(level, i)
    const view = { dungeon: () => buildDungeon(part, assets), gauntlet: () => buildDungeon(part, assets), jungle: () => buildJungleView(part), ship: () => buildShipView(part), hell: () => buildHellView(part), city: () => buildCityView(part), hive: () => buildHiveView(part) }[h.look]()
    const city = view.userData.city as CityParts | undefined
    if (city) { parts.doors = city.doors; parts.covers = city.covers }
    flicker.push(...((view.userData.flicker ?? []) as Flicker[]))
    trim(view, level, i)
    zones.push(view)
    group.add(view)
  })
  const wall = withVision(tinted(), 'wall'), solid = withVision(tinted(), 'world')
  level.barriers!.forEach((g, i) => {
    const len = (g.h * CELL) / 2, geo = PANEL(len)
    const make = (side: number) => {
      const m = new THREE.Mesh(geo, wall)
      m.position.set((g.x + g.w / 2) * CELL, 0, (g.z + g.h / 2) * CELL + (side * len) / 2)
      m.castShadow = m.receiveShadow = true
      zones[i].add(m)
      return m
    }
    parts.gates.push({ a: make(-1), b: make(1) })
  })
  for (const p of level.props) {
    if (p.model !== 'fir') continue
    const m = new THREE.Mesh(FIR, solid)
    m.position.set(p.x, 0, p.z)
    m.rotation.y = p.rot
    m.castShadow = m.receiveShadow = true
    m.updateMatrix(); m.matrixAutoUpdate = false
    zones[zoneAt(level, p.x, p.z)].add(m)
  }
  Object.assign(group.userData, { zones, flicker, city: parts })
  return group
}
