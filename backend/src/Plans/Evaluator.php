<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * Profil bilan talablarni solishtirish — logic.js: evaluate() ning PHP nusxasi.
 * Natija statuslari: done / needed / unknown. Matnlar (reason) logic.js bilan so'zma-so'z bir xil (rus tilida).
 */
final class Evaluator
{
    public const DONE = 'done';
    public const NEEDED = 'needed';
    public const UNKNOWN = 'unknown';

    public const GRADES = ['grade4', 'grade9', 'grade11', 'graduate'];
    public const YESNO = ['yes', 'no'];
    public const PROFILE_KEYS = ['grade', 'schoolRecord', 'photo', 'certificate'];
    public const CONFIRMED = ['official', 'media'];

    private const FIELD_LABEL = [
        'grade' => 'уровень образования', 'schoolRecord' => 'документ об образовании',
        'photo' => 'фото', 'certificate' => 'сертификат',
    ];
    private const VALUE_LABEL = [
        'grade4' => 'окончен 4-й класс', 'grade9' => 'окончен 9-й класс', 'grade11' => 'окончен 11-й класс',
        'graduate' => 'окончен лицей или колледж', 'yes' => 'готово', 'no' => 'пока нет',
    ];

    /** Profil maydoni: yangi kalit `grade`; eski `education` ham o'qiladi. */
    public static function profileValue(mixed $profile, string $field): mixed
    {
        if (!is_array($profile)) {
            return null;
        }
        $v = $profile[$field] ?? null;
        if (Js::blank($v) && $field === 'grade') {
            $v = $profile['education'] ?? null;
        }
        return $v;
    }

    /** Hech bir profil maydoni to'ldirilmagan (yoki profil null) bo'lsa true. */
    public static function isEmptyProfile(mixed $profile): bool
    {
        foreach (self::PROFILE_KEYS as $k) {
            if (!Js::blank(self::profileValue($profile, $k))) {
                return false;
            }
        }
        return true;
    }

    /**
     * evaluate(dastur | muassasa kartasi, profil) -> [{...talab maydonlari, status, reasonCode, reason, source}]
     * 'info' talablar baholanmaydi. Bo'sh/null profil — xato emas, hammasi unknown.
     */
    public static function evaluate(mixed $subject, mixed $profile): array
    {
        if (!is_array($subject) || !isset($subject['requirements']) || !is_array($subject['requirements'])) {
            return [];
        }
        $cycle = self::cycleOf($subject);
        $out = [];
        foreach ($subject['requirements'] as $r) {
            if (!is_array($r) || (($r['kind'] ?? null) === 'info')) {
                continue;
            }
            $out[] = self::evaluateOne($cycle, $r, $profile);
        }
        return $out;
    }

    /** @return array{done:int,needed:int,unknown:int,total:int,emptyProfile:?bool} */
    public static function summarize(array $results, ?array $profileArg = null, bool $withProfile = false): array
    {
        $s = ['done' => 0, 'needed' => 0, 'unknown' => 0, 'total' => 0,
            'emptyProfile' => $withProfile ? self::isEmptyProfile($profileArg) : null];
        foreach ($results as $r) {
            $s[$r['status']]++;
            $s['total']++;
        }
        return $s;
    }

    /** Talabning manbasi: {label,url,year,confidence} yoki null. */
    public static function srcOf(array $req): ?array
    {
        $s = $req['source'] ?? null;
        if (!Js::truthy($s) || !is_array($s)) {
            return null;
        }
        return [
            'label' => Js::or($s['label'] ?? null, null),
            'url' => Js::or($s['url'] ?? null, null),
            'year' => Js::or($s['year'] ?? null, null),
            'confidence' => Js::or($s['confidence'] ?? null, $req['confidence'] ?? null),
        ];
    }

    private static function where(array $req): string
    {
        $label = is_array($req['source'] ?? null) ? ($req['source']['label'] ?? null) : null;
        return Js::truthy($label) ? ' Источник: ' . $label . '.' : '';
    }

