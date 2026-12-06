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
