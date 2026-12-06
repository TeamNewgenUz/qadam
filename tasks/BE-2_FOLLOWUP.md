# BE-2 · Keyingi topshiriq (foydalanuvchi buyrug'i bilan, 2026-12-06)

> Asosiy ish (import, API, paritet snapshot) qabul qilindi — BE-3 haqiqiy katalog bilan sinadi, hammasi mos. Quyida **qolgan** topshiriqlar. Faqat o'z fayllaringiz (`backend/src/Catalog/**`, `backend/bin/import-catalog.php`, `backend/migrations/002_*`, `backend/tests/Catalog/**`, `backend/tests/fixtures/catalog-*.json`, `backend/docs/catalog.md`). **`git add -A` ishlatmang** — shu papkada boshqa sessiyalar ham ishlaydi; fayllarni nomma-nom qo'shing.

## Ishga tushirish prompti
```
Sen BE-2 (backend katalog, PHP). Repo: https://github.com/baxromovsalohiddin/qadam . tasks/BE-2_FOLLOWUP.md ni o'qi va bajar. Avval git fetch --all; branch feat/be-catalog. Faqat Catalog fayllari. git add -A ISHLATMA. ./sync.sh push ISHLATMA; git push --force yo'q. data.js — qoidalar manbai (o'zgartirma).
```

## Vazifalar (tartib bilan)
1. **Noma'lum sikl:** `SqliteCatalogRepository::findProgram($id, '2099/2100')` hozir dastur qaytaradi (BE-3 buni o'z qatlamida 422 qiladi, lekin repository ishonchli bo'lishi kerak). `cycle` `2026/2027` yoki `2027/2028` dan boshqa bo'lsa — `null` (yoki `InvalidArgumentException`; HTTP'da 422 bo'lib qoladi). Test: repository + `GET /api/catalog/programs/{id}?cycle=2099/2100` → 422.
2. **Filtr paritet fixture:** `data.js: filterInstitutions` bilan **aynan bir xil** natija. `backend/tests/fixtures/catalog-filters.json` ni `node` bilan `data.js` dan generatsiya qiling (≥ 25 so'rov: `category`, `region`, `q`, `mode` kombinatsiyalari; apostroflar `o'` `oʻ` `o‘` `o’` `oʼ`; registr; bo'sh natija; faqat region; AND kesishmasi; demo rejim; `q` program nomi/kodi bo'yicha) → har biri uchun kutilgan **ID ro'yxati (tartib bilan)**. PHP testi shu fayl bilan solishtiradi. Generator skripti `backend/tests/fixtures/` yoki `backend/bin/` ostida (sizniki) bo'lsin va fayl boshida ishga tushirish buyrug'i yozilsin.
3. **To'liq sikl paritet:** barcha 259 dastur uchun `programForCycle(…, '2027/2028')` natijasi (`quota`, `previousQuota`, `deadline`, `applicationWindow`, `requirements[].id/confidence/deadline/archivedDeadlines`) `data.js` bilan bir xil ekanini `catalog-snapshot.json` ga (yoki yangi `catalog-next-cycle.json` ga) qo'shib tekshiring. Hozir faqat bir nechta namuna tekshirilgan.
4. **Ro'yxat javobi hajmi:** `GET /api/catalog/institutions` har bir muassasa uchun to'liq `programs[]` (har birida 7 ta talab) qaytaradi — 24 ta karta uchun yuzlab KB. Qo'shing: `view=summary|full` (default `summary`: muassasa maydonlari + har dasturda `id, code, name, languages, subjects, quota, admissionCycle` — **`requirements`, `sources` siz**), `full` — hozirgi to'liq shakl. `GET /api/catalog/institutions/{id}` va `/programs/{id}` har doim to'liq. Kontraktni buzmang (`full` eski xatti-harakat); `backend/docs/catalog.md` da yozing; test: `summary` hajmi `full` dan ≥ 5× kichik.
5. **Sahifalash chegaralari:** `page=0`, `page=-1`, `page=abc`, `limit=0`, `limit=1000`, `page` oxirgi sahifadan katta → 422 yoki xavfsiz default (qaysi biri ekanini hujjatlashtiring va testlang); `meta.total` har doim filtrdan keyingi jami.
6. **Demo paritet:** `DemoCatalog` yozuvlari (`DEMO-PM-01/02`, `DEMO-UN-01/02`) ID, nom, talablar, `dataMode:"demo"`, `demoNotice` bo'yicha `data.js: demoInstitutions()` bilan bir xil ekanini snapshot orqali tekshiring (BE-3 import oqimi `DEMO-PM-01` ga tayanadi).
7. **Qayta import xavfsizligi:** BE-3 rejalari `program_id` bo'yicha saqlanadi (katalogga FK yo'q). Test: foydalanuvchi rejasi yaratilgan holda `import-catalog.php` ni 2 marta ishga tushiring → `plans`/`plan_marks` o'zgarmaydi, `GET /api/plans` ishlaydi; katalogdan dastur olib tashlangan JSON bilan import → reja `unavailable:true` (500 emas). (BE-3 tomoni tayyor; sizning vazifangiz import shu jadvallarga tegmasligini isbotlash.)
8. **`/api/health`:** `Qadam\Catalog\Module::isLoaded()` BE-1 `backend/integration` da ishlatiladi — katalog bo'sh/import qilinmagan holatda `false`, import'dan keyin `true`, DB'da `catalog_meta` yo'q bo'lsa ham xato bermasin. Test qo'shing.
9. **Yakun:** `php backend/tests/Catalog/run.php`, `php backend/tests/run.php`, `php -l` yashil; `tasks/status/BE-2.md` yangilang. `backend/integration` chiqqach (BE-1 yig'adi) toza klon'da qayta tekshirib, natijani status faylga yozing.

## Topshirish ro'yxati
- [x] Noma'lum sikl rad etiladi (repository + HTTP)
- [x] Filtr paritet fixture (≥ 25 so'rov) bilan yashil
- [x] 259 dastur × `2027/2028` paritet
- [x] `view=summary|full` + hujjat + test (hajm ≥ 5× kichik)
- [x] Sahifalash chegaralari testlangan
- [x] Demo paritet
- [x] Qayta import foydalanuvchi rejalarini buzmaydi (test)
- [x] `isLoaded()` holatlari testlangan
- [x] `tasks/status/BE-2.md` yangilandi
