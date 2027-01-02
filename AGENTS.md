<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Как работать с моими запросами
- Мои запросы короткие и кривые. Сначала молча преврати их в точное техзадание: цель, конкретная техника, критерий готовности. Мне выдавай сразу результат.
- «Сделай красивее/лучше» переводи в конкретные техники, а не в общие слова.
- Сначала изучи текущий код и движок, рабочее не ломай.
- За раз делай одно крупное улучшение. Запусти, проверь FPS и управление, потом предложи следующий шаг.
- Спрашивай, только если без ответа реально никак.

# Порядок прокачки дрифт-игры
1. Физика заноса: сцепление передней и задней оси отдельно, угол увода, ручник, контрруление
2. Камера: плавное следование, вынос в занос, FOV от скорости
3. Дым из-под колёс и следы шин
4. Материалы: PBR-краска, асфальт с картой нормалей
5. Свет: закат, тени, атмосферное рассеяние, bloom
6. Звук мотора от оборотов, визг шин, очки за угол и длину дрифта
