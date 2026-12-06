<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\Config;
use Qadam\Core\Db;
use Qadam\Core\HttpException;
use Qadam\Core\Module as CoreModule;
use Qadam\Core\Request;
use Qadam\Core\Response;

/** /api/auth/*: csrf, register, login, logout, me (docs/06 §6, BE-1). */
final class Module implements CoreModule
{
    private const BAD_LOGIN = 'Неверный email или пароль.';
    private const MAX_PASSWORD = 1024;
    private static ?string $dummyHash = null;

    public static function routes(): array
    {
        return [
            ['GET', '/api/auth/csrf', static fn (Request $r): Response => Response::data(['token' => Csrf::token(Auth::session())])],
            ['POST', '/api/auth/register', [self::class, 'register']],
            ['POST', '/api/auth/login', [self::class, 'login']],
            ['POST', '/api/auth/logout', [self::class, 'logout']],
            ['GET', '/api/auth/me', static fn (Request $r): Response => Response::data(['user' => Auth::require($r)])],
        ];
    }

    public static function register(Request $r): Response
    {
        $body = self::object($r);
        // Throttle account creation per IP: keeps bulk sign-ups and 409-based e-mail probing slow.
        $signups = new RateLimiter(Db::pdo(), (int)Config::get('auth.register_max', 20), (int)Config::get('auth.register_window', 3600));
        $signupKey = RateLimiter::key('register', $r->ip());
        $wait = $signups->retryAfter($signupKey);
        if ($wait > 0) {
            throw new HttpException('rate_limited', 'Слишком много регистраций. Попробуйте позже.', 429, ['retryAfter' => $wait], ['Retry-After' => (string)$wait]);
        }
        $signups->hit($signupKey);
        $errors = [];
        $email = self::email($body['email'] ?? null);
        if ($email === null) {
            $errors['email'] = 'Укажите корректный email.';
        }
        $password = $body['password'] ?? null;
        $min = (int)Config::get('auth.password_min', 10);
        if (!is_string($password) || mb_strlen($password) < $min) {
            $errors['password'] = 'Пароль должен быть не короче ' . $min . ' символов.';
        } elseif (strlen($password) > self::MAX_PASSWORD) {
            $errors['password'] = 'Пароль слишком длинный.';
        }
        $name = $body['name'] ?? null;
        if ($name !== null && !is_string($name)) {
            $errors['name'] = 'Имя должно быть строкой.';
        } elseif (is_string($name)) {
            $name = trim($name);
            if (mb_strlen($name) > 100) {
                $errors['name'] = 'Имя не длиннее 100 символов.';
            }
            $name = $name === '' ? null : $name;
        }
        if ($errors !== []) {
            throw new HttpException('validation_failed', 'Проверьте поля формы.', 422, $errors);
        }

        $users = new UserRepository(Db::pdo());
        if ($users->findByEmail($email) !== null) {
            throw self::conflict();
        }
        try {
            $user = $users->create($email, $name, password_hash($password, PASSWORD_DEFAULT));
        } catch (\PDOException $e) {
            if ($users->findByEmail($email) !== null) {   // lost a race with the same email
                throw self::conflict();
            }
            throw $e;
        }
        Auth::signIn($r, $user);
        return Response::data(['user' => $user], null, 201);
    }

    public static function login(Request $r): Response
    {
        $body = self::object($r);
        $email = self::email($body['email'] ?? null);
        $password = $body['password'] ?? null;
        if (!is_string($body['email'] ?? null) || !is_string($password)) {
            throw new HttpException('validation_failed', 'Укажите email и пароль.', 422,
                array_filter(['email' => is_string($body['email'] ?? null) ? null : 'Обязательное поле.', 'password' => is_string($password) ? null : 'Обязательное поле.']));
        }

        $pdo = Db::pdo();
        $limiter = new RateLimiter($pdo, (int)Config::get('auth.login_max_attempts', 5), (int)Config::get('auth.login_window', 900));
        $key = RateLimiter::key('login', $r->ip(), $email ?? mb_strtolower(trim((string)$body['email'])));
        $wait = $limiter->retryAfter($key);
        if ($wait > 0) {
            throw new HttpException('rate_limited', 'Слишком много попыток входа. Попробуйте позже.', 429, ['retryAfter' => $wait], ['Retry-After' => (string)$wait]);
        }

        $users = new UserRepository($pdo);
        $row = $email === null || strlen($password) > self::MAX_PASSWORD ? null : $users->findByEmail($email);
        // Same password_verify cost whether or not the account exists (no user enumeration by timing).
        $ok = password_verify(substr($password, 0, self::MAX_PASSWORD), $row['password_hash'] ?? self::dummyHash()) && $row !== null;
        if (!$ok) {
            $limiter->hit($key);
            throw new HttpException('unauthorized', self::BAD_LOGIN, 401);
        }

        $limiter->clear($key);
        $id = (int)$row['id'];
        if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
            $users->updateHash($id, password_hash($password, PASSWORD_DEFAULT));
        }
        $users->touchLogin($id);
        $user = UserRepository::publicUser($row);
        Auth::signIn($r, $user);
        return Response::data(['user' => $user]);
    }

    public static function logout(Request $r): Response
    {
        Auth::signOut($r);
        return Response::data(new \stdClass());
    }

    private static function object(Request $r): array
    {
        $body = $r->json();
        if (!is_array($body) || array_is_list($body) && $body !== []) {
            throw new HttpException('bad_request', 'Ожидается JSON-объект.', 400);
        }
        return $body;
    }

    /** trim + lower-case + FILTER_VALIDATE_EMAIL; null if invalid. */
    public static function email(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $email = mb_strtolower(trim($value));
        return strlen($email) <= 191 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false ? $email : null;
    }

    private static function conflict(): HttpException
    {
        return new HttpException('conflict', 'Аккаунт с таким email уже существует.', 409);
    }

    private static function dummyHash(): string
    {
        return self::$dummyHash ??= password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
    }
}
