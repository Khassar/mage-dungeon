// Снимки игры в браузере без видеокарты: node tests/shoot.mjs [имя сцены…]
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

// Каждая сцена выполняется внутри страницы; G — window.game. Комната входа: центр (26, 122), свободно примерно ±12.
const X = 26.3, Z = 121.6
/** Код, общий для всех сцен: расставить врагов вокруг героя, нажать клавишу. */
const HELP = `
  // Навыки уже открыты, чтобы знакомство с ними не останавливало сцену. G.fresh — как у нового героя.
  G.fresh = G.start
  G.start = (id, c = G.world.carry) => G.fresh(id, { ...c, levels: Object.fromEntries(Object.entries(c.levels).map(([k, v]) => [k, v || 1])) })
  G.start('dungeon')
  const key = (code) => dispatchEvent(new KeyboardEvent('keydown', { code }))
  const mouse = (clientX, clientY) => dispatchEvent(new PointerEvent('pointermove', { clientX, clientY }))
  const stand = (x, z, more = {}) => Object.assign(G.world.player, { x, z, px: x, pz: z, hp: 1e6, ...more })
  // list: [вид, dx, dz] относительно героя
  const foes = (list) => {
    const w = G.world, p = w.player, pool = [...w.enemies]
    w.enemies = list.map(([kind, dx, dz]) => { const i = pool.findIndex((e) => e.kind === kind), e = pool.splice(i, 1)[0]; return Object.assign(e, { x: p.x + dx, z: p.z + dz, px: p.x + dx, pz: p.z + dz, state: 'chase' }) })
    G.view.setWorld(w)
  }
  // Ждать, пока верно условие, не рисуя кадры.
  const wait = (on, max) => { for (let i = 0; i < max && on(); i++) G.world.step(1 / 60, { moveX: 0, moveZ: 0, aimX: G.world.player.x, aimZ: G.world.player.z + 5, fire: false, flame: false }) }
  // Последний уровень: hall(n) — герой у ворот зала n, все прежние залы пройдены.
  const hall = (n, dx = 7, dz = 5) => {
    G.start('gauntlet'); const w = G.world, L = w.level
    w.enemies = w.enemies.filter((e) => e.hall >= n); w.hall = n; for (let i = 0; i <= n; i++) { const b = L.barriers[i]; w.barriers[i].t = 99; L.grid.carve(b.x, b.z, b.w, b.h) } L.grid.finalize(); w.rebuildObstacles()
    const h = L.halls[n]; G.view.setWorld(w); stand((h.x + h.w / 2) * 2 + dx, (h.z + h.h / 2) * 2 + dz); return w
  }
  const ring = (kind, n, r, from = 0, arc = 6.283) => Array.from({ length: n }, (_, i) => [kind, Math.sin(from + (i / n) * arc) * (r + (i % 3)), Math.cos(from + (i / n) * arc) * (r + (i % 3))])
`
const SCENES = {
  flame5: `G.start('hive', { ...G.world.carry, levels: { ...G.world.carry.levels, flame: 5 } }); const w = G.world, g = w.level.gate; w.enemies.length = 1; G.view.setWorld(w); stand(g.x + 9, g.z + 7, { mana: 1e4 }); mouse(420, 150); G.run(0.4, 4); key('KeyQ'); G.run(1.3, 40)`,
  start: 'G.run(0.5)',
  // Силовое поле: в покое, под ударами, в момент разрушения.
  shield: `G.world.enemies.length = 1; key('Space'); G.run(1.2, 20)`,
  shieldrise: `G.world.enemies.length = 1; key('Space'); G.run(0.22, 8)`,
  shieldhit: `foes([...ring('skeleton', 6, 1.6)]); key('Space'); G.run(0.02); for (let i = 0; i < 90 && !(G.world.player.shield < 71); i++) G.run(1 / 60); G.run(0.1, 6)`,
  shieldbreak: `foes(ring('skeleton', 6, 1.6)); key('Space'); G.run(0.1); G.world.player.shield = 1; for (let i = 0; i < 120 && G.world.player.shield; i++) G.run(1 / 60); G.run(0.08, 4)`,
  pain: `foes(ring('skeleton', 5, 1.6)); G.world.player.hp = 100; const h = G.world.player; for (let i = 0; i < 90 && h.hp === 100; i++) G.run(1 / 60); G.run(0.06, 3)`,
  // Толпа в подземелье и мясо после метеора.
  horde: `foes([...ring('skeleton', 40, 8, 0.5, 4), ...ring('goblin', 4, 7, 1, 3)]); mouse(860, 240); G.run(0.45, 10); G.world.cast({ aimX: ${X} + 6, aimZ: ${Z} - 4 }); G.run(0.12, 5)`,
  meat: `foes([...ring('goblin', 10, 4, 1, 2.5), ...ring('skeleton', 14, 6, 0.6, 3)]); G.world.castMeteor({ aimX: ${X} + 5, aimZ: ${Z} + 1 }); G.run(0.86, 12); G.run(0.75, 24)`,
  flame: `foes([...ring('skeleton', 14, 7, 1.2, 1.2), ...ring('goblin', 2, 6, 1.5, 1)]); G.world.player.rot = 1.8; mouse(900, 330); key('KeyQ'); G.run(0.4, 20)`,
  meteor: `foes(ring('skeleton', 12, 6, 1, 2)); G.world.castMeteor({ aimX: ${X} + 6, aimZ: ${Z} }); G.run(0.62, 20)`,
  impact: `foes(ring('skeleton', 12, 6, 1, 2)); G.world.castMeteor({ aimX: ${X} + 6, aimZ: ${Z} }); G.run(0.86, 20); G.run(0.12, 6)`,
  lightning: `foes(ring('skeleton', 12, 7, 0.8, 2.6)); G.run(0.1); G.world.castLightning({ aimX: ${X} + 7, aimZ: ${Z} }); G.run(0.2, 8)`,
  loot: `foes([['goblin', -4, -4], ['goblin', 5, -6]]); const [a] = G.world.enemies; G.world.player.orbs = { fire: 2, mana: 3, regen: 1, life: 0 }; G.world.kill(a, 0, 0, 0); ['fire', 'mana', 'regen'].forEach((kind, i) => G.world.orbs.push({ id: 9000 + i, kind, x: ${X} - 3 + i * 3, z: ${Z} - 7, t: 0 })); G.run(1.2, 6)`,
  teleport: `G.world.enemies.length = 2; G.run(0.4, 10); G.world.castTeleport({ aimX: ${X} + 6, aimZ: ${Z} - 4 }); G.run(0.12, 5)`,
  crystal: `const c = G.world.crystals[0]; G.world.enemies.length = 2; stand(c.x + 2.4, c.z - 1, { mana: 5 }); G.run(0.7, 20)`,
  obelisk: `foes([['skeleton', 0, 40]]); const o = G.world.obelisks[0]; stand(o.x + 4, o.z + 2); G.run(1, 40)`,
  shrine: `const o = G.world.obelisks[1]; G.world.enemies.length = 1; stand(o.x - 5, o.z + 3); G.run(1, 40)`,
  choice: `foes([['skeleton', 0, 40]]); const o = G.world.obelisks[0]; Object.assign(G.world.player.levels, { fireball: 5, lightning: 3 }); stand(o.x, o.z + 2.6); G.run(1, 10)`,
  upgrade: `foes([['skeleton', 0, 40]]); const o = G.world.obelisks[0]; stand(o.x + 2, o.z + 2); G.world.upgrade(0, 'meteor'); G.run(0.25, 10)`,
  storm: `G.start('dungeon', { ...G.world.carry, levels: { fireball: 5, flame: 5, meteor: 5, lightning: 5, shield: 5, teleport: 5, hydra: 5, globe: 5 } }); foes(ring('skeleton', 30, 7, 0.3, 4)); G.run(0.1); G.world.castLightning({ aimX: ${X} + 7, aimZ: ${Z} }); G.run(0.2, 8)`,
  wave: `G.start('dungeon', { ...G.world.carry, levels: { ...G.world.carry.levels, teleport: 5, hydra: 5, globe: 5 } }); foes(ring('skeleton', 16, 9, 0.8, 2)); G.run(0.05); G.world.castTeleport({ aimX: ${X} + 8, aimZ: ${Z} + 1 }); G.run(0.14, 6)`,
  armory: 'stand(176, 106); G.run(0.5, 2)',
  jungleob: `G.start('jungle'); G.world.enemies.length = 1; const o = G.world.obelisks[0]; stand(o.x + 4, o.z + 3); G.run(1, 40)`,
  map: `G.world.enemies.length = 1; for (const [x, z] of [[24, 111], [48, 110], [68, 106], [68, 86], [70, 66], [50, 62], [24, 84]]) { stand(x, z); G.run(0.15) } stand(30, 80, { rot: 2 }); G.run(0.5, 10)`,
  bigmap: `G.world.enemies.length = 1; for (const [x, z] of [[24, 111], [48, 110], [68, 106], [68, 86], [70, 66], [50, 62], [24, 84], [90, 106], [110, 106], [120, 80], [120, 60]]) { stand(x, z); G.run(0.15) } stand(74, 62); key('Tab'); G.run(0.5, 10)`,
  fullmap: `G.start('ship'); const w = G.world, g = w.level.grid; w.enemies.length = 1; for (let c = 0; c < g.w * g.h; c++) if (!w.level.blocked[c] && !w.explored[c]) { w.explored[c] = 1; w.seen.push(c) } key('Tab'); G.run(0.3, 5)`,
  junglemap: `G.start('jungle'); G.world.enemies.length = 1; const r = G.world.level.rooms; for (const i of [5, 2, 0, 1]) { stand((r[i].x + r[i].w / 2) * 2, (r[i].z + r[i].h / 2) * 2 + 3); G.run(0.15) } key('Tab'); G.run(0.5, 10)`,
  portal: `G.world.enemies.forEach((e) => { e.state = 'dead' }); G.run(3.4, 40)`,
  storage: 'stand(66, 106); G.run(0.5, 2)',
  hall: 'stand(32, 54); G.run(0.5, 2)',
  dining: 'stand(74, 62); G.run(0.5, 2)',
  barracks: 'stand(110, 106); G.run(0.5, 2)',
  throne: 'stand(124, 54); G.run(0.5, 2)',
  jungle: `G.start('jungle', { ...G.world.carry, items: [G.world.level.reward].filter(Boolean) }); G.run(0.6, 6)`,
  glade: `G.start('jungle'); const c = G.world.level.rooms[4]; stand((c.x + c.w / 2) * 2, (c.z + c.h / 2) * 2 + 4); G.run(0.6, 10)`,
  // Крупный план: рост врагов рядом с героем.
  zoo: `foes([['skeleton', -2, 1.5], ['goblin', 1.8, 1.8]]); const w = G.world; w.step = () => {}; w.enemies.forEach((e) => { e.state = 'idle'; e.rot = 0.8 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  zoo2: `G.start('jungle'); foes([['snake', -2, 1.5], ['reptile', 1.8, 1.8]]); const w = G.world; w.step = () => {}; w.enemies.forEach((e) => { e.state = 'idle'; e.rot = 0.8 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  ship: `G.start('ship'); G.run(0.6, 6)`,
  shipzoo: `G.start('ship'); foes([['spider', -2.6, 1], ['xeno', 0.4, 2.8], ['spitter', 2.6, -1.4]]); const w = G.world; w.step = () => {}; w.enemies.forEach((e) => { e.state = 'idle'; e.rot = 0.8 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  shipleap: `G.start('ship'); foes([['xeno', 5, 1], ['xeno', -4, 3], ['xeno', 1, -5]]); const w = G.world; w.step = () => {}; ['crouch', 'leap', 'chase'].forEach((s, i) => Object.assign(w.enemies[i], { state: s, rot: 0.5 + i, span: 0.4, timer: 0.2 })); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  shipvent: `G.start('ship'); const w = G.world, e = w.enemies.find((q) => q.state === 'hidden'), v = w.level.vents[e.vent]; w.enemies = w.enemies.filter((q) => q === e); stand(v.x + Math.sin(v.rot) * 7, v.z + Math.cos(v.rot) * 7); let t = 0; while (e.state !== 'leap' && t++ < 200) G.run(1 / 60); G.run(0.12, 4)`,
  shipgrate: `G.start('ship'); const w = G.world, e = w.enemies.filter((q) => q.state === 'hidden')[3], v = w.level.vents[e.vent]; w.enemies = w.enemies.filter((q) => q === e || q.kind === 'spider'); stand(v.x + Math.sin(v.rot) * 7, v.z + Math.cos(v.rot) * 7); G.run(1.6, 40)`,
  shipwin: `G.start('ship'); G.world.enemies.forEach((e) => { e.state = 'dead' }); G.run(1, 10)`,
  assault: `const w = G.world, e = w.enemies[60], g = w.level.grid; let a = 0; while (a < 6.3 && !g.lineOfSight(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13, e.x, e.z)) a += 0.26; stand(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13); w.alertNear(e); e.state = 'chase'; G.run(1.7, 30)`,
  shipassault: `G.start('ship'); const w = G.world, e = w.enemies[60], g = w.level.grid; let a = 0; while (a < 6.3 && !g.lineOfSight(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13, e.x, e.z)) a += 0.26; stand(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13); w.alertNear(e); e.state = 'chase'; G.run(1.7, 30)`,
  shipacid: `G.start('ship'); const o = G.world.obelisks[0]; stand(o.x + 4, o.z + 3); foes([...ring('spitter', 3, 7, 0.4), ...ring('spider', 9, 5)]); G.run(1.1, 30)`,
  shipchest: `G.start('ship'); foes([['spitter', 3, 2], ['spider', -4, 20]]); G.world.hurtEnemy(G.world.enemies[0], 999, 0, 0); G.run(2.4, 40)`,
  shiproom: `G.start('ship'); G.start('ship', { ...G.world.carry, items: [G.world.level.reward].filter(Boolean) }); G.world.enemies.length = 1; const r = G.world.level.rooms[4]; stand((r.x + r.w / 2) * 2, (r.z + r.h / 2) * 2 + 4); for (let i = 0; i < 2; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.6, 10)`,
  hell: `G.start('hell'); G.run(0.8, 10)`,
  hellhall: `G.start('hell'); const r = G.world.level.rooms[1]; G.world.enemies = G.world.enemies.filter((e) => e.kind === 'source'); G.view.setWorld(G.world); stand((r.x + 5) * 2, (r.z + 9) * 2); G.run(0.8, 16)`,
  hellzoo: `G.start('hell'); foes([['knight', -2.4, 1.2], ['imp', 0.2, 2.8], ['imp', 2.4, 1]]); const w = G.world; w.step = () => {}; w.enemies.forEach((e, i) => { e.state = 'idle'; e.rot = 0.8 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  hellboss: `G.start('hell'); const b = G.world.enemies.find((e) => e.kind === 'arachnid'); stand(b.x - 1, b.z + 6); foes([['arachnid', 1, -5]]); for (let i = 0; i < 2; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.5, 10); G.world.enemies[0].shield = 260; G.world.enemies[0].hp = 1100; G.run(1.1, 30)`,
  hellbossbare: `G.start('hell'); const b = G.world.enemies.find((e) => e.kind === 'arachnid'); stand(b.x - 1, b.z + 6); foes([['arachnid', 1, -4]]); const w = G.world; w.enemies[0].shield = 0; w.step = () => {}; w.enemies[0].state = 'idle'; w.enemies[0].rot = 0.5; for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 30)`,
  hellspring: `G.start('hell'); const s = G.world.level.springs[0]; stand(s.x - 5, s.z + 6); for (let i = 0; i < 5; i++) { G.run(0.6, 10); G.world.player.hp = 100 } G.run(0.2, 4)`,
  hellpure: `G.start('hell'); const w = G.world, s = w.level.springs[2]; stand(s.x - 4, s.z + 4); w.enemies = w.enemies.filter((e) => e.kind === 'source'); G.view.setWorld(w); w.stepObelisks = () => {}; w.kill(w.enemies[2], 0, 0, 0); G.run(1.6, 30)`,
  hellwin: `G.start('hell'); G.world.enemies.forEach((e) => { e.state = 'dead' }); G.run(1, 10)`,
  hellassault: `G.start('hell'); const w = G.world, e = w.enemies[60], g = w.level.grid; let a = 0; while (a < 6.3 && !g.lineOfSight(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13, e.x, e.z)) a += 0.26; stand(e.x + Math.sin(a) * 13, e.z + Math.cos(a) * 13); w.alertNear(e); e.state = 'chase'; G.run(1.7, 30)`,
  gate: `G.world.enemies.length = 1; const g = G.world.gate; stand(g.x - 3, g.z + 4); G.run(1.2, 20)`,
  jungleambush: `G.start('jungle'); const w = G.world, a = w.level.ambushes[1]; stand(a.x + a.r * 0.8, a.z); G.run(0.95, 40)`,
  junglepuddle: `G.start('jungle'); const w = G.world, o = w.level.puddles[8]; w.enemies.length = 1; w.level.ambushes = []; stand(o.x + 1, o.z + 1, { hp: 100 }); G.run(0.8, 10)`,
  junglegate: `G.start('jungle'); const w = G.world, g = w.gate; w.enemies.length = 1; w.level.ambushes = []; stand(g.x - 4, g.z + 4); G.run(0.8, 10)`,
  shipgate: `G.start('ship'); const w = G.world, g = w.gate; w.enemies.length = 1; stand(g.x - 3, g.z + 3); G.run(0.8, 10)`,
  pointers: `G.start('hell'); G.world.enemies = G.world.enemies.filter((e) => e.kind === 'source'); G.view.setWorld(G.world); G.run(0.5, 5)`,
  pointersbig: `G.start('hell'); G.world.enemies = G.world.enemies.filter((e) => e.kind === 'source'); G.view.setWorld(G.world); key('Tab'); G.run(0.5, 5)`,
  // Навыки: лежат в начале уровней, окно знакомства, закрытые умения.
  skillflame: `G.fresh('dungeon'); G.run(0.6, 20)`,
  skillmeteor: `G.fresh('jungle', { ...G.world.carry, levels: { ...G.world.carry.levels, meteor: 0, lightning: 0 } }); G.run(1, 20)`,
  skillbolt: `G.fresh('ship', { ...G.world.carry, levels: { ...G.world.carry.levels, lightning: 0 } }); G.run(1, 20)`,
  skillall: `G.fresh('hell'); G.run(1, 20)`,
  lessonflame: `G.fresh('dungeon'); G.run(4, 60)`,
  lessonmeteor: `G.fresh('jungle', { ...G.world.carry, levels: { ...G.world.carry.levels, meteor: 0, lightning: 0 } }); G.run(0.8, 5); const k = G.world.skills[0]; stand(k.x, k.z); G.run(0.1, 4)`,
  lessonbolt: `G.fresh('ship', { ...G.world.carry, levels: { ...G.world.carry.levels, lightning: 0 } }); G.run(0.8, 5); const k = G.world.skills[0]; stand(k.x, k.z); G.run(0.1, 4)`,
  // Сферы лежат на полу; затем надписи над только что подобранными.
  orbs: `G.world.enemies.length = 1; const p = G.world.player; ['fire', 'mana', 'regen', 'life'].forEach((kind, i) => G.world.orbs.push({ id: 9000 + i, kind, x: p.x - 4 + i * 2.6, z: p.z - 6, t: 0 })); G.run(1, 6)`,
  notes: `G.world.enemies.length = 1; const p = G.world.player; ['fire', 'mana', 'regen', 'life'].forEach((kind, i) => G.world.orbs.push({ id: 9000 + i, kind, x: p.x + 0.2 * i, z: p.z, t: 1 })); G.run(0.1, 2); document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 600 }); G.run(0.3, 4)`,
  bossloot: `G.start('jungle'); const w = G.world; w.level.ambushes = []; const e = w.enemies.find((q) => q.kind === 'gorgon'); stand(e.x - 7, e.z + 3); w.enemies = [e, w.enemies[0]]; G.view.setWorld(w); G.run(0.2, 4); w.kill(e, 0, 0, 0); G.run(1.4, 20)`,
  // Портал и его стража; g — портал.
  goblins: `const g = G.world.gate; stand(g.x + 1, g.z + 11); G.run(0.5, 10)`,
  gorgon: `G.start('jungle'); const w = G.world; w.level.ambushes = []; const e = w.enemies.find((q) => q.kind === 'gorgon'); stand(e.x + 1, e.z + 8); w.enemies = [e]; e.state = 'chase'; G.view.setWorld(w); G.run(0.4, 24)`,
  gorgonshot: `G.start('jungle'); const w = G.world; w.level.ambushes = []; const e = w.enemies.find((q) => q.kind === 'gorgon'); stand(e.x - 7, e.z + 9); w.enemies = [e, ...w.enemies.filter((q) => q.kind === 'snake').slice(0, 3).map((q, i) => Object.assign(q, { x: e.x + 4 + i, z: e.z + 2, state: 'chase' }))]; e.state = 'chase'; G.view.setWorld(w); for (let i = 0; i < 200 && w.spits.length < 3; i++) G.run(1 / 60); G.run(0.25, 8)`,
  brutes: `G.start('ship'); const w = G.world, g = w.gate; w.enemies = w.enemies.filter((q) => q.kind === 'brute' || (q.kind === 'xeno' && q.vent < 0)); stand(g.x, g.z + 4); w.enemies.filter((q) => q.kind === 'xeno').slice(0, 1).forEach((q) => Object.assign(q, { x: g.x - 5, z: g.z - 1, state: 'chase' })); w.step = () => {}; G.view.setWorld(w); G.run(0.8, 10)`,
  bruteleap: `G.start('ship'); const w = G.world, g = w.gate; w.enemies = w.enemies.filter((q) => q.kind === 'brute'); stand(g.x - 1, g.z + 6); G.view.setWorld(w); for (let i = 0; i < 300 && !w.enemies.some((e) => e.state === 'leap'); i++) G.run(1 / 60); G.run(0.12, 4)`,
  hellgate: `G.start('hell'); const w = G.world, g = w.gate; w.enemies = w.enemies.filter((e) => e.kind !== 'knight' && e.kind !== 'imp'); G.view.setWorld(w); stand(g.x - 4, g.z + 5); G.run(0.5, 10)`,
  hellbrood: `G.start('hell'); const s = G.world.level.springs[0]; stand(s.x - 6, s.z + 7); G.world.player.armor = 1; for (let i = 0; i < 9; i++) { G.run(0.6, 10); G.world.player.hp = 100 }`,
  // Неоновая улица: проспект, дверь с отрядом, турель, ворота, площадь с боссом.
  city: `G.start('city'); G.run(0.8, 20)`,
  market: `G.start('city'); stand(68, 40); G.run(0.8, 20)`,
  citydoor: `G.start('city'); const w = G.world, d = w.level.doors[0]; w.enemies.length = 1; G.view.setWorld(w); stand(d.x + 1, d.z + 9); w.player.armor = 1; G.run(1.9, 60)`,
  squad: `G.start('city'); const w = G.world; stand(30, 78); const keep = w.enemies.filter((e) => e.kind === 'sergeant').slice(0, 1).concat(w.enemies.filter((e) => e.kind === 'trooper').slice(0, 7)); keep.forEach((e, i) => Object.assign(e, { x: 26 + (i % 4) * 3.4, z: 68 + Math.floor(i / 4) * 2.6, state: 'chase' })); w.enemies = keep; w.player.armor = 1; G.view.setWorld(w); G.run(1.05, 40)`,
  turret: `G.start('city'); const w = G.world, t = w.enemies.filter((e) => e.kind === 'turret')[0]; w.enemies = [t]; G.view.setWorld(w); stand(t.x + 5, t.z + 5); w.player.armor = 1; G.run(1.9, 60)`,
  turretrise: `G.start('city'); const w = G.world, t = w.enemies.filter((e) => e.kind === 'turret')[0]; w.enemies = [t]; G.view.setWorld(w); stand(t.x + 5, t.z + 5); G.run(0.55, 20)`,
  citygate: `G.start('city'); const w = G.world; w.enemies.length = 1; G.view.setWorld(w); stand(70, 76); G.run(0.5, 10)`,
  citygateopen: `G.start('city'); const w = G.world; w.enemies.length = 1; G.view.setWorld(w); stand(76.8, 76); G.run(0.75, 24)`,
  tank: `G.start('city'); const w = G.world, t = w.enemies.find((e) => e.kind === 'tank'); w.enemies = [t]; G.view.setWorld(w); w.player.armor = 1; stand(t.x + 5, t.z + 8); G.run(0.1); for (let i = 0; i < 80 && t.state !== 'aim'; i++) G.run(0.1); G.run(1.2, 8)`,
  tankshot: `G.start('city'); const w = G.world, t = w.enemies.find((e) => e.kind === 'tank'); w.enemies = [t]; G.view.setWorld(w); w.player.armor = 1; stand(t.x + 9, t.z + 9); for (let i = 0; i < 80 && t.state !== 'aim'; i++) G.run(0.1); G.run(1.3, 4); for (let i = 0; i < 30 && !w.spits.length; i++) G.run(1 / 60); G.run(0.05, 3)`,
  plaza: `G.start('city'); const w = G.world, t = w.enemies.find((e) => e.kind === 'tank'); w.enemies = w.enemies.filter((e) => e.kind === 'tank' || (e.kind === 'turret' && Math.hypot(e.x - t.x, e.z - t.z) < 40)); G.view.setWorld(w); w.player.armor = 1; stand(94, 62); G.run(9, 14); G.run(0.3, 8)`,
  cityport: `G.start('city'); stand(172, 100); G.run(0.8, 20)`,
  citymap: `G.start('city'); const w = G.world, g = w.level.grid; w.enemies.length = 1; for (let c = 0; c < g.w * g.h; c++) if (!w.level.blocked[c] && !w.explored[c]) { w.explored[c] = 1; w.seen.push(c) } key('Tab'); G.run(0.3, 5)`,
  citygift: `G.fresh('city', { ...G.world.carry, levels: { fireball: 1, flame: 0, meteor: 0, lightning: 0, shield: 1, teleport: 1, hydra: 0, globe: 0 } }); G.run(0.3, 3); key('F10'); G.run(0.6, 8)`,
  // Модели вблизи: робот спереди и сбоку, сержант рядом с солдатами.
  tankclose: `G.start('city'); const w = G.world, t = w.enemies.find((e) => e.kind === 'tank'); w.enemies = [t]; G.view.setWorld(w); stand(t.x + 1, t.z + 6); w.step = () => {}; t.state = 'chase'; t.rot = 0.5; for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.8, 10)`,
  tankside: `G.start('city'); const w = G.world, t = w.enemies.find((e) => e.kind === 'tank'); w.enemies = [t]; G.view.setWorld(w); stand(t.x + 3, t.z + 5); w.step = () => {}; t.state = 'chase'; t.rot = -1; for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.8, 10)`,
  sergeants: `G.start('city'); stand(31, 78); foes([['trooper', -3.4, -1.4], ['sergeant', -0.6, -3], ['sergeant', 2.6, -1.4], ['trooper', 3.4, 1.4]]); const w = G.world; w.step = () => {}; w.enemies.forEach((e, i) => { e.state = 'recover'; e.shield = 0; e.rot = [0.6, 0.7, 0, 1.4][i] }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.8, 10)`,
  // Гидра вблизи и в бою, вещи на герое, карточка с двумя подарками, окно обелиска с семью заклинаниями.
  hydra: `G.start('dungeon', { ...G.world.carry, levels: { ...G.world.carry.levels, hydra: 1, globe: 1 } }); foes([['skeleton', 7, -6], ['skeleton', 8, -4]]); G.world.enemies.forEach((e) => { e.hp = 1e6 }); G.run(0.05); G.world.castHydra({ aimX: ${X} + 3, aimZ: ${Z} - 1 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.72, 30)`,
  hydras: `G.start('city'); key('F10'); stand(31, 78); foes(ring('trooper', 24, 13, 0.6, 3)); G.world.player.hp = 1e6; for (const [x, z] of [[-4, -3], [5, -2], [0, 5]]) { G.world.castHydra({ aimX: 31 + x, aimZ: 78 + z }); G.run(0.2, 4) }; G.run(1.3, 30)`,
  gifts: `G.fresh('city', { ...G.world.carry }); key('F10'); G.world.enemies.length = 1; G.view.setWorld(G.world); G.world.player.rot = 0; for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.world.step = () => {}; G.run(1.5, 20); G.world.player.rot = 0.6; G.run(1, 20)`,
  giftsback: `G.fresh('city', { ...G.world.carry }); key('F10'); G.world.enemies.length = 1; G.view.setWorld(G.world); stand(40, 78); G.world.player.rot = 3.6; for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.world.step = () => {}; G.run(2.5, 20)`,
  giftcard: `document.getElementById('card').style.transition = 'none'; G.start('dungeon', { ...G.world.carry }); G.world.enemies.forEach((e) => { e.state = 'dead' }); G.run(0.5, 3)`,
  lessonhydra: `G.fresh('ship', { ...G.world.carry, levels: { fireball: 1, flame: 1, meteor: 1, lightning: 1, shield: 1, teleport: 1, hydra: 0, globe: 0 } }); G.world.enemies.forEach((e) => { e.state = 'dead' }); G.run(0.1, 3)`,
  choice8: `G.start('dungeon', { ...G.world.carry, levels: { fireball: 1, flame: 1, meteor: 1, lightning: 1, shield: 1, teleport: 1, hydra: 1, globe: 1 } }); G.hud.choose(G.world, () => {}); G.run(0.1, 1)`,
  // Шаровая молния: только что вылетела, в толпе, почти истрачена; знак на полу города.
  globe: `G.start('city'); stand(31, 78); foes([['trooper', 9, -8]]); G.world.enemies[0].hp = 1e6; G.world.castGlobe({ aimX: 41, aimZ: 78 }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.4, 16)`,
  globecrowd: `G.start('city'); stand(31, 78); foes([...ring('trooper', 14, 4, 0.9, 2), ['sergeant', 9, 0]]); G.world.enemies.forEach((e) => { e.x += 4; e.hp = 1e6 }); G.world.castGlobe({ aimX: 41, aimZ: 78 }); G.run(0.62, 24)`,
  globesmall: `G.start('city'); stand(31, 78); foes([['trooper', 7, 1], ['trooper', 8, -2]]); G.world.enemies.forEach((e) => { e.hp = 1e6 }); G.world.castGlobe({ aimX: 41, aimZ: 78 }); G.world.globes[0].left = 250; G.run(0.62, 24)`,
  skillglobe: `G.fresh('city', { ...G.world.carry, levels: { ...G.world.carry.levels, globe: 0 } }); G.world.enemies.length = 1; G.view.setWorld(G.world); G.run(1, 20)`,
  menu: `G.run(0.3, 3); G.newGame()`,
  // Улей: вход, существа вблизи, стая, веер шипов, громила, яйца, гнездо, логово, карта.
  hive: `G.start('hive'); G.run(0.8, 30)`,
  hivepath: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const c = w.crystals[4]; w.enemies.length = 1; G.view.setWorld(w); stand(c.x + 2, c.z + 2); G.run(0.8, 30)`,
  hiveclose: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); foes([['gnawer', -3.6, -0.6], ['gnawer', -2.6, 1.6], ['quill', 0.4, -2.8], ['hulk', 6, -2.4], ['gnawer', -4.6, 2]]); w.step = () => {}; w.enemies.forEach((e, i) => { e.state = 'chase'; e.rot = [0.9, 0.3, 0.3, -0.3, 1.2][i] }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.8, 12)`,
  hulkside: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); foes([['hulk', 1, -5], ['quill', -4, -2]]); w.step = () => {}; w.enemies.forEach((e, i) => { e.state = 'chase'; e.rot = [1.5, 2.6][i] }); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(0.8, 12)`,
  hivehorde: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const c = w.crystals[4]; stand(c.x + 2, c.z + 2); w.player.hp = 1e6; foes([...ring('gnawer', 45, 6, 0, 6), ...ring('quill', 4, 11, 0.4, 6)]); G.run(0.5, 20)`,
  spines: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const c = w.crystals[4]; stand(c.x + 2, c.z + 2); foes([['quill', 9, 0], ['quill', 7, -7]]); w.enemies.forEach((e) => { e.awake = true }); wait(() => w.spits.length < 3, 200); G.run(0.12, 6)`,
  hulk: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate, h = near(g.x, g.z, 24).find((e) => e.kind === 'hulk'); w.enemies = [h]; Object.assign(h, { x: g.x - 9, z: g.z + 1, px: g.x - 9, pz: g.z + 1 }); G.view.setWorld(w); stand(h.x + 6, h.z + 6); G.run(0.4, 4); h.awake = true; wait(() => h.state !== 'windup', 400); G.run(0.6, 10)`,
  eggfly: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate, h = near(g.x, g.z, 24).find((e) => e.kind === 'hulk'); w.enemies = [h]; Object.assign(h, { x: g.x - 9, z: g.z + 1, px: g.x - 9, pz: g.z + 1 }); G.view.setWorld(w); stand(h.x + 7, h.z + 7); G.run(0.4, 4); h.awake = true; wait(() => !w.eggs.length, 600); G.run(0.45, 16)`,
  egg: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate, h = near(g.x, g.z, 24).find((e) => e.kind === 'hulk'); w.enemies = [h]; Object.assign(h, { x: g.x - 9, z: g.z + 1, px: g.x - 9, pz: g.z + 1 }); G.view.setWorld(w); stand(h.x + 7, h.z + 7); G.run(0.4, 4); w.stepEnemy = () => {}; w.throwEgg(h, 5, h.x + 3, h.z + 5); for (let i = 0; i < 3; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); wait(() => !(w.eggs[0].t > w.eggs[0].flight + 1.5), 200); G.run(0.1, 6)`,
  hatch: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate, h = near(g.x, g.z, 24).find((e) => e.kind === 'hulk'); w.enemies = [h]; Object.assign(h, { x: g.x - 9, z: g.z + 1, px: g.x - 9, pz: g.z + 1 }); G.view.setWorld(w); stand(h.x + 7, h.z + 7); G.run(0.4, 4); w.player.armor = 1; w.throwEgg(h, 5, h.x + 3, h.z + 5); wait(() => w.eggs.length, 300); G.run(0.12, 6)`,
  nestsleep: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const n = w.enemies.find((e) => e.kind === 'source'); w.enemies = [n]; G.view.setWorld(w); w.stepNest = () => {}; stand(n.x + 6, n.z + 4); G.run(0.8, 20)`,
  nest: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const n = w.enemies.find((e) => e.kind === 'source'); w.enemies = [n]; G.view.setWorld(w); stand(n.x + 9, n.z + 6); G.run(2.4, 40)`,
  nestopen: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const n = w.enemies.find((e) => e.kind === 'source'), rest = w.enemies.find((e) => e.kind === 'hulk'); w.enemies = [n, rest]; G.view.setWorld(w); stand(n.x + 6, n.z + 4); G.run(0.1); w.hurtEnemy(n, 9999, 0, 0); w.eggs = []; G.run(2, 30)`,
  lair: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate; w.enemies = near(g.x, g.z, 24).filter((e) => e.kind === 'hulk'); G.view.setWorld(w); stand(g.x + 1, g.z + 5); w.step = () => {}; G.run(0.8, 20)`,
  hiveport: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.gate; w.enemies.forEach((e) => { e.state = 'dead' }); stand(g.x + 4, g.z + 8); G.run(3.4, 40)`,
  hivemap: `G.start('hive'); const w = G.world, near = (x, z, r) => w.enemies.filter((e) => Math.hypot(e.x - x, e.z - z) < r); const g = w.level.grid; for (let c = 0; c < g.w * g.h; c++) if (!w.level.blocked[c] && !w.explored[c]) { w.explored[c] = 1; w.seen.push(c) } key('Tab'); G.run(0.3, 5)`,
  gate1: `G.start('gauntlet'); G.run(0.8, 20)`,
  hall1: `const w = hall(0); G.run(0.6, 12)`,
  crush: `const w = hall(0); w.player.orbs.life = 1e5; w.player.hp = 1e6; G.run(3, 30)`,
  hall2: `const w = hall(1); G.run(0.6, 12)`,
  hall3: `const w = hall(2); G.run(0.6, 12)`,
  hall4: `const w = hall(3); G.run(0.6, 12)`,
  hall5: `const w = hall(4); G.run(0.6, 12)`,
  hall6: `const w = hall(5); G.run(0.6, 12)`,
  hall7: `const w = hall(6); G.run(0.6, 12)`,
  santa: `const w = hall(6, 6, 12), s = w.enemies.find((e) => e.kind === 'santa'); w.enemies = [s]; G.view.setWorld(w); stand(s.x + 1, s.z + 4.5); w.step = () => {}; s.state = 'chase'; s.rot = 0.3; for (let i = 0; i < 2; i++) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: -400 })); G.run(1, 20)`,
  santafight: `const w = hall(6, 6, 12), s = w.enemies.find((e) => e.kind === 'santa'); w.enemies = [s]; G.view.setWorld(w); stand(s.x + 5, s.z + 6); wait(() => !w.eggs.length, 1500); G.run(0.5, 12)`,
  santaspray: `const w = hall(6, 6, 12), s = w.enemies.find((e) => e.kind === 'santa'); w.enemies = [s]; G.view.setWorld(w); stand(s.x + 5, s.z + 6); w.player.orbs.life = 1e5; w.player.hp = 1e5; wait(() => s.state !== 'burst', 3000); G.run(1.1, 30)`,
  santadead: `const w = hall(6, 6, 12), s = w.enemies.find((e) => e.kind === 'santa'); w.enemies = [s]; G.view.setWorld(w); stand(s.x + 5, s.z + 6); G.run(0.2, 3); s.shield = 0; w.hurtEnemy(s, 1e6, 0, 0); G.run(0.5, 12)`,
  fir: `const w = hall(6), f = w.level.props.find((p) => p.model === 'fir'); w.enemies.length = 1; G.view.setWorld(w); stand(f.x + (f.x > 68 ? -4 : 4), f.z + 3); G.run(0.8, 12)`,
  gate2: `const w = hall(0), b = w.level.barriers[1]; w.enemies = w.enemies.filter((e) => e.hall > 0); G.view.setWorld(w); stand(b.x * 2 - 4.5, (b.z + b.h / 2) * 2 + 1); G.run(0.5, 12)`,
  gate2open: `const w = hall(0), b = w.level.barriers[1]; w.enemies = w.enemies.filter((e) => e.hall > 0); G.view.setWorld(w); stand(b.x * 2 - 3, (b.z + b.h / 2) * 2 + 1); G.run(1.9, 40)`,
  gauntletmap: `const w = hall(6), g = w.level.grid; w.enemies.length = 1; for (let c = 0; c < g.w * g.h; c++) if (!w.level.blocked[c] && !w.explored[c]) { w.explored[c] = 1; w.seen.push(c) } key('Tab'); G.run(0.3, 5)`,
  swarm: `G.start('jungle'); foes([...ring('snake', 26, 7), ...ring('reptile', 5, 6)]); G.run(0.5, 24); G.world.castMeteor({ aimX: G.world.player.x + 5, aimZ: G.world.player.z }); G.run(1.2, 30)`,
}
const names = process.argv.slice(2)
mkdirSync('shots', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const queue = names.length ? names : Object.keys(SCENES)
const shoot = async (name) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${name}] ${m.text().slice(0, 900)}`) })
  page.on('pageerror', (e) => console.log(`[${name}] ${e.stack}`))
  await page.goto('http://localhost:5173/?manual')
  await page.waitForFunction('window.game', null, { timeout: 40000 })
  await page.evaluate(`(() => { const G = window.game; ${HELP} ${SCENES[name]} })()`)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `shots/${name}.png` })
  await page.close()
  console.log(`${name}: ok`)
}
// Не больше шести страниц сразу, чтобы не перегружать компьютер.
await Promise.all(Array.from({ length: 2 }, async () => { while (queue.length) await shoot(queue.shift()) }))
await browser.close()
