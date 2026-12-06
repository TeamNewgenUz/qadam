# Qadam backend (PHP)

Optional layer on top of the static site: accounts, server-side storage, catalog and plan API. If `/api/health` does not answer, the frontend keeps working in browser-only mode. Contract: [`docs/06_BACKEND_CONTRACT.md`](../docs/06_BACKEND_CONTRACT.md).

PHP 8.1+, no Composer, no framework. Extensions: `pdo_sqlite`, `json`, `mbstring`.

## Run (from the repository root)

```bash
php backend/bin/migrate.php
```

```bash
php -S 127.0.0.1:8080 -t . backend/dev-router.php
```

Open http://127.0.0.1:8080 — the site and `/api/*` share one origin (no CORS). The dev router serves only `.html .js .css .json .png .webp` files; `backend/`, `docs/`, `tasks/`, `tests/`, dotfiles (`.git`, `.env`) and other extensions return 404.

The catalog (BE-2) is loaded with `php backend/bin/import-catalog.php` after migrating (re-running is safe and does not touch user plans). `/api/health` reports `catalog.loaded: true` only after a completed import.

Quick end-to-end check of a running server (creates `smoke-*@example.test` accounts):

```bash
php backend/bin/smoke.php --base=http://127.0.0.1:8080     # ✔/✖ per step, exit 1 on any failure
```

## Tests

```bash
php backend/tests/run.php
```

Runs every `backend/tests/**/*Test.php` (classes extending `Qadam\Tests\TestCase`, methods `test*`), each method on a fresh in-memory SQLite with **all** migrations applied, then any standalone module runner `backend/tests/<Module>/run.php` as a separate process. Exit code 0 = green. Filter: `php backend/tests/run.php AuthTest`.

## Settings

Defaults are in `backend/config.php`. Override in `backend/config.local.php` (gitignored), which returns an array:

```php
<?php return ['db.dsn' => 'sqlite:/var/lib/qadam/qadam.sqlite', 'env' => 'production'];
```

| Key | Default |
|---|---|
| `db.dsn`, `db.user`, `db.password` | `sqlite:backend/storage/qadam.sqlite` |
| `log.dir` | `backend/storage/logs` |
| `session.name` | `qadam_sid` |
| `request.max_body` | 262144 (256 KB) |
| `auth.password_min` | 10 |
| `auth.login_max_attempts` / `auth.login_window` | 5 / 900 s |
| `auth.register_max` / `auth.register_window` | 20 / 3600 s per IP |

`backend/storage/` (database, logs) is gitignored.

## Endpoints (BE-1)

| Method and path | Body → `data` | Errors |
|---|---|---|
| `GET /api/health` | → `{status:"ok", time, db, catalog:{loaded}}` | — |
| `GET /api/auth/csrf` | → `{token}` | — |
| `POST /api/auth/register` | `{email, password (≥10), name?}` → `{user}` **201**, signs in | 409 `conflict`, 422 `validation_failed` (`details` per field), 429 `rate_limited` (20 sign-ups/hour/IP) |
| `POST /api/auth/login` | `{email, password}` → `{user}` | 401 `unauthorized` (same message for unknown email and wrong password), 422, 429 `rate_limited` + `Retry-After` |
| `POST /api/auth/logout` | → `{}` | — |
| `GET /api/auth/me` | → `{user}` | 401 |

`user` = `{id, email, name}`. Success: `{"data": …, "meta"?: …}`. Error: `{"error": {"code", "message" (Russian), "details"?}}`. Unknown route 404 `not_found`; wrong method 405 `method_not_allowed` + `Allow`; bad JSON 400 `bad_request`; a body that is not `application/json` 415 `unsupported_media_type`; body over 256 KB 413 `payload_too_large`; uncaught error 500 `server_error` (details only in `backend/storage/logs/app.log`).

## curl

