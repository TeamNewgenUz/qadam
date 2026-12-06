# AI-1 · Claude №1 — Interfeys (UI)

| | |
|---|---|
| **Rol** | Dizayn tizimi, adaptiv qobiq, statik ekranlar |
| **Branch** | `feat/ui (mvp/base dan)` |
| **Egalik qiladi (faqat shularni tahrirlang)** | `index.html`, `style.css`, `assets/` |
| **Tegmang** | `app.js`, `data.js`, `logic.js`, `README.md`, `akademik_litseylar_uz.json` |
| **Bog'liqlik** | `mvp/base` ni Codex (AI-3) chiqarishi kerak; dizayner maketi/logotipini kuting yoki mavjudini ishlating |

## 0. Boshlashdan oldin (tartib bilan o'qing)

1. `START_HERE.md` — qurilmada qanday boshlanadi, qoidalar.
2. `docs/01_SCOPE.md` — MVP hajmi va jury oqimi.
3. `docs/03_CONTRACT.md` — umumiy kontrakt va hisoblash qoidalari (barcha uchun majburiy).
4. `docs/02_ROLES_AND_WORKFLOW.md` — «Как работать параллельно» (branch/PR tartibi).
5. Shu fayl, pastda: topshiriq (asl matn) va topshirish ro'yxati.
6. Dizayner (Nazokat) maketlari, logotip va holatlar — odamdan oling; yo'q bo'lsa, `assets/` dagi mavjudidan foydalaning.

## 1. Ishga tushirish prompti (AI ga shuni bering)

```
Sen AI-1 (Claude №1, interfeys). Repo: https://github.com/baxromovsalohiddin/qadam . START_HERE.md, so'ng tasks/AI-1_UI.md ni o'qi va u yerdagi topshiriqni bajar. Branch: feat/ui (origin/mvp/base dan). Faqat index.html, style.css, assets/ ni tahrirla. `./sync.sh push` ISHLATMA — `git push -u origin feat/ui`. PR -> mvp/base. Dinamik markup o'zgarishlarini AI-3 (Codex) ga aniq tuzilma va class ro'yxati bilan yetkaz.
```

## 2. Topshiriq (TZ dan so'zma-so'z)

> Ты отвечаешь за интерфейс Qadam в ветке `feat/ui` от `mvp/base`. Прочитай ТЗ и проверь текущие макеты, существующие файлы и состояния интерфейса. Работай с `index.html`, `style.css` и `assets/`. Сохрани существующие маршруты, ID, `name` полей и атрибуты `data-*`, от которых зависит `app.js`. Если для экрана нужно изменить динамическую разметку, передай Codex точную структуру, список классов и образец состояния, не редактируя его файлы.
>
> **Каталог.** Сделай видимыми три направления, поиск по названию и место для фильтра региона. Карточка показывает название, регион, программу или число направлений, доступный учебный год и статус «Демо», если применимо. Для отсутствующих данных предусмотрены читаемые подписи. Нужны состояния загрузки, ошибки и пустой выдачи с действием «Сбросить фильтры». На карточке есть переход к деталям или проверке.
>
> **Профиль.** Подпиши поля, добавь варианты «Не указано» и «Пока нет», действия «Сохранить профиль» и «Заполнить демо-профиль». Демо-кнопка заполняет форму, сохранение — отдельное действие. Ошибка сохранения заметна рядом с формой или через доступное уведомление.
>
> **Детали и проверка.** Отобрази учреждение, программу, учебный год, источники и три статуса с текстом. У каждого условия видно, почему выставлен статус. Действия — «Изменить профиль» и «Создать план». Длинные узбекские названия и описание должны переноситься на узком экране.
>
> **План.** Покажи задачи, выполнено из общего числа, следующий шаг и дедлайн. Различай личный срок, подтверждённый дедлайн и его отсутствие. Предусмотри состояние без плана и отдельный вид для пользовательской отметки о подаче.
>
> **Стиль.** Используй утверждённый логотип с геометкой и маршрутом. Основные цвета — изумруд `#087F62`, тёмный графит `#182F2C`, светлый фон `#F3F7F4`. Состояния обозначай текстом и цветом. Проверь клавиатуру, видимый фокус, читаемость, чёткие активные состояния и отсутствие горизонтального скролла при 360, 390 и 1440 px.
>
> **Сдача.** Открой PR в `mvp/base`. Приложи скриншоты каталога и плана на телефоне и десктопе, список изменений в разметке для Codex и ограничения, если что-то зависит от динамической логики.


## 3. Topshirish tekshiruv ro'yxati

- [ ] Katalog: 3 yo'nalish, nom bo'yicha qidiruv, region filtri joyi, kartochka holatlari (yuklanish / xato / bo'sh → «Сбросить фильтры»)
- [ ] Profil: yorliqlar, «Не указано» / «Пока нет», «Сохранить профиль» va «Заполнить демо-профиль» (alohida harakatlar)
- [ ] Tafsilot + tekshiruv: 3 status matn bilan (rangga bog'liq emas), har shart uchun sabab; «Изменить профиль», «Создать план»
- [ ] Reja: vazifalar, bajarilgan/jami, keyingi qadam, deadline turlari (shaxsiy / tasdiqlangan / yo'q), foydalanuvchi belgisi alohida ko'rinish
- [ ] Ranglar: `#087F62`, `#182F2C`, `#F3F7F4`; klaviatura, focus, 360/390/1440 px da gorizontal scroll yo'q
- [ ] PR → `mvp/base`: telefon va desktopda katalog + reja skrinshotlari; AI-3 uchun markup o'zgarishlari ro'yxati; cheklovlar
- [ ] `tasks/status/AI-1.md` yangilandi (nima tayyor / nima bloklangan)

## 4. Tegishli qabul mezonlari

`docs/04_ACCEPTANCE.md` — integratsiya shu jadval bo'yicha tekshiriladi; o'z qismingiz qaysi qatorlarga ta'sir qilishini oldindan o'qing.
