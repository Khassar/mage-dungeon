# Подземелье — прототип

Low-poly фэнтези с видом сверху и честным полем зрения (в духе Nox). TypeScript + Three.js.

    npm install
    npm run dev      # http://localhost:5173
    npm test         # логика: лучи, видимость, бой, поиск пути
    npm run build    # сборка в dist/

Проверки в браузере (нужен запущенный `npm run dev`):

    export PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers
    npx playwright install chromium   # один раз
    node tests/play.mjs               # управление, смерть, звук, стоимость кадра
    node tests/journey.mjs            # первая половина пути: навыки, обелиск, карта, портал, джунгли
    node tests/finale.mjs             # вторая половина: корабль, цитадель, портал в город
    node tests/city.mjs               # неоновая улица: дверь, турель, ворота, робот, победа
    node tests/hive.mjs               # шестой уровень: яйца, гнёзда, победа и портал дальше
    node tests/gauntlet.mjs           # седьмой уровень: залы, ворота, Санта, победа
    node tests/skills.mjs             # навыки в начале уровней
    node tests/shoot.mjs              # снимки сцен в shots/

## Где что лежит

- `src/sim/` — правила игры, без графики. Баланс (урон, здоровье, перезарядки, бонус сферы): `TUNING` в `world.ts`; заклинания, их цена в мане и рост по уровням: `spells.ts`. Карты, мебель, враги, кристаллы, обелиски и награды: `level.ts` (подземелье) и `jungle.ts` (джунгли), `ship.ts` (корабль, вентиляция, засады — `TUNING.xeno` и `TUNING.acid`), `hell.ts` (цитадель: источники — `TUNING.source`; мини-боссы — `TUNING.arachnid`, `brute`, `gorgon`; засады, лужи и портал в центре карты — `TUNING.ambush`, `puddle`, `portal`; мини-босс — `TUNING.arachnid`); сколько врагов в стае и как они расставлены: `crowd.ts` и строки `size`, `leaders` в картах.
- `src/audio.ts` — звук; громкости в таблице `SETS`, файлы в `public/sfx/`.
- `src/view/` — картинка. Видимость и свет: `vision.ts` и `materials.ts`; камера и персонажи: `view.ts`. Гоблин, рептилоид и змея: `goblin.ts`, `reptile.ts`, `snake.ts` (там же горгона); пауки и ксеноморфы, обычные и большие: `aliens.ts`; рыцарь, бес, арахнид и источник: `demons.ts`; кристаллы, обелиски, силовое поле, портал и вещи на герое: `magic.ts`.
- Шестой уровень, «Улей»: карта-спираль, расстановка врагов и растения — `src/sim/hive.ts`; грызуны, шипострелы и громилы — `gnawer`, `quill`, `hulk` в `TUNING.enemies`, затягивание ран — `TUNING.regrow`, яйца — `TUNING.egg`, броски громилы — `TUNING.hulk`, гнёзда — `TUNING.nest`. Вид: `src/view/hive.ts` (стены и растения), `src/view/swarm.ts` (существа, яйцо, гнездо).
- Седьмой уровень, «Последний рубеж»: семь залов, кто в них ждёт и где ворота — `src/sim/gauntlet.ts`; Санта — `santa` в `TUNING.enemies` и `TUNING.santa`. Вид: `src/view/gauntlet.ts` (каждый зал строит строитель похожего уровня), `src/view/santa.ts` (Санта и подарки).
- Награды за полную зачистку: `rewards` в `src/sim/level.ts` (лечение, силовое поле, скорость); какой уровень что даёт — поля `reward` и `teaches` в файлах карт. Огненная гидра: правила в `world.ts`, вид в `src/view/hydra.ts`; шаровая молния — там же и в `src/view/globe.ts`.
- Сложность выбирают при запуске и после победы: `DIFFICULTY` в `src/sim/world.ts` (множители здоровья и урона врагов).
- Чтобы проверить поздний уровень, не проходя всю игру: клавиши **F1…F7** переносят на уровень, **F10** выдаёт всё, что герой собрал бы на предыдущих (`World.catchUp`), **F9** открывает и прокачивает до предела все заклинания (`World.maxOut`). В самой игре об этих клавишах не сказано нарочно.
- `src/hud.ts` — полоски, панель умений, карточка награды, выбор у обелиска; `src/minimap.ts` — карта разведанных мест (Tab).

Звуки сгенерированы в ElevenLabs. Модели — KayKit (Kay Lousberg), CC0, тексты лицензий в `licenses/`.
