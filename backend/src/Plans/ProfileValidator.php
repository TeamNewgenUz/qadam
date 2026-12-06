<?php
declare(strict_types=1);

namespace Qadam\Plans;

/** Profil qiymatlarini tekshirish: grade ∈ grade4|grade9|grade11|graduate|''; qolganlari yes|no|''. */
final class ProfileValidator
{
    /**
     * @param array<string,mixed> $input  ortiqcha maydonlar e'tiborsiz; null va '' = ko'rsatilmagan
     * @return array{0: array<string,string>, 1: array<string,string>}  [toza profil, xatolar {maydon: kod}]
     */
    public static function validate(array $input, bool $legacyEducation = true): array
    {
        $clean = [];
        $errors = [];
        foreach (Evaluator::PROFILE_KEYS as $key) {
            $v = $input[$key] ?? null;
            if ($key === 'grade' && Js::blank($v) && $legacyEducation) {
                $v = $input['education'] ?? null;
            }
            if (Js::blank($v)) {
                $clean[$key] = '';
                continue;
            }
            $allowed = $key === 'grade' ? Evaluator::GRADES : Evaluator::YESNO;
            if (!is_string($v) || !in_array($v, $allowed, true)) {
                $errors[$key] = 'invalid_value';
                $clean[$key] = '';
                continue;
            }
            $clean[$key] = $v;
        }
        return [$clean, $errors];
    }
}
