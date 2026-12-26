// Весь путь игрока в браузере: мана, молния, щиты, кристалл, портал, джунгли, победа. node tests/journey.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto('http://localhost:5173/')
await page.waitForFunction('window.game')
const until = (js) => page.waitForFunction(js, null, { timeout: 15000 })
const text = (id) => page.textContent(`#${id}`)
const hidden = (id) => page.evaluate(`document.getElementById('${id}').hidden`)
await page.keyboard.press('Shift')
await until('Object.keys(game.sfx.loaded).length > 30')
for (const [name, n] of Object.entries(await page.evaluate('game.sfx.loaded'))) assert.ok(n >= 1, `нет звука ${name}`)
assert.ok(await hidden('gear'), 'до первой награды брони быть не должно')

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
await page.evaluate('game.world.player.mana = 100; game.world.player.x = game.world.player.px = 24; game.world.player.z = game.world.player.pz = 111')
await page.waitForTimeout(1200)
await page.mouse.move(290, 120)
await page.waitForTimeout(700)
await page.keyboard.press('t')
await until('Math.hypot(game.world.player.x - 24, game.world.player.z - 111) > 1.5 && game.world.player.mana < 100 && game.sfx.played.portal_enter')
console.log('телепорт: ok')
await page.evaluate('game.world.player.orbs = 1')
await page.keyboard.press('2')
await until(`game.world.level.id === 'jungle' && game.world.player.orbs === 1 && game.world.player.armor === 0`)
await page.keyboard.press('1')
await until(`game.world.level.id === 'dungeon' && game.world.player.orbs === 1`)
console.log('выбор уровня цифрами: ok')

const clear = `game.world.enemies.forEach((e) => { e.state = 'dead' })`
await page.evaluate(clear + '; game.world.player.orbs = 2')
await until(`document.getElementById('card').classList.contains('on')`)
assert.equal(await text('card-title'), 'Подземелье зачищено')
assert.equal(await text('card-name'), 'Костяной доспех')
assert.equal(await text('armor'), 'Броня 10%')
assert.ok(!(await hidden('gear')))
await until('game.world.portal && game.world.portal.t > 1')
console.log('награда и портал: ok')

// Идём в портал правой кнопкой: курсор ставим туда, где он виден на экране.
const at = await page.evaluate(`(() => { const V = game.view.camera.position.constructor, g = game.world.portal, v = new V(g.x, 1.15, g.z).project(game.view.camera); return [(v.x + 1) * 240, (1 - v.y) * 135] })()`)
await page.mouse.move(at[0], at[1])
await page.mouse.down({ button: 'right' })
await until(`game.world.level.id === 'jungle'`)
await page.mouse.up({ button: 'right' })
const hero = await page.evaluate('({ armor: game.world.player.armor, orbs: game.world.player.orbs, hp: game.world.player.hp, kinds: [...new Set(game.world.enemies.map((e) => e.kind))].sort().join() })')
assert.deepEqual(hero, { armor: 0.1, orbs: 2, hp: 100, kinds: 'reptile,snake' })
await until('game.sfx.played.jungle && game.sfx.played.portal_enter && game.sfx.played.reward')
console.log('переход в джунгли с вещами: ok')

await page.evaluate('game.world.player.hp = 1; game.world.player.poison = 2')
await until('game.world.player.dead')
await page.keyboard.press('r')
await until(`!game.world.player.dead && game.world.level.id === 'jungle' && game.world.player.armor === 0.1 && game.world.player.orbs === 2`)
console.log('после гибели тот же уровень и те же вещи: ok')

await page.evaluate(clear)
await until(`document.getElementById('card-name').textContent === 'Плащ из чешуи' && document.getElementById('armor').textContent === 'Броня 20%'`)
assert.match(await text('card-title'), /победили/)
await page.waitForTimeout(1500)
await page.keyboard.press('r')
await until(`game.world.level.id === 'dungeon' && game.world.player.armor === 0 && document.getElementById('gear').hidden`)
console.log('победа и новая игра: ok')
assert.deepEqual(errors, [])
await browser.close()
