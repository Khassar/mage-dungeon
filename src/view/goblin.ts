import * as THREE from 'three'
import { repaint, type Hsl } from './repaint.ts'

/** Во сколько раз гоблин крупнее обычного персонажа. */
export const GOBLIN_SCALE = 1.12
const HIDDEN = ['Barbarian_Hat', 'Barbarian_Cape', 'Mug', 'Barbarian_Round_Shield', '1H_Axe', '1H_Axe_Offhand']

/** Кожа становится зелёной, синяя ткань — бурой, а на лице седина — тёмно-зелёной. */
const paint = (face: boolean) => ({ h, s, l }: Hsl): Hsl | null => {
  if (h > 0.02 && h < 0.13 && l > 0.66 && s > 0.45) return { h: 0.26, s: 0.5, l: l * 0.5 }
  if (face && l > 0.2) return { h: 0.27, s: 0.45, l: l * 0.42 }
  if (h > 0.52 && h < 0.68 && s > 0.25) return { h: 0.04, s: 0.45, l: l * 0.7 }
  return null
}

/**
 * Готового гоблина в наборе нет, поэтому собираем его из варвара:
 * тот же скелет и анимации, но зелёная кожа, острые уши, длинный нос, клыки и горящие глаза.
 */
export function makeGoblin(root: THREE.Object3D): THREE.Object3D {
  const skins = new Map<string, THREE.Texture>()
  root.traverse((o) => {
    if (HIDDEN.includes(o.name)) o.visible = false
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    if (mat.map) {
      const face = o.name === 'Barbarian_Head', key = `${mat.map.uuid}${face}`
      if (!skins.has(key)) skins.set(key, repaint(mat.map, paint(face)))
      mat.map = skins.get(key)!
    }
    mesh.material = mat
  })

  const head = root.getObjectByName('head')
  if (!head) throw new Error('У гоблина нет кости head')
  const skin = new THREE.MeshStandardMaterial({ color: 0x5f9a35 })
  const bone = new THREE.MeshStandardMaterial({ color: 0xe8dcb8 })
  const glow = new THREE.MeshStandardMaterial({ color: 0x332200, emissive: 0xffc21a, emissiveIntensity: 1.6 })
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    head.add(m)
  }
  const ear = new THREE.ConeGeometry(0.17, 0.75, 4).scale(1, 1, 0.45)
  const nose = new THREE.ConeGeometry(0.1, 0.42, 5)
  const tusk = new THREE.ConeGeometry(0.045, 0.2, 4)
  const eye = new THREE.OctahedronGeometry(0.075)
  const scalp = new THREE.IcosahedronGeometry(0.56, 1).scale(1, 0.8, 0.98)
  add(scalp, skin, 0, 0.62, -0.04)
  for (const s of [-1, 1]) {
    add(ear, skin, s * 0.82, 0.58, -0.05, 0, 0, -s * 1.25)
    add(tusk, bone, s * 0.15, 0.2, 0.55)
    add(eye, glow, s * 0.2, 0.4, 0.5)
  }
  add(nose, skin, 0, 0.33, 0.68, Math.PI / 2 + 0.35)
  return root
}
