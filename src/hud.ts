import type { Reward } from './sim/level.ts'
import { TUNING, type World } from './sim/world.ts'

const $ = (id: string) => document.getElementById(id)!

const ICONS: Record<Reward['id'], string> = {
  bone_armor: `<svg viewBox="0 0 64 64" fill="none" stroke="#efe5c6" stroke-width="4" stroke-linecap="round"><path d="M32 12v42"/><path d="M29 20C16 17 11 24 13 32M35 20c13-3 18 4 16 12M29 30c-10-2-14 4-12 10M35 30c10-2 14 4 12 10M29 40c-7-1-9 3-8 7M35 40c7-1 9 3 8 7"/><path d="M14 13 7 4M20 10 17 2M50 13l7-9M44 10l3-8" stroke="#fff8df" stroke-width="3"/></svg>`,
  scale_cloak: `<svg viewBox="0 0 64 64" stroke="#0d3b31" stroke-width="2"><path d="M22 6h20l14 50q-24 8-48 0Z" fill="#2f9c7d"/><g fill="#5fcfa6"><path d="M24 16q4 7 8 0q4 7 8 0v-4H24ZM20 28q4 7 8 0q4 7 8 0q4 7 8 0v-5H20ZM17 41q5 7 10 0q5 7 10 0q5 7 10 0v-5H17Z"/></g><circle cx="32" cy="8" r="4" fill="#ffc93c"/></svg>`,
}

/** Всё, что нарисовано поверх игры: полоски, умения, вещи, сообщения. */
export class Hud {
  private toastTimer = 0
  private cardTimer = 0
  private shownItems = ''

  toast(s: string) {
    $('toast').textContent = s
    $('toast').classList.add('on')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => $('toast').classList.remove('on'), 1600)
  }

  /** Большая карточка с наградой за уровень. */
  reward(item: Reward, fresh: boolean, level: string, last: boolean) {
    $('card-title').textContent = last ? `${level} зачищены. Вы победили!` : `${level} зачищено`
    $('card-icon').innerHTML = ICONS[item.id]
    $('card-name').textContent = item.name
    $('card-text').textContent = item.text
    $('card-bonus').textContent = fresh ? `Броня +${Math.round(item.armor * 100)}%` : 'Эта вещь у вас уже есть'
    $('card-next').textContent = last ? 'R — начать новую игру' : 'Перед вами открывается портал — войдите в него'
    $('card').classList.add('on')
    clearTimeout(this.cardTimer)
    if (!last) this.cardTimer = window.setTimeout(() => this.hideCard(), 7000)
  }

  hideCard() { $('card').classList.remove('on') }

  update(world: World, hurt: number) {
    const p = world.player, T = TUNING
    const bar = (id: string, value: number, max: number) => {
      $(`${id}-fill`).style.transform = `scaleX(${value / max})`
      $(`${id}-text`).textContent = `${Math.round(value)}`
    }
    bar('health', Math.ceil(p.hp), T.player.hp)
    bar('mana', p.mana, T.player.mana)
    $('health').classList.toggle('poisoned', p.poison > 0)
    $('shield').hidden = p.shield <= 0
    bar('shield', Math.ceil(p.shield), T.shield.capacity)
    const total = world.enemies.length
    $('foes').textContent = `Врагов убито: ${total - world.alive} / ${total}`

    // Шторка закрывает умение, пока оно не остыло или пока не накопилась мана.
    const skill = (id: string, cost: number, cd = 0, full = 1, active = false) => {
      const el = $(id), wait = active ? 0 : Math.max(cd / full, p.mana < cost ? 1 - p.mana / cost : 0)
      ;(el.firstElementChild as HTMLElement).style.transform = `scaleY(${wait.toFixed(3)})`
      el.classList.toggle('ready', wait === 0)
      el.classList.toggle('poor', !active && p.mana < cost)
    }
    skill('skill-fire', T.fireball.cost)
    skill('skill-flame', T.flame.minMana, 0, 1, p.channel)
    skill('skill-meteor', T.meteor.cost, p.meteorCd, T.meteor.cooldown)
    skill('skill-lightning', T.lightning.cost, p.lightningCd, T.lightning.cooldown)
    skill('skill-shield', T.shield.cost, p.shieldCd, T.shield.cooldown)
    skill('skill-teleport', T.teleport.cost, p.teleportCd, T.teleport.cooldown)
    $('power').textContent = p.orbs ? `Фаербол +${this.bonus(world)}%` : ''

    // Броня появляется в игре только после первой награды.
    $('gear').hidden = p.items.length === 0
    const items = p.items.map((i) => i.id).join()
    if (items !== this.shownItems) {
      this.shownItems = items
      $('items').innerHTML = p.items.map((i) => `<span title="${i.name}">${ICONS[i.id]}</span>`).join('')
      $('armor').textContent = `Броня ${Math.round(p.armor * 100)}%`
    }
    $('hurt').style.opacity = String(Math.min(1, hurt))
  }

  bonus(world: World) { return Math.round(world.player.orbs * TUNING.loot.bonus * 100) }

  /** Цены заклинаний берём из настроек, чтобы подписи не разошлись с игрой. */
  prices() {
    const T = TUNING
    const set = (id: string, s: string) => { $(id).querySelector('em')!.textContent = s }
    set('skill-fire', `${T.fireball.cost}`)
    set('skill-flame', `${T.flame.cost}/с`)
    set('skill-meteor', `${T.meteor.cost}`)
    set('skill-lightning', `${T.lightning.cost}`)
    set('skill-shield', `${T.shield.cost}`)
    set('skill-teleport', `${T.teleport.cost}`)
  }
}
