/** Звук: пространственный, с приглушением за стенами. Файлы лежат в public/sfx/<имя>_<номер>.mp3. */

const SETS = {
  fireball_a: { takes: 4, gain: 0.55 },
  fireball_b: { takes: 4, gain: 0.55 },
  fireball_c: { takes: 4, gain: 0.55 },
  explosion: { takes: 4, gain: 0.85 },
  bone_hit: { takes: 4, gain: 0.5 },
  bone_death: { takes: 4, gain: 0.7 },
  swing: { takes: 4, gain: 0.45 },
  growl: { takes: 4, gain: 0.45 },
  hurt: { takes: 4, gain: 0.75 },
  step: { takes: 4, gain: 0.13 },
  ambience: { takes: 1, gain: 0.16 },
  defeat: { takes: 1, gain: 0.6 },
  flame: { takes: 1, gain: 0.5 },
  hydra: { takes: 2, gain: 0.8 },
  globe: { takes: 2, gain: 1 },
  globe_hum: { takes: 1, gain: 0.35 },
  meteor_fall: { takes: 2, gain: 0.6 },
  meteor_hit: { takes: 2, gain: 1.3 },
  goblin_growl: { takes: 4, gain: 0.6 },
  goblin_hit: { takes: 4, gain: 0.5 },
  goblin_death: { takes: 2, gain: 0.7 },
  chest_break: { takes: 2, gain: 0.7 },
  power_up: { takes: 1, gain: 0.7 },
  lightning: { takes: 3, gain: 0.85 },
  shield_up: { takes: 1, gain: 0.6 },
  shield_hit: { takes: 2, gain: 0.65 },
  crystal: { takes: 1, gain: 0.35 },
  portal_open: { takes: 1, gain: 0.9 },
  portal_enter: { takes: 1, gain: 0.8 },
  reward: { takes: 1, gain: 0.8 },
  fizzle: { takes: 1, gain: 0.35 },
  snake_hiss: { takes: 3, gain: 0.5 },
  snake_death: { takes: 2, gain: 0.6 },
  reptile_growl: { takes: 3, gain: 0.6 },
  reptile_hit: { takes: 2, gain: 0.5 },
  reptile_death: { takes: 2, gain: 0.7 },
  jungle: { takes: 1, gain: 0.2 },
  xeno_screech: { takes: 3, gain: 0.6 },
  xeno_hit: { takes: 2, gain: 0.5 },
  xeno_death: { takes: 2, gain: 0.7 },
  spitter_growl: { takes: 2, gain: 0.65 },
  spit: { takes: 2, gain: 0.6 },
  acid: { takes: 2, gain: 0.55 },
  spider: { takes: 3, gain: 0.4 },
  spider_death: { takes: 3, gain: 0.5 },
  vent: { takes: 2, gain: 0.95 },
  container: { takes: 2, gain: 0.7 },
  ship: { takes: 1, gain: 0.2 },
  heartbeat: { takes: 1, gain: 0.55 },
  moan: { takes: 2, gain: 0.55 },
  crawl: { takes: 2, gain: 0.6 },
  buzz: { takes: 2, gain: 0.3 },
  upgrade: { takes: 1, gain: 0.75 },
  imp_growl: { takes: 2, gain: 0.5 },
  imp_death: { takes: 2, gain: 0.6 },
  imp_throw: { takes: 2, gain: 0.5 },
  arachnid: { takes: 2, gain: 0.95 },
  arachnid_death: { takes: 1, gain: 1.1 },
  plasma: { takes: 2, gain: 0.4 },
  servo: { takes: 2, gain: 0.4 },
  source_wake: { takes: 1, gain: 0.95 },
  spawn: { takes: 2, gain: 0.45 },
  source_break: { takes: 1, gain: 1.1 },
  hell: { takes: 1, gain: 0.2 },
  ambush: { takes: 1, gain: 1.1 },
  splash: { takes: 3, gain: 0.3 },
  gorgon: { takes: 1, gain: 0.95 },
  gorgon_death: { takes: 1, gain: 1 },
  arrows: { takes: 2, gain: 0.7 },
  brute: { takes: 2, gain: 0.95 },
  rifle: { takes: 2, gain: 0.32 },
  trooper: { takes: 3, gain: 0.5 },
  trooper_death: { takes: 2, gain: 0.55 },
  door_burst: { takes: 1, gain: 0.95 },
  turret_rise: { takes: 1, gain: 0.8 },
  city_gate: { takes: 1, gain: 1 },
  cannon: { takes: 2, gain: 1.1 },
  lock: { takes: 1, gain: 0.7 },
  tank_wake: { takes: 1, gain: 1.1 },
  tank_death: { takes: 1, gain: 1.2 },
  city: { takes: 1, gain: 0.24 },
  gnawer: { takes: 3, gain: 0.4 },
  gnawer_death: { takes: 2, gain: 0.4 },
  quill: { takes: 2, gain: 0.55 },
  spines: { takes: 2, gain: 0.55 },
  hulk: { takes: 2, gain: 0.95 },
  hulk_death: { takes: 1, gain: 1.1 },
  egg_land: { takes: 2, gain: 0.7 },
  egg_burst: { takes: 2, gain: 0.95 },
  nest: { takes: 1, gain: 0.95 },
  hive: { takes: 1, gain: 0.22 },
  santa: { takes: 2, gain: 1.1 },
  santa_death: { takes: 1, gain: 1.2 },
  gift: { takes: 2, gain: 0.95 },
  gauntlet: { takes: 1, gain: 0.22 },
} as const