    private static function cycleOf(array $subject): ?string
    {
        if (Js::truthy($subject['admissionCycle'] ?? null)) {
            return (string)$subject['admissionCycle'];
        }
        $p = $subject['programs'][0] ?? null;
        return is_array($p) && Js::truthy($p['admissionCycle'] ?? null) ? (string)$p['admissionCycle'] : null;
    }

    private static function valueText(mixed $v): string
    {
        return is_string($v) && isset(self::VALUE_LABEL[$v]) ? self::VALUE_LABEL[$v] : Js::str($v);
    }

    private static function result(array $req, string $status, string $code, string $reason): array
    {
        $out = $req;                         // kontrakt: asl talab maydonlari saqlanadi
        $out['status'] = $status;
        $out['reasonCode'] = $code;
        $out['reason'] = $reason;
        $out['source'] = self::srcOf($req);
        return $out;
    }

    private static function evaluateOne(?string $cycle, array $req, mixed $profile): array
    {
        $sc = $req['scope']['cycles'] ?? ['*'];
        if (!is_array($sc)) {
            $sc = ['*'];
        }
        if (Js::truthy($cycle) && !in_array('*', $sc, true) && !in_array($cycle, $sc, true)) {
            return self::result($req, self::UNKNOWN, 'not-applicable',
                'Это условие не подтверждено для цикла ' . $cycle . ': проверьте правило в официальном источнике.' . self::where($req));
        }
        // eski kartochkalarda confidence yo'q -> tasdiqlangan; aniq mavjud lekin official/media emas -> baholanmaydi
        if (array_key_exists('confidence', $req) && !in_array($req['confidence'], self::CONFIRMED, true)) {
            return self::result($req, self::UNKNOWN, 'unverified-rule',
                'Условие не подтверждено (unverified): проверьте его в официальном источнике.' . self::where($req));
        }
        $field = $req['field'] ?? null;
        if (($req['kind'] ?? null) === 'action' || !Js::truthy($field)) {
            return self::result($req, self::UNKNOWN, 'no-profile-field',
                'В профиле нет поля для этого действия — отметьте выполнение вручную.' . self::where($req));
        }
        $field = (string)$field;
        $label = self::FIELD_LABEL[$field] ?? $field;
        $v = self::profileValue($profile, $field);
        if (Js::blank($v)) {
            return self::result($req, self::UNKNOWN, 'profile-missing', 'В профиле не указано «' . $label . '» — заполните профиль.');
        }
        $valid = $field === 'grade' ? in_array($v, self::GRADES, true) : in_array($v, self::YESNO, true);
        if (!$valid) {
            return self::result($req, self::UNKNOWN, 'profile-invalid',
                'Значение «' . $label . '» в профиле не распознано (' . Js::str($v) . ') — выберите заново.');
        }
        $accepted = is_array($req['accepted'] ?? null) ? $req['accepted'] : [];
        if (in_array($v, $accepted, true)) {
            return self::result($req, self::DONE, 'match', 'Профиль подходит: ' . $label . ' — ' . self::valueText($v) . '.');
        }
        $unclear = $req['unclear'] ?? null;
        if (Js::truthy($unclear) && is_array($unclear) && in_array($v, $unclear, true)) {
            return self::result($req, self::UNKNOWN, 'value-unclear',
                'Неясно, подходит ли значение «' . self::valueText($v) . '» для этого условия: уточните в официальном источнике.' . self::where($req));
        }
        if (Js::truthy($req['optional'] ?? null)) {
            return self::result($req, self::UNKNOWN, 'optional-not-held',
                'Необязательное условие: можно подавать и без него, задачей оно не считается.' . self::where($req));
        }
        $cond = Js::truthy($req['conditional'] ?? null) ? ' (условие действует только при определённом способе регистрации)' : '';
        return self::result($req, self::NEEDED, 'mismatch',
            'Нужно выполнить: «' . $label . '» — подходит: ' . implode(' / ', array_map([self::class, 'valueText'], $accepted))
            . $cond . '; в профиле: ' . self::valueText($v) . '.' . self::where($req));
    }
}
