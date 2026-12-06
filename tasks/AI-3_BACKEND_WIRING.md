# AI-3 · Frontend ni backend'ga ulash (ixtiyoriy yaxshilash, demo buzilmasin)

**Asosiy qoida:** statik demo (`localStorage`, `qadam.demo.v1`) ishlashda davom etadi. Backend ulanmasa yoki `health()` yiqilsa, ilova avvalgidek ishlashi shart. Backend faqat qo'shimcha rejim.

## Manba
- `api.js` (`QadamApi`) va `backend/docs/plans.md` — branch `origin/feat/be-plans` (backend/integration chiqqach shu yerdan).
- Endpointlar, curl misollari va **deadline.state → UI deadlineKind** xaritasi `backend/docs/plans.md` da.
- Shartnoma: `docs/05_CONTRACT_FREEZE.md`, `docs/06_BACKEND_CONTRACT.md`.

## Qadamlar
1. `index.html` ga `api.js` ni `data.js`/`logic.js` dan keyin ulang. `QadamApi.health()` hech qachon reject qilmaydi: `ok:false` bo'lsa → faqat localStorage rejimi.
2. Backend rejimi (health ok): profil `GET/PUT /api/profile`, reja ro'yxati `GET /api/plans`, qo'shish/o'chirish `PUT/DELETE /api/plans/{key}`, belgilar `POST …/marks`, shaxsiy deadline `PUT …/personal-deadline`, topshirildi `POST …/submitted`. Tekshiruv hisobi `POST /api/evaluate`. Plan key: `institutionId|programId|cycle`.
3. Birinchi kirishda localStorage dagi holatni `POST /api/import/local-state` bilan bir marta yuboring (idempotent), keyin localStorage'ni zaxira sifatida qoldiring.
4. Xatolar: `QadamApiError` (401 → kirish oynasi, 422 → maydon xatosi, tarmoq → localStorage'ga qaytish, foydalanuvchiga qisqa xabar, ruscha).
5. Matnlar rus tilida, muassasa nomlari o'zbekcha (freeze). null → «Нужно уточнить», sana yo'q → «Дата уточняется».
6. Qo'lda tekshiruv: backend yoqilgan va o'chirilgan ikkala rejimda (`php -S 127.0.0.1:8080 -t . backend/dev-router.php`) asosiy oqim: profil → tekshiruv → rejaga qo'shish → belgilash → deadline.
7. `node --test tests/` yashil bo'lib qolsin.

## Qoidalar
- Branch `feat/wire-backend`, PR → AI-3 yig'ma branchiga. `git add -A` YO'Q, force push YO'Q.
- `api.js`, `backend/` fayllariga tegmang (BE-3/BE-1 egalik qiladi). Xato topsangiz `tasks/status/BE-3.md` ga yozing yoki BE-3 ga xabar bering.
- Holat: `tasks/status/AI-3.md`.
