import * as THREE from 'three'
import { CELL } from '../sim/grid.ts'
import type { Level } from '../sim/level.ts'
import type { Assets } from './assets.ts'
import { withVision } from './materials.ts'

const LAYER = 0.6
const LAYERS = 5
export const TORCH_Y = 1.65

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Собирает геометрию подземелья: кладка и плиты — инстансы, мебель — готовые модели. */
export function buildDungeon(level: Level, assets: Assets): THREE.Group {
  const group = new THREE.Group()
  const { grid } = level
  const rand = rng(7)
  const box = new THREE.BoxGeometry(1, 1, 1)

  type Block = { m: THREE.Matrix4; c: THREE.Color }
  const bricks: Block[] = [], slabs: Block[] = []
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  const add = (list: Block[], x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color, twist = 0.03) => {
    q.setFromAxisAngle(up, (rand() - 0.5) * twist)
    list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), c })
  }

  const roomTint = (cx: number, cz: number) => {
    const r = level.rooms.find((r) => cx >= r.x && cx < r.x + r.w && cz >= r.z && cz < r.z + r.h)
    return new THREE.Color(r ? r.tint : 0x77746e)
  }
  const nearFloor = (cx: number, cz: number) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!grid.isSolid(cx + i, cz + j)) return true
    return false
  }

  for (let cz = 0; cz < grid.h; cz++) {
    for (let cx = 0; cx < grid.w; cx++) {
      const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL
      if (grid.isSolid(cx, cz)) {
        if (!nearFloor(cx, cz)) continue
        for (let l = 0; l < LAYERS; l++) {
          const alongX = (l + cx + cz) % 2 === 0
          for (const s of [-0.5, 0.5]) {
            const c = new THREE.Color(0x77716b).multiplyScalar(0.62 + rand() * 0.62)
            c.offsetHSL((rand() - 0.5) * 0.03, 0, 0)
            const top = l === LAYERS - 1
            const h = LAYER - 0.02 - (top ? rand() * 0.14 : 0)
            const bulge = l === 0 ? 0.1 : 0.03
            const w = 0.97 + rand() * 0.02, d = CELL + bulge + rand() * 0.05
            add(bricks, x + (alongX ? 0 : s), l * LAYER + h / 2, z + (alongX ? s : 0), alongX ? d : w + bulge, h, alongX ? w + bulge : d, c)
          }
        }
      } else {
        const base = roomTint(cx, cz)
        const shade = () => base.clone().multiplyScalar(0.72 + rand() * 0.38)
        const kind = rand()
        const slab = (dx: number, dz: number, w: number, d: number) => {
          const y = rand() * 0.035
          add(slabs, x + dx, y - 0.1, z + dz, w - 0.05, 0.2, d - 0.05, shade(), 0.02)
        }
        if (kind < 0.35) slab(0, 0, 2, 2)
        else if (kind < 0.55) { slab(-0.5, 0, 1, 2); slab(0.5, 0, 1, 2) }
        else if (kind < 0.75) { slab(0, -0.5, 2, 1); slab(0, 0.5, 2, 1) }
        else for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) slab(a, b, 1, 1)
      }
    }
  }

  const instances = (list: Block[], mat: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(box, mat, list.length)
    list.forEach((b, i) => { mesh.setMatrixAt(i, b.m); mesh.setColorAt(i, b.c) })
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  instances(bricks, withVision(new THREE.MeshLambertMaterial(), 'wall'))
  instances(slabs, withVision(new THREE.MeshLambertMaterial(), 'world'))

  // Тёмный раствор в швах между плитами.
  const mortar = new THREE.Mesh(new THREE.PlaneGeometry(grid.worldW, grid.worldH), withVision(new THREE.MeshLambertMaterial({ color: 0x25221f }), 'world'))
  mortar.rotation.x = -Math.PI / 2
  mortar.position.set(grid.worldW / 2, -0.04, grid.worldH / 2)
  group.add(mortar)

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
