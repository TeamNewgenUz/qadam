# AI-3 · Codex — Baza, integratsiya va chiqarish

| | |
|---|---|
| **Rol** | Birinchi bo'lib `mvp/base` ni chiqaradi, kontraktni qotiradi, keyin AI-1 va AI-2 ni birlashtiradi |
| **Branch** | ``mvp/base` → `mvp/integration` → PR `main` ga (qoralama)` |
| **Egalik qiladi (faqat shularni tahrirlang)** | `app.js`, saqlash moduli (kerak bo'lsa), `README.md`, `PLAN.md` va `LOG.md` (faqat shu AI yuritadi), `mvp/base` tayyorlash |
| **Tegmang** | `index.html`, `style.css`, `assets/` (AI-1), `data.js`, `logic.js` (AI-2) — o'zgartirish kerak bo'lsa, egasiga aniq o'zgarish va kutilgan xatti-harakatni yozing |
| **Bog'liqlik** | **Boshlovchi:** AI-1 va AI-2 sizning `mvp/base` ingizni kutadi — birinchi shu qadam. Keyin ular PR yuboradi, siz yig'asiz. |

## 0. Boshlashdan oldin (tartib bilan o'qing)

1. `START_HERE.md` — qurilmada qanday boshlanadi, qoidalar.
2. `docs/01_SCOPE.md` — MVP hajmi va jury oqimi.
3. `docs/03_CONTRACT.md` — umumiy kontrakt va hisoblash qoidalari (barcha uchun majburiy).
4. `docs/02_ROLES_AND_WORKFLOW.md` — «Как работать параллельно» (branch/PR tartibi).
5. Shu fayl, pastda: topshiriq (asl matn) va topshirish ro'yxati.
6. Boshlang'ich manba: `Qadam_Source.zip` (papka `qadam/` — HTML, CSS, JS, logotip). Bu arxiv bu repoda **yo'q**; muhitda bo'lmasa, uni ishga tushiruvchi odamdan so'rang. `docs/Qadam_TZ.md` boshidagi havola sandbox ichida edi.

## 1. Ishga tushirish prompti (AI ga shuni bering)

```
Sen AI-3 (Codex, baza va integratsiya). Repo: https://github.com/baxromovsalohiddin/qadam . START_HERE.md, so'ng tasks/AI-3_CODEX_INTEGRATION.md ni o'qi va topshiriqni bajar. Birinchi: Qadam_Source.zip dan mvp/base ni tayyorlab, `git push -u origin mvp/base` qil va kontraktni (docs/03_CONTRACT.md) AI-1/AI-2 bilan qotir. `./sync.sh push` ISHLATMA (u to'g'ridan-to'g'ri main ga yuboradi). PLAN.md va LOG.md ni faqat sen yurit. Oxirida mvp/integration → main ga qoralama PR.
```

## 2. Topshiriq (TZ dan so'zma-so'z)

> Ты отвечаешь за базу и интеграцию Qadam. Сверь свежий `main`, права доступа, `PLAN.md`, `LOG.md` и текущие файлы. Подготовь `mvp/base` из стартовых исходников с сохранением имеющейся работы. Если архив отсутствует в окружении, возьми подготовленный комплект через человека, запускающего задачу. После публикации базы согласуй общий контракт с обоими исполнителями. Не выполняй `sync.sh push`, поскольку текущая реализация отправляет изменения прямо в `main`.
>
> **Сборка.** Проверь изменения в `feat/ui` и `feat/data`, собери их в базе и создай `mvp/integration` для интеграции. В `app.js` подключи меню, профиль, поиск, выбор учреждения и программы, проверку, план и его состояния. Сохрани работающие коды интерфейса или мигрируй их одним изменением с вызовами. Наполни динамическую разметку классами дизайнера.
>
> **Загрузка и хранение.** Загружай JSON по HTTP, если выбран этот способ, покажи состояние загрузки и ошибку с повтором. Отрази в README запуск через статический HTTP-сервер и рабочую папку. Храни только необходимые поля профиля и состояние задач в браузере. Для уже сохранённого `qadam.demo.v1` сохрани чтение или предусмотри миграцию. При битом JSON восстанови стартовое состояние. При запрете хранения приложение продолжает работать в текущей вкладке и объясняет, что изменения могут исчезнуть после перезагрузки.
>
> **Подача и ссылки.** При наличии подтверждённой ссылки открывай соответствующий официальный ресурс. Если её нет, поясни, что адрес подачи уточняется. Кнопка «Отметить подачу» меняет только пользовательский статус. Без официальной интеграции нельзя показать номер заявки, ответ портала или подтверждение отправки. Пользовательские и внешние строки выводи безопасно. Отклоняй ссылки с неожиданным протоколом, не добавляй ключи или персональные документы в репозиторий.
>
> **Сдача.** Проверь критерии ниже, README и запуск из чистой копии. В итоговом черновом PR в `main` укажи проверенную версию, ограничения, оставшиеся задачи и сценарий для жюри. Финальное слияние оставь команде.


## 3. Topshirish tekshiruv ro'yxati

- [ ] `origin/mvp/base` e'lon qilindi (Qadam_Source.zip dan; mavjud ish saqlandi); kontrakt nomlari, normallashgan dastur namunasi va status variantlari qotirildi; AI-1 va AI-2 xabardor
- [ ] AI-1 (`feat/ui`) va AI-2 (`feat/data`) PR lari tekshirildi (kontrakt + fayllar ro'yxati), `mvp/base` ga qo'shildi
- [ ] `mvp/integration`: `app.js` — menyu, profil, qidiruv, muassasa/dastur tanlash, tekshiruv, reja va holatlari
- [ ] Yuklash va saqlash: JSON HTTP orqali, yuklanish/xato+qayta urinish; `qadam.demo.v1` o'qish yoki migratsiya; buzilgan JSON → boshlang'ich holat; saqlash taqiqlansa ogohlantirish
- [ ] Ariza va havolalar: tasdiqlangan havola bo'lsa ochiladi; yo'q bo'lsa «адрес подачи уточняется»; «Отметить подачу» faqat foydalanuvchi holatini o'zgartiradi; xavfsiz chiqarish, kutilmagan protokolli havolalar rad etiladi
- [ ] `README.md`: statik HTTP-server orqali ishga tushirish; toza nusxadan tekshirildi
- [ ] `docs/04_ACCEPTANCE.md` bo'yicha hamma qator tekshirildi
- [ ] Qoralama PR `mvp/integration` → `main`: tekshirilgan versiya, cheklovlar, qolgan ishlar, jury ssenariysi (yakuniy merge — jamoa)
- [ ] `PLAN.md` / `LOG.md` yangilandi

## 4. Tegishli qabul mezonlari

`docs/04_ACCEPTANCE.md` — integratsiya shu jadval bo'yicha tekshiriladi; o'z qismingiz qaysi qatorlarga ta'sir qilishini oldindan o'qing.
