# AI-2 · Claude №2 — Katalog ma'lumoti va qoidalar (data + logic)

| | |
|---|---|
| **Rol** | Ma'lumot normalizatsiyasi, filtrlar, tekshiruv va reja funksiyalari |
| **Branch** | `feat/data (mvp/base dan)` |
| **Egalik qiladi (faqat shularni tahrirlang)** | `data.js`, `logic.js`, kerak bo'lsa data testlari |
| **Tegmang** | `index.html`, `style.css`, `app.js`, `README.md`; `akademik_litseylar_uz.json` — faqat kirish ma'lumoti, o'zgartirmang |
| **Bog'liqlik** | `mvp/base` (Codex) va kontrakt; kirish fayli repo ildizida: `akademik_litseylar_uz.json` |

## 0. Boshlashdan oldin (tartib bilan o'qing)

1. `START_HERE.md` — qurilmada qanday boshlanadi, qoidalar.
2. `docs/01_SCOPE.md` — MVP hajmi va jury oqimi.
3. `docs/03_CONTRACT.md` — umumiy kontrakt va hisoblash qoidalari (barcha uchun majburiy).
4. `docs/02_ROLES_AND_WORKFLOW.md` — «Как работать параллельно» (branch/PR tartibi).
5. Shu fayl, pastda: topshiriq (asl matn) va topshirish ro'yxati.
6. `akademik_litseylar_uz.json` strukturasi: `lyceums[]` (69 ta, id `AL-01`…), har birining ichida `directions[]` (ya’ni `lyceums[].directions[]`), `seats_*`, `national_rules`, `meta.confidence_legend`, `data_gaps_and_next_steps`. Birinchi navbatda shu faylni o'zingiz ko'zdan kechiring.

## 1. Ishga tushirish prompti (AI ga shuni bering)

```
Sen AI-2 (Claude №2, katalog va mantiq). Repo: https://github.com/baxromovsalohiddin/qadam . START_HERE.md, so'ng tasks/AI-2_DATA.md ni o'qi va topshiriqni bajar. Branch: feat/data (origin/mvp/base dan). Faqat data.js va logic.js (kerak bo'lsa testlar) ni tahrirla; akademik_litseylar_uz.json ni o'zgartirma. `./sync.sh push` ISHLATMA — `git push -u origin feat/data`. PR -> mvp/base. PR da yuklangan/o'tkazib yuborilgan yozuvlar soni, 2 ta normallashgan kartochka namunasi va test buyrug'ini keltir.
```

## 2. Topshiriq (TZ dan so'zma-so'z)

> Ты отвечаешь за данные и правила Qadam в ветке `feat/data` от `mvp/base`. Сначала прочитай ТЗ и фактическую структуру `akademik_litseylar_uz.json`. Работай с `data.js` и функциями расчёта в `logic.js`. Оригинальный JSON оставь как входные данные. Укажи в PR, где запуск и загрузка отличаются от нынешнего MVP.
>
> **Нормализация.** Реальные записи берутся из `lyceums[]`, направления — из `directions[]`. Сохраняй исходные ID наподобие `AL-01`, коды направлений, узбекские названия, регионы, предметы и квоты с их годом. Если код направления повторяется в разных учреждениях, ключ включает ID учреждения. Если потоки одного направления различаются по языкам или кампании, различай их только там, где есть отдельные исходные записи. Обработай пропущенные массивы и поля, дубли и нулевые квоты.
>
> **Годы и источники.** В исходном файле есть данные завершённого цикла 2026/2027 и сведения по отдельным правилам следующего цикла. Не подставляй старые даты и квоты в новую кампанию. Общие правила привязывай к программе только при подтверждённой области применения и подходящем учебном годе. Значения `official`, `media`, `unverified` показывай согласно данным источника. Веб-сайт прикреплённого вуза, сайт лицея и ссылка подачи остаются разными полями.
>
> **Каталог и фильтры.** Подготовь функции загрузки и фильтрации по категории, региону и тексту. Допускаются поиск без учёта регистра и унификация разных апострофов при поиске узбекских названий. Само название в выдаче сохраняй в исходном написании. Демо-записи по президентским школам и университетам пометь отдельным режимом данных. Сбой чтения реального каталога должен давать явную ошибку с возможностью попробовать снова.
>
> **Сверка и план.** Верни три статуса с причинами, отдельно обработай пустой профиль и неподтверждённые условия. Срок без подтверждённого значения отдавай как `null`. Функция плана принимает существующие ручные отметки и сохраняет их по стабильным ID. Подготовь тестовые записи для статусов `done`, `needed`, `unknown`, а также для архивного года, неизвестной даты, нулевой квоты и одинакового кода направления в двух учреждениях.
>
> **Сдача.** Открой PR в `mvp/base`. Укажи фактическое число загруженных лицеев и пропущенных записей, примеры двух нормализованных карточек, неизвестные поля и команду проверки. Codex должен суметь взять карточку из каталога и передать её в проверку без ручной правки объекта.


## 3. Topshirish tekshiruv ro'yxati

- [ ] Normalizatsiya: `lyceums[]` + `directions[]`, ID `AL-xx`, yo'nalish kodi, o'zbekcha nomlar, regionlar, fanlar, kvotalar yili; kod takrorlansa kalit = muassasa ID + kod; bo'sh massiv/maydon, dublikat, nol kvota
- [ ] Yil va manba: 2026/2027 sikl, keyingi sikl qoidalari alohida; `official`/`media`/`unverified` ko'rsatiladi; OTM sayti / litsey sayti / ariza havolasi — alohida maydonlar
- [ ] Katalog va filtrlar: kategoriya, region, matn (registrsiz, apostroflar unifikatsiyasi; sarlavha asl yozuvda); presidential/university demo rejimi bilan belgilangan; yuklash xatosi — aniq xato + qayta urinish
- [ ] `evaluate(program, profile)` → `done` / `needed` / `unknown` + sabab + manba; bo'sh profil, tasdiqlanmagan shartlar; tasdiqlanmagan muddat → `null`
- [ ] Reja funksiyasi: mavjud qo'lda belgilarni barqaror ID bo'yicha saqlaydi; dublikat vazifa yo'q
- [ ] Test yozuvlari: `done`, `needed`, `unknown`, arxiv yil, noma'lum sana, nol kvota, ikki muassasada bir xil yo'nalish kodi
- [ ] PR → `mvp/base`: yuklangan litseylar soni va o'tkazib yuborilgan yozuvlar, 2 ta normallashgan kartochka namunasi, noma'lum maydonlar, tekshiruv buyrug'i
- [ ] `tasks/status/AI-2.md` yangilandi

## 4. Tegishli qabul mezonlari

`docs/04_ACCEPTANCE.md` — integratsiya shu jadval bo'yicha tekshiriladi; o'z qismingiz qaysi qatorlarga ta'sir qilishini oldindan o'qing.
