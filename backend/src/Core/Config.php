<?php
declare(strict_types=1);

namespace Qadam\Core;

/** Config::get('db.dsn'). Values: backend/config.php, overridden by backend/config.local.php (gitignored). */
final class Config
{
    /** @var array<string, mixed>|null */
    private static ?array $values = null;

    public static function get(string $key, mixed $default = null): mixed
    {
        $values = self::load();
        return array_key_exists($key, $values) ? $values[$key] : $default;
    }

    /** Tests: replace or extend values for this process. */
    public static function override(array $values): void
    {
        self::$values = array_merge(self::load(), $values);
    }

    public static function reset(): void
    {
        self::$values = null;
    }

    private static function load(): array
    {
        if (self::$values === null) {
            $base = dirname(__DIR__, 2);
            $values = require $base . '/config.php';
            $local = $base . '/config.local.php';
            if (is_file($local)) {
                $values = array_merge($values, (array)require $local);
            }
            self::$values = $values;
        }
        return self::$values;
    }
}
