<?php
declare(strict_types=1);

namespace Qadam\Catalog;

use InvalidArgumentException;

final class Normalizer
{
    public const DATA_CYCLE = '2026/2027';
    public const NEXT_CYCLE = '2027/2028';
    public const CATEGORIES = ['lyceum', 'presidential', 'university'];

    private const LANGUAGES = ['o‘zbek', 'rus', 'qoraqalpoq'];
    private const INSTITUTION_KEYS = [
        'id', 'name', 'region', 'city', 'attached_to', 'address', 'location_note', 'website_university',
        'website_lyceum', 'languages_of_instruction', 'seats_total_2026', 'seats_by_language_2026',
        'seats_2025', 'directions', 'profile_subjects', 'passing_scores_by_year', 'duration_years',
        'entrance_exam_ref',
    ];
    private const DIRECTION_KEYS = [
        'name', 'code', 'block', 'exam_subjects', 'seats_total', 'seats_by_language', 'target_foreign_language',
    ];

    public static function normalize(mixed $raw): array
    {
        if (!is_array($raw) || !isset($raw['lyceums']) || !is_array($raw['lyceums']) || !array_is_list($raw['lyceums'])) {
            throw new InvalidArgumentException('Структура файла каталога неверна: нет массива lyceums[].');
        }
        $rules = new Rules($raw);
        $requirements = $rules->requirements(self::DATA_CYCLE);
        $institutions = $skipped = $warnings = $seen = [];
        $unknownFields = ['lyceum' => [], 'direction' => []];
        $skippedLyceums = $skippedPrograms = $programs = 0;

        foreach ($raw['lyceums'] as $index => $input) {
            $id = self::string($input['id'] ?? null);
            $name = self::string($input['name'] ?? null);
            $reason = match (true) {
                !is_array($input) || array_is_list($input) => 'yozuv obyekt emas',
                $id === null || $name === null => 'id yoki name yo‘q',
                isset($seen[$id]) => 'dublikat ID (birinchisi saqlandi)',
                default => null,
            };
            if ($reason !== null) {
                $skipped[] = compact('index', 'id', 'reason');
                ++$skippedLyceums;
                continue;
            }

            $seen[$id] = true;
            self::countUnknown($unknownFields['lyceum'], $input, self::INSTITUTION_KEYS);
            $institution = self::institution($input, $id, $name, $rules->sources['quota']);
            foreach (['website_university' => 'websiteUniversity', 'website_lyceum' => 'websiteLyceum'] as $inputKey => $key) {
                if (!empty($input[$inputKey]) && $institution[$key] === null) {
                    $warnings[] = "$id: $inputKey https emas — rad etildi";
                }
            }

            $directions = self::list($input['directions'] ?? null);
            if ($directions === []) {
                $warnings[] = "$id: directions[] bo‘sh yoki yo‘q — litsey dasturlarsiz saqlandi";
            }
            $programIds = [];
            $seats = 0;
            foreach ($directions as $direction) {
                if (is_array($direction)) {
                    self::countUnknown($unknownFields['direction'], $direction, self::DIRECTION_KEYS);
                }
                $program = is_array($direction) ? self::program($direction, $institution, $warnings) : null;
                if ($program === null || isset($programIds[$program['id']])) {
                    $skipped[] = $program === null
                        ? ['index' => $index, 'id' => $id, 'reason' => 'yo‘nalishda code yoki name yo‘q']
                        : ['index' => $index, 'id' => $program['id'], 'reason' => 'dublikat dastur kaliti (birinchisi saqlandi)'];
                    ++$skippedPrograms;
                    continue;
                }
                $programIds[$program['id']] = true;
                $program['sources'] = [$rules->sources['quota'], $rules->sources['regulation']];
                $program['requirements'] = $requirements;
                $program['applicationWindow'] = $rules->window;
                $institution['programs'][] = $program;
                $seats += $program['quota']['total'] ?? 0;
            }
            $total = $institution['seats']['total'];
            if ($institution['programs'] !== [] && $total !== null && $seats != $total) {
                $warnings[] = "$id: yo‘nalishlar yig‘indisi ($seats) litsey jami ($total) bilan mos emas";
            }
            $programs += count($institution['programs']);
            $institutions[] = self::withCompatibility($institution);
        }
        return [
            'institutions' => $institutions,
            'skipped' => $skipped,
            'warnings' => $warnings,
            'unknownFields' => array_map(static fn (array $fields): object => (object) $fields, $unknownFields),
            'stats' => [
                'rawLyceums' => count($raw['lyceums']), 'loadedLyceums' => count($institutions),
                'skippedLyceums' => $skippedLyceums, 'programs' => $programs, 'skippedPrograms' => $skippedPrograms,
            ],
            'meta' => [
                'cycle' => self::DATA_CYCLE, 'nextCycle' => self::NEXT_CYCLE,
                'preparedOn' => $raw['meta']['prepared_on'] ?? null,
                'confidenceLegend' => $raw['meta']['confidence_legend'] ?? null,
            ],
        ];
    }