export type Sound = keyof typeof SETS
export const FIREBALL_SOUNDS: { set: Sound; label: string }[] = [
  { set: 'fireball_a', label: 'резкий хлопок' },
  { set: 'fireball_b', label: 'ретро, 90-е' },
  { set: 'fireball_c', label: 'глубокий гул' },
]

interface Take { buffer: AudioBuffer; start: number; norm: number }
interface PlayOptions { x?: number; z?: number; delay?: number; pitch?: number; volume?: number }

/** Срезает тишину и медленный разгон в начале, чтобы звук не отставал от действия, и приводит разные дубли к одной громкости. */
function analyse(buffer: AudioBuffer): Take {
  const d = buffer.getChannelData(0)
  let peak = 0
  for (const v of d) peak = Math.max(peak, Math.abs(v))
  let first = 0
  while (first < d.length && Math.abs(d[first]) < peak * 0.04) first++
  let loud = first
  while (loud < d.length && Math.abs(d[loud]) < peak * 0.5) loud++
  first = Math.max(first, loud - Math.floor(buffer.sampleRate * 0.08))
  const win = Math.max(1, Math.floor(buffer.sampleRate * 0.12))
  let sum = 0, best = 0
  for (let i = 0; i < d.length; i++) {
    sum += d[i] * d[i] - (i >= win ? d[i - win] * d[i - win] : 0)
    best = Math.max(best, sum)
  }
  const rms = Math.sqrt(best / win)
  const norm = rms > 1e-5 ? Math.min(0.25 / rms, 1 / peak, 8) : 0
  return { buffer, start: Math.max(0, first / buffer.sampleRate - 0.004), norm }
}

export class Sfx {
  muted = false
  fireball = 0
  /** Сколько раз звук реально запускался — для проверок. */
  readonly played: Partial<Record<Sound, number>> = {}
  private ctx = new AudioContext()
  private master = this.ctx.createGain()
  private takes = new Map<Sound, Take[]>()
  private last = new Map<Sound, { take: number; time: number }>()
  private loops = new Map<Sound, GainNode>()
  private background: Sound = 'ambience'
  private ear = { x: 0, z: 0, yaw: 0 }
  private blocked: (x: number, z: number) => boolean = () => false

  constructor() {
    const limiter = this.ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 8
    this.master.connect(limiter).connect(this.ctx.destination)
    // Браузер разрешает звук только после действия игрока.
    const wake = () => { if (this.ctx.state !== 'running') void this.ctx.resume(); this.sustain(this.background, true, 3) }
    addEventListener('pointerdown', wake)
    addEventListener('keydown', wake)
  }

