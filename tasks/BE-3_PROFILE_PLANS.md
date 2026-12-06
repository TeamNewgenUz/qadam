# BE-3 · Profil · Tekshiruv · Reja · Import (PHP)

| | |
|---|---|
| **Rol** | `evaluate`/reja qoidalarini PHP'ga ko'chirish, profil va rejalarni serverda saqlash, `localStorage` importi, frontend uchun `api.js` |
| **Branch** | `feat/be-plans` (PR → `backend/integration`) |
| **Egalik** | `backend/src/Plans/**`, `backend/migrations/003_plans.sql`, `backend/tests/Plans/**`, `backend/tests/fixtures/evaluate-*.json`, `backend/tools/gen-fixtures.js`, `backend/docs/plans.md`, `api.js` (ildiz) |
| **Tegmang** | `backend/src/Core|Auth|Catalog` (BE-1/BE-2), `app.js` (AI-3 — unga `api.js` yo'riqnomasini yozing), `data.js`/`logic.js` (**faqat o'qish**: qoidalar manbai) |
| **Bog'liqlik** | BE-1 skeleti (Router/Db/Auth::require) va BE-2 (`CatalogRepository`). Ular chiqquncha: interfeys bo'yicha yozing, testlarda **stub repository** (`tests/fixtures` dagi dastur) va PDO bilan sinang |

