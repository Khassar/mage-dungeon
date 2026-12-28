import * as THREE from 'three'
import { CELL } from '../sim/grid.ts'
import type { Level } from '../sim/level.ts'
import { withVision, type Paint } from './materials.ts'
import { Art, FLOOR_H, FLOOR_W, tones } from './paint.ts'
import { buildFloor } from './stage.ts'
import { sculpt, tinted, type Part } from './shapes.ts'

const HEIGHT = 3.1

const SOIL = tones(72, 0.06, 6, 0.28, 0.56, 50, 85), TURF = tones(128, 0.095, 7, 0.27, 0.72, 180, 108)
/** Голая земля: комья и камешки. */
const DIRT = (() => {
  const art = new Art(FLOOR_W, FLOOR_H, 3)
  art.each((x, y) => art.set(x, y, SOIL[2]))
  for (let i = 0; i < 1500; i++) { const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), w = 2 + Math.floor(art.rand() * 5); art.rect(x, y, w, 1, SOIL[art.rand() < 0.6 ? 1 : 3]) }
  for (let i = 0; i < 150; i++) { const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H); art.stamp(x, y, i % 3 ? ['.aa.', 'abbc', '.cc.'] : ['.aaa.', 'abbbc', 'cbbcc', '.ccc.'], { a: SOIL[5], b: SOIL[4], c: SOIL[0] }) }
  return art.tex()
})()
/** Трава: ровный тон, пучки в три-пять травинок и редкие цветы. В альфе — порог, поэтому край дернины зубчатый. */
const GRASS = (() => {
  const art = new Art(FLOOR_W, FLOOR_H, 8), edge = new Art(FLOOR_W, FLOOR_H, 9)
  const height = new Float32Array(FLOOR_W * FLOOR_H).fill(0.35)
  art.each((x, y) => art.set(x, y, TURF[3]))
  for (let i = 0; i < 110; i++) { const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), w = 8 + Math.floor(art.rand() * 18), h = 3 + Math.floor(w / 4); for (let j = 0; j < h; j++) { const q = Math.round((w / 2) * Math.sqrt(1 - ((j - h / 2) / (h / 2 + 0.5)) ** 2)); art.rect(x - q, y + j, q * 2, 1, TURF[i % 3 ? 2 : 4]) } }
  const tufts = [['..a..', 'a.b.a', 'b.b.b', '.bcb.'], ['a...', 'b.a.', 'bab.', '.cb.'], ['.a.', 'b.a', '.cb'], ['a..a.', 'ba.b.', '.bab.', '.cbc.']]
  for (let i = 0; i < 1500; i++) {
    const x = Math.floor(art.rand() * FLOOR_W), y = Math.floor(art.rand() * FLOOR_H), up = art.rand() < 0.3 ? 1 : 0
    art.stamp(x, y, tufts[i % 4], { a: TURF[5 + up], b: TURF[4 + up], c: TURF[1] })
    for (let j = -3; j < 7; j++) for (let k = -3; k < 9; k++) height[((y + j + FLOOR_H) % FLOOR_H) * FLOOR_W + ((x + k + FLOOR_W) % FLOOR_W)] = 0.75
  }
  for (let i = 0; i < 60; i++) { const c = [0xf4f0ff, 0xffd65a, 0xff8fb8][i % 3]; art.stamp(Math.floor(art.rand() * FLOOR_W), Math.floor(art.rand() * FLOOR_H), ['.p.', 'pyp', '.p.', '.s.'], { p: c, y: 0xf0a030, s: TURF[1] }) }
  art.each((x, y) => art.alpha(x, y, height[y * FLOOR_W + x] + (edge.rand() - 0.5) * 0.1))
  return art.tex()
})()
/** Листва: перекрывающиеся листья со светлой кромкой; цвет даёт сам куст. */
const LEAFAGE = (() => {
  const art = new Art(96, 72, 4), g = (k: number) => Math.round(k * 255) * 0x10101
  art.each((x, y) => art.set(x, y, g(0.4)))
  const leaves = [['..aa.', '.abbc', 'abbcc', '.bcc.', '..c..'], ['.aaa..', 'abbbc.', '.bbbcd', '..ccd.'], ['..a.', '.abc', '.abc', 'abbc', '.bcd', '..d.']]
  for (let i = 0; i < 330; i++) art.stamp(Math.floor(art.rand() * 96), Math.floor(art.rand() * 72), leaves[i % 3], { a: g(1), b: g(0.82), c: g(0.64), d: g(0.34) })
  return art.tex()
})()
const leafage: Paint = { mode: 'floor', tex: LEAFAGE }

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function makeRock(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1.15, 1), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + 0.32 * Math.abs(Math.sin(p.getX(i) * 5.1 + p.getY(i) * 7.3 + p.getZ(i) * 3.7))
    p.setXYZ(i, p.getX(i) * k, Math.max(-0.1, p.getY(i) * k * 0.85 + 0.25), p.getZ(i) * k)
  }
  const moss = new THREE.IcosahedronGeometry(1)
  return sculpt([
    { geo: g, color: 0x6f7568 },
    { geo: moss, color: 0x5c8a2e, at: [0.2, 0.92, 0.1], scale: [0.6, 0.2, 0.5] },
    { geo: moss, color: 0x47732a, at: [-0.7, 0.4, 0.5], scale: [0.35, 0.25, 0.35] },
  ])
}

