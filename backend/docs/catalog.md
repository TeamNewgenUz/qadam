# Каталог Qadam (BE-2)

Каталог доступен без входа. Импорт читает `akademik_litseylar_uz.json` и сохраняет 69 реальных лицеев, 259 реальных программ и четыре явно помеченные демо-карточки. Формат карточек совпадает с `data.js`.

## Импорт и проверки

После подключения BE-1 запустите из корня репозитория:

```bash
php backend/bin/migrate.php
php backend/bin/import-catalog.php
php backend/bin/import-catalog.php --json=/path/to/catalog.json
php backend/tests/Catalog/run.php
php backend/tests/run.php
```

Импорт заменяет записи каталога в одной транзакции. Нечитаемый файл, некорректный JSON, отсутствие пригодных записей или ошибка записи сохраняют предыдущий каталог. Повторный запуск не дублирует записи и не меняет сохранённые планы пользователей. В `catalog_meta` сохраняются время импорта в UTC, хеш файла SHA-256, счётчики, список пропусков, предупреждения и правила следующего цикла.

Запись с пустыми направлениями остаётся в каталоге без программ и сопровождается предупреждением, как в `data.js`. Записи без ID или имени, программы без кода или названия и дубликаты отражаются в списке пропусков.

## API

```bash
php -S 127.0.0.1:8080 -t . backend/dev-router.php
curl -s http://127.0.0.1:8080/api/catalog/meta
curl -sG http://127.0.0.1:8080/api/catalog/institutions \
  --data-urlencode category=lyceum --data-urlencode 'region=Toshkent shahri' \
  --data-urlencode 'q=islomshunoslik' --data-urlencode page=1 --data-urlencode limit=24
curl -s http://127.0.0.1:8080/api/catalog/institutions/AL-66
curl -sG http://127.0.0.1:8080/api/catalog/programs/AL-01%3A3940000%3Aingliz-tili \
  --data-urlencode 'cycle=2027/2028'
curl -s 'http://127.0.0.1:8080/api/catalog/regions?category=lyceum'
```

- `meta` возвращает счётчики по категориям, статистику импорта и пояснение уровней достоверности.
- `institutions` возвращает карточки с программами и `meta: {total, page, limit}`. Размер страницы по умолчанию 24, верхний предел 100 (больший `limit` молча снижается до 100, `meta.limit` показывает применённое значение). Категория, регион, режим и текстовый запрос применяются вместе. Поиск не зависит от регистра и формы узбекского апострофа.
- `view=summary|full` (по умолчанию `summary`). `summary` — поля учреждения и у каждой программы только `id, code, name, languages, subjects, quota, admissionCycle`; без `requirements` и `sources` (в том числе на уровне карточки) — в пять раз легче `full`. `view=full` возвращает прежнюю полную карточку. `GET /api/catalog/institutions/{id}` и `/programs/{id}` всегда полные.
- Неизвестная категория, режим, `view` или цикл (всё, кроме `2026/2027` и `2027/2028`) и `page`/`limit` не являющиеся целым числом ≥ 1 (`0`, `-1`, `abc`, `1.5`) дают `422 validation_failed`. Пустая выдача и страница за последней дают `200` и `data: []`, `meta.total` — всегда число после фильтров. Несуществующая карточка даёт `404`. Репозиторий `findProgram($id, $cycle)` для неизвестного цикла возвращает `null`.
- До успешного импорта маршруты каталога возвращают `503 catalog_unavailable`. BE-1 может использовать `Qadam\Catalog\Module::isLoaded()` в `/api/health`.

## Поля для отображения

| Поле | Значение |
|---|---|
| `id`, `programs[].id` | Стабильные исходные ключи. Код направления может повторяться. |
| `name`, `region`, `subjects` | Исходное написание. |
| `quota.total`, `quota.byLanguage`, `quota.cycle` | Год опубликованной квоты, значение и разбивка по языкам. Ноль показывается как `0`, `null` как «Нужно уточнить». |
| `previousQuota` | Архивная квота, отображается отдельно с годом. У AL-01, программа `AL-01:3940000:ingliz-tili`, квота 52 за 2026/2027, а за 2027/2028 значение `null`. |
| `deadline`, `applicationWindow`, `archivedDeadlines` | Дедлайн программы, подтверждённое окно приёма и архивные сроки. Для нового цикла неизвестный срок помечается «Дата уточняется». |
| `websiteUniversity`, `websiteLyceum`, `applicationUrl` | Раздельные ссылки. Для официальной подачи ссылка появляется только при наличии подтверждённого адреса. |
| `sources`, `requirements` | Источники, год, достоверность и область действия требования. |
| `dataMode` | `catalog` для реальной карточки, `demo` для карточки с отметкой «Демо». |

У AL-66 город и объём прежней квоты могут быть `null`. Поля с пропусками не заменяются догадками.

## Паритет с `data.js`

Фикстуры получены из `data.js` (источник правил): `catalog-snapshot.json` (карточки и ключи), `catalog-filters.json` (30 запросов `category/region/q/mode` → упорядоченные ID, включая формы апострофа, регистр, пустые выдачи, демо), `catalog-next-cycle.json` (все 263 программы за `2027/2028`: квота, `previousQuota`, дедлайны, окна, требования). Перегенерация: `node backend/tests/fixtures/gen-catalog-parity.js`, проверка: `php backend/tests/Catalog/run.php`. HTTP-тесты (`view`, циклы, пагинация, повторный импорт при сохранённых планах, `isLoaded`) — `php backend/tests/run.php Catalog` на ветке с Core.

`backend/tests/fixtures/catalog-snapshot.json` получен из `data.js`. Тест сравнивает ключи, квоты, языки и требования всех 259 программ, полные примеры карточек, следующий цикл и хеш нормализованного каталога.
