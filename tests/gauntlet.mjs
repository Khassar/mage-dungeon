// Седьмой уровень в настоящем браузере: служебные клавиши, ворота, залы, Санта, победа и новая игра. node tests/gauntlet.mjs
import assert from 'node:assert/strict'
import { page, until, text, learned, finish } from './page.mjs'

await learned('Огненное дыхание')
// Цифры, O и P больше ничего не делают, F1…F10 работают, и в описании о них ни слова.
await page.evaluate('window.same = game.world')
for (const k of ['2', '7', 'o', 'p']) await page.keyboard.press(k)
await page.waitForTimeout(300)
assert.ok(await page.evaluate(`game.world === same && game.world.level.id === 'dungeon' && game.world.player.levels.hydra === 0 && game.world.player.items.length === 0`))
await page.keyboard.press('F7')
await until(`game.world.level.id === 'gauntlet' && game.sfx.played.gauntlet`)
await page.keyboard.press('F10')
await until('game.world.player.items.length === 3')
await page.keyboard.press('F9')
await until('Object.values(game.world.player.levels).every((n) => n === 5)')
assert.doesNotMatch(await page.evaluate('document.body.innerText'), /F\d|для проверки|\bP\b|\bO\b|1 — подземелье/)
console.log('служебные клавиши работают и нигде не показаны: ok')

// Герой не гибнет, пока идёт проверка; go(n) — встать у ворот в зал n, clean() — убрать всех в открытом зале.
await page.evaluate(`setInterval(() => { if (!window.mortal) game.world.player.hp = game.world.maxHp }, 5)
  // В залы 4–6 входят с востока, в остальные — с запада.
  window.go = (n) => { const b = game.world.level.barriers[n], x = (b.x + .5 + (n > 2 && n < 6 ? 1.5 : -1.5)) * 2, z = (b.z + b.h / 2) * 2; Object.assign(game.world.player, { x, z, px: x, pz: z }) }
  window.clean = () => { const w = game.world; w.eggs.length = 0; w.enemies.forEach((e) => { if (e.hall <= w.hall && e.state !== 'dead') e.state = 'dead' }); w.eggs.length = 0 }`)
const NAMES = await page.evaluate('game.world.level.halls.map((h) => h.name)')
for (let n = 0; n < 7; n++) {
  await page.evaluate(`go(${n})`)
  await until(`game.world.hall === ${n} && document.getElementById('toast').textContent === 'Зал ${n + 1} из 7: ${NAMES[n]}'`)
  await until(`document.getElementById('foes').textContent.startsWith('Зал ${n + 1} из 7. Врагов осталось: ')`)
  if (n === 0) {
    // Следующие ворота заперты, пока зал не зачищен.
    await page.evaluate('go(1)')
    await until(`document.getElementById('toast').textContent.startsWith('Ворота закрыты: сначала уничтожьте всех') && game.world.barriers[1].t < 0`)
  }
  if (n < 6) {
    await until(`game.world.enemies.some((e) => e.hall === ${n} && e.awake)`)
    await page.evaluate('clean()')
    await until('game.world.hallLeft === 0')
  }
}
console.log('семь залов по очереди: ok')

await page.evaluate(`window.santa = game.world.enemies.find((e) => e.kind === 'santa'); game.world.enemies.forEach((e) => { if (e !== santa) e.state = 'dead' }); Object.assign(game.world.player, { x: santa.x + 9, z: santa.z + 6 })`)
await until(`game.sfx.played.santa && document.getElementById('toast').textContent.startsWith('Механический Санта проснулся!')`)
await until('game.world.eggs.some((g) => g.gift)')
await until('game.sfx.played.gift')
await until(`game.world.spits.some((s) => s.shot === 'bauble')`)
console.log('Санта бросает подарки и стреляет шарами: ok')
await page.evaluate('santa.shield = 0; game.world.hurtEnemy(santa, 1e6, 0, 0); game.world.eggs.length = 0')
await until(`game.sfx.played.santa_death && document.getElementById('card').classList.contains('on')`)
assert.equal(await text('card-title'), 'Последний рубеж пройден. Вы победили!')
await page.waitForTimeout(1500)
await page.keyboard.press('Enter')
// Новая игра снова спрашивает сложность; выбранная держится и на других уровнях.
await until(`!document.getElementById('menu').hidden`)
await page.waitForTimeout(500)
await page.keyboard.press('3')
await until(`game.world.level.id === 'dungeon' && game.world.difficulty === 'hard' && game.world.player.items.length === 0 && document.getElementById('gear').hidden`)
await page.keyboard.press('F2')
await until(`game.world.level.id === 'jungle' && game.world.difficulty === 'hard' && document.getElementById('difficulty').textContent === 'Не стыдно поздороваться за руку'`)
console.log('победа и новая игра: ok')
await finish()
