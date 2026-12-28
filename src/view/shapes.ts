import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface Part { geo: THREE.BufferGeometry; color: number; glow?: number; at?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] }

/** Склеивает простые фигуры в одну гранёную сетку с цветом по вершинам: одна отрисовка вместо десятка. */
export function sculpt(parts: Part[]): THREE.BufferGeometry {
  const lit = parts.some((p) => p.glow)
  const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
  const merged = mergeGeometries(parts.map(({ geo, color, glow = 0, at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    m.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...rot)), new THREE.Vector3(...scale))
    g.applyMatrix4(m)
    // Глаза и огоньки мельче пикселя пропали бы: раздуваем их до двух.
    if (glow >= 1.5) {
      g.computeBoundingBox()
      const s = g.boundingBox!.getSize(new THREE.Vector3()), o = g.boundingBox!.getCenter(new THREE.Vector3()), up = (v: number) => Math.max(1, 0.13 / v)
      if (Math.max(s.x, s.y, s.z) < 0.17) g.translate(-o.x, -o.y, -o.z).scale(up(s.x), up(s.y), up(s.z)).translate(o.x, o.y, o.z)
    }
    g.deleteAttribute('uv')
    // У круглых фигур нормали гладкие: свет ложится чистыми полосами, а не россыпью граней.
    if (geo.type === 'IcosahedronGeometry') g.computeVertexNormals()
    const n = g.attributes.position.count, colors = new Float32Array(n * 3)
    c.set(color)
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (lit) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1))
    return g
  }))
  if (!merged) throw new Error('Не удалось склеить фигуру')
  return merged
}

export const tinted = () => new THREE.MeshLambertMaterial({ vertexColors: true })
