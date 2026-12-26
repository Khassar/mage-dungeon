import * as THREE from 'three'
import { repaint } from './repaint.ts'
import { sculpt, type Part } from './shapes.ts'

export const REPTILE_SCALE = 1.14
const HIDDEN = ['Rogue_Head', 'Rogue_Cape', 'Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable']
const SCALES = 0x33403a, DARK = 0x161d1b, BELLY = 0x6d5f49, HORN = 0x857a60, EYE = 0xff2a10, TOOTH = 0xd9cfb2, BLOOD = 0x5a0d0c

/** Рептилоид собран на скелете разбойника: своя голова ящера с гребнем, хвост и копьё с каменным наконечником. */
export function makeReptile(root: THREE.Object3D): THREE.Object3D {
  const skins = new Map<THREE.Texture, THREE.Texture>()
  root.traverse((o) => {
    if (HIDDEN.includes(o.name)) o.visible = false
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    if (mat.map) {
      if (!skins.has(mat.map)) {
        skins.set(mat.map, repaint(mat.map, ({ h, s, l }) => {
          if (h > 0.02 && h < 0.13 && l > 0.6 && s > 0.4) return { h: 0.42, s: 0.14, l: l * 0.27 }
          // Рукава и рубаха становятся чешуёй, перчатки и сапоги — тёмной кожей.
          if (h > 0.38 && h < 0.52 && s > 0.5) return { h: 0.42, s: 0.14, l: Math.min(0.2, l * 0.75) }
          if (h > 0.01 && h < 0.09 && s < 0.6) return { h: 0.03, s: 0.35, l: l * 0.27 }
          return null
        }))
      }
      mat.map = skins.get(mat.map)!
    }
    mesh.material = mat
  })

  const attach = (bone: string, parts: Part[]) => {
    const b = root.getObjectByName(bone)
    if (!b) throw new Error(`У рептилоида нет кости ${bone}`)
    b.add(new THREE.Mesh(sculpt(parts), new THREE.MeshStandardMaterial({ vertexColors: true })))
  }
  const ball = new THREE.IcosahedronGeometry(1, 1), spike = new THREE.ConeGeometry(1, 1, 4), box = new THREE.BoxGeometry(1, 1, 1)
  const head: Part[] = [
    { geo: ball, color: SCALES, at: [0, 0.42, -0.02], scale: [0.44, 0.42, 0.5] },
    { geo: box, color: SCALES, at: [0, 0.4, 0.55], rot: [0.12, 0, 0], scale: [0.42, 0.2, 0.62] },
    { geo: box, color: BELLY, at: [0, 0.2, 0.48], rot: [0.34, 0, 0], scale: [0.36, 0.1, 0.6] },
    { geo: box, color: BLOOD, at: [0, 0.27, 0.5], rot: [0.24, 0, 0], scale: [0.3, 0.06, 0.56] },
    { geo: ball, color: BELLY, at: [0, 0.12, 0.05], scale: [0.3, 0.24, 0.34] },
  ]
  for (const s of [-1, 1]) {
    head.push(
      { geo: ball, color: DARK, at: [s * 0.29, 0.62, 0.24], scale: [0.16, 0.12, 0.18] },
      { geo: ball, color: EYE, at: [s * 0.34, 0.55, 0.36], rot: [0, 0, s * 0.4], scale: [0.09, 0.05, 0.1], glow: 2.2 },
      // Тяжёлые брови: взгляд исподлобья.
      { geo: box, color: DARK, at: [s * 0.28, 0.66, 0.36], rot: [0.25, s * 0.2, s * 0.5], scale: [0.3, 0.1, 0.34] },
      { geo: spike, color: TOOTH, at: [s * 0.07, 0.25, 0.86], rot: [Math.PI, 0, 0], scale: [0.04, 0.17, 0.04] },
      { geo: spike, color: TOOTH, at: [s * 0.19, 0.24, 0.66], scale: [0.035, 0.16, 0.035] },
      { geo: spike, color: TOOTH, at: [s * 0.16, 0.26, 0.76], rot: [Math.PI, 0, 0], scale: [0.05, 0.22, 0.05] },
      { geo: spike, color: TOOTH, at: [s * 0.18, 0.27, 0.55], rot: [Math.PI, 0, 0], scale: [0.04, 0.17, 0.04] },
      { geo: spike, color: HORN, at: [s * 0.42, 0.52, -0.22], rot: [-0.7, 0, -s * 1.1], scale: [0.07, 0.5, 0.2] },
    )
  }
  for (let i = 0; i < 4; i++) head.push({ geo: spike, color: HORN, at: [0, 0.84 - i * i * 0.05, 0.16 - i * 0.2], rot: [-0.35 - i * 0.28, 0, 0], scale: [0.06, 0.42 - i * 0.05, 0.17] })
  attach('head', head)

  const tail: Part[] = []
  for (let i = 0; i < 6; i++) {
    const k = 1 - i / 6.4
    tail.push({ geo: ball, color: i % 2 ? DARK : SCALES, at: [0, -0.02 - i * 0.055, -0.24 - i * 0.24], scale: [0.25 * k, 0.23 * k, 0.24] })
    if (i < 5) tail.push({ geo: spike, color: HORN, at: [0, 0.16 - i * 0.09, -0.26 - i * 0.24], rot: [-0.6, 0, 0], scale: [0.04, 0.22 * k, 0.1] })
  }
  attach('hips', tail)

  // Трофеи на груди: черепа и кости на верёвке.
  const skull = (x: number, y: number, z: number, k: number): Part[] => [
    { geo: ball, color: 0xb9ad90, at: [x, y, z], scale: [0.12 * k, 0.13 * k, 0.12 * k] },
    { geo: box, color: 0xa39778, at: [x, y - 0.12 * k, z + 0.03 * k], scale: [0.13 * k, 0.08 * k, 0.1 * k] },
    ...[-1, 1].map((s): Part => ({ geo: ball, color: 0x0a0706, at: [x + s * 0.05 * k, y, z + 0.1 * k], scale: [0.035 * k, 0.045 * k, 0.04 * k] })),
  ]
  attach('chest', [
    ...skull(0, 0.02, 0.36, 1.1), ...skull(-0.24, 0.12, 0.32, 0.8), ...skull(0.24, 0.12, 0.32, 0.8),
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((i): Part => ({ geo: spike, color: HORN, at: [s * (0.42 + i * 0.05), 0.46, 0.14 - i * 0.16], rot: [(i - 1) * -0.5, 0, -s * 0.7], scale: [0.06, 0.34, 0.06] }))),
  ])

  const pole = new THREE.CylinderGeometry(1, 1, 1, 5)
  attach('handslotr', [
    { geo: pole, color: 0x2e2018, at: [0, 0.35, 0], scale: [0.05, 2.5, 0.05] },
    { geo: spike, color: 0x7d7a74, at: [0, 1.86, 0], scale: [0.14, 0.78, 0.06] },
    { geo: spike, color: BLOOD, at: [0, 2.16, 0], scale: [0.075, 0.5, 0.05] },
    ...[-1, 1].map((s): Part => ({ geo: spike, color: 0x7d7a74, at: [s * 0.12, 1.66, 0], rot: [0, 0, s * 2.5], scale: [0.05, 0.32, 0.05] })),
    { geo: pole, color: 0x4a120e, at: [0, 1.5, 0], scale: [0.09, 0.16, 0.09] },
  ])
  return root
}