  /** Отсутствующий файл не мешает играть: просто не будет этого звука. */
  async load() {
    await Promise.all((Object.keys(SETS) as Sound[]).map(async (name) => {
      const list = await Promise.all(Array.from({ length: SETS[name].takes }, async (_, i) => {
        try {
          const res = await fetch(`${import.meta.env.BASE_URL}sfx/${name}_${i + 1}.mp3`)
          if (!res.ok) throw new Error(String(res.status))
          return analyse(await this.ctx.decodeAudioData(await res.arrayBuffer()))
        } catch (e) {
          console.warn(`Звук ${name}_${i + 1} не загружен:`, e)
          return null
        }
      }))
      this.takes.set(name, list.filter((t) => t !== null))
    }))
    if (this.ctx.state === 'running') this.sustain(this.background, true, 3)
  }

  get loaded() { return Object.fromEntries([...this.takes].map(([k, v]) => [k, v.length])) }

  listen(x: number, z: number, yaw: number, blocked: (x: number, z: number) => boolean) {
    this.ear = { x, z, yaw }
    this.blocked = blocked
  }

  /** Фон уровня: прежний плавно уходит, новый появляется. */
  setBackground(name: Sound) {
    if (name === this.background) return
    this.sustain(this.background, false, 1.5)
    this.background = name
    this.sustain(name, true, 3)
  }

  toggleMute() {
    this.muted = !this.muted
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03)
  }

  play(name: Sound, { x, z, delay = 0, pitch = 0.06, volume: loudness = 1 }: PlayOptions = {}) {
    const list = this.takes.get(name)
    if (!list?.length || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime + delay
    const prev = this.last.get(name)
    // Одинаковые звуки в один миг складываются в грохот — пропускаем.
    if (prev && Math.abs(now - prev.time) < 0.05) return
    let i = Math.floor(Math.random() * list.length)
    if (list.length > 1 && i === prev?.take) i = (i + 1) % list.length
    const take = list[i]

    let volume = SETS[name].gain * take.norm * 2 * loudness, pan = 0, cutoff = 20000
    if (x !== undefined && z !== undefined) {
      const dx = x - this.ear.x, dz = z - this.ear.z, d = Math.hypot(dx, dz)
      if (d > 45) return
      volume /= 1 + (d / 11) ** 2
      const side = dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)
      pan = Math.max(-0.8, Math.min(0.8, side / 16))
      cutoff = 18000 / (1 + d / 14)
      if (d > 1 && this.blocked(x, z)) { volume *= 0.55; cutoff = 850 }
    }
    this.last.set(name, { take: i, time: now })
    this.played[name] = (this.played[name] ?? 0) + 1

    const src = this.ctx.createBufferSource()
    src.buffer = take.buffer
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitch
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(volume, now + 0.006)
    const panner = this.ctx.createStereoPanner()
    panner.pan.value = pan
    src.connect(filter).connect(gain).connect(panner).connect(this.master)
    src.start(now, take.start)
  }

  /** Включает или плавно глушит непрерывный звук. */
  sustain(name: Sound, on: boolean, fade = 0.12) {
    let gain = this.loops.get(name)
    if (!gain) {
      const take = this.takes.get(name)?.[0]
      if (!on || !take || this.ctx.state !== 'running') return
      gain = this.ctx.createGain()
      gain.gain.value = 0
      const src = this.ctx.createBufferSource()
      src.buffer = this.seamless(take.buffer)
      src.loop = true
      src.connect(gain).connect(this.master)
      src.start()
      this.loops.set(name, gain)
      this.played[name] = (this.played[name] ?? 0) + 1
    }
    const norm = this.takes.get(name)![0].norm
    gain.gain.setTargetAtTime(on ? SETS[name].gain * norm * 2 : 0, this.ctx.currentTime, fade / 2)
  }

  /** Плавно сводит конец записи с началом, чтобы шва в петле не было слышно. */
  private seamless(buffer: AudioBuffer): AudioBuffer {
    const rate = buffer.sampleRate, fade = Math.floor(Math.min(rate, buffer.length / 4)), n = buffer.length - fade
    const loop = this.ctx.createBuffer(buffer.numberOfChannels, n, rate)
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const a = buffer.getChannelData(c), b = loop.getChannelData(c)
      b.set(a.subarray(0, n))
      for (let i = 0; i < fade; i++) {
        const k = (i / fade) * (Math.PI / 2)
        b[i] = a[i] * Math.sin(k) + a[n + i] * Math.cos(k)
      }
    }
    return loop
  }
}
