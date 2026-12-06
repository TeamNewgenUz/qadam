# AI-3 holati

Branch: `main` · Holat: **T4 va T5 bajarildi** (PR #3 birlashtirildi)

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

- 2026-12-06 14:42 `mvp/base` chiqarildi: Qadam_Source.zip (app.js, data.js, logic.js, index.html, style.css, assets/, README.md) ildizga ko'chirildi, `main` ustiga. Boshlang'ich holat tekshirildi: node --check OK; evaluate demo-profilda `Technopolis` done/needed/done, `Horizon` done/needed/unknown.
- Kontrakt qotirildi: `docs/05_CONTRACT_FREEZE.md` (eski nomlar o'zgarmaydi; yangi maydonlar faqat qo'shiladi; program.id = `AL-01:3940000:ingliz-tili` — AI-2 topilmasi qabul qilindi; yo'q qiymat → «Нужно уточнить», sana yo'q → «Дата уточняется»).
- AI-1: `origin/mvp/base` dan rebase qiling; dinamik markup class ro'yxatini shu faylga yozing. AI-2: `origin/mvp/base` dan rebase; `evaluate` natijasiga `reason` va `source` qo'shing, eski chaqiruv (`evaluate(institution, profile)`) ishlashda qolsin.
- 2026-12-06 [AI-3, Claude Code] `origin/feat/data` va `origin/feat/ui` (PR #2) integratsiya branchiga birlashtirildi — konfliktsiz; fayl egaligi buzilmagan (AI-1: index.html/style.css/assets, AI-2: data.js/logic.js/tests). `node --test tests/data-logic.test.js` — 29/29.
- `app.js` ulandi: `#view-shell-template` bir marta o'rnatiladi; katalog (loading/error+retry/empty+reset, kategoriya × region × qidiruv, «Демо» belgisi), profil, tekshiruv (dastur + o'quv yili 2027/2028 | 2026/2027, kvota, manbalar, «Нужно уточнить»), reja (createPlan, qo'lda belgi, muddat holatlari unknown/archived/closed, «Отметить подачу» alohida). Dinamik maydonlar (o'quv yili tanlovi, `#program-facts` dl.deadline-list, saqlash ogohlantirishi) AI-1 klasslari bilan JS da yaratiladi — AI-1 xohlasa ularni `index.html` ga ko'chirishi mumkin.
- AI-2 ga: `applicationState().label` yopiq holatda ISO sanani ko'rsatadi (`до 2026-07-10`) — app.js o'zi formatlaydi, o'zgartirish shart emas. 2027/2028 da `apply-portal` «unverified» bo'lib chiqadi (scope) — kutilgan xatti-harakat deb qabul qilindi.
- 2026-12-06 [AI-3, T4 · feat/wire-backend] Frontend ixtiyoriy backend rejimiga ulandi: `api.js` (BE-3 dan, o'zgartirilmagan) + `backend-sync.js` (yangi, DOM'siz mantiq) + `app.js` (kirish dialogi, yozish-orqali-sinxron) + `index.html` (2 ta `<script>`). `health()` ok bo'lmasa (Vercel/file://) hech narsa o'zgarmaydi. Birinchi kirishda localStorage serverga import + yangi shakldagi rejalar replay. Testlar: `node --test tests/` yashil (29 eski + yangi `tests/backend-sync.test.js`). Haqiqiy PHP backend (be-core+be-catalog+be-plans) bilan Node e2e va jsdom-smoke o'tdi.

## TZ §7 bo‘yicha qabul · 2026-12-06 16:10 UTC+5

- [PR #3](https://github.com/baxromovsalohiddin/qadam/pull/3) `main` ga `5ea414d` kommitida birlashtirildi. T5 holati `bajarildi`.
- Chromium, 360 va 390 px (sensorli emulyatsiya): bosh sahifa, katalog, profil, talablar va reja ekranlarida gorizontal scroll yo‘q. Uzun litsey nomi bilan ham tekshirildi.
- README ssenariysi 360, 390 va 1440 px da alohida toza brauzer kontekstlarida o‘tdi. Qidiruv va region filtri, AL-01 kvotasi (52, rus: 0), AL-66 da yo‘q qiymat, reja va ariza belgisi yangilangandan keyin saqlanishi, 2026/2027 va 2027/2028 rejalari mustaqilligi tekshirildi. Konsolda xato yo‘q.
- Buzilgan `localStorage` yozuvi: ogohlantirish va bo‘sh profil, keyingi saqlashdan so‘ng reja yangilanganda tiklanadi. Yozish bloklanganda: alohida ogohlantirish, reja joriy tabda ishlaydi, reload’dan keyin saqlanmaydi. `node --test tests/data-logic.test.js`: 30/30.
- Yuqoridagi tekshiruvlar Playwright orqali o‘tdi. §7 dagi ikki ishtirokchi bilan jonli demo, jumladan ikkinchi ishtirokchining README bo‘yicha mustaqil takrori, hali qayd etilmagan.
