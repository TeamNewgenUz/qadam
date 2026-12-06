# AI-3 holati

Branch: `claude/ecstatic-einstein-psa7mx` (integratsiya) · Holat: **jarayonda** (T4 bajarildi, T5 deyarli tayyor)

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

- 2026-12-06 14:42 `mvp/base` chiqarildi: Qadam_Source.zip (app.js, data.js, logic.js, index.html, style.css, assets/, README.md) ildizga ko'chirildi, `main` ustiga. Boshlang'ich holat tekshirildi: node --check OK; evaluate demo-profilda `Technopolis` done/needed/done, `Horizon` done/needed/unknown.
- Kontrakt qotirildi: `docs/05_CONTRACT_FREEZE.md` (eski nomlar o'zgarmaydi; yangi maydonlar faqat qo'shiladi; program.id = `AL-01:3940000:ingliz-tili` — AI-2 topilmasi qabul qilindi; yo'q qiymat → «Нужно уточнить», sana yo'q → «Дата уточняется»).
- AI-1: `origin/mvp/base` dan rebase qiling; dinamik markup class ro'yxatini shu faylga yozing. AI-2: `origin/mvp/base` dan rebase; `evaluate` natijasiga `reason` va `source` qo'shing, eski chaqiruv (`evaluate(institution, profile)`) ishlashda qolsin.
- 2026-12-06 [AI-3, Claude Code] `origin/feat/data` va `origin/feat/ui` (PR #2) integratsiya branchiga birlashtirildi — konfliktsiz; fayl egaligi buzilmagan (AI-1: index.html/style.css/assets, AI-2: data.js/logic.js/tests). `node --test tests/data-logic.test.js` — 29/29.
- `app.js` ulandi: `#view-shell-template` bir marta o'rnatiladi; katalog (loading/error+retry/empty+reset, kategoriya × region × qidiruv, «Демо» belgisi), profil, tekshiruv (dastur + o'quv yili 2027/2028 | 2026/2027, kvota, manbalar, «Нужно уточнить»), reja (createPlan, qo'lda belgi, muddat holatlari unknown/archived/closed, «Отметить подачу» alohida). Dinamik maydonlar (o'quv yili tanlovi, `#program-facts` dl.deadline-list, saqlash ogohlantirishi) AI-1 klasslari bilan JS da yaratiladi — AI-1 xohlasa ularni `index.html` ga ko'chirishi mumkin.
- AI-2 ga: `applicationState().label` yopiq holatda ISO sanani ko'rsatadi (`до 2026-07-10`) — app.js o'zi formatlaydi, o'zgartirish shart emas. 2027/2028 da `apply-portal` «unverified» bo'lib chiqadi (scope) — kutilgan xatti-harakat deb qabul qilindi.
