// Проверка настоящего управления (клавиши и мышь) и стоимости кадра на процессоре: node tests/play.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto('http://localhost:5173/')
await page.waitForFunction('window.game')
// Обычная сложность.
await page.waitForFunction(`!document.getElementById('menu').hidden`)
await page.waitForTimeout(500)
await page.keyboard.press('2')
await page.waitForFunction(`document.getElementById('menu').hidden`)
const until = (js) => page.waitForFunction(js, null, { timeout: 15000 })
// Знакомство с первым навыком закрывается кнопкой.
await until(`!document.getElementById('lesson').hidden`)
await page.waitForTimeout(500)
await page.click('#lesson-ok')
await until(`document.getElementById('lesson').hidden`)
const x0 = await page.evaluate('game.world.player.x')

await page.keyboard.down('d')
await until(`game.world.player.x > ${x0} + 2`)
await page.keyboard.up('d')
console.log('бег клавишей: ok')

await page.mouse.move(100, 135)
await page.mouse.down({ button: 'right' })
await until(`game.world.player.x < ${x0} + 0.5`)
await page.mouse.up({ button: 'right' })
console.log('бег за курсором: ok')

await page.mouse.down()
await until('game.world.fireballs.length > 0')
// Курсор слева от мага: при диагональной камере это направление (-x, +z) в мире.
const shot = await page.evaluate('({ dx: game.world.fireballs[0].dx, dz: game.world.fireballs[0].dz })')
assert.ok(shot.dx < -0.5 && shot.dz > 0.5, `фаербол летит не к курсору: ${JSON.stringify(shot)}`)
await page.mouse.up()
console.log('фаербол: ok')

await page.evaluate(`(() => { const w = game.world, e = w.enemies[0]; w.player.hp = 5; e.x = w.player.x + 1.4; e.z = w.player.z; e.state = 'chase' })()`)
await until(`!document.getElementById('screen').classList.contains('off')`)
assert.equal(await page.textContent('#screen-title'), 'Вы погибли')
await page.keyboard.press('Enter')
await until('game.world.player.hp === 100 && !game.world.player.dead')
assert.ok(await page.evaluate(`document.getElementById('screen').classList.contains('off')`))
console.log('смерть и рестарт: ok')

const heard = await page.evaluate('({ loaded: game.sfx.loaded, played: game.sfx.played })')
for (const [name, n] of Object.entries(heard.loaded)) assert.ok(n >= 1, `нет звука ${name}`)
for (const name of ['fireball', 'explosion', 'step', 'swing', 'hurt', 'defeat']) assert.ok(heard.played[name], `не прозвучал ${name}`)
console.log('звуки: ok', JSON.stringify(heard.played))

// Новые заклинания с клавиатуры: струя держит на месте, метеор падает под курсор.
await page.evaluate('game.world.enemies.length = 0; game.world.won = true; game.world.player.mana = 100; game.world.player.levels.meteor = 1')
await page.keyboard.down('q')
await until('game.world.player.channel && game.sfx.played.flame')
await page.keyboard.up('q')
await until('!game.world.player.channel')
await page.evaluate('game.world.player.mana = 100')
await page.keyboard.press('e', { delay: 400 })
await until('game.world.player.meteorCd > 0')
await until('game.sfx.played.meteor_fall && game.sfx.played.meteor_hit')
await page.evaluate(`(() => { const w = game.world, p = w.player; w.orbs.push({ id: 5000, kind: 'fire', x: p.x + 1, z: p.z, t: 0 }) })()`)
await until(`game.world.player.orbs.fire === 1 && document.getElementById('power').textContent === 'Фаербол +1%' && document.querySelector('.note.fire')?.textContent === '+1% к силе фаербола'`)
await until('game.sfx.played.power_up')
console.log('струя, метеор, сфера: ok')
// Зажатая клавиша повторяет заклинание, как только оно остынет, а отпущенная — нет.
await page.evaluate(`(() => { const w = game.world; for (const k of ['shield', 'globe', 'hydra']) w.player.levels[k] = 1; w.refreshSpells?.(); w.player.orbs.mana = 200; window.casts = {}; window.keep = setInterval(() => { const p = game.world.player; p.mana = game.world.maxMana; if (p.shield > 5) p.shield = 5 }, 10)
  for (const [k, cd] of [['shield', 'shieldCd'], ['globe', 'globeCd'], ['hydra', 'hydraCd'], ['meteor', 'meteorCd']]) { let was = 0; casts[k] = 0; setInterval(() => { const v = game.world.player[cd]; if (v > was + 0.3) casts[k]++; was = v }, 5) } })()`)
