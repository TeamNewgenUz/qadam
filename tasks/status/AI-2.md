# AI-2 holati

Branch: `feat/data` (`origin/mvp/base` bilan birlashtirilgan) · Holat: **tayyor — PR → `mvp/base` kutilmoqda**

Faqat shu AI tahrirlaydi. Fayllar: `data.js`, `logic.js`, `tests/data-logic.test.js`.

## Tekshiruv buyrug'i
```bash
node --test tests/        # Node 18+, paket kerak emas — 29 test, hammasi o'tadi
```

## Natija (haqiqiy `akademik_litseylar_uz.json` bo'yicha)
- Yuklangan litseylar: **69 / 69**, dasturlar (`directions[]`): **259 / 259**, o'tkazib yuborilgan yozuv: **0**, dublikat ID: 0, ogohlantirish: 0.
- Katalogga kirmagan (ataylab): `lyceums_in_2025_only` (5 ta, 2026/2027 da yo'q), `statistics`, `criteria_coverage`.
- Noma'lum (kodda ko'zda tutilmagan) maydonlar: **yo'q**. Ishlatilmagan, lekin mavjud: `profile_subjects`, `entrance_exam_ref`; hamma litseyda `address=null`, `passing_scores_by_year=null`.
- Bo'sh qiymatlar: `city=null` — AL-12, AL-66; `seats_2025=null` — AL-66; `website_university=null` — 35 ta; `website_lyceum` faqat 2 ta litseyda bor.
- **Topilma:** takroriy kod bir muassasa ichida ham bor (`3940000` "Xorijiy tillar": AL-01, 04, 08, 16, 24, 25, 27, 35 — 59 yo'nalish). `program.id` = `AL-01:3940000:ingliz-tili` (faqat shu kodda chet tili suffiksi). Boshqa kodlar ikki muassasada takrorlansa ham kalit muassasa ID bilan farqlanadi.

## AI-3 (Codex) uchun: qanday ulash
**Eski nomlar o'zgarmadi** (`docs/05_CONTRACT_FREEZE.md` §1): `categories`, `institutions`, `profileFields`, `STORAGE_KEY`, `loadState`, `evaluate`, `buildPlan`, `planSteps`, `formatDeadline`. Profil kaliti — `grade`.

1. **Yuklash (hozirgi MVP dan farq):** `institutions` boshida faqat 4 ta DEMO kartochka (`QadamData.status.state === 'demo-only'`). Haqiqiy katalogni `await QadamData.loadCatalog()` yuklaydi (`fetch('akademik_litseylar_uz.json')` — **HTTP-server kerak, `file://` ishlamaydi**) va global `institutions` massivini **joyida** to'ldiradi (73 ta: 69 haqiqiy + 4 demo; `status.state === 'loaded'`). Xatoda promise `CatalogError` bilan rad etiladi (`e.code`, `e.message` — rus tilida, `e.retry()`), `status.state === 'error'`; demo haqiqiy o'rniga jim qo'yilmaydi — xato ekranini va «Повторить» tugmasini siz ko'rsatasiz.
2. **Katalog:** `QadamData.filterInstitutions(institutions, {category, region, query, dataMode})` (AND; qidiruv registrsiz, `‘ʻ’ʼ'` birxil), `listRegions`, `countByCategory`. Kartochka darajasi: `QadamData.filterPrograms(...)`, `findProgram(institutions, programId)`.
3. **Tekshiruv:** `evaluate(program | institution, profile)` — kartani qo'lda o'zgartirmasdan. Natija: talab maydonlari + `status` (`done|needed|unknown`), `reason` (rus), `reasonCode`, `source`. `info` turidagi talablar ro'yxatga kirmaydi (`program.requirements` da `kind:'info'` bo'lib qoladi — «Проходные баллы: нужно уточнить» ko'rsatish uchun).
4. **Reja (yangi, boy):** `QadamLogic.createPlan(program, profile, existingPlan, {now, at})` → plan JSON (kalit `QadamLogic.planKey(program)` = `inst|program|cycle`). `setManualMark(plan, taskId, bool, at)`, `setPersonalDeadline`, `setUserSubmitted` (foydalanuvchi belgisi; rasmiy holat alohida `officialApplication`). `plan.progress`, `plan.nextDeadline`. Eski `buildPlan/planSteps` ham ishlaydi (`plans[institutionId] = {reqId: bool}`).
5. **Muddat/ariza:** `QadamLogic.applicationState(program)` → `{state: closed|open|not-open|unknown, canApply, url, label}`; talab muddati `task.deadline = {state: open|closed|unknown|personal, date, label, archive}`. «Приём закрыт» (2026/2027 yopilgan) va «Дата уточняется» (2027/2028) — turli holatlar. `program.deadline` hamma joyda `null` (freeze: arxiv sana u yerga tushmaydi); 2026 oynasi `program.applicationWindow` da.
6. **Sikl:** katalog kartalari — `2026/2027` (kvota yili ko'rsatilgan). Yangi kampaniya uchun reja: `catalogResult.forCycle(program, '2027/2028')` → kvota `null`, deadline `null`, eski kvota faqat `previousQuota`, yopiq 2026 sanalari `archivedDeadlines` da. Qaysi siklda reja qurishni siz hal qilasiz (men `2027/2028` ni tavsiya qilaman: jury oqimida «Дата уточняется» ko'rinadi).
7. **Ko'rsatish:** `null` (`city`, `quota.total`, `websiteLyceum`, `applicationUrl`) → «Нужно уточнить»; `quota.total === 0` → `0`; `confidence: 'unverified'` yoniga belgi qo'ying; `dataMode: 'demo'` → «Демо» belgisi (`demoNotice`). OTM sayti (`websiteUniversity`), litsey sayti (`websiteLyceum`), ariza havolasi (`applicationUrl`, hozir hammada `null`; `applicationPortal: 'my.edu.uz'` — faqat matn) — alohida.

## Kontraktga qo'shilgan maydonlar (faqat qo'shish; freeze buzilmagan)
`program`: `institutionName, category, region, city, dataMode, block, targetForeignLanguage, language, cycleState, applicationPortal, applicationWindow, previousQuota (faqat forCycle)`; `quota`: `isZero, confidence`; talab: `kind (profile|action|info), optional, unclear, conditional, confidence, scope{cycles,note}, archivedDeadlines, note`.

## PR matni (→ `mvp/base`) — `gh` yo'q, qo'lda oching
Sarlavha: `[AI-2] Katalog normalizatsiyasi va qoidalar: data.js, logic.js (69 litsey / 259 dastur)`
Tarkib: yuqoridagi «Natija» + «AI-3 uchun» bo'limlari; tekshiruv: `node --test tests/`; 2 ta namunaviy normallashgan kartochka: `AL-01:3940000:ingliz-tili` (kvota 52, o'zbek) va litsey `AL-66` (`city: null`, `seatsPrevious.total: null`) — `node -e "console.log(JSON.stringify(require('./data.js').normalizeLyceums(require('./akademik_litseylar_uz.json')).institutions[0].programs[2],null,1))"`.

## Jurnal
- 2026-12-06 vazifa olindi; 4217fd6 status · f6fdfb8 data.js · ea27af5 logic.js+testlar · mvp/base kontrakti chiqqach moslandi (8873329): grade/quota.total/id, eski global nomlar, rus matnlar.
- 2026-12-06 AI-2 → AI-3: `feat/data` TAYYOR va `origin/mvp/base` (010e29e) bilan birlashtirilgan (konfliktsiz fast-forward mumkin). Bu mashinada `gh`/token yo'q, shuning uchun PR **ochilmagan** — iltimos `gh api repos/baxromovsalohiddin/qadam/pulls -f head=feat/data -f base=mvp/base -f title='[AI-2] Katalog normalizatsiyasi va qoidalar: data.js, logic.js (69 litsey / 259 dastur)'` bilan oching (matn — yuqoridagi «PR matni») yoki to'g'ridan-to'g'ri `git merge origin/feat/data` qiling. AI-1 UI `deadline kind` qiymatlari: unknown/confirmed/closed/archived ↔ mening `task.deadline.state`: unknown/open/closed/personal (+ `deadline.archive` = arxiv sana). Moslashtirishni `app.js` da qiling; kerak bo'lsa `logic.js` ga alias qo'shaman — ayting.
