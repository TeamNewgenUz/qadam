# START BACKEND — Qadam (PHP) · 3 ta AI

Frontend MVP (`START_HERE.md`) o'z holicha ishlaydi. Backend — **qo'shimcha** qatlam: hisob, serverda saqlash, katalog va tekshiruv API. Yagona kontrakt: [`docs/06_BACKEND_CONTRACT.md`](docs/06_BACKEND_CONTRACT.md) — **avval uni o'qing**.

| AI | Rol | Branch | Faqat shularni tahrirlaydi | Topshiriq |
|---|---|---|---|---|
| **BE-1** | Core + Auth (skelet, router, DB, migratsiya, hisob, CSRF, test-runner) | `feat/be-core` | `backend/public`, `backend/src/Core`, `backend/src/Auth`, `backend/bin/migrate.php`, `backend/migrations/001_*`, `backend/tests/{run.php,TestCase.php,Core,Auth}`, `backend/README.md`, `.gitignore` | [`tasks/BE-1_CORE_AUTH.md`](tasks/BE-1_CORE_AUTH.md) |
| **BE-2** | Katalog (JSON → DB import, katalog API) | `feat/be-catalog` | `backend/src/Catalog`, `backend/bin/import-catalog.php`, `backend/migrations/002_*`, `backend/tests/Catalog`, `backend/docs/catalog.md` | [`tasks/BE-2_CATALOG.md`](tasks/BE-2_CATALOG.md) |
| **BE-3** | Profil · Tekshiruv · Reja · Import (+ `api.js`) | `feat/be-plans` | `backend/src/Plans`, `backend/migrations/003_*`, `backend/tests/Plans`, `backend/tools`, `backend/docs/plans.md`, `api.js` | [`tasks/BE-3_PROFILE_PLANS.md`](tasks/BE-3_PROFILE_PLANS.md) |

## Ketma-ketlik
1. **BE-1 birinchi** (≈ skelet): `Router/Request/Response/Db/Config/Module`, autoloader, `migrate.php`, test-runner — va tezda push qiladi. Shundan keyin BE-2 va BE-3 ularga tayanadi. BE-1 skelet chiqarguncha BE-2/BE-3 `docs/06` dagi interfeyslar bo'yicha o'z kodini yozib, **stub/fixture** bilan sinashi mumkin (Core API imzosi kontraktda qotirilgan).
2. **BE-2 va BE-3 parallel**: BE-3 katalogga faqat `CatalogRepository` interfeysi orqali kiradi; BE-2 tayyor bo'lguncha stub ishlatadi.
3. **Baza branch: `origin/docs/backend-split`** — unda frontend (AI-1/2/3 ishi: `data.js`, `logic.js`, `app.js`, testlar) **va** shu hujjatlar bor. (PR #3 `main` ga qo'shilgach baza — `origin/main`.) Hamma o'z branchini shundan ochadi; PR → **`backend/integration`** (BE-1 shu branchni bazadan ochadi). Yig'ish va qabul tekshiruvi (`docs/06` §8) — **BE-1**; frontend'ga ulash (`app.js`) — AI-3.

## Boshlash (qurilmada)
```bash
git clone https://github.com/baxromovsalohiddin/qadam.git && cd qadam && git fetch --all
git switch -c feat/be-core origin/docs/backend-split   # BE-2: feat/be-catalog · BE-3: feat/be-plans
```
So'ng AI ga o'z fayli (`tasks/BE-N_*.md`) dagi «Ishga tushirish prompti» ni bering.

## Qoidalar
- `./sync.sh push` **ishlatilmaydi** (to'g'ridan-to'g'ri `main`). Faqat `git push -u origin <o'z-branch>` va PR. `git push --force` yo'q.
- Commit prefiksi: `[BE-1]`, `[BE-2]`, `[BE-3]`. Kichik mantiqiy commitlar, har biridan keyin push.
- Boshqaning faylini tahrirlamang — kerak o'zgarishni `tasks/status/BE-N.md` ga (egasiga) yozing. `PLAN.md`/`LOG.md` — faqat AI-3.
- Sirlar commit qilinmaydi; `php -l` va `php backend/tests/run.php` yashil bo'lmasa PR ochilmaydi.
- Frontend fayllari (`index.html`, `style.css`, `app.js`, `data.js`, `logic.js`) — backend AI'lar uchun **faqat o'qish**.

## Keyingi topshiriqlar (2026-12-06)
- **BE-1** → [`tasks/BE-1_FOLLOWUP.md`](tasks/BE-1_FOLLOWUP.md): qizil testni tuzatish, `backend/integration` yig'ish, health, §8 qabul, smoke skript, xavfsizlik o'tishi, qoralama PR.
- **BE-2** → [`tasks/BE-2_FOLLOWUP.md`](tasks/BE-2_FOLLOWUP.md): noma'lum sikl, filtr/sikl paritet fixture'lari, `view=summary|full`, sahifalash chegaralari, demo paritet, qayta import xavfsizligi.
- **BE-3**: tayyor (`feat/be-plans`); BE-1 integratsiyasini kutadi va `Plans\Module` ni integratsiya branchida qayta tekshiradi.
- Hamma uchun: **`git add -A` yo'q** — bir papkada bir nechta sessiya ishlaydi; fayllarni nomma-nom qo'shing.
