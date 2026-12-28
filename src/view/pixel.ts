import * as THREE from 'three'
import type { LevelId } from '../sim/level.ts'
import { paletteFor } from './palette.ts'

/**
 * Пиксельная сетка. Камера без перспективы и смотрит всегда одинаково, поэтому шаг на метр вдоль стены — это ровно
 * ACROSS пикселей вбок и DOWN вниз: клетка пола занимает ромб 48×36, и все клетки нарисованы одинаково, пиксель в пиксель.
 */
export const ACROSS = 12, DOWN = 9
export const YAW = Math.PI / 4
export const PITCH = Math.asin(DOWN / ACROSS)
/** Пикселей в метре поперёк взгляда и по высоте. */
export const PPM = ACROSS * Math.SQRT2, TALL = PPM * Math.cos(PITCH)
/** Сколько строк видно на экране: от этого считается, во сколько раз увеличивать кадр. */
const ROWS = 360, MAX_ROWS = 570
const AWAY = 60

/** Точка на экране, в пикселях мира: вправо и вверх. */
export const toGrid = (x: number, y: number, z: number): [number, number] => [ACROSS * (x - z), TALL * y - DOWN * (x + z)]
const fromGrid = (sx: number, sy: number): [number, number] => [(sx / ACROSS - sy / DOWN) / 2, (-sy / DOWN - sx / ACROSS) / 2]
/** Ближайшая точка пола, которая попадает ровно в узел сетки. */
export const snap = (x: number, z: number): [number, number] => { const [sx, sy] = toGrid(x, 0, z); return fromGrid(Math.round(sx), Math.round(sy)) }
export const snapY = (y: number) => Math.round(y * TALL) / TALL

/** Спрайт рисуют в шестнадцати поворотах, а не в любых. */
export const turn16 = (a: number, n = 16) => Math.round((a / Math.PI / 2) * n) / n * Math.PI * 2
/** Фигуры показаны чуть больше спереди, чем сверху, как в старых играх: иначе вместо лиц видны одни макушки. */
const LEAN = new THREE.Matrix4().makeRotationY(YAW).multiply(new THREE.Matrix4().makeScale(1, 1.17, 0.82)).multiply(new THREE.Matrix4().makeRotationY(-YAW))
export function lean(o: THREE.Object3D) {
  const { x, y, z } = o.position
  o.matrixAutoUpdate = false
  o.updateMatrix()
  o.matrix.setPosition(0, 0, 0).premultiply(LEAN).setPosition(x, y, z)
  o.matrixWorldNeedsUpdate = true
}

/** Общие для всех шейдеров: где на сетке мира левый нижний пиксель кадра. */
export const gridUniforms = { uPix: { value: new THREE.Vector2() } }

/** Порог упорядоченного смешивания 4×4, от 0 до 1; p — целые координаты пикселя. */
export const BAYER = /* glsl */ `
  float bayer(ivec2 p) {
    ivec2 q = p & 3;
    int a = ((q.x ^ q.y) & 1) * 2 + (q.y & 1), b = (((q.x >> 1) ^ (q.y >> 1)) & 1) * 2 + ((q.y >> 1) & 1);
    return (float(a * 4 + b) + 0.5) / 16.0;
  }`

/** Для своих шейдеров магии: сплошной цвет без полутонов, а прозрачность — через пиксель. */
export const EMIT = /* glsl */ `
  uniform vec2 uPix; ${BAYER}
  void emit(vec3 color, float solid) {
    if (solid < bayer(ivec2(gl_FragCoord.xy) + ivec2(uPix))) discard;
    gl_FragColor = vec4(color, 127.0 / 255.0);
  }`

const SCREEN = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'
/** Номера в альфа-канале: вещи, затем частицы и полоски без обводки, затем персонажи; ноль — пол и стены. */
export const ID_PROP = 1, ID_FLAT = 127, ID_ACTOR = 128, ID_HERO = 255

