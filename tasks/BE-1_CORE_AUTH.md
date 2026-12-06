# BE-1 · Core + Auth (PHP)

| | |
|---|---|
| **Rol** | Backend skeleti, router, DB, migratsiya, hisoblar, xavfsizlik, test-runner; **backend integratori** |
| **Branch** | `feat/be-core` (PR → `backend/integration`) |
| **Egalik** | `backend/public/index.php`, `backend/dev-router.php`, `backend/src/autoload.php`, `backend/src/Core/**`, `backend/src/Auth/**`, `backend/config.php`, `backend/bin/migrate.php`, `backend/migrations/001_core.sql`, `backend/tests/{run.php,TestCase.php,Core/**,Auth/**}`, `backend/README.md`, `.gitignore` |
| **Tegmang** | `backend/src/Catalog`, `backend/src/Plans` (BE-2/BE-3), frontend fayllari (faqat o'qing) |
| **Bog'liqlik** | Yo'q — **birinchi bo'lib** skeletni chiqaring; BE-2/BE-3 sizni kutadi |

## 0. O'qing (tartib bilan)
`START_BACKEND.md` → `docs/06_BACKEND_CONTRACT.md` (hammasi, ayniqsa §1–§4, §5 `001`, §6 BE-1 jadvali) → `docs/05_CONTRACT_FREEZE.md` (faqat javob shakllari uchun).

## 1. Ishga tushirish prompti
```
Sen BE-1 (backend core + auth, PHP). Repo: https://github.com/baxromovsalohiddin/qadam . START_BACKEND.md, docs/06_BACKEND_CONTRACT.md, so'ng tasks/BE-1_CORE_AUTH.md ni o'qi va bajar. Branch: feat/be-core. Birinchi vazifa — 30–40 daqiqada skelet (Router, Request, Response, Db, Config, Module, autoloader, migrate.php, test-runner, /api/health) va uni push qil: BE-2 va BE-3 shuni kutyapti. Faqat o'z fayllaringni tahrirla. ./sync.sh push ISHLATMA; git push -u origin feat/be-core. Frontend fayllariga tegma. Composer va tashqi paket yo'q.
```

## 2. Topshiriq

**A. Skelet (birinchi push — boshqalar shunga tayanadi)**
1. `backend/src/autoload.php` — `Qadam\X\Y` → `backend/src/X/Y.php`.
2. `Core\Request` (method, path, `query()`, `json()` — noto'g'ri JSON/≥256 KB → 400/413, `param()`, `header()`, `user()`), `Core\Response` (`json()`, `error()`, `send()`; `JSON_UNESCAPED_UNICODE`; `nosniff`), `Core\Router` (`{param}` + URL-decode; 404 / 405 + `Allow`), `Core\Module` interfeysi, `Core\Db::pdo()`, `Core\Config::get()` (`backend/config.php` defaultlari + `backend/config.local.php` ustidan yozish, **gitignore**).
3. `Core\ErrorHandler`: ushlanmagan xato → 500 `server_error` (tafsilot javobda yo'q, `backend/storage/logs/` ga yoziladi), `display_errors=0`.
4. `public/index.php` — front controller; `Catalog\Module` va `Plans\Module` **mavjud bo'lsa** avtomatik ro'yxatdan o'tkazadi (`class_exists`). `dev-router.php` — statik fayllarni (`.html .js .css .json .png .webp`) beradi, `/api/*` ni `public/index.php` ga yo'naltiradi, `backend/` va dotfayllarni **bermaydi** (404).
5. `bin/migrate.php` — `backend/migrations/NNN_*.sql` ni raqam tartibida, `schema_migrations` bo'yicha bir martadan, tranzaksiyada; qayta ishga tushirish xavfsiz. `migrations/001_core.sql` — kontraktdagi `users`, `rate_limits`, `schema_migrations`.
6. `tests/run.php` + `TestCase.php` (assertEquals/assertTrue/assertThrows/…; `backend/tests/**/*Test.php` ni topadi; har test uchun toza in-memory SQLite + migratsiya; chiqish kodi 0/1). `GET /api/health`.
7. `.gitignore`: `backend/storage/`, `backend/config.local.php`, `.env`, `*.sqlite`.
→ Commit `[BE-1] skelet` va **darhol push**; `tasks/status/BE-1.md` ga «skelet tayyor» + Core API ning haqiqiy imzolarini yozing.

**B. Auth** (`Qadam\Auth\Module` — `Core\Module`)
- `GET /api/auth/csrf`, `POST /api/auth/register|login|logout`, `GET /api/auth/me` (kontrakt §6). Email normallashtiriladi (trim, kichik harf, `FILTER_VALIDATE_EMAIL`), parol ≥ 10 belgi, `password_hash(PASSWORD_DEFAULT)`, `password_needs_rehash`. Sessiya: `session_regenerate_id(true)` login'da, cookie `HttpOnly; SameSite=Lax`, HTTPS'da `Secure`.
- CSRF middleware: POST/PUT/PATCH/DELETE da `X-CSRF-Token` (`hash_equals`), aks holda 403 `csrf_failed`. Auth middleware: `Request::user()` ni to'ldiradi; `Auth::require($r)` yordamchisi (BE-3 ishlatadi) — anonim bo'lsa 401.
- Rate limit (`rate_limits` jadvali): login 5 urinish / 15 daq / (IP + email) → 429 `rate_limited` + `Retry-After`. Login xabari «email yoki parol noto'g'ri» (qaysi biri ekanini oshkor qilmaydi); mavjud bo'lmagan email uchun ham `password_verify` vaqti taxminan teng (dummy hash).
- Parol/hash hech qachon javob yoki logda bo'lmasin.

**C. Integratsiya (BE-2 va BE-3 PR lari kelgach)**
- `backend/integration` branchini oching; BE-2/BE-3 PR larini kontrakt (`docs/06` §2 egalik, §6 yo'llar) bo'yicha tekshirib birlashtiring; migratsiya raqamlari to'qnashmasligini tekshiring.
- `docs/06` §8 qabul mezonlarini toza klon'dan bajaring (`rm -rf backend/storage` → migrate → import → server → curl ssenariylari) va natijani `backend/README.md` ga yozing. `backend/README.md`: ishga tushirish, endpointlar jadvali, `curl` namunalari, sozlamalar, xavfsizlik eslatmalari.
- Yakuniy qoralama PR `backend/integration` → `main` (nima ishlaydi, cheklovlar, buyruqlar). Merge — jamoa.

## 3. Topshirish tekshiruv ro'yxati
- [ ] Skelet push qilindi va `tasks/status/BE-1.md` da Core API imzolari yozildi (BE-2/BE-3 xabardor)
- [ ] `php -S 127.0.0.1:8080 -t . backend/dev-router.php` → `/` (index.html) va `/api/health` ishlaydi; `/akademik_litseylar_uz.json` ochiq (frontend uchun), lekin `/backend/*`, `/.git/*` va nuqta bilan boshlanadigan fayllar 404
- [ ] `migrate.php` takror ishga tushirilganda xato yo'q
- [ ] Auth: register/login/me/logout, takror email 409, validatsiya 422, CSRF 403, rate limit 429
- [ ] Ushlanmagan xato 500 — ichki tafsilotsiz; barcha xato javoblari kontrakt shaklida
- [ ] Testlar: Router (param, 404/405), Request.json, Db/migrator, Auth (yuqoridagi barcha holatlar), CSRF; `php backend/tests/run.php` yashil; `php -l` toza
- [ ] `backend/integration` yig'ildi, qabul mezonlari bajarildi, `backend/README.md` yozildi, qoralama PR ochildi
- [ ] `tasks/status/BE-1.md` yangilandi
