<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\Db;
use Qadam\Core\HttpException;
use Qadam\Core\Request;

/** Request-scoped auth state. App calls boot() once per request; modules use Auth::require($r) or $r->user(). */
final class Auth
{
    private static ?SessionStore $session = null;

    public static function boot(Request $request, SessionStore $session): void
    {
        self::$session = $session;
        $request->setUser(null);
        $uid = $session->get('uid');
        if (is_int($uid)) {
            $user = (new UserRepository(Db::pdo()))->findById($uid);
            if ($user === null) {
                $session->remove('uid');      // account gone: forget it
            }
            $request->setUser($user);
        }
    }

    public static function session(): SessionStore
    {
        if (self::$session === null) {
            throw new \LogicException('Auth::boot() was not called for this request');
        }
        return self::$session;
    }

    /** Signed-in user or HttpException 401 unauthorized. */
    public static function require(Request $request): array
    {
        $user = $request->user();
        if ($user === null) {
            throw new HttpException('unauthorized', 'Войдите в аккаунт.', 401);
        }
        return $user;
    }

    public static function signIn(Request $request, array $user): void
    {
        $session = self::session();
        $session->regenerate();
        $session->set('uid', (int)$user['id']);
        $request->setUser($user);
    }

    public static function signOut(Request $request): void
    {
        self::session()->destroy();
        $request->setUser(null);
    }
}
