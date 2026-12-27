// Начало пути игрока в браузере: навыки, мана, обелиск, карта, портал, засада. node tests/journey.mjs
import assert from 'node:assert/strict'
import { page, until, text, hidden, clear, open, learned, finish } from './page.mjs'

await page.keyboard.press('x')
await until('Object.keys(game.sfx.loaded).length > 30')
for (const [name, n] of Object.entries(await page.evaluate('game.sfx.loaded'))) assert.ok(n >= 1, `нет звука ${name}`)
assert.ok(await hidden('gear'), 'до первой награды вещей быть не должно')

await learned('Огненное дыхание')
assert.equal(await page.evaluate(`['flame', 'meteor', 'lightning'].map((s) => document.getElementById('skill-' + s).classList.contains('locked')).join()`), 'false,true,true')
await page.keyboard.press('f', { delay: 100 })
await until(`document.getElementById('toast').textContent === 'Навык «Молния» ещё не открыт'`)
await page.evaluate('Object.assign(game.world.player.levels, { meteor: 1, lightning: 1 })')
console.log('первый навык и закрытые навыки: ok')

await page.keyboard.press('Space', { delay: 100 })
await until('game.world.player.shield === 80 && game.world.player.mana < 90 && game.sfx.played.shield_up')
assert.equal(await text('shield-text'), '80')
console.log('силовое поле пробелом: ok')

// Скелет стоит под курсором: молния должна его убить.
await page.evaluate(`(() => { const w = game.world, e = w.enemies.find((e) => e.kind === 'skeleton'), p = w.player; p.mana = 100; window.prey = e; e.x = p.x; e.z = p.z - 5 })()`)
await page.mouse.move(300, 60)
await page.keyboard.press('f', { delay: 100 })
await until(`prey.state === 'dead' && game.sfx.played.lightning`)
console.log('молния: ok')

await page.evaluate(`(() => { const w = game.world, c = w.crystals[0], p = w.player; p.x = p.px = c.x + 2; p.z = p.pz = c.z; p.mana = 0 })()`)
await until('game.world.player.mana > 95 && game.sfx.played.crystal')
console.log('кристалл: ok')

// Телепорт под курсор и быстрый выбор уровня цифрами.
await page.evaluate('game.world.player.mana = 100; game.world.player.x = game.world.player.px = 26; game.world.player.z = game.world.player.pz = 121')
await page.waitForTimeout(1200)
await page.mouse.move(290, 120)
await page.waitForTimeout(700)
await page.keyboard.press('Shift')
await until('Math.hypot(game.world.player.x - 26, game.world.player.z - 121) > 1.5 && game.world.player.mana < 100 && game.sfx.played.portal_enter')
console.log('телепорт: ok')
await page.evaluate('game.world.player.orbs.fire = 1')
await page.keyboard.press('F2')
await until(`game.world.level.id === 'jungle' && game.world.player.orbs.fire === 1 && game.world.player.items.length === 0`)
await page.keyboard.press('F1')
await until(`game.world.level.id === 'dungeon' && game.world.player.orbs.fire === 1`)
console.log('выбор уровня клавишами F1–F7: ok')

// Обелиск: игра встаёт на паузу, выбор мышью и цифрой, повторно не открывается.
const toObelisk = (i) => page.evaluate(`(() => { const w = game.world, p = w.player, o = w.obelisks[${i}]; w.enemies.forEach((e) => { if (Math.hypot(e.x - o.x, e.z - o.z) < 45) e.state = 'dead' }); p.x = p.px = o.x; p.z = p.pz = o.z + 2.5 })()`)
await toObelisk(0)
await until(open)
const frozen = await page.evaluate('game.world.time')
await page.waitForTimeout(700)
assert.equal(await page.evaluate('game.world.time'), frozen, 'игра должна стоять')
assert.match(await page.textContent('#choices button:nth-child(4)'), /Молния.*Уровень 1 → 2.*Урон156 → 189.*Целей6 → 9.*Мана25 → 29/)
// У ещё не открытого навыка цифры тоже видны, но выбрать его нельзя.
assert.match(await page.textContent('#choices button:nth-child(8)'), /Шаровая молния.*Ещё не открыто.*Запас урона2520 → 3360.*Урон в сек.403 → 470.*Мана120 → 136/)
assert.ok(await page.isDisabled('#choices button:nth-child(8)'))
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
await page.keyboard.press('Escape')
await until(`document.getElementById('obelisk').hidden && game.world.time > ${frozen}`)
assert.equal(await page.evaluate('game.world.obelisks[0].used'), false)
await page.evaluate('game.world.player.x += 12')
await until('game.world.near.index < 0')
await toObelisk(0)
await until(open)
await page.waitForTimeout(500)
await page.click('#choices button:nth-child(4)')
await until(`game.world.player.levels.lightning === 2 && game.world.obelisks[0].used && document.querySelector('#skill-lightning em').textContent === '29'`)
await page.evaluate('game.world.player.levels.fireball = 5')
await toObelisk(1)
await until(open)
await page.waitForTimeout(500)
await page.keyboard.press('1')
await page.waitForTimeout(200)
assert.ok(await page.evaluate(open), 'высший уровень улучшить нельзя')
await page.keyboard.press('2')
await until(`game.world.level.id === 'dungeon' && game.world.player.levels.flame === 2 && document.getElementById('shrines').textContent === ''`)
await page.evaluate('game.world.player.levels.fireball = 1')
console.log('обелиски: ok')

