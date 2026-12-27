// Общее для проверок в браузере: открыть игру и дождаться нужного состояния.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
export const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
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
export const until = (js) => page.waitForFunction(js, null, { timeout: 30000 })
export const text = (id) => page.textContent(`#${id}`)
export const hidden = (id) => page.evaluate(`document.getElementById('${id}').hidden`)
export const clear = `game.world.enemies.forEach((e) => { e.state = 'dead' })`
/** Открыт ли выбор у обелиска. */
export const open = `!document.getElementById('obelisk').hidden`

const lesson = `!document.getElementById('lesson').hidden`
/** Открылось знакомство с навыком: игра стоит, пока его не закроют. */
export const learned = async (name) => {
  await until(lesson)
  assert.equal(await text('lesson-name'), name)
  assert.ok((await text('lesson-text')).length > 20 && (await text('lesson-best')).startsWith('Лучше всего против '))
  const stopped = await page.evaluate('game.world.time')
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate('game.world.time'), stopped, 'игра должна стоять')
  await page.keyboard.press('Enter')
  await until(`!(${lesson}) && game.world.time > ${stopped}`)
}

export const finish = async () => { assert.deepEqual(errors, []); await browser.close() }
