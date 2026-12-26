import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

export type Layer = 'upper' | 'lower'
const UPPER = /^(spine|chest|upperarm|lowerarm|wrist|hand|elbow|head)/

export interface PlayOptions { speed?: number; fade?: number; once?: boolean; from?: number; restart?: boolean }

/** Всё, что умеет показывать движения: модель с готовыми клипами или змея, которую мы гнём сами. */
export interface Body {
  readonly root: THREE.Object3D
  play(name: string, opts?: PlayOptions): void
  update(dt: number): void
  duration(name: string): number
  dispose(): void
}

/** Клипы, разделённые на верх и низ тела: так маг колдует на бегу. */
export class ClipLibrary {
  private clips = new Map<string, THREE.AnimationClip>()

  constructor(gltf: GLTF, names: string[]) {
    for (const name of names) {
      const src = gltf.animations.find((a) => a.name === name)
      if (!src) throw new Error(`Нет анимации ${name}`)
      for (const layer of ['upper', 'lower'] as Layer[]) {
        const tracks = src.tracks.filter((t) => UPPER.test(t.name) === (layer === 'upper'))
        this.clips.set(`${name}:${layer}`, new THREE.AnimationClip(`${name}:${layer}`, src.duration, tracks))
      }
    }
  }

  get(name: string, layer: Layer): THREE.AnimationClip { return this.clips.get(`${name}:${layer}`)! }
}

export class Actor implements Body {
  readonly root: THREE.Object3D
  readonly mixer: THREE.AnimationMixer
  private lib: ClipLibrary
  private current: Partial<Record<Layer, THREE.AnimationAction>> = {}

  constructor(template: THREE.Object3D, lib: ClipLibrary) {
    this.root = clone(template)
    this.lib = lib
    this.mixer = new THREE.AnimationMixer(this.root)
  }

  play(name: string, opts: PlayOptions = {}, layers: Layer[] = ['upper', 'lower']) {
    const { speed = 1, fade = 0.14, once = false, from = 0, restart = false } = opts
    for (const layer of layers) {
      const next = this.mixer.clipAction(this.lib.get(name, layer))
      const prev = this.current[layer]
      next.timeScale = speed
      if (prev === next && !restart) continue
      next.reset()
      next.timeScale = speed
      next.time = from
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
      next.clampWhenFinished = once
      next.play()
      if (prev && prev !== next) next.crossFadeFrom(prev, fade, false)
      this.current[layer] = next
    }
  }

  update(dt: number) { this.mixer.update(dt) }

  duration(name: string) { return this.lib.get(name, 'upper').duration }

  dispose() {
    this.mixer.stopAllAction()
    this.root.traverse((o) => { (o as THREE.SkinnedMesh).skeleton?.dispose() })
  }
}
