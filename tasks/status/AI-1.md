# AI-1 holati

Branch: `feat/ui` · Holat: **PR uchun tayyor**

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

2026-12-06 14:35 — Codex foydalanuvchi topshirig‘i bilan AI-1 rolini oldi. Baza kelguncha interfeys origin/main dan boshlanadi.

2026-12-06 14:42 — Interfeys mvp/base bilan birlashtirildi. Tasdiqlangan logotip ishlatildi. Chromium 360/390/1440 px: klaviatura, gorizontal scroll, bo‘sh holatlar va amaldagi demo oqimi tekshirildi.

## Передача AI-3

Текущий `app.js` по-прежнему рендерит в `#main`. Сохранены маршруты `#catalog`, `#profile`, `#check`, `#plan`, узлы `#location`, `#toast` и стили существующей динамической разметки. При переходе на нормализованные данные смонтируйте содержимое `#view-shell-template` в `#main` один раз. Затем обновляйте нужные области. Выставляйте `aria-current="page"` на ссылке активного маршрута.

| Экран | Что подключить |
|---|---|
| Каталог | Читайте `#catalog-filters`: радио `category`, `query` и `region`. Отображайте один `[data-catalog-state]` (`loading`, `error`, `empty`), скрывайте все при успешной непустой выдаче. `pending` служит начальным состоянием шаблона. Пустая выдача вызывает нативный reset, после сброса пересчитайте выдачу. `retry-catalog` повторяет загрузку. Обновляйте `#catalog-count` и вставляйте клоны `#catalog-card-template` в `#catalog-list`. Карточка `.catalog-card[data-category]` заполняется через `data-bind`. Показывайте бейдж только для `dataMode=demo`. Привяжите `open-institution` к ID учреждения и открытию `#check`. |
| Профиль | `#profile-form`, поля `grade`, `schoolRecord`, `photo`, `certificate`. `fill-demo-profile` заполняет поля, `submit` сохраняет. Для сбоя снимите `hidden` с `#profile-error`, для успешного сохранения обновите `#profile-feedback`. |
| Проверка | Переключайте `#check-empty` и `#check-content`. `#program-selection` выбирает программу. В `#program-sources` вставляйте `#source-template`; при наличии записей скрывайте `#program-sources-empty`. У ссылки проверяйте HTTPS. В `#requirement-list` вставляйте `#requirement-template`; выставляйте `.item-row[data-status]` и заполняйте `label`, `reason`, `status-label` и источник, если доступен. `create-plan` создаёт или открывает план выбранной программы. |
| План | Переключайте `#plan-empty` и `#plan-content`. При нескольких планах покажите `#active-plan`. Обновляйте текст и `value/max` у `#plan-progress`. `#plan-task-template` создаёт `.item-row.task-row[data-status]` в `#plan-tasks`, `toggle-task` привяжите к ID задачи, отдельно покажите `#plan-no-tasks`. Заполняйте `#plan-next-step`, `#plan-deadline[data-deadline-kind]` (`unknown`, `confirmed`, `closed`, `archived)) и `#plan-personal-deadline`. Показывайте `#application-link` только при доступном подтверждённом адресе. `mark-submitted` сохраняет личную отметку отдельно от `#submission-status`. |

Пример условия: `<li class="item-row" data-status="needed"><div><h3>Подготовить фото</h3><p>В профиле указано, что фото пока нет.</p></div><span class="badge status">Нужно выполнить</span></li>`.

Поиск, выбор региона, выбор программы, новые источники, расчёт сроков и состояния загрузки требуют подключения данных и логики. Скриншоты показывают шаблоны с тестовым заполнением: три записи из исходного JSON в каталоге и демонстрационный план.

## Мобильная приёмка · 2026-12-06 14:48 UTC+5

- Chromium с сенсорной эмуляцией, 320/360/390 px. Высота зоны нажатия меню, ссылки «Подробнее» и отметки задачи теперь не менее 44 CSS px. Проверены перенос длинного узбекского названия, переход по карточке, отметка задачи и отдельная отметка о подаче в шаблоне.
- Chromium, 360/390/1440 px. Проверены фокус с клавиатуры, отсутствие горизонтальной прокрутки, пустая выдача и разметка состояния ошибки. В действующем демо проверено сохранение профиля и отметки задачи после перезагрузки.
- Для приёмки готовой сборки нужны `mvp/integration` и подключённый `app.js`. На ней осталось повторить поиск по реальному каталогу, фильтр региона, отказ загрузки с повтором и выбор программы.
