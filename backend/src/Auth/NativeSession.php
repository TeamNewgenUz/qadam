<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\Config;

/**
 * PHP session, cookie "qadam_sid": HttpOnly, SameSite=Lax, Secure over HTTPS.
 * Started lazily: anonymous reads without a cookie never create a session (no cookie for plain catalog browsing).
 */
final class NativeSession implements SessionStore
{
    private bool $started = false;

    public function __construct(private bool $secure) {}

    private function start(bool $create): bool
    {
        if ($this->started) {
            return true;
        }
        $name = (string)Config::get('session.name', 'qadam_sid');
        if (!$create && !isset($_COOKIE[$name])) {
            return false;
        }
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.use_trans_sid', '0');
        session_name($name);
        session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $this->secure, 'httponly' => true, 'samesite' => 'Lax']);
        $this->started = session_start();
        return $this->started;
    }

    public function get(string $key): mixed
    {
        return $this->start(false) ? ($_SESSION[$key] ?? null) : null;
    }

    public function set(string $key, mixed $value): void
    {
        $this->start(true);
        $_SESSION[$key] = $value;
    }

    public function remove(string $key): void
    {
        if ($this->start(false)) {
            unset($_SESSION[$key]);
        }
    }

    public function regenerate(): void
    {
        $this->start(true);
        session_regenerate_id(true);
    }

    public function destroy(): void
    {
        if (!$this->start(false)) {
            return;
        }
        $_SESSION = [];
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 3600, 'path' => $params['path'], 'secure' => $params['secure'],
            'httponly' => true, 'samesite' => 'Lax',
        ]);
        session_destroy();
        $this->started = false;
    }

    public function id(): string
    {
        return $this->started ? (string)session_id() : '';
    }
}
