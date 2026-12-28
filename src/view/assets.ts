import * as THREE from 'three'
import { makeGoblin } from './goblin.ts'
import { fuse } from './fuse.ts'
import { adoptModel } from './materials.ts'
import { burningEyes, makeKnight } from './demons.ts'
import { makeReptile } from './reptile.ts'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

export interface Assets { mage: GLTF; skeleton: GLTF; knight: GLTF; goblin: GLTF; reptile: GLTF; torch: THREE.Object3D; props: Map<string, THREE.Object3D> }

export async function loadAssets(propNames: string[], onProgress: (k: number) => void): Promise<Assets> {
  const manager = new THREE.LoadingManager()
  manager.onProgress = (_u, done, total) => onProgress(done / total)
  const loader = new GLTFLoader(manager)
  const get = (f: string) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${f}`)
  const names = [...new Set(propNames)]
  const [mage, skeleton, knight, goblin, reptile, blade, torch, ...props] = await Promise.all([
    get('chars/Mage.glb'), get('chars/Skeleton_Warrior.glb'), get('chars/Skeleton_Warrior.glb'), get('chars/Barbarian.glb'), get('chars/Rogue.glb'), get('chars/Skeleton_Blade.gltf'), get('props/torch_mounted.glb'),
    ...names.map((n) => get(`props/${n}.glb`)),
  ])
  makeGoblin(goblin.scene)
  makeKnight(knight.scene)
  makeReptile(reptile.scene)
  burningEyes(skeleton.scene, 0xff3a24)
  const hand = skeleton.scene.getObjectByName('handslotr')
  if (!hand) throw new Error('У скелета нет слота для оружия')
  hand.add(blade.scene)
  for (const enemy of [skeleton, knight, goblin, reptile]) fuse(enemy.scene)
  for (const m of [torch, ...props]) adoptModel(m.scene, 'world')
  return { mage, skeleton, knight, goblin, reptile, torch: torch.scene, props: new Map(names.map((n, i) => [n, props[i].scene])) }
}
