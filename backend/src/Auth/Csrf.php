<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\HttpException;
use Qadam\Core\Request;

/** Per-session token. POST/PUT/PATCH/DELETE must send it in X-CSRF-Token. Kept across login so a cached token stays valid. */
final class Csrf
{
    public const UNSAFE = ['POST', 'PUT', 'PATCH', 'DELETE'];

    public static function token(SessionStore $session): string
    {
        $token = $session->get('csrf');
        if (!is_string($token) || strlen($token) !== 64) {
            $token = bin2hex(random_bytes(32));
            $session->set('csrf', $token);
        }
        return $token;
    }

    public static function verify(Request $request, SessionStore $session): void
    {
        if (!in_array($request->method(), self::UNSAFE, true)) {
            return;
        }
        $expected = $session->get('csrf');
        $sent = $request->header('X-CSRF-Token');
        if (!is_string($expected) || $expected === '' || !is_string($sent) || !hash_equals($expected, $sent)) {
            throw new HttpException('csrf_failed', 'Сессия устарела. Обновите страницу и попробуйте снова.', 403);
        }
    }
}
