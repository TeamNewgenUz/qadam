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

When BE-2 lands, also run `php backend/bin/import-catalog.php` after migrating.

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

`backend/storage/` (database, logs) is gitignored.

## Endpoints (BE-1)

| Method and path | Body → `data` | Errors |
|---|---|---|
| `GET /api/health` | → `{status:"ok", time, db, catalog:{loaded}}` | — |
| `GET /api/auth/csrf` | → `{token}` | — |
| `POST /api/auth/register` | `{email, password (≥10), name?}` → `{user}` **201**, signs in | 409 `conflict`, 422 `validation_failed` (`details` per field) |
| `POST /api/auth/login` | `{email, password}` → `{user}` | 401 `unauthorized` (same message for unknown email and wrong password), 422, 429 `rate_limited` + `Retry-After` |
| `POST /api/auth/logout` | → `{}` | — |
| `GET /api/auth/me` | → `{user}` | 401 |

`user` = `{id, email, name}`. Success: `{"data": …, "meta"?: …}`. Error: `{"error": {"code", "message" (Russian), "details"?}}`. Unknown route 404 `not_found`; wrong method 405 `method_not_allowed` + `Allow`; bad JSON 400 `bad_request`; body over 256 KB 413 `payload_too_large`; uncaught error 500 `server_error` (details only in `backend/storage/logs/app.log`).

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
- Session cookie `qadam_sid`: `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS, strict mode; id regenerated on login; started only when needed.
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

## Limitations

- SQLite is the supported database. The DDL is plain SQL, but `users.id INTEGER PRIMARY KEY` relies on SQLite's automatic row id; MySQL 8 would need `AUTO_INCREMENT` on that column.
- bcrypt uses only the first 72 bytes of a password.
