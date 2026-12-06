# Ish jurnali

Yangi yozuvlar pastga qo'shiladi. Format: `YYYY-MM-DD HH:MM [sessiya] nima qilindi / keyingi qadam`

2026-12-06 [Qurilma-1] Repo yaratildi, `akademik_litseylar_uz.json` qo'shildi, jamoa qoidalari (CLAUDE.md), PLAN.md, LOG.md, sync.sh tayyorlandi.
2026-12-06 14:32 [Qurilma-1] Qadam TZ 3 ta AI vazifasiga bo'lindi: START_HERE.md, docs/01–04, tasks/AI-1/2/3, tasks/status/. PLAN.md T2–T5 qatorlari qo'shildi. Keyingi qadam: AI-3 mvp/base ni chiqaradi.

2026-12-06 14:33 [AI-3] AGENTS.md Codex sessiyalarini START_HERE.md dagi umumiy ish tartibiga yo‘naltiradi.
2026-12-06 14:42 [AI-3] `mvp/base` chiqarildi (Qadam_Source.zip → ildiz), kontrakt `docs/05_CONTRACT_FREEZE.md` da qotirildi. AI-1/AI-2: `origin/mvp/base` dan rebase. Keyingi: PR larni yig'ish → `mvp/integration`.
2026-12-06 [AI-3] Integratsiya: `feat/data` (AI-2) va `feat/ui` (PR #2, AI-1) birlashtirildi; `app.js` yangi shablonlar va QadamData/QadamLogic ga ulandi (katalog yuklash/xato/qayta urinish, filtrlar, dastur va o'quv yili tanlash, tekshiruv, inst|program|cycle rejalar, eski plans[id] o'qish, saqlash taqiqi ogohlantirishi). README yangilandi. Playwright: asosiy ssenariy, xato+qayta, buzilgan JSON, eski reja, 360/390 px — xatosiz. Keyingi: mvp/base ga merge va qoralama PR → main (jamoa tasdig'i bilan).
2026-12-06 [AI-3] Qoralama PR ochildi: https://github.com/baxromovsalohiddin/qadam/pull/3 (claude/ecstatic-einstein-psa7mx → main). Yakuniy merge — jamoa.
2026-12-06 [AI-3] Yakuniy yig'ish: feat/ui (a1d8a69), PR #4 (admissions-tools) va PR #5 (Stitch redizayn) birlashtirildi; style.css konflikti redizayn foydasiga hal qilindi (a1d8a69 ning 44px tegish zonalari tekshirildi — redizaynda 44px+). Tekshiruv: 29 test, to'liq Playwright ssenariysi, 10 marshrut, RU/UZ, 360/390/1440 px, konsol xatosiz. app.js: «г..» qo'sh nuqta tuzatildi.

2026-12-06 16:10 [AI-3] PR #3 `main` ga birlashtirilgani tasdiqlandi, T5 bajarildi. 360/390 px, toza README ssenariysi va `localStorage` ning ikki xatosi Chromium’da tekshirildi. Buzilgan yozuv uchun ogohlantirish qo‘shildi. Ikki ishtirokchi bilan jonli demo alohida qayd etiladi.
2026-12-06 [BE, S-c41c] PHP backend `main` ga qo'shildi: `backend/integration` (Core+Auth, Katalog, Plans; `cac4c43`) va frontend ixtiyoriy backend rejimi `feat/wire-backend` (`cc79157`). Tekshiruv: PHP 59, Node 52 test, `smoke.php` 41/41. Statik/Vercel rejimi o'zgarmadi (localStorage).
2026-12-06 [Jamoa] TZ §7 jonli demo ikki ishtirokchi bilan o'tkazildi (foydalanuvchi tasdig'i). MVP qabul qilindi.
2026-12-06 [AI, S-c41c] AI-yordamchi `main` ga qo'shildi (`feat/ai-assistant` + `feat/ai-ui`): /api/ai/{status,chat,practice/generate,analyze}, /api/practice/{results,analytics}; provayderlar OpenAI va Groq, kalitlar `.env` orqali (`.env.example`). UI: #ai ekrani (Разбор / Вопросы / Тест от ИИ), ikonkalar shrifti 50 glifga kengaytirildi. Tekshiruv: PHP 73, Node 90, smoke 42/42, Playwright e2e (statik, kalitsiz server, mock AI; 360/390/1440). Haqiqiy OpenAI/Groq chaqiruvi kalit bilan hali sinalmagan.
