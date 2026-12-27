// Навыки лежат в начале своих уровней: node tests/skills.mjs
import assert from 'node:assert/strict'
import { page, until, learned, finish } from './page.mjs'

// Метеор лежит в начале джунглей и остаётся после гибели, молния — на корабле.
await learned('Огненное дыхание')
await page.keyboard.press('F2')
await until(`game.world.level.id === 'jungle' && game.world.skills.length === 1 && document.querySelector('.label')?.textContent === 'Метеор'`)
const toSkill = 'Object.assign(game.world.player, { x: game.world.skills[0].x, z: game.world.skills[0].z })'
await page.evaluate(toSkill)
await learned('Метеор')
await page.evaluate('game.world.player.hp = 1; game.world.player.poison = 2')
await until('game.world.player.dead')
await page.keyboard.press('Enter')
await until(`!game.world.player.dead && game.world.player.levels.meteor === 1 && game.world.skills.length === 0`)
await page.keyboard.press('F3')
await until(`game.world.level.id === 'ship' && game.world.skills.length === 1`)
await page.evaluate(toSkill)
await learned('Молния')
// Закрыты только гидра, которую дают за зачистку корабля, и шаровая молния из города.
assert.equal(await page.evaluate(`[...document.querySelectorAll('.skill.locked')].map((e) => e.id).join()`), 'skill-hydra,skill-globe')
await page.keyboard.press('F5')
await until(`game.world.level.id === 'city' && game.world.skills.length === 1 && document.querySelector('.label')?.textContent === 'Шаровая молния'`)
await page.evaluate(toSkill)
await learned('Шаровая молния')
await page.evaluate('game.world.player.orbs.mana = 20; game.world.player.mana = 160')
await page.keyboard.press('c', { delay: 100 })
await until('game.world.globes.length === 1 && game.world.player.mana < 60 && game.sfx.played.globe')
console.log('навыки на своих уровнях, после гибели остаются: ok')
// F9: всё открыто и прокачано, и после гибели остаётся.
await page.evaluate(`game.start('jungle')`)
await page.waitForTimeout(300)
await page.keyboard.press('F9')
const maxed = `Object.values(game.world.player.levels).every((n) => n === 5)`
await until(`${maxed} && document.querySelectorAll('.skill.locked').length === 0 && document.querySelector('#skill-flame em').textContent === '60/с'`)
await page.evaluate('game.world.hurtPlayer(1e6, 0, { x: 0, z: 0 })')
await until('game.world.player.dead')
await page.waitForTimeout(1500)
await page.keyboard.press('Enter')
await until(`!game.world.player.dead && ${maxed}`)
console.log('F9 прокачивает всё: ok')
await finish()
