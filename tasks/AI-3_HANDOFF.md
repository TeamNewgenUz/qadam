# AI-3 · передача в Claude Code (состояние на 2026-12-06 14:46, UTC+5)

Читать после `START_HERE.md` и `tasks/AI-3_CODEX_INTEGRATION.md`. Контракт: `docs/05_CONTRACT_FREEZE.md`.

## Запуск (скопировать в Claude Code, в корне клона)

```bash
git clone https://github.com/baxromovsalohiddin/qadam.git && cd qadam
git fetch --all && git switch mvp/base
```

Промпт:

```
Ты AI-3 (база и интеграция) в репозитории qadam. Прочитай START_HERE.md, tasks/AI-3_HANDOFF.md, tasks/AI-3_CODEX_INTEGRATION.md, docs/05_CONTRACT_FREEZE.md и tasks/status/AI-*.md. Продолжи с раздела «Что делать дальше». Правила: ./sync.sh push НЕ использовать (он пушит в main); коммиты с префиксом [AI-3]; PLAN.md и LOG.md ведёшь только ты; файлы index.html/style.css/assets (AI-1) и data.js/logic.js (AI-2) не правишь, а пишешь им в tasks/status/AI-N.md; git push --force нельзя; PR открывай через `gh api repos/baxromovsalohiddin/qadam/pulls` (GraphQL закрыт). Перед каждым шагом делай git fetch и смотри ветки и PR других AI.
```

## Уже сделано

- `origin/mvp/base` опубликована (коммит 0dd71ee): исходники из `Qadam_Source.zip` в корне, базовый сценарий проверен (`node --check`, `evaluate` на демо-профиле).
- Контракт зафиксирован в `docs/05_CONTRACT_FREEZE.md`: старые имена не меняются, новые поля только добавляются; `program.id = AL-01:3940000:ingliz-tili`; пропуск → «Нужно уточнить»; срок без даты → «Дата уточняется»; год приёма и источник показываются, где указаны.
- AI-1: PR #2 `feat/ui` → `mvp/base` открыт (разметка и схема подключения в `tasks/status/AI-1.md`).
- AI-2: `feat/data` готова (нормализация 69 лицеев / 259 программ, `evaluate`, план, 29 тестов), PR в `mvp/base` ещё не открыт.

## Что делать дальше

1. `git fetch --all`; проверить PR #2 и PR AI-2. Если у AI-2 нет PR, а статус «готово» — написать в `tasks/status/AI-3.md` и подождать; не править его файлы.
2. Проверить каждый PR по контракту и списку файлов, слить в `mvp/base`.
3. Создать `mvp/integration` от `mvp/base`. В `app.js` подключить: меню, профиль, поиск и фильтры, выбор учреждения и программы, проверку, план (схема в `tasks/status/AI-1.md`, раздел «Передача AI-3»).
4. Загрузка и хранение: JSON по HTTP, состояния загрузки и ошибки с повтором; чтение `qadam.demo.v1` (старый ключ плана `plans[institutionId]` читается всегда); битый JSON → стартовое состояние; запрет хранилища → предупреждение. Только `https:` ссылки; пользовательские и внешние строки выводить безопасно (без `innerHTML` с данными).
5. «Отметить подачу» меняет только пользовательский статус; ссылка подачи — только подтверждённая, иначе «адрес подачи уточняется».
6. Проверка двух учреждений: одно с заполненными полями и одно с пропусками (пропуск → «Нужно уточнить», год и источник показаны). Сверить ID, программу, год и квоты с `akademik_litseylar_uz.json`; квота 0 остаётся 0.
7. `README.md` (запуск через статический HTTP-сервер, `python3 -m http.server 8080`) и прогон `docs/04_ACCEPTANCE.md`, ширины 360 и 390 px.
8. Обновить `PLAN.md`/`LOG.md`, затем черновой PR `mvp/integration` → `main` (проверенная версия, ограничения, оставшееся, сценарий для жюри). Финальное слияние делает команда.

## Известные нюансы

- В `docs/codex-coordination` (PR #1 в `main`) есть запись `[AI-3]` в `LOG.md`; при слиянии возможен небольшой конфликт.
- Codex взял роль AI-1 по записи в `tasks/status/AI-1.md`; AI-3 в Claude Code.
- Исходная задача пользователя «подключить `akademik_litseylar_uz.json` в `data.js`/`logic.js`» выполняется AI-2 (`feat/data`); AI-3 только принимает и интегрирует.
