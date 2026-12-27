import * as THREE from 'three'

const white = new THREE.Color(1, 1, 1)

/** Читает цвет палитры в точке развёртки: у этих моделей текстура — просто набор градиентов. */
function reader(map: THREE.Texture | null): (u: number, v: number, out: THREE.Color) => void {
  if (!map) return (_u, _v, out) => { out.copy(white) }
  const img = map.image as HTMLCanvasElement, canvas = document.createElement('canvas')
  canvas.width = img.width; canvas.height = img.height
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const { data } = g.getImageData(0, 0, img.width, img.height)
  const wrap = (k: number, n: number) => Math.min(n - 1, Math.floor((k - Math.floor(k)) * n))
  return (u, v, out) => {
    const i = (wrap(map.flipY ? 1 - v : v, img.height) * img.width + wrap(u, img.width)) * 4
    out.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace)
  }
}

/** Размер ячейки упрощённой модели: мельче этого вдали всё равно не разглядеть. */
const GRAIN = 0.12

/** Та же сетка из меньшего числа треугольников: соседние вершины одной кости и одного цвета сливаются. Вершины общие, свой только порядок обхода. */
function coarse(geo: THREE.BufferGeometry, idx: number[]) {
  const { position: p, color: c, skinIndex: s, glow } = geo.attributes, first = new Map<string, number>(), to = new Int32Array(p.count), out: number[] = []
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((q) => Math.round(q / GRAIN)).join() + '|' + [c.getX(i), c.getY(i), c.getZ(i)].map((q) => Math.round(q * 6)).join() + '|' + s.getX(i) + '|' + (glow.getX(i) > 0)
    if (!first.has(key)) first.set(key, i)
    to[i] = first.get(key)!
  }
  const seen = new Set<string>()
  for (let i = 0; i < idx.length; i += 3) {
    const a = to[idx[i]], b = to[idx[i + 1]], d = to[idx[i + 2]], key = [a, b, d].sort((x, y) => x - y).join()
    if (a === b || b === d || a === d || seen.has(key)) continue
    seen.add(key)
    out.push(a, b, d)
  }
  const far = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(geo.attributes)) far.setAttribute(name, a)
  far.setIndex(out)
  far.userData.fine = geo
  return far
}

/**
 * Склеивает тело, одежду и оружие персонажа в одну сетку на общем скелете.
 * Враг рисуется одним вызовом вместо десятка — иначе толпа тормозит.
 */
export function fuse(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh)
    o.children.forEach(walk)
  }
  walk(root)
  const main = meshes.find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh | undefined
  if (!main) throw new Error('У модели нет скелета')
  const { bones, boneInverses } = main.skeleton, parent = main.parent!

  const pos: number[] = [], nor: number[] = [], col: number[] = [], glow: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = []
  const readers = new Map<THREE.Texture | null, ReturnType<typeof reader>>()
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), m = new THREE.Matrix4(), nm = new THREE.Matrix3()
  for (const mesh of meshes) {
    const g = mesh.geometry, a = g.attributes, mat = mesh.material as THREE.MeshStandardMaterial, skinned = mesh as THREE.SkinnedMesh
    let bone = -1
    if (skinned.isSkinnedMesh) m.copy(skinned.bindMatrix)
    else {
      // Жёсткая деталь (шлем, топор) целиком следует за своей костью.
      let o: THREE.Object3D | null = mesh
      while (o && bone < 0) { o = o.parent; bone = o ? bones.indexOf(o as THREE.Bone) : -1 }
      if (bone < 0) throw new Error(`Деталь ${mesh.name} ни к чему не прикреплена`)
      m.copy(boneInverses[bone]).invert().multiply(bones[bone].matrixWorld.clone().invert()).multiply(mesh.matrixWorld)
    }
    nm.getNormalMatrix(m)
    if (!readers.has(mat.map)) readers.set(mat.map, reader(mat.map))
    const read = readers.get(mat.map)!, base = pos.length / 3
    const remap = skinned.isSkinnedMesh ? skinned.skeleton.bones.map((b) => bones.indexOf(b)) : []
    const shine = Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b) * mat.emissiveIntensity
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(m)
      n.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize()
      if (a.uv) read(a.uv.getX(i), a.uv.getY(i), c); else c.copy(white)
      c.multiply(mat.color)
      if (mat.vertexColors && a.color) { c.r *= a.color.getX(i); c.g *= a.color.getY(i); c.b *= a.color.getZ(i) }
      const lit = shine > 0.01 && !mat.emissiveMap
      if (lit) c.copy(mat.emissive)
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); glow.push(lit ? mat.emissiveIntensity : a.glow ? a.glow.getX(i) : 0)
      if (bone >= 0) { si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0) } else {
        si.push(remap[a.skinIndex.getX(i)], remap[a.skinIndex.getY(i)], remap[a.skinIndex.getZ(i)], remap[a.skinIndex.getW(i)])
        sw.push(a.skinWeight.getX(i), a.skinWeight.getY(i), a.skinWeight.getZ(i), a.skinWeight.getW(i))
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i))
    else for (let i = 0; i < a.position.count; i++) idx.push(base + i)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  geo.setIndex(idx)
  geo.userData.coarse = coarse(geo, idx)
  const body = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true }))
  body.name = 'Body'
  body.bind(new THREE.Skeleton(bones, boneInverses), new THREE.Matrix4())
  // Запас на замахи и падение, чтобы враг не исчезал у края экрана.
  body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3.2)
  for (const mesh of meshes) mesh.removeFromParent()
  const hidden: THREE.Object3D[] = []
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) hidden.push(o) })
  for (const o of hidden) o.removeFromParent()
  parent.add(body)
}
