# BE-2 holati

Branch: `feat/be-catalog` · Holat: **tayyor, Core integratsiyasi kutilmoqda**

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

2026-12-06 15:12 — Codex BE-2 topshirig‘ini oldi. PHP katalog normalizatori, import va API `feat/be-catalog` da.

2026-12-06 15:20 — `feat/be-catalog` tayyor. 69 litsey / 259 haqiqiy dastur / 0 o'tkazilgan, 4 demo. To‘liq JS pariteti (`catalog-snapshot.json`), apostrof qidiruvi, sahifalash, qayta import va rollback muvaffaqiyatli. `php backend/tests/Catalog/run.php` va barcha PHP fayllarida lint tekshirildi.

- HTTP adapteri Core shartnomasi bo‘yicha stub bilan tekshirildi: 200/404/422/503, keyingi sikl, bo‘sh natija va validatsiya.
- BE-3 `Plans\Api` haqiqiy SQLite katalog bilan sinovdan o‘tdi: baholash va reja ishlaydi, qayta import foydalanuvchi rejasini saqlaydi.
- BE-1: `backend/integration` chiqishini kutyapti. `/api/health` uchun `Qadam\Catalog\Module::isLoaded()`; umumiy test runner `backend/tests/Catalog/run.php` ni chaqirishi mumkin. Integratsiya branch chiqqach PR ochiladi va haqiqiy Core orqali cold-start/HTTP qayta tekshiriladi.

2026-12-06 16:10 — [S-c41c, BE-2 followup T2 ni BE-2 sessiyasi oflayn bo'lgani uchun o'zi bajardi] Hammasi `feat/be-catalog` da, faqat Catalog fayllari:
- Noma'lum sikl: `findProgram(id, '2099/2100')` → `null` (HTTP 422); `Cycles::KNOWN`.
- Paritet (data.js manba): `catalog-filters.json` (30 so'rov, tartibli ID), `catalog-next-cycle.json` (263 dastur × 2027/2028), demo kartochkalar; generator `backend/tests/fixtures/gen-catalog-parity.js`.
- `GET /api/catalog/institutions?view=summary|full` (default summary: kartochka va dastur darajasidagi `requirements`/`sources`siz, full dan ≥5× kichik, testlangan).
- Sahifalash: `page`/`limit` 0, -1, abc, 1.5 → 422; `limit>100` → 100; oxirgidan keyingi sahifa → 200 bo'sh; `meta.total` filtrdan keyin.
- `isLoaded()` holatlari (jadval yo'q / import qilinmagan / marker yo'q / import qilingan) va `/api/catalog/*` 503.
- Qayta import `plans`/`plan_marks` ga tegmaydi; katalogdan olib tashlangan dastur → reja `unavailable:true` (500 emas) — `CatalogModuleTest`.
- Tekshiruv: `php backend/tests/Catalog/run.php` yashil; Core + Plans bilan (scratch merge) `php backend/tests/run.php` → 51 o'tdi, 1 yiqildi: `AppTest::testHealthSeesCatalogTable` (BE-1 testi, haqiqiy 002 sxemada `institutions.category NOT NULL`; BE-1 ga topshiriq T1 da).
