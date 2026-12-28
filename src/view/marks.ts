import * as THREE from 'three'
import { FACE } from './blast.ts'
import { withVision } from './materials.ts'
import { PPM, snap, snapY } from './pixel.ts'
import { shadeMat } from './stage.ts'

const unit = new THREE.PlaneGeometry(1 / PPM, 1 / PPM).translate(0.5 / PPM, 0, 0)
const flat = (color: number) => withVision(new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }), 'actor')
const EDGE = flat(0x0a0510), LIFE = flat(0xf02420), SHINE = flat(0xff9a80), SHIELD = flat(0x3f96ff), GLARE = flat(0xa8dcff)

/** Полоска здоровья: чёрная рамка в пиксель, заливка целыми пикселями, у боссов сверху ещё и поле. */
export class Bar {
  readonly group = new THREE.Group()
  private rows: THREE.Mesh[][] = []
  private long: number
  constructor(long: number, high: number, shield: boolean) {
    this.long = long
    this.group.quaternion.copy(FACE)
    this.group.visible = false
    const strip = (mat: THREE.Material, x: number, y: number, w: number, h: number, order: number) => {
      const m = new THREE.Mesh(unit, mat)
      m.position.set(x / PPM, (y + h / 2) / PPM, 0); m.scale.set(w, h, 1); m.renderOrder = order
      this.group.add(m)
      return m
    }
    for (let i = 0; i < (shield ? 2 : 1); i++) {
      const y = i * (high + 1), x = -long / 2
      strip(EDGE, x - 1, y - 1, long + 2, high + 2, 10)
      this.rows.push([strip(i ? SHIELD : LIFE, x, y, long, high, 11), strip(i ? GLARE : SHINE, x, y + high - 1, long, 1, 12)])
    }
  }
  show(x: number, y: number, z: number, hp: number, shield: number) {
    const [sx, sz] = snap(x, z)
    this.group.position.set(sx, snapY(y), sz)
    this.rows.forEach((row, i) => { const k = Math.min(1, i ? shield : hp), w = k <= 0 ? 0 : Math.max(1, Math.round(k * this.long)); for (const m of row) { m.visible = w > 0; m.scale.x = Math.max(1, w) } })
  }
}

const MOST = 900
/** Пятна тени под ногами: одна отрисовка на всю толпу. */
export class Blobs {
  readonly mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), shadeMat(0.5), MOST)
  private m = new THREE.Matrix4()
  constructor() { this.mesh.frustumCulled = false; this.mesh.renderOrder = -3 }
  clear() { this.mesh.count = 0 }
  add(x: number, z: number, r: number) { if (this.mesh.count < MOST) this.mesh.setMatrixAt(this.mesh.count++, this.m.makeScale(r, 1, r).setPosition(x, 0.02, z)) }
  flush() { this.mesh.instanceMatrix.needsUpdate = true }
}