function makeLog(): THREE.BufferGeometry {
  const parts: Part[] = [
    { geo: new THREE.CylinderGeometry(0.48, 0.55, 3.7, 8), color: 0x5a3a22, at: [0, 0.45, 0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(0.4, 0.4, 3.74, 8), color: 0xb98a55, at: [0, 0.45, 0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(0.12, 0.17, 0.8, 5), color: 0x4a2f1c, at: [0.7, 0.95, 0.15], rot: [0.4, 0, -0.5] },
    { geo: new THREE.IcosahedronGeometry(1), color: 0x5c8a2e, at: [-0.5, 0.9, 0], scale: [0.8, 0.14, 0.4] },
  ]
  for (const [x, z, s] of [[-1.3, 0.5, 1], [-1.05, 0.62, 0.7], [1.2, -0.5, 0.9]]) {
    parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5), color: 0xf0e2c4, at: [x, 0.55, z], scale: [s, s, s] },
      { geo: new THREE.ConeGeometry(0.2, 0.18, 6), color: 0xd9502c, at: [x, 0.55 + 0.2 * s, z], scale: [s, s, s] })
  }
  return sculpt(parts)
}

/** Куст широких листьев, расходящихся от земли. */
function makeFern(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = []
  const a = new THREE.Color(0x3d8a2c), b = new THREE.Color(0x9ccc4a)
  for (let i = 0; i < 7; i++) {
    const an = (i / 7) * Math.PI * 2 + (i % 2) * 0.2, s = Math.sin(an), c = Math.cos(an), len = 0.8 + (i % 3) * 0.18, w = 0.17
    const root = [0, 0.05, 0], mid = [s * len * 0.55, 0.5, c * len * 0.55], tip = [s * len, 0.28, c * len]
    const l = [mid[0] + c * w, 0.44, mid[2] - s * w], r = [mid[0] - c * w, 0.44, mid[2] + s * w]
    for (const [tri, colors] of [[[root, l, mid], [a, a, b]], [[root, mid, r], [a, b, a]], [[l, tip, mid], [a, b, b]], [[mid, tip, r], [b, b, a]]] as const) {
      tri.forEach((p, k) => { pos.push(...p); col.push(colors[k].r, colors[k].g, colors[k].b) })
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

/** Джунгли: вместо стен — плотные заросли, посреди полян — стволы деревьев-великанов. */
export function buildJungleView(level: Level): THREE.Group {
  const group = new THREE.Group(), { grid } = level, rand = rng(11)
  const q = new THREE.Quaternion(), e = new THREE.Euler()
  type Item = { m: THREE.Matrix4; c: THREE.Color }
  const item = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color, tilt = 0): Item => {
    q.setFromEuler(e.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt))
    return { m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), c }
  }
  const instances = (geo: THREE.BufferGeometry, list: Item[], mat: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length)
    list.forEach((b, i) => { mesh.setMatrixAt(i, b.m); mesh.setColorAt(i, b.c) })
    mesh.frustumCulled = false
    group.add(mesh)
  }
  const around = (cx: number, cz: number, solid: boolean) => {
    let n = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && grid.isSolid(cx + i, cz + j) === solid) n++
    return n
  }
  const leaf = (light: number) => new THREE.Color().setHSL(0.27 + rand() * 0.08, 0.5 + rand() * 0.2, (0.15 + rand() * 0.09) * light)
  const bark = () => new THREE.Color(0x6a4a2e).multiplyScalar(0.7 + rand() * 0.5)

  const leaves: Item[] = [], fronds: Item[] = [], trunks: Item[] = [], giants: Item[] = [], ferns: Item[] = [], grass: Item[] = [], flowers: Item[] = []
  const white = new THREE.Color(1, 1, 1)
  for (let cz = 0; cz < grid.h; cz++) {
    for (let cx = 0; cx < grid.w; cx++) {
      const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
      if (!grid.isSolid(cx, cz)) {
        const edge = around(cx, cz, true)
        const spot = () => [x + (rand() - 0.5) * 1.8, z + (rand() - 0.5) * 1.8] as const
        for (let i = 0; i < edge; i++) {
          const [gx, gz] = spot(), h = 0.16 + rand() * 0.22
          grass.push(item(gx, h / 2, gz, 0.05, h, 0.05, new THREE.Color().setHSL(0.22 + rand() * 0.08, 0.55, 0.24 + rand() * 0.14), 0.7))
        }
        if (edge > 1 && rand() < 0.55) { const [gx, gz] = spot(), s = 0.6 + rand() * 0.5; ferns.push(item(gx, 0, gz, s, s, s, white)) }
        if (rand() < 0.12) {
          const c = new THREE.Color([0xff5fa2, 0xffc93c, 0xc77dff, 0xff7043][Math.floor(rand() * 4)])
          for (let i = 0; i < 3; i++) { const [gx, gz] = spot(); flowers.push(item(gx, 0.2 + rand() * 0.12, gz, 0.09, 0.07, 0.09, c, 0.5)) }
        }
        continue
      }
      const open = around(cx, cz, false)
      if (!open) continue
      if (open === 8) {
        giants.push(item(x, 0, z, 1, 1, 1, bark()))
        for (let i = 0; i < 5; i++) { const a = rand() * 6.3, s = 0.7 + rand() * 0.4; ferns.push(item(x + Math.sin(a) * 1.15, 0, z + Math.cos(a) * 1.15, s, s, s, white)) }
        continue
      }
      // Низкий плотный подлесок остаётся, даже когда верх срезан ради обзора.
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        leaves.push(item(x + dx + (rand() - 0.5) * 0.3, 0.12, z + dz + (rand() - 0.5) * 0.3, 0.85, 0.5, 0.85, leaf(0.75), 0.3))
      }
      for (let i = 0; i < 6; i++) {
        const k = i / 5, r = 0.75 + rand() * 0.45
        leaves.push(item(x + (rand() - 0.5) * 1.3, 0.7 + k * (HEIGHT - 1) + rand() * 0.3, z + (rand() - 0.5) * 1.3, r, r * 0.7, r, leaf(0.8 + k * 0.6), 0.9))
      }
      // Широкие листья торчат из зарослей во все стороны.
      for (let i = 0; i < 4; i++) {
        const a = rand() * Math.PI * 2, s = 1 + rand() * 0.8
        fronds.push(item(x + Math.sin(a) * 0.75, 0.55 + (i / 3) * (HEIGHT - 0.5), z + Math.cos(a) * 0.75, s, s, s, new THREE.Color().setScalar(0.45 + rand() * 0.5), 1.1))
      }
      if (rand() < 0.45) trunks.push(item(x + (rand() - 0.5) * 0.8, HEIGHT / 2, z + (rand() - 0.5) * 0.8, 0.26 + rand() * 0.16, HEIGHT, 0.26 + rand() * 0.16, bark(), 0.12))
    }
  }
  const wall = () => withVision(new THREE.MeshLambertMaterial(), 'wall', { paint: leafage })
  const plain = () => withVision(new THREE.MeshLambertMaterial({ flatShading: true }), 'world')
  instances(new THREE.IcosahedronGeometry(1, 1), leaves, wall())
  instances(new THREE.CylinderGeometry(0.8, 1, 1, 6), trunks, withVision(new THREE.MeshLambertMaterial(), 'wall'))
  const root = new THREE.ConeGeometry(0.42, 1.5, 4)
  instances(sculpt([
    { geo: new THREE.CylinderGeometry(0.82, 1.05, HEIGHT, 9), color: 0xffffff, at: [0, HEIGHT / 2, 0] },
    ...[0, 1, 2, 3, 4].map((i): Part => ({ geo: root, color: 0xe6e6e6, at: [Math.sin(i * 1.257) * 0.95, 0.3, Math.cos(i * 1.257) * 0.95], rot: [Math.cos(i * 1.257) * -0.75, 0, Math.sin(i * 1.257) * 0.75] })),
  ]), giants, withVision(tinted(), 'wall'))
  const leafy = () => { const m = tinted(); m.side = THREE.DoubleSide; return m }
  instances(makeFern(), ferns, withVision(leafy(), 'world'))
  instances(makeFern(), fronds, withVision(leafy(), 'wall'))
  instances(new THREE.ConeGeometry(1, 1, 3), grass, plain())
  instances(new THREE.OctahedronGeometry(1), flowers, plain())

  buildFloor(group, grid, { mode: 'floor', tex: DIRT, alt: GRASS, mix: '(patches(vWPos.xz) * 0.8 + 0.18)' }, undefined, (cx, cz) => !grid.isSolid(cx, cz) || around(cx, cz, false) > 0)

  // Лужи: илистый берег, тёмная вода, кувшинки и камыш.
  const swamp: Part[] = [], round = (r: number) => new THREE.CircleGeometry(r, 18).rotateX(-Math.PI / 2), pad = new THREE.CircleGeometry(1, 8, 0.4, 5.6).rotateX(-Math.PI / 2)
  const reed = new THREE.ConeGeometry(0.035, 1, 4).translate(0, 0.5, 0), head = new THREE.CylinderGeometry(0.06, 0.06, 0.26, 5), blossom = new THREE.OctahedronGeometry(0.1)
  for (const [i, o] of level.puddles.entries()) {
    swamp.push({ geo: round(o.r + 0.55), color: 0x3a2c1c, at: [o.x, 0.02, o.z] }, { geo: round(o.r), color: 0x24474a, at: [o.x, 0.04, o.z], glow: 0.12 }, { geo: round(o.r * 0.72), color: 0x17343c, at: [o.x, 0.05, o.z], glow: 0.12 })
    const shore = (a: number, k: number) => ({ x: o.x + Math.sin(a) * o.r * k, z: o.z + Math.cos(a) * o.r * k })
    // Блики и кувшинки на воде.
    for (let j = 0; j < 3; j++) { const q = shore(rand() * 6.3, Math.sqrt(rand()) * 0.8); swamp.push({ geo: round(1), color: 0x5f9496, at: [q.x, 0.055, q.z], rot: [0, 0.7, 0], scale: [0.35 + rand() * 0.4, 1, 0.035], glow: 0.3 }) }
    for (let j = 0; j < 2; j++) {
      const q = shore(rand() * 6.3, 0.3 + rand() * 0.55), s = 0.22 + rand() * 0.2
      swamp.push({ geo: pad, color: 0x4d8a35, at: [q.x, 0.07, q.z], rot: [0, rand() * 6.3, 0], scale: [s, 1, s] })
      if (rand() < 0.35) swamp.push({ geo: blossom, color: 0xf0c4dc, at: [q.x, 0.14, q.z] })
    }
    for (let j = 0; j < 7; j++) {
      const q = shore(rand() * 6.3, 0.98 + rand() * 0.14), h = 0.8 + rand() * 0.7
      // Берег одного круга может оказаться посреди соседнего: там камыш не нужен.
      if (level.puddles.some((w, k) => k !== i && Math.hypot(w.x - q.x, w.z - q.z) < w.r)) continue
      swamp.push({ geo: reed, color: 0x6f8a3a, at: [q.x, 0, q.z], rot: [(rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3], scale: [1, h, 1] }, { geo: head, color: 0x5a3a1e, at: [q.x, h * 0.85, q.z] })
    }
  }
  if (swamp.length) {
    const water = new THREE.Mesh(sculpt(swamp), withVision(tinted(), 'world'))
    group.add(water)
  }

  const models: Record<string, THREE.BufferGeometry> = { rock: makeRock(), log: makeLog() }
  const mat = withVision(tinted(), 'world')
  for (const o of level.props) {
    const m = new THREE.Mesh(models[o.model], mat)
    m.position.set(o.x, 0, o.z)
    m.rotation.y = o.rot
    group.add(m)
  }
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
  return group
}