// Карта: Tab переключает малую, большую и скрытую; на ней действительно что-то нарисовано.
const ink = () => page.evaluate(`(() => { const c = document.getElementById('map'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n })()`)
assert.ok(await ink() > 200, 'малая карта пуста')
for (const mode of ['large', 'small', 'large', 'small']) {
  await page.keyboard.press('Tab')
  await until(`document.getElementById('map').className === '${mode}'`)
  await page.waitForTimeout(150)
  if (mode === 'large') assert.ok(await ink() > 1000, 'большая карта пуста')
}
console.log('карта: ok')

await page.evaluate(clear + '; game.world.player.orbs.fire = 2')
await until(`document.getElementById('card').classList.contains('on')`)
assert.equal(await text('card-title'), 'Подземелье зачищено')
assert.equal(await text('card-name'), 'Сердце демона')
assert.equal(await text('card-bonus'), '+3 к здоровью каждую секунду')
assert.ok(!(await hidden('gear')))
await until('game.world.portal && game.world.portal.t > 1')
console.log('награда и портал: ok')

// Идём в портал правой кнопкой: курсор ставим туда, где он виден на экране.
const at = await page.evaluate(`(() => { const V = game.view.camera.position.constructor, g = game.world.portal, v = new V(g.x, 1.15, g.z).project(game.view.camera); return [(v.x + 1) * 240, (1 - v.y) * 135] })()`)
await page.mouse.move(at[0], at[1])
await page.mouse.down({ button: 'right' })
await until(`game.world.level.id === 'jungle'`)
await page.mouse.up({ button: 'right' })
const hero = await page.evaluate('({ items: game.world.player.items.length, orbs: game.world.player.orbs.fire, hp: game.world.player.hp, kinds: [...new Set(game.world.enemies.map((e) => e.kind))].sort().join() })')
assert.deepEqual(hero, { items: 1, orbs: 2, hp: 100, kinds: 'gorgon,reptile,snake' })
await until('game.sfx.played.jungle && game.sfx.played.portal_enter && game.sfx.played.reward')
console.log('переход в джунгли с вещами: ok')

await page.evaluate('game.world.hurtPlayer(9999, 0, game.world.player)')
await until('game.world.player.dead')
await page.keyboard.press('Enter')
await until(`!game.world.player.dead && game.world.level.id === 'jungle' && game.world.player.items.length === 1 && game.world.player.orbs.fire === 2`)
console.log('после гибели тот же уровень и те же вещи: ok')

// Выходим на поляну: засада. Затем в портал посреди карты — на корабль, никого не добивая.
await page.evaluate(`(() => { const w = game.world, a = w.level.ambushes[0]; w.enemies.forEach((e) => { e.state = 'dead' }); w.enemies[0].state = 'idle'; w.enemies[0].x = 0; Object.assign(w.player, { hp: 100, x: a.x, z: a.z }) })()`)
await until('game.world.alive > 20 && game.sfx.played.ambush')
await page.evaluate('Object.assign(game.world.player, { hp: 100, x: game.world.gate.x, z: game.world.gate.z })')
await until(`game.world.level.id === 'ship' && game.world.player.items.length === 1`)
await page.keyboard.press('F2')
await until(`game.world.level.id === 'jungle'`)
console.log('засада и портал посреди карты: ok')

await finish()