```bash
B=http://127.0.0.1:8080; J=/tmp/qadam.cookies
T=$(curl -s -c $J -b $J $B/api/auth/csrf | php -r 'echo json_decode(stream_get_contents(STDIN))->data->token;')
curl -s -c $J -b $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' \
  -d '{"email":"ali@example.uz","password":"correct-horse-9","name":"Ali"}' $B/api/auth/register
curl -s -c $J -b $J $B/api/auth/me
curl -s -c $J -b $J -H "X-CSRF-Token: $T" -X POST $B/api/auth/logout
```

## Security notes

- Passwords: `password_hash(PASSWORD_DEFAULT)`, rehashed on login when the algorithm changes; never logged or returned. Unknown emails still run `password_verify` against a dummy hash (no timing hint).
- Session cookie `qadam_sid`: `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS (also when a proxy sends `X-Forwarded-Proto: https`), strict mode; id regenerated on login; started only when needed.
- Only JSON bodies reach handlers (`Content-Type: application/json`, else 415), so a cross-site HTML form cannot post; bodies are capped at 256 KB (413).
- Sign-ups are throttled per IP (20/hour) next to the login limit. Registration answers 409 for a taken e-mail (contract §6); that is the one place an e-mail's existence is visible, hence the throttle. Login answers identically for unknown e-mail and wrong password.
- CSRF: every POST/PUT/PATCH/DELETE needs `X-CSRF-Token` from `GET /api/auth/csrf` (`hash_equals`), else 403 `csrf_failed`. The token survives login, so a client may cache it.
- Login limit: 5 failed attempts per (IP + email) per 15 minutes; keys stored as SHA-256 hashes; success clears the counter.
- All SQL uses prepared statements. JSON out with `JSON_UNESCAPED_UNICODE`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`.

## For module authors (BE-2, BE-3)

```php
namespace Qadam\Core;
interface Module { public static function routes(): array; }          // [[method, '/api/x/{id}', fn(Request $r): Response], …]
Request:  method(), path(), query($k, $default), header($name), json() /* null for empty body; 400/413 via HttpException */,
          param($name) /* URL-decoded */, user(): ?array /* ['id','email','name'] */, ip(), isSecure()
Response: json(array $body, int $status = 200)   // sends $body AS IS: pass the full {"data": …} envelope
          data(mixed $data, ?array $meta = null, int $status = 200)   // builds {"data", "meta"?}
          error(string $code, string $message, int $status, array $details = [])
          withHeader($name, $value)
HttpException(string $errorCode, string $message, int $status, array $details = [], array $headers = [])  // throw from handlers
Db::pdo(): \PDO      Db::setPdo(?\PDO) /* tests */      Config::get($key, $default)      Clock::now() / Clock::iso() / Clock::freeze()
Qadam\Auth\Auth::require(Request $r): array            // user or 401 unauthorized
```

`Qadam\Catalog\Module` and `Qadam\Plans\Module` are registered automatically by `App::modules()` when the classes exist. CSRF and the signed-in user are handled before your handler runs.

## AI assistant (OpenAI / Groq)

Optional: `cp .env.example .env` in the repository root and set `OPENAI_API_KEY` and/or `GROQ_API_KEY` (also `AI_PROVIDER`, `OPENAI_MODEL`, `GROQ_MODEL`). `.env` is gitignored and never served; `config.local.php` (`ai.openai.key`, `ai.groq.key`) overrides it. Without a key `/api/ai/status` reports `enabled:false` and the site hides AI features. Details: [`docs/ai.md`](docs/ai.md), contract [`docs/07_AI_CONTRACT.md`](../docs/07_AI_CONTRACT.md).

## Acceptance check (docs/06 §8)

Run on a clean checkout of `backend/integration` (2026-12-06): `rm -rf backend/storage` → `migrate` → `import-catalog` → `php -S 127.0.0.1:8097 -t . backend/dev-router.php` → `php backend/bin/smoke.php --base=http://127.0.0.1:8097`. Result: **41 passed, 0 failed**; `php backend/tests/run.php` **59 passed** (+ Catalog and Plans module runners); `node --test backend/tests/Plans/ tests/` **36 passed**; `php -l` clean on every backend `.php`.

