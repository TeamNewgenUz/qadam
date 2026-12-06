# BE-2 · Katalog (PHP)

| | |
|---|---|
| **Rol** | `akademik_litseylar_uz.json` → DB importi (normalizatsiya) va katalog API |
| **Branch** | `feat/be-catalog` (PR → `backend/integration`) |
| **Egalik** | `backend/src/Catalog/**`, `backend/bin/import-catalog.php`, `backend/migrations/002_catalog.sql`, `backend/tests/Catalog/**`, `backend/tests/fixtures/catalog-*.json`, `backend/docs/catalog.md` |
| **Tegmang** | `backend/src/Core|Auth|Plans`, frontend (`data.js`, `logic.js` — **faqat o'qish**: qoidalar manbai), `akademik_litseylar_uz.json` (o'zgartirmang) |
| **Bog'liqlik** | BE-1 skeleti (Router/Db/Module/test-runner). U chiqquncha `docs/06` §3 imzolari bo'yicha yozing va PDO bilan to'g'ridan-to'g'ri sinang |

## 0. O'qing
`START_BACKEND.md` → `docs/06_BACKEND_CONTRACT.md` (§3 interfeys, §5 `002`, §6 BE-2 jadvali) → `docs/05_CONTRACT_FREEZE.md` → **`data.js`** (normalizatsiya qoidalari: `normalizeLyceums`, `programForCycle`, `filterInstitutions`, `foldText`, `safeHttpsUrl`, demo yozuvlar) → `tasks/AI-2_DATA.md` va `tasks/status/AI-2.md` (topilmalar: `3940000` takrori, nol/null kvota, arxiv sanalar).

## 1. Ishga tushirish prompti
```
Sen BE-2 (backend katalog, PHP). Repo: https://github.com/baxromovsalohiddin/qadam . START_BACKEND.md, docs/06_BACKEND_CONTRACT.md, so'ng tasks/BE-2_CATALOG.md ni o'qi va bajar. Branch: feat/be-catalog. data.js — qoidalar manbai: PHP importi shu bilan BIR XIL natija berishi shart (69 litsey / 259 dastur, bir xil ID, kvota, sikl qoidalari). Faqat o'z fayllaringni tahrirla; data.js/logic.js/akademik_litseylar_uz.json ga tegma. ./sync.sh push ISHLATMA; git push -u origin feat/be-catalog. Har bir mantiqiy qadamdan keyin push.
```

## 2. Topshiriq

