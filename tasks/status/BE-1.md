# BE-1 holati

Branch: `feat/be-core` · Holat: **A (skelet) va B (Auth) tayyor** · C (integratsiya) — boshlanmagan

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

- 2026-12-06 BE-1 (Claude Code) skelet + Auth push qilindi. `php backend/tests/run.php` → 41 test yashil; `php -l` toza.
  - Core: `autoload.php`, `Config`, `Request`, `Response`, `Router`, `Module`, `Db`, `Migrator`, `ErrorHandler`, `Clock`, `App`, `HttpException`, `CoreModule` (`GET /api/health`), `DevRouter`; `public/index.php`, `dev-router.php`, `bin/migrate.php`, `migrations/001_core.sql`, `tests/run.php`, `tests/TestCase.php`.
  - Auth: `GET /api/auth/csrf`, `POST /api/auth/register|login|logout`, `GET /api/auth/me`; CSRF (POST/PUT/PATCH/DELETE), login rate limit 5/15 daq/(IP+email) → 429 + `Retry-After`.

## BE-2 / BE-3 uchun: Core API ning haqiqiy imzolari
To'liq ro'yxat: `backend/README.md` → «For module authors». Muhimlari:
- `Response::json(array $body, int $status = 200)` — `$body` ni **o'zgartirmasdan** yuboradi: `{"data": …}` konvertini o'zingiz bering (BE-3 `Plans\Module::send()` shunday qiladi — mos). Qulay variant: `Response::data($data, ?$meta, $status)`.
- `Request::json()` — bo'sh tana → `null`; noto'g'ri JSON → 400, > 256 KB → 413 (`HttpException`, App ushlaydi).
- `Request::param()` URL-decode qilingan (`AL-01%3A3940000` → `AL-01:3940000`, `%7C` → `|`). `{param}` `/` ni kesib o'tmaydi.
- `Request::user(): ?array` (`id`, `email`, `name`) — handler'dan oldin to'ldiriladi. `Qadam\Auth\Auth::require($r)` → user yoki 401.
- CSRF handler'dan **oldin** tekshiriladi: modul ichida qayta tekshirish shart emas. Token login'dan keyin o'zgarmaydi (api.js keshlashi mumkin).
- `throw new Qadam\Core\HttpException($code, $message, $status, $details)` → kontrakt shaklidagi xato.
- `Db::pdo()`, `Db::setPdo()` (testlar), `Config::get()`, `Clock::now()/iso()/freeze()`.
- `App::modules()` `Qadam\Catalog\Module` va `Qadam\Plans\Module` klasslari mavjud bo'lsa avtomatik ulaydi.
- Test runner: `backend/tests/**/*Test.php` — `Qadam\Tests\TestCase` dan meros, `test*` metodlar; har metod uchun toza in-memory SQLite + **hamma** migratsiyalar (002, 003 ham). `$this->call($method, $path, $body)` to'liq App orqali (CSRF avtomatik). Mustaqil `backend/tests/<Modul>/run.php` ham alohida jarayonda ishga tushiriladi va natijaga qo'shiladi.
- `rate_limits` ustuni kontraktdagidek `key` (SQL da backtick bilan: `` `key` ``).

## Cheklov
- `users.id INTEGER PRIMARY KEY` — SQLite'da avtomatik; MySQL 8 uchun `AUTO_INCREMENT` kerak bo'ladi (README da yozilgan).
- C bo'limi (BE-2/BE-3 ni `backend/integration` ga yig'ish) foydalanuvchi ko'rsatmasiga ko'ra hozircha qilinmadi: boshqa BE vazifalariga tegilmaydi.

2026-12-06 16:20 — [S-c41c, BE-1 integrator (T1) ni BE-1 sessiyasi oflayn bo'lgani uchun o'zi bajardi] `backend/integration` yig'ildi: `docs/backend-split` + `feat/be-core` + `feat/be-catalog` (c2dd7e1) + `feat/be-plans` (squash, `logo-animatsiya/` tarixi kirmagan) + `origin/main` (PR #3).
- AppTest qizil testi tuzatildi (`testHealthCatalogLoadedFollowsTheImport`); `/api/health` `catalog.loaded` = `Catalog\Module::isLoaded()` (import markeri bo'yicha, jadval yo'q bo'lsa ham yiqilmaydi). `isLoaded()` drayverdan mustaqil (sqlite_master olib tashlandi).
- Xavfsizlik: JSON bo'lmagan body → 415; ro'yxatdan o'tish 20/soat/IP → 429; `X-Forwarded-Proto: https` → Secure cookie; dev-router shrift/svg/jpg/ico beradi (yangi frontend shriftlari); `SecurityTest` (5 test). Sessiya fiksatsiyasi, rehash, bir xil login xabari, body ≤256 KB, display_errors=0 — avvaldan bor edi, testlangan.
- `backend/bin/smoke.php` (41 qadam, toza bazada 0 chiqish kodi); §8 jadvali va MySQL 8 bandi `backend/README.md` da.
- Natijalar: `php backend/tests/run.php` 59 o'tdi (+Catalog va Plans runner'lari), `node --test backend/tests/Plans/ tests/` 36 o'tdi, barcha `backend/**/*.php` `php -l` toza.
- Eslatma BE-1 uchun: `feat/be-core` ga qaytsangiz, bu o'zgarishlarni `backend/integration` dan oling (Request.php, Auth/Module.php, Core/CoreModule.php, DevRouter.php, dev-router.php, AppTest/AuthTest/RequestTest/DevRouterTest, SecurityTest) — ikkala branchda parallel tahrir qilmang.

### Qoralama PR matni (backend/integration → main)
**Qadam backend (PHP) — Core + Auth + Katalog + Profil/Tekshiruv/Reja/Import**
Ixtiyoriy PHP qatlam statik saytning ustida: hisoblar, serverda saqlash, katalog va reja API. `/api/health` javob bermasa frontend avvalgidek `localStorage` rejimida ishlaydi.
- **Core/Auth (BE-1):** router, CSRF, sessiya, rate limit, health, register/login/logout/me; JSON-only (415), 256 KB (413), sign-up throttling.
- **Katalog (BE-2):** `akademik_litseylar_uz.json` → 69 litsey / 259 dastur + 4 demo; `view=summary|full`, filtr/sikl paritet fixture'lari (`data.js` manba).
- **Plans (BE-3):** Evaluator/Deadlines/PlanBuilder (`logic.js` porti, 51 holatli paritet), profil, rejalar, belgilar, shaxsiy muddat, `qadam.demo.v1` importi, `api.js` klienti.
- **Ishga tushirish:** `php backend/bin/migrate.php && php backend/bin/import-catalog.php && php -S 127.0.0.1:8080 -t . backend/dev-router.php`; tekshiruv: `php backend/bin/smoke.php --base=http://127.0.0.1:8080`.
- **Testlar:** `php backend/tests/run.php` (59 + 2 runner), `node --test backend/tests/Plans/ tests/` (36), `php -l`.
- **Qabul (§8):** `backend/README.md` «Acceptance check» jadvali — hammasi ✔ (frontend ulash — alohida: `feat/wire-backend`, `tasks/AI-3_BACKEND_WIRING.md`).
- **Cheklovlar:** SQLite (MySQL 8 — README bandi, sinalmagan); Vercel statik hostida backend yo'q → sayt localStorage rejimida qoladi; rasmiy ariza holati `not-integrated`.