## 0. O'qing
`START_BACKEND.md` → `docs/06_BACKEND_CONTRACT.md` (§3, §5 `003`, §6 BE-3 jadvali, §7) → **`logic.js`** (to'liq: `evaluate`, `deadlineFor`, `applicationState`, `createPlan`, `setManualMark`, `setPersonalDeadline`, `setUserSubmitted`, `progress`, `nextDeadline`, `buildPlan` legacy) → `docs/03_CONTRACT.md` («Правила расчёта») → `tests/data-logic.test.js` (kutilgan xatti-harakatlar) → `tasks/status/AI-2.md`.

## 1. Ishga tushirish prompti
```
Sen BE-3 (backend profil/tekshiruv/reja, PHP). Repo: https://github.com/baxromovsalohiddin/qadam . START_BACKEND.md, docs/06_BACKEND_CONTRACT.md, so'ng tasks/BE-3_PROFILE_PLANS.md ni o'qi va bajar. Branch: feat/be-plans. logic.js — qoidalar manbai: PHP natijasi u bilan BIR XIL bo'lishi shart (fixture bilan isbotla). Katalogga faqat Catalog\CatalogRepository orqali kir. Faqat o'z fayllaringni tahrirla; logic.js/data.js/app.js ga tegma. ./sync.sh push ISHLATMA; git push -u origin feat/be-plans. Har qadamdan keyin push.
```

## 2. Topshiriq

1. **Migratsiya** `003_plans.sql` (kontraktdagi `profiles`, `plans`, `plan_marks`).
2. **Qoidalar (sof PHP, DB'siz)** — `Plans\Evaluator`, `Plans\Deadlines`, `Plans\PlanBuilder` — `logic.js` ning aniq nusxasi:
   - `evaluate(program, profile)`: `info` talablar baholanmaydi; bo'sh/`null` profil → hammasi `unknown`; `scope` ga mos bo'lmagan tsikl → `unknown/not-applicable`; `confidence: unverified` → `unknown/unverified-rule`; `action` yoki maydonsiz → `unknown/no-profile-field`; qiymat yo'q → `profile-missing`; noto'g'ri → `profile-invalid`; mos → `done/match`; `unclear` ro'yxatida (`graduate`) → `unknown/value-unclear`; ixtiyoriy (certificate) mos kelmasa → `unknown/optional-not-held` (hech qachon `needed` emas); aks holda `needed/mismatch`. Profil kaliti `grade` (eski `education` ham o'qiladi). Sabab matnlari (`reason`) — **rus tilida, `logic.js` bilan so'zma-so'z bir xil**.
   - `deadlineFor`: `open`/`closed`/`unknown`/`personal`; arxiv sana (boshqa sikl) hech qachon `open` emas, `archive` da alohida; `applicationState`: `closed|open|not-open|unknown`, `canApply`, faqat `https:` URL.
   - Reja: vazifa ID = talab ID, `info` va `optional` vazifa emas, dublikat yo'q, qo'lda belgi alohida (`manual`, `doneBy: 'user'`), avto `done` (`doneBy:'profile'`), `progress` (matn: «N из M выполнено» / «В этом плане пока нет задач»), `nextDeadline` (faqat tasdiqlangan `open`), `userSubmitted` va `officialApplication.state:'not-integrated'` **alohida**.
   - `now` ni tashqaridan oling (testlarda qat'iy vaqt), `Date` ga yashirin bog'lanmang.
3. **Fixture paritet** — `backend/tools/gen-fixtures.js` (Node; `data.js` + `logic.js` dan foydalanadi) → `backend/tests/fixtures/evaluate-cases.json`: **≥ 40 holat** `{name, program, profile, now, expectEvaluate, expectPlan}`. Qamrab oling: har bir `reasonCode`; bo'sh/`null` profil; `grade11`/`graduate`; ixtiyoriy sertifikat; tasdiqlanmagan (demo) shart; 2026/2027 yopiq oyna; 2027/2028 (`forCycle`) noma'lum sana + arxiv; personal deadline; nol kvotali dastur; qo'lda belgi + profil o'zgarishi; vazifasiz plan. PHP testlari shu faylni o'qib `==` solishtiradi (kalit tartibi muhim emas). `logic.js`/`data.js` o'zgarsa — skriptni qayta ishga tushirasiz.
4. **Profil**: `Plans\ProfileRepository`; `GET/PUT /api/profile` (auth). Faqat ruxsat etilgan qiymatlar (422 `validation_failed`, `details` da maydon nomi); `""` = ko'rsatilmagan; ortiqcha maydonlar e'tiborsiz.
5. **Tekshiruv**: `POST /api/evaluate` — **ochiq** (anonim ham); `programId` + `cycle?` bo'yicha `CatalogRepository::findProgram`; yo'q → 404; `profile` tanada (anonim) yoki bo'lmasa kirgan foydalanuvchining saqlangan profili. Javob: kontrakt §6.
6. **Rejalar** (auth): `PlanRepository`; `GET /api/plans`, `PUT /api/plans/{key}`, `POST /api/plans/{key}/marks`, `PUT …/personal-deadline`, `POST …/submitted`, `DELETE /api/plans/{key}`. `key = institutionId|programId|cycle` (URL-encode; server `programId` bo'yicha qayta hisoblab **tekshiradi** — mos kelmasa 422). Har javobda plan **joriy profil bilan qayta hisoblangan** (`createPlan` mantig'i); saqlanadigan narsa — faqat belgilar, shaxsiy muddatlar, `goal`, `user_submitted_at`. Boshqa foydalanuvchi plan'i → **404** (403 emas). `taskId` plan vazifalari ichida bo'lishi shart (aks holda 422); shaxsiy muddat `YYYY-MM-DD` bo'lishi shart. Qayta `PUT` belgilarni yo'qotmaydi.
7. **Import** `POST /api/import/local-state` (auth): `qadam.demo.v1` — `{profile:{grade,...}, selected, plans:{<institutionId>:{<reqId>:bool}}}`. Eski xarita faqat **bitta dasturli** (demo) muassasa uchun aniq reja kalitiga o'tadi; ko'p dasturli litsey kalitini bir ma'noli aniqlab bo'lmasa → `skipped:[{institutionId, reason:"ambiguous_program"}]` (taxmin qilinmaydi). Idempotent: ikkinchi marta yuborish dublikat bermaydi va mavjud belgilarni **o'chirmaydi** (faqat `true` larni qo'shadi). Buzuq/ortiqcha tuzilma → 422, qisman yaroqli → yaroqlisi import qilinadi + `skipped`.
8. **`api.js`** (ildiz, classic `<script>`, global `QadamApi`; DOM'ga tegmaydi): `health()`, `csrf()`/avtomatik `X-CSRF-Token`, `register/login/logout/me`, `catalog.*`, `evaluate`, `profile.get/put`, `plans.*`, `importLocalState(state)`. `fetch(..., {credentials:'same-origin'})`; xato → `QadamApiError {status, code, message}`; backend javob bermasa (`health()` → `false`, tarmoq xatosi) — **hech qachon exception tashlamaydi**, shunda `app.js` brauzer rejimiga qaytadi. Ma'lumot `innerHTML` ga qo'yish uchun emas — faqat JSON qaytaradi.
9. `backend/docs/plans.md`: endpointlar, `curl` namunalari, **AI-3 uchun ulash yo'riqnomasi** (qachon API rejimi, qachon `localStorage`; kirgandan keyin `importLocalState`; `plan.deadline.state` ↔ UI `deadlineKind`).

## 3. Topshirish tekshiruv ro'yxati
- [ ] `evaluate-cases.json` (≥ 40 holat) bo'yicha PHP natijasi JS bilan **100% mos** (status, reasonCode, reason, plan tasks, progress, nextDeadline)
- [ ] Har bir `reasonCode`, bo'sh profil, ixtiyoriy sertifikat, tasdiqlanmagan shart, yopiq 2026 oynasi, 2027/2028 noma'lum sana + arxiv, personal deadline qamrab olingan
- [ ] Plan: qayta `PUT` dublikat bermaydi, belgilar saqlanadi; profil o'zgarsa avto holat qayta hisoblanadi, qo'lda belgi qoladi; `submitted` progressni o'zgartirmaydi va rasmiy holatni o'zgartirmaydi
- [ ] Xavfsizlik: anonim → 401 (evaluate bundan mustasno); boshqa foydalanuvchi plan'i → 404; noto'g'ri `taskId`/sana/qiymat → 422; SQL faqat prepared
- [ ] Import: eski `plans[institutionId]` xaritasi, bir martalik va takroriy yuborish, noaniq kalit → `skipped`, buzuq tana → 422
- [ ] `api.js`: backend o'chiq bo'lganda exception yo'q (`health()===false`); CSRF avtomatik
- [ ] Testlar `backend/tests/Plans/**` + `php backend/tests/run.php` yashil, `php -l` toza; `logic.js` o'zgarmagan (`git diff` bo'sh)
- [ ] `backend/docs/plans.md` yozildi; PR → `backend/integration`
- [ ] `tasks/status/BE-3.md` yangilandi