1. **Migratsiya** `002_catalog.sql` (kontraktdagi `institutions`, `programs`, `catalog_meta` + indekslar). `payload` ustunida **to'liq normallashgan JSON** (frontend kartasi bilan bir xil shakl) — API shuni qaytaradi; qidiruv/filtr uchun ustunlar alohida.
2. **Normalizator** `Catalog\Normalizer` — `data.js: normalizeLyceums` ning PHP nusxasi:
   - `lyceums[]` + `directions[]`; ID `AL-xx`; `program.id = <litsey>:<kod>[:<chet-tili-slug>]` (chet tili suffiksi faqat `target_foreign_language` bor yo'nalishda); `quota = {total, byLanguage, cycle:"2026/2027", isZero, confidence}`; kvota `0` → `0`, yo'q → `null`; `languages` = kvotasi > 0 tillar.
   - Bo'sh `directions`, bo'sh maydonlar, dublikat ID/dastur kaliti, kodsiz yo'nalish → o'tkazib yuboriladi **va `skipped[]` ga sabab bilan yoziladi** (jim yo'qolmaydi).
   - `websiteUniversity`, `websiteLyceum`, `applicationUrl` (hozir hammasida `null`) — **alohida**; faqat `https:` havola o'tadi.
   - `program.deadline = null` (2026 oynasi yopilgan → `applicationWindow` da, `program.deadline` ga **tushmaydi**); talablar (`requirements[]`: `grade`, `school-record`, `photo`, `certificate`, `apply-portal`, `entrance-test`, `info-passing-scores`) va ularning `scope/confidence/deadline/archivedDeadlines` — `data.js: buildRequirements` bilan bir xil. Compat maydonlar (`program`, `description`, `deadline`, `requirements`) ham.
   - Demo yozuvlar (`DEMO-PM-01/02`, `DEMO-UN-01/02`) `dataMode:"demo"` — `data.js: demoInstitutions` dan **bir xil** ko'chiring.
3. **Sikl varianti** `Catalog\Cycles::programForCycle($program, $cycle)` — `data.js: programForCycle` semantikasi: `2027/2028` → kvota `null`, `previousQuota`, `deadline=null`, `applicationWindow=null`, 2026 sanalari `archivedDeadlines` ga; demo dasturlar faqat `admissionCycle` ni almashtiradi.
4. **Import** `bin/import-catalog.php [--json=PATH]`: JSON → `institutions/programs` (tranzaksiyada, **qayta ishga tushirish xavfsiz** — eski yozuvlarni almashtiradi), `catalog_meta` ga `imported_at`, `source_sha256`, `counts`, `skipped`. Natijani konsolga chiqaring: «69 litsey, 259 dastur, 0 o'tkazilgan». Fayl yo'q/buzuq JSON → aniq xato, DB o'zgarmaydi.
5. **Repository** `Catalog\SqliteCatalogRepository implements CatalogRepository` (kontrakt §3) va `Catalog\Module::repository()`. `findProgram($id, $cycle)` `cycle` berilsa `Cycles` orqali variant qaytaradi.
6. **API** (`Catalog\Module`, kontrakt §6): `meta`, `institutions` (filtr + sahifalash; `limit` ≤ 100), `institutions/{id}`, `programs/{programId}?cycle=`, `regions`. Filtr = `data.js: filterInstitutions` semantikasi: kategoriya + region + matn **AND**; matn: kichik harf + apostroflar (`‘ ’ ʻ ʼ ʹ ′ \` ´ '`) birlashtiriladi; nom asl yozuvda qaytadi; kategoriya/rejim noma'lum → 422. Katalog yuklanmagan (import qilinmagan) bo'lsa — 503 `catalog_unavailable` (rus xabari), `/api/health` da `catalog.loaded=false`. Demo yozuvlar haqiqiy katalog o'rniga **jim qo'yilmaydi**.
7. **Paritet fixture**: `backend/tests/fixtures/catalog-snapshot.json` ni siz `node -e "…require('./data.js').normalizeLyceums(…)"` bilan bir marta generatsiya qilib commit qiling (barcha 259 `program.id` + kvota + `languages` + `requirements[].id` + 5 ta to'liq namunaviy karta). PHP testi import natijasini shu fayl bilan solishtiradi.
8. `backend/docs/catalog.md`: import, API namunalari (`curl`), maydonlar jadvali, «Нужно уточнить» ko'rsatish qoidalari (null → ko'rsatish frontend ishi).

## 3. Topshirish tekshiruv ro'yxati
- [ ] Import: **69 litsey / 259 dastur / 0 o'tkazilgan**; qayta ishga tushirish dublikat yaratmaydi; buzuq JSON DB'ni buzmaydi
- [ ] ID/kvota/til/talab ID lari `catalog-snapshot.json` (data.js dan) bilan **100% mos**
- [ ] `AL-01:3940000:ingliz-tili` (kvota 52), `AL-08` da 6 ta `3940000` dasturi; ikki muassasada bir xil kod → turli ID
- [ ] Sintetik testlar: nol kvota, `null` kvota, bo'sh `directions`, dublikat ID, kodsiz yo'nalish, http-sayt rad etiladi
- [ ] Filtr: kategoriya+region+matn kesishadi; `o'zbekiston` / `OʻZBEKISTON` / `o‘zbekiston` bir xil natija; bo'sh natija 200 + `[]`; noto'g'ri parametr 422
- [ ] `programs/{id}?cycle=2027/2028`: kvota `null`, `previousQuota.total=52`, `deadline=null`; `:` li ID lar URL-encode bilan ishlaydi
- [ ] Katalog yo'q → 503 va `health.catalog.loaded=false`
- [ ] Testlar `backend/tests/Catalog/**`, `php backend/tests/run.php` yashil, `php -l` toza
- [ ] `backend/docs/catalog.md` yozildi; PR → `backend/integration` (yuklangan/o'tkazilgan soni, 2 ta karta namunasi, buyruqlar)
- [ ] `tasks/status/BE-2.md` yangilandi