for (const [key, spell] of [['Space', 'shield'], ['c', 'globe'], ['r', 'hydra'], ['e', 'meteor']]) {
  await page.keyboard.down(key)
  await until(`casts.${spell} >= 2`)
  await page.keyboard.up(key)
  await page.waitForTimeout(200)
  const n = await page.evaluate(`casts.${spell}`)
  await until(`game.world.player.${spell}Cd === 0`)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(`casts.${spell}`), n, `${spell}: клавиша отпущена, а заклинание повторилось`)
}
await page.evaluate('clearInterval(keep)')
console.log('зажатая клавиша повторяет заклинание: ok')
// Посреди игры ни R, ни Enter уровень не сбрасывают.
await page.evaluate('window.before = game.world')
await page.keyboard.press('r')
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
assert.ok(await page.evaluate('game.world === before && game.world.player.orbs.fire === 1'), 'уровень сбросился')

// «Вверх» и «вправо» должны быть вверх и вправо на экране.
for (const [key, ax, ay] of [['w', 0, 1], ['d', 1, 0]]) {
  const d = await page.evaluate(([key]) => new Promise((done) => {
    const p = game.world.player, x0 = p.x = p.px = 26, z0 = p.z = p.pz = 121
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Key' + key.toUpperCase() }))
    const t = setInterval(() => {
      const q = game.world.player
      if (Math.hypot(q.x - x0, q.z - z0) < 1.5) return
      clearInterval(t)
      dispatchEvent(new KeyboardEvent('keyup', { code: 'Key' + key.toUpperCase() }))
      const V = game.view.camera.position.constructor
      const a = new V(x0, 0, z0).project(game.view.camera), b = new V(q.x, 0, q.z).project(game.view.camera)
      const w = (b.x - a.x) * game.view.camera.aspect, h = b.y - a.y, l = Math.hypot(w, h)
      done([w / l, h / l])
    }, 20)
  }), [key])
  assert.ok(d[0] * ax + d[1] * ay > 0.97, `${key} уводит в ${d}`)
  await page.waitForTimeout(300)
}
console.log('направления: ok')

// Слева сверху: уровень, сложность и убитые за всю игру; на новом уровне счёт продолжается.
const status = () => page.evaluate(`document.getElementById('status').innerText`)
const lines = (await status()).split('\n')
assert.deepEqual(lines.slice(0, 2), ['Уровень 1 из 7: Подземелье', 'Сложность: ' + await page.evaluate(`document.getElementById('difficulty').textContent`)])
const before = +/^Всего убито врагов: (\d+)$/.exec(lines[2])[1]
await page.keyboard.press('F1')
await until(`game.world !== before && game.world.level.id === 'dungeon'`)
await page.evaluate(`game.world.kill(game.world.enemies.find((e) => e.kind === 'skeleton'), 1, 0, 1)`)
await until(`document.getElementById('slain').textContent === '${before + 1}'`)
await page.keyboard.press('F2')
await until(`document.getElementById('place').textContent === 'Уровень 2 из 7: ' + game.world.level.name && document.getElementById('slain').textContent === '${before + 1}'`)
console.log('уровень и счёт убитых: ok')

// Подсказка под картой говорит, что сделает Tab.
const hint = () => page.evaluate(`document.getElementById('map-hint').innerText`)
assert.equal(await hint(), 'Tab — развернуть карту')
await page.keyboard.press('Tab')
assert.equal(await hint(), 'Tab — свернуть карту')
await page.keyboard.press('Tab')
assert.equal(await hint(), 'Tab — развернуть карту')
console.log('подсказка у карты: ok')

await page.goto('http://localhost:5173/?manual')
await page.waitForFunction('window.game')
for (const level of ['dungeon', 'jungle', 'ship', 'hell', 'city', 'hive', 'gauntlet']) console.log(`стоимость, ${level}:`, await page.evaluate((level) => {
  window.game.start(level)
  const G = window.game, w = G.world, g = w.level.grid
  w.enemies.forEach((e) => { e.state = 'chase' })
  const input = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false }
  let t = performance.now()
  for (let i = 0; i < 300; i++) w.step(1 / 60, input)
  const step = (performance.now() - t) / 300
  t = performance.now()
  for (let i = 0; i < 300; i++) g.visibility(30 + i * 0.01, 60, 1.9)
  const vis = (performance.now() - t) / 300
  G.view.renderer.info.autoReset = false; G.view.renderer.info.reset(); G.run(1 / 60)
  const r = G.view.renderer.info.render
  return { 'логика мс/шаг': +step.toFixed(3), 'обзор мс': +vis.toFixed(3), 'вызовов отрисовки': r.calls, треугольников: r.triangles }
}, level))
assert.deepEqual(errors, [])
await browser.close()
