<?php
declare(strict_types=1);

namespace Qadam\Core;

/**
 * Sessiya: brauzerda PHP native sessiya (cookie qadam_sid, HttpOnly, SameSite=Lax, HTTPS'da Secure);
 * testlarda xotiradagi massiv (Session::useArray()). Sessiya dangasa ochiladi: faqat cookie bo'lsa yoki yozish kerak bo'lsa.
 */
final class Session
{
    private static bool $native = true;
    private static array $memory = [];
    private static bool $memoryActive = false;
    private static int $memoryRegenerations = 0;

    public static function useArray(): void
    {
        self::$native = false;
        self::$memory = [];
        self::$memoryActive = false;
        self::$memoryRegenerations = 0;
    }

    /** Cookie bo'lsa mavjud sessiyani ochadi (yozmasdan). */
    public static function resume(Request $request): void
    {
        if (self::$native) {
            $name = (string) Config::get('session.name', 'qadam_sid');
            if (isset($_COOKIE[$name]) && preg_match('/^[A-Za-z0-9,-]{20,128}$/', (string) $_COOKIE[$name])) {
                self::start($request);
            }
        }
    }

    public static function start(?Request $request = null): void
    {
        if (!self::$native) {
            self::$memoryActive = true;
            return;
        }
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        session_name((string) Config::get('session.name', 'qadam_sid'));
        session_set_cookie_params([
            'lifetime' => (int) Config::get('session.lifetime', 0),
            'path' => '/',
            'secure' => $request?->isHttps() ?? false,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        session_start();
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        if (!self::$native) {
            return self::$memoryActive ? (self::$memory[$key] ?? $default) : $default;
        }
        return session_status() === PHP_SESSION_ACTIVE ? ($_SESSION[$key] ?? $default) : $default;
    }

    public static function set(string $key, mixed $value, ?Request $request = null): void
    {
        self::start($request);
        if (!self::$native) {
            self::$memory[$key] = $value;
            return;
        }
        $_SESSION[$key] = $value;
    }

    public static function remove(string $key): void
    {
        if (!self::$native) {
            unset(self::$memory[$key]);
            return;
        }
        if (session_status() === PHP_SESSION_ACTIVE) {
            unset($_SESSION[$key]);
        }
    }

    /** Login'da: sessiya fiksatsiyasiga qarshi yangi ID (ma'lumot saqlanadi). */
    public static function regenerate(?Request $request = null): void
    {
        self::start($request);
        if (!self::$native) {
            self::$memoryRegenerations++;
            return;
        }
        session_regenerate_id(true);
    }

    public static function destroy(): void
    {
        if (!self::$native) {
            self::$memory = [];
            self::$memoryActive = false;
            return;
        }
        if (session_status() !== PHP_SESSION_ACTIVE) {
            return;
        }
        $_SESSION = [];
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 3600, 'path' => $params['path'], 'secure' => $params['secure'],
            'httponly' => true, 'samesite' => 'Lax',
        ]);
        session_destroy();
    }

    /** Testlar uchun: xotira rejimida necha marta ID yangilangan. */
    public static function regenerations(): int
    {
        return self::$memoryRegenerations;
    }
}