| § | Criterion | Command / check | Result |
|---|---|---|---|
| 1 | Cold start: health, catalog loaded | `migrate` → `import-catalog` → `GET /api/health` | ✔ 200, `db:true`, `catalog.loaded:true` |
| 2 | 69 lyceums / 259 programs | `GET /api/catalog/meta` | ✔ |
| 2 | `AL-01:3940000:ingliz-tili` quota 52; next cycle `null` + `previousQuota` | `GET /api/catalog/programs/…?cycle=2027/2028` | ✔ |
| 2 | Quota `0` kept, `null` stays `null`; same code at two institutions → different ids | `php backend/tests/Catalog/run.php` (snapshot of `data.js`) | ✔ |
| 2 | Apostrophe search (`o'` `oʻ` `o‘` `o’` `oʼ`) | smoke + 30 filter parity cases | ✔ |
| 2 | Demo cards `dataMode:"demo"` | `GET /api/catalog/institutions?mode=demo` → 4 | ✔ |
| 3 | register → login → me → logout | smoke §3 | ✔ |
| 3 | POST without CSRF token → 403 | smoke §2, `AuthTest` | ✔ |
| 3 | 6th failed login → 429 + `Retry-After` | smoke §7, `AuthTest::testRateLimitSixthAttemptIs429` | ✔ |
| 3 | Password/hash never in responses or logs | smoke §3, `SecurityTest::testNoSecretsInResponsesOrStorage` | ✔ |
| 3 | Anonymous `GET /api/plans` 401, `POST /api/evaluate` open | smoke §2 | ✔ |
| 3 | Uncaught error → 500 `server_error`, no internals | `AppTest::testUncaughtErrorIs500WithoutDetails` | ✔ |
| 3 | `/backend/*`, `/.git/*`, `/tasks/*`, `/.env`, `*.sqlite` not served; `/akademik_litseylar_uz.json`, `/index.html` served | smoke §2, `DevRouterTest` | ✔ |
| 4 | evaluate = JS result (51 fixture cases); marks survive re-saving, no duplicates | `php backend/tests/Plans/run.php`, smoke §4 | ✔ |
| 4 | Another user's plan → 404 (not 403) | smoke §6 | ✔ |
| 5 | `qadam.demo.v1` import, second import adds nothing | smoke §5 | ✔ |
| 6 | Test suite and lint | `php backend/tests/run.php`; `php -l` | ✔ |
| 7 | Frontend over `api.js`, offline fallback | AI-3 task `tasks/AI-3_BACKEND_WIRING.md` (branch `feat/wire-backend`) | not part of this branch |

## MySQL 8 instead of SQLite

Not tested. To move: set `db.dsn`/`db.user`/`db.password` in `config.local.php` (`mysql:host=…;dbname=…;charset=utf8mb4`). All SQL is prepared and portable (no `INSERT OR REPLACE`, no `sqlite_master`; the backticked `` `key` `` columns are valid in both). Changes needed: `001_core.sql` `users.id INTEGER NOT NULL PRIMARY KEY` → add `AUTO_INCREMENT`; `002_catalog.sql` `payload TEXT` → `MEDIUMTEXT` (a full card with its programs can exceed MySQL's 64 KB `TEXT`); `Core\Db` enables `PRAGMA foreign_keys` for SQLite only. Keys are `VARCHAR(≤191)` so they index under utf8mb4.

## Limitations

- SQLite is the supported database (see "MySQL 8 instead of SQLite" for a move).
- Login attempts are limited per (IP + e-mail): one IP can still try many different e-mails; sign-ups are limited per IP.
- bcrypt uses only the first 72 bytes of a password.
