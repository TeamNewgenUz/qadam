# 05 · Контракт mvp/base (зафиксирован AI-3)

Дополняет `docs/03_CONTRACT.md` (выдержка из ТЗ, не меняется). Меняет этот файл только AI-3, по согласованию с AI-1 и AI-2.
Правило совместимости: **существующие имена ниже работают без изменений**, пока `app.js` не переведён на новые. Новые поля только добавляются.

## 1. Замороженные имена из Qadam_Source (не переименовывать)

| Где | Имя | Значение |
|---|---|---|
| `data.js` | `categories` | `[{id: "lyceum"\|"presidential"\|"university", name, symbol}]` |
| `data.js` | `institutions` | массив карточек (раздел 2) |
| `data.js` | `profileFields` | `[{key, label, options?}]`; `options` — `[value, text]` |
| `logic.js` | `STORAGE_KEY` | `"qadam.demo.v1"` — читается всегда |
| `logic.js` | `loadState(storage?)` | `{profile, selected, plans}`; битый JSON → пустое состояние |
| `logic.js` | `evaluate(institution, profile)` | список условий (раздел 3) |
| `logic.js` | `buildPlan(institution, existing)` | `{[requirementId]: boolean}`, ручные отметки сохраняются |
| `logic.js` | `planSteps(institution, profile, overrides)` | условия + `done` |
| `logic.js` | `formatDeadline(date)` | дата `YYYY-MM-DD` → текст |

Состояние: `{ profile: {grade, schoolRecord, photo, certificate}, selected: "<institutionId>", plans: { "<institutionId>": { "<requirementId>": true|false } } }`.
Коды профиля: `grade` ∈ `grade4 | grade9 | grade11 | graduate`; остальные поля ∈ `yes | no | ""` (пусто = не указано).
Классы интерфейса, которые использует `app.js`: `school-card`, `card-top`, `card-bottom`, `tag` + `mint|neutral|done|needed|unknown`, `requirements`, `task-list`, `content-panel`, `panel-header`, `progress-label`, `deadline`, `filter`, `button`, `button-outline`, `button-light`, `form-grid`, `form-actions`.

## 2. Карточка учреждения (расширение, обратно совместимое)

Старые плоские поля `program`, `city`, `deadline`, `description`, `requirements` остаются и зеркалят **первую** программу, пока UI не переведён.

```js
{
  id: "AL-01",                     // исходный ID, стабильный
  category: "lyceum",              // lyceum | presidential | university
  dataMode: "catalog",             // catalog (реальные данные) | demo
  name: "Oʻzbekiston xalqaro islomshunoslik akademiyasi akademik litseyi", // как в источнике
  region: "Toshkent shahri",       // или null
  city: "Toshkent",                // или null
  attachedTo: "O‘zbekiston xalqaro islomshunoslik akademiyasi",
  websiteUniversity: "https://iiau.uz",  // сайт вуза и сайт лицея — раздельно
  websiteLyceum: null,
  programs: [ /* раздел 2.1 */ ],
  // совместимость:
  program, description, deadline, requirements
}
```

### 2.1 Программа (образец, нормализовано из `lyceums[0].directions[3]`)

```js
{
  id: "AL-01:3940000:ingliz-tili", // ID лицея + код направления + [иностранный язык]; суффикс только для повторяющегося кода 3940000
  institutionId: "AL-01",
  code: "3940000",
  name: "Xorijiy tillar (ingliz tili, ona tili va adabiyot)",
  languages: ["o‘zbek"],           // языки обучения, где квота > 0
  subjects: ["Xorijiy til", "Ona tili va adabiyot"],
  quota: { total: 52, byLanguage: { "o‘zbek": 52, "rus": 0, "qoraqalpoq": 0 }, cycle: "2026/2027" }, // 0 = опубликованный ноль; null = нет данных
  admissionCycle: "2026/2027",
  deadline: null,                  // только подтверждённое значение; архивные даты не сюда
  applicationUrl: null,            // только подтверждённая ссылка подачи
  sources: [ /* раздел 2.2 */ ],
  requirements: [ { id, label, field, accepted, scope, source, deadline } ]
}
```

### 2.2 Источник

`{ label: "Kvota fayli 2026/2027", url: "https://…" | null, year: "2026/2027" | null, confidence: "official" | "media" | "unverified" | null }`. Допустимы только `https:` ссылки. Справочная ссылка не равна ссылке подачи.

## 3. Результат `evaluate`

`evaluate(program | institution, profile)` возвращает массив. Элемент = исходные поля требования (`id, field, accepted, label`) + новые:

```js
{ id, field, accepted, label,
  status: "done" | "needed" | "unknown",
  reason: "Почему такой статус и что сделать",
  source: <источник 2.2> | null }
```

Правила статусов — `docs/03_CONTRACT.md` («Правила расчёта»). Аргумент-учреждение остаётся допустимым (берётся `requirements` карточки), чтобы `app.js` не ломался.

## 4. Отображение (решение для всей команды)

- Год приёма и источник показываются там, где они есть: `admissionCycle`, `quota.cycle`, `sources[].label`, `confidence`.
- Любое отсутствующее значение (`null`, пустой массив, нет поля) показывается **«Нужно уточнить»**. Исключения: срок подачи без даты — **«Дата уточняется»** (формулировка из ТЗ); квота `0` показывается как `0`.
- Пропуск не скрывается и не заменяется значением по умолчанию. Метка `unverified` стоит рядом со сведением.

## 5. Хранение планов

Старый ключ `plans["<institutionId>"]` читается всегда. Новый ключ плана — `"<institutionId>|<programId>|<admissionCycle>"`. Для демо-карточек с одной программой используется старый ключ. Переход выполняет AI-3 в `app.js` одним изменением.

## 6. Кто что меняет

`data.js`, `logic.js` — AI-2. `index.html`, `style.css`, `assets/` — AI-1. `app.js`, `README.md`, `PLAN.md`, `LOG.md`, этот файл — AI-3. Для динамической разметки AI-1 присылает AI-3 список классов в `tasks/status/AI-1.md` или в PR.