/** Обводка и палитра: первый и главный проход по маленькому кадру. */
const INK = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform highp sampler3D tPalette; uniform vec2 uPix; uniform float uFar, uGloom;
  out vec4 result;
  ${BAYER}
  ivec2 size;
  vec4 at(ivec2 p) { return texelFetch(tColor, clamp(p, ivec2(0), size - 1), 0); }
  float deep(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), size - 1), 0).r * uFar; }
  void main() {
    size = textureSize(tColor, 0);
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 c = at(p);
    int id = int(c.a * 255.0 + 0.5);
    float d = deep(p), lap = 0.0, rim = 0.0, near = d - 0.12;
    vec3 col = c.rgb, ink = vec3(-1.0);
    bool hero = false;
    bool same = true;
    float dn[4];
    for (int i = 0; i < 4; i++) {
      ivec2 q = p + ivec2[4](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1))[i];
      vec4 n = at(q);
      int other = int(n.a * 255.0 + 0.5);
      dn[i] = deep(q);
      // Обводка ложится снаружи: на том, что дальше.
      if (other != 0 && other != 127 && id != 127 && other != id && dn[i] < near) { near = dn[i]; ink = n.rgb; hero = other == 255; }
      if (other != id) same = false;
    }
    bool lit = max(col.r, max(col.g, col.b)) > 0.02;
    // На фоне врагов герой обведён светлым, иначе он тонет в толпе.
    if (hero && id > 127) col = vec3(0.93, 0.86, 1.0);
    else if (ink.r >= 0.0) { if (lit) col = min(ink * 0.3, col * 0.6); }
    else if (lit && id < 127) {
      // Выпуклое ребро светлее, вогнутый стык темнее.
      float h = dn[0] + dn[1] - 2.0 * d, v = dn[2] + dn[3] - 2.0 * d;
      float jump = max(max(dn[0], dn[1]), max(dn[2], dn[3])) - d;
      if (jump > 0.9) col = col * 1.35 + 0.03;
      else if (same && max(h, v) > 0.045) col = col * 1.22 + 0.02;
      else if (same && min(h, v) < -0.05 && min(h, v) > -0.4) col *= 0.72;
    }
    // Свет падает слева сверху: у фигуры светлеет край с этой стороны.
    if (id > 127 && ink.r < 0.0 && lit && (int(at(p + ivec2(0, 1)).a * 255.0 + 0.5) != id || int(at(p + ivec2(-1, 0)).a * 255.0 + 0.5) != id)) col = col * 1.3 + 0.035;
    if (id < 127 && lit) col += (bayer(p + ivec2(uPix)) - 0.5) * 0.016;
    // Края кадра темнее; ступени даёт палитра.
    vec2 mid = (vec2(p) + 0.5) / vec2(size) - 0.5;
    col *= 1.0 - uGloom * smoothstep(0.34, 0.74, length(mid) + (bayer(p + ivec2(uPix)) - 0.5) * 0.05);
    result = vec4(texelFetch(tPalette, ivec3(clamp(col, 0.0, 1.0) * 63.0 + 0.5), 0).rgb, 1.0);
  }`

/** Увеличение в целое число раз; uOff — сдвиг в настоящих пикселях экрана: он возвращает камере потерянную плавность. */
const BLOW = /* glsl */ `
  uniform sampler2D tInked; uniform vec2 uOff; uniform float uScale; out vec4 result;
  void main() { result = vec4(texelFetch(tInked, ivec2(floor((floor(gl_FragCoord.xy) + uOff) / uScale)), 0).rgb, 1.0); }`

/** Маленький кадр, палитра и вывод на экран. */
export class PixelScreen {
  /** Камера, которой верит остальная игра: ровно то, что видно на экране, с долями пикселя. */
  readonly camera = Object.assign(new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * AWAY), { aspect: 1 })
  /** Камера кадра: стоит в узлах сетки и видит на пару пикселей больше. */
  readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * AWAY)
  /** Во сколько раз пиксель игры крупнее настоящего. */
  scale = 0
  private renderer: THREE.WebGLRenderer
  private raw = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  private inked = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  private off = new THREE.Vector2()
  private flat = new THREE.Camera()
  private ink: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private blow: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private full = { w: 1, h: 1 }

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    this.raw.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType)
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: SCREEN, fragmentShader, uniforms }))
      m.frustumCulled = false
      return m
    }
    this.ink = pass(INK, { tColor: { value: this.raw.texture }, tDepth: { value: this.raw.depthTexture }, tPalette: { value: null }, uPix: gridUniforms.uPix, uFar: { value: 2 * AWAY - 1 }, uGloom: { value: 0.5 } })
    this.blow = pass(BLOW, { tInked: { value: this.inked.texture }, uOff: { value: this.off }, uScale: { value: 1 } })
  }

  /** Цель, под которую собирать шейдеры. */
  get target() { return this.raw }

  palette(look: LevelId) { const u = this.ink.material.uniforms; u.tPalette.value = paletteFor(look); u.uGloom.value = look === 'ship' ? 0.6 : 0.5 }

  /** zoom меньше единицы — крупнее. Меняется только увеличение: сами пиксели остаются квадратными. */
  resize(zoom: number) {
    const dpr = devicePixelRatio, w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr))
    const scale = Math.max(1, Math.ceil(h / MAX_ROWS), Math.round(Math.max(1, Math.round(h / ROWS)) / zoom))
    if (scale === this.scale && w === this.full.w && h === this.full.h) return
    this.scale = scale
    if (w !== this.full.w || h !== this.full.h) { this.full = { w, h }; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false) }
    const even = (n: number) => Math.ceil(n / scale / 2) * 2 + 4, tw = even(w), th = even(h)
    this.raw.setSize(tw, th)
    this.inked.setSize(tw, th)
    const span = (cam: THREE.OrthographicCamera, cw: number, ch: number) => { cam.left = -(cam.right = cw / 2 / PPM); cam.bottom = -(cam.top = ch / 2 / PPM); cam.updateProjectionMatrix() }
    span(this.camera, w / scale, h / scale)
    span(this.eye, tw, th)
    this.camera.aspect = w / h
    this.blow.material.uniforms.uScale.value = scale
    // Интерфейс рисуется пикселями того же размера, что и мир при обычном увеличении.
    document.documentElement.style.setProperty('--px', `${Math.max(1, Math.round(h / ROWS)) / dpr}px`)
  }

  /** Навести на точку мира. */
  aim(x: number, y: number, z: number) {
    const [sx, sy] = toGrid(x, y, z), gx = Math.round(sx), gy = Math.round(sy), { width: w, height: h } = this.raw, s = this.scale
    const put = (cam: THREE.OrthographicCamera, cx: number, cy: number) => {
      const [px, pz] = fromGrid(cx, cy), flat = Math.cos(PITCH) * AWAY
      cam.position.set(px + flat * Math.sin(YAW), Math.sin(PITCH) * AWAY, pz + flat * Math.cos(YAW))
      cam.lookAt(px, 0, pz)
      cam.updateMatrixWorld()
    }
    put(this.camera, sx, sy)
    put(this.eye, gx, gy)
    gridUniforms.uPix.value.set(gx - w / 2, gy - h / 2)
    this.off.set(Math.round((sx - gx) * s) + (w * s) / 2 - Math.floor(this.full.w / 2), Math.round((sy - gy) * s) + (h * s) / 2 - Math.floor(this.full.h / 2))
  }

  render(scene: THREE.Scene) {
    const { renderer: r } = this
    r.setRenderTarget(this.raw)
    r.render(scene, this.eye)
    r.setRenderTarget(this.inked)
    r.render(this.ink, this.flat)
    r.setRenderTarget(null)
    r.render(this.blow, this.flat)
  }
}
