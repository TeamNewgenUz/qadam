<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * logic.js bilan bir xil natija berish uchun kichik yordamchilar (JS semantikasi).
 * DB va HTTP'ga bog'liq emas.
 */
final class Js
{
    /** JS `blank(v)`: undefined / null / ''. */
    public static function blank(mixed $v): bool
    {
        return $v === null || $v === '';
    }

    /** JS truthiness (faqat JSON'dan keladigan turlar uchun). */
    public static function truthy(mixed $v): bool
    {
        if ($v === null || $v === false || $v === 0 || $v === 0.0 || $v === '') {
            return false;
        }
        return true;
    }

    /** JS `a || b`. */
    public static function or(mixed $a, mixed $b): mixed
    {
        return self::truthy($a) ? $a : $b;
    }

    /** JS `String(v)` (skalyarlar uchun). */
    public static function str(mixed $v): string
    {
        if (is_bool($v)) {
            return $v ? 'true' : 'false';
        }
        if (is_scalar($v)) {
            return (string)$v;
        }
        return $v === null ? 'null' : '[object]';
    }

    /** `^\d{4}-\d{2}-\d{2}$` (kalendar tekshiruvisiz — logic.js dagi isISO kabi). */
    public static function isIso(mixed $d): bool
    {
        return is_string($d) && preg_match('/^\d{4}-\d{2}-\d{2}\z/', $d) === 1;
    }

    /** `key in object && value` (JS: obj && obj[key] ... ). */
    public static function get(mixed $arr, string $key, mixed $default = null): mixed
    {
        return is_array($arr) && array_key_exists($key, $arr) ? $arr[$key] : $default;
    }

    /** Obyektni (assotsiativ massiv) yuzaki nusxalaydi; boshqa tur -> []. */
    public static function shallowCopy(mixed $o): array
    {
        return is_array($o) ? $o : [];
    }

    /** JS Math.round (musbat sonlar uchun yarim yuqoriga). */
    public static function round(float $x): int
    {
        return (int)floor($x + 0.5);
    }
}