    private static function institution(array $row, string $id, string $name, array $quotaSource): array
    {
        return [
            'id' => $id, 'category' => 'lyceum', 'name' => $name,
            'region' => self::string($row['region'] ?? null), 'city' => self::string($row['city'] ?? null),
            'dataMode' => 'catalog', 'attachedTo' => self::string($row['attached_to'] ?? null),
            'address' => self::string($row['address'] ?? null), 'locationNote' => self::string($row['location_note'] ?? null),
            'websiteUniversity' => self::safeHttpsUrl($row['website_university'] ?? null),
            'websiteLyceum' => self::safeHttpsUrl($row['website_lyceum'] ?? null), 'applicationUrl' => null,
            'languages' => self::list($row['languages_of_instruction'] ?? null),
            'seats' => self::quota($row['seats_total_2026'] ?? null, $row['seats_by_language_2026'] ?? null, self::DATA_CYCLE),
            'seatsPrevious' => self::quota($row['seats_2025'] ?? null, null, '2025/2026'),
            'durationYears' => self::number($row['duration_years'] ?? null),
            'passingScores' => $row['passing_scores_by_year'] ?? null,
            'sources' => [$quotaSource], 'programs' => [],
        ];
    }

    private static function program(array $row, array $institution, array &$warnings): ?array
    {
        $code = self::string($row['code'] ?? null);
        $name = self::string($row['name'] ?? null);
        if ($code === null || $name === null) {
            return null;
        }
        $target = self::string($row['target_foreign_language'] ?? null);
        $id = $institution['id'] . ':' . $code;
        if ($target !== null) {
            $id .= ':' . trim(preg_replace('/[^a-z0-9Ѐ-ӿ]+/u', '-', str_replace("'", '', self::fold($target))), '-');
        }
        $subjects = array_values(array_filter(self::list($row['exam_subjects'] ?? null),
            static fn (mixed $subject): bool => self::string($subject) !== null));
        $quota = self::quota($row['seats_total'] ?? null, $row['seats_by_language'] ?? null, self::DATA_CYCLE);
        if ($subjects === []) {
            $warnings[] = "$id: fanlar ro‘yxati bo‘sh";
        }
        if ($quota['total'] === null) {
            $warnings[] = "$id: kvota ma’lumoti yo‘q (null)";
        }
        $languages = array_values(array_filter(self::LANGUAGES,
            static fn (string $language): bool => ($quota['byLanguage'][$language] ?? 0) > 0));
        return [
            'id' => $id, 'institutionId' => $institution['id'], 'institutionName' => $institution['name'],
            'category' => $institution['category'], 'region' => $institution['region'], 'city' => $institution['city'],
            'dataMode' => 'catalog', 'code' => $code, 'name' => $name, 'block' => self::string($row['block'] ?? null),
            'targetForeignLanguage' => $target, 'languages' => $languages,
            'language' => count($languages) === 1 ? $languages[0] : null, 'subjects' => $subjects, 'quota' => $quota,
            'admissionCycle' => self::DATA_CYCLE, 'cycleState' => 'closed', 'deadline' => null,
            'applicationUrl' => null, 'applicationPortal' => 'my.edu.uz',
            'unknown' => array_values(array_diff(array_keys($row), self::DIRECTION_KEYS)),
        ];
    }

    public static function quota(mixed $total, mixed $byLanguage, ?string $cycle): array
    {
        $total = self::nonnegative($total);
        $languages = null;
        if (is_array($byLanguage) && !array_is_list($byLanguage)) {
            foreach (self::LANGUAGES as $label) {
                $languages[$label] = self::nonnegative($byLanguage[$label] ?? null);
            }
        }
        return [
            'total' => $total, 'cycle' => $cycle, 'byLanguage' => $languages,
            'isZero' => $total !== null && $total == 0, 'confidence' => $total === null ? 'unverified' : 'official',
        ];
    }

    public static function withCompatibility(array $institution): array
    {
        $first = $institution['programs'][0] ?? null;
        $institution['program'] = $first['name'] ?? null;
        $institution['description'] = empty($first['subjects']) ? null : implode(', ', $first['subjects']);
        $institution['deadline'] = $first['deadline'] ?? null;
        $institution['requirements'] = $first['requirements'] ?? [];
        return $institution;
    }

    public static function fold(?string $value): string
    {
        $apostrophes = preg_replace('/[‘’‚‛ʻʼʹˈ`´′‵＇]/u', "'", $value ?? '');
        return trim(preg_replace('/\s+/u', ' ', mb_strtolower($apostrophes, 'UTF-8')));
    }

    public static function safeHttpsUrl(mixed $value): ?string
    {
        $value = self::string($value);
        return $value !== null && preg_match("~^https://[^\\s<>\"']+$~iuD", $value) ? $value : null;
    }

    private static function string(mixed $value): ?string
    {
        $trimmed = is_string($value) ? preg_replace('/^\s+|\s+$/u', '', $value) : null;
        return $trimmed === '' ? null : $trimmed;
    }

    private static function list(mixed $value): array
    {
        return is_array($value) && array_is_list($value) ? $value : [];
    }

    private static function number(mixed $value): int|float|null
    {
        return is_int($value) || (is_float($value) && is_finite($value)) ? $value : null;
    }

    private static function nonnegative(mixed $value): int|float|null
    {
        $number = self::number($value);
        return $number !== null && $number >= 0 ? $number : null;
    }

    private static function countUnknown(array &$counts, array $source, array $known): void
    {
        foreach (array_diff(array_keys($source), $known) as $key) {
            $counts[$key] = ($counts[$key] ?? 0) + 1;
        }
    }
}
