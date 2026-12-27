import * as THREE from 'three'
import type { Input } from './sim/world.ts'

/** Высота полёта фаербола: в этой же плоскости ищем точку под курсором. */
export const AIM_Y = 1.15

export class Controls {
  zoom = 1
  /** Первым узнаёт о нажатии; true — больше никому его не отдавать. */
  onKey = (_code: string) => false
  onRestart = () => {}
  onToggleView = () => {}
  onMute = () => {}
  /** Цифра: номер карточки в открытом окне. */
  onDigit = (_n: number) => {}
  /** F1…F7 для проверки: сразу на этот уровень. */
  onLevel = (_n: number) => {}
  onEscape = () => {}
  onMap = () => {}
  onNextSound = () => {}
  /** F10 для проверки: всё, что герой собрал бы на прошлых уровнях. */
  onCatchUp = () => {}
  /** F9 для проверки: прокачать все заклинания до предела. */
  onMaxOut = () => {}
  private keys = new Set<string>()
  /** Нажатое с прошлого шага: короткое касание не потеряется, даже если кадр был долгим. */
  private tapped = new Set<string>()
  private mouse = new THREE.Vector2()
  private left = false
  private right = false
  private ray = new THREE.Raycaster()
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -AIM_Y)
  private hit = new THREE.Vector3()

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', (e) => {
      // Ctrl+C и Ctrl+R — это браузеру, а не магу. Пробел, закрывший окно, до отпускания щит не включает.
      if (!(e.ctrlKey && (e.code === 'KeyC' || e.code === 'KeyR')) && !(e.repeat && e.code === 'Space')) this.keys.add(e.code)
      // Служебные клавиши браузер не должен понимать по-своему: F5 перезагрузила бы страницу. В описании их нет нарочно.
      const secret = /^F([1-7]|9|10)$/.exec(e.code), plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
      if (secret && plain) e.preventDefault()
      if (!e.repeat && this.onKey(e.code)) { if (e.code === 'Space') this.keys.delete(e.code); e.preventDefault(); return }
      if (secret && plain && !e.repeat) { const n = +secret[1]; if (n === 9) this.onMaxOut(); else if (n === 10) this.onCatchUp(); else this.onLevel(n) }
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) this.onRestart()
      if (e.code === 'KeyV' && !e.repeat) this.onToggleView()
      if (e.code === 'KeyM' && !e.repeat) this.onMute()
      if (e.code === 'KeyG' && !e.repeat) this.onNextSound()
      if (e.code === 'Escape' && !e.repeat) this.onEscape()
      if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) this.onMap() }
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
      if (digit && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) this.onDigit(+digit[1])
      if (!e.repeat && !e.metaKey && !e.ctrlKey) this.tapped.add(e.code)
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault()
      // macOS не присылает keyup для клавиш, отпущенных при зажатом Cmd.
      if (e.metaKey) this.keys.clear()
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => { this.keys.clear(); this.tapped.clear(); this.left = this.right = false })
    addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId)
      this.buttons(e)
      if (e.button === 0) this.tapped.add('Fire')
    })
    addEventListener('pointermove', (e) => this.buttons(e))
    addEventListener('pointerup', (e) => this.buttons(e))
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault()
      // С зажатым Shift браузер крутит колесо вбок.
      this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp((e.deltaY || e.deltaX) * 0.001), 0.65, 1.35)
    }, { passive: false })
  }

  private buttons(e: PointerEvent) {
    this.mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
    this.left = (e.buttons & 1) !== 0
    this.right = (e.buttons & 2) !== 0
  }

  /** Забыть нажатия, сделанные, пока игра стояла. */
  forget() { this.tapped.clear() }

  get pointer() { return this.mouse }

  read(camera: THREE.Camera, yaw: number, px: number, pz: number): Input {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0)
    const sx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')
    const sz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')
    // «Вверх» — это всегда вверх на экране, как бы ни была повёрнута камера.
    let moveX = sx * Math.cos(yaw) + sz * Math.sin(yaw)
    let moveZ = -sx * Math.sin(yaw) + sz * Math.cos(yaw)
    this.ray.setFromCamera(this.mouse, camera)
    const p = this.ray.ray.intersectPlane(this.plane, this.hit) ?? this.hit
    if (this.right && !sx && !sz) {
      // Бег за курсором, как в Nox: чем ближе курсор, тем медленнее.
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz)
      if (d > 0.4) { const s = Math.min(1, d / 3) / d; moveX = dx * s; moveZ = dz * s }
    }
    const act = (code: string) => this.keys.has(code) || this.tapped.has(code)
    // Любое заклинание можно держать зажатым: оно повторяется, как только остынет.
    const input = { moveX, moveZ, aimX: p.x, aimZ: p.z, fire: this.left || act('Fire'), flame: act('KeyQ'), meteor: act('KeyE'), lightning: act('KeyF'), shield: act('Space'), teleport: act('ShiftLeft') || act('ShiftRight'), hydra: act('KeyR'), globe: act('KeyC') }
    this.tapped.clear()
    return input
  }
}
