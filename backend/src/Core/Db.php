<?php
declare(strict_types=1);

namespace Qadam\Core;

final class Db
{
    private static ?\PDO $pdo = null;

    /** Shared connection: ERRMODE_EXCEPTION, assoc fetch, real prepared statements; SQLite gets foreign_keys=ON. */
    public static function pdo(): \PDO
    {
        if (self::$pdo === null) {
            self::$pdo = self::connect((string)Config::get('db.dsn'), Config::get('db.user'), Config::get('db.password'));
        }
        return self::$pdo;
    }

    public static function connect(string $dsn, ?string $user = null, ?string $password = null): \PDO
    {
        if (str_starts_with($dsn, 'sqlite:') && $dsn !== 'sqlite::memory:') {
            $dir = dirname(substr($dsn, 7));
            if (!is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
        }
        $pdo = new \PDO($dsn, $user, $password, [
            \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
            \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
            \PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        if ($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
            $pdo->exec('PRAGMA foreign_keys = ON');
        }
        return $pdo;
    }

    /** Tests: use this connection (e.g. in-memory SQLite) instead of the configured one; null resets. */
    public static function setPdo(?\PDO $pdo): void
    {
        self::$pdo = $pdo;
    }
}
