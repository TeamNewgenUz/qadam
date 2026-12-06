<?php
declare(strict_types=1);

namespace Qadam\Core;

/** Current time in one place so tests can freeze it. */
final class Clock
{
    private static ?int $frozen = null;

    public static function now(): int
    {
        return self::$frozen ?? time();
    }

    /** ISO-8601 UTC, e.g. 2026-12-06T10:00:00Z */
    public static function iso(?int $ts = null): string
    {
        return gmdate('Y-m-d\TH:i:s\Z', $ts ?? self::now());
    }

    public static function freeze(?int $ts): void
    {
        self::$frozen = $ts;
    }
}
