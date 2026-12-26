import * as THREE from 'three'

export interface Hsl { h: number; s: number; l: number }

/** Копия текстуры, где каждый цвет пропущен через pick: он возвращает новый оттенок или null, если менять не надо. */
export function repaint(src: THREE.Texture, pick: (c: Hsl) => Hsl | null): THREE.Texture {
  const img = src.image as ImageBitmap
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const data = g.getImageData(0, 0, canvas.width, canvas.height), d = data.data
  const c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 }
  for (let i = 0; i < d.length; i += 4) {
    const to = pick(c.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255).getHSL(hsl))
    if (!to) continue
    c.setHSL(to.h, to.s, to.l)
    d[i] = c.r * 255; d[i + 1] = c.g * 255; d[i + 2] = c.b * 255
  }
  g.putImageData(data, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = src.colorSpace
  tex.flipY = src.flipY
  tex.wrapS = src.wrapS; tex.wrapT = src.wrapT
  return tex
}
