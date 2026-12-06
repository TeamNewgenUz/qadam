<?php
declare(strict_types=1);

namespace Qadam\Practice;

use Qadam\Core\HttpException;

/** Practice results: validation and the deterministic analytics of docs/07 §2 (the frontend computes the same). */
final class Analytics
{
    public const MAX_RESULTS = 200;

    /** One result in the contract shape, or 422 with the offending field. */
    public static function clean(mixed $raw): array
    {
        $fail = static fn (string $field) => new HttpException('validation_failed', 'Некорректный результат теста.', 422, ['fields' => [$field => 'invalid_value']]);
        if (!is_array($raw)) {
            throw $fail('result');
        }
        $testId = $raw['testId'] ?? null;
        if (!is_string($testId) || !preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $testId)) {
            throw $fail('testId');
        }
        $correct = $raw['correct'] ?? null;
        $total = $raw['total'] ?? null;
        if (!is_int($correct) || !is_int($total) || $total < 1 || $total > 500 || $correct < 0 || $correct > $total) {
            throw $fail('correct');
        }
        $takenAt = $raw['takenAt'] ?? null;
        if (!is_string($takenAt) || strtotime($takenAt) === false || strlen($takenAt) > 40) {
            throw $fail('takenAt');
        }
        $blocks = [];
        foreach (is_array($raw['blocks'] ?? null) ? array_slice($raw['blocks'], 0, 20) : [] as $block) {
            $id = is_array($block) ? ($block['id'] ?? null) : null;
            $bc = is_array($block) ? ($block['correct'] ?? null) : null;
            $bt = is_array($block) ? ($block['total'] ?? null) : null;
            if (!is_string($id) || $id === '' || strlen($id) > 64 || !is_int($bc) || !is_int($bt) || $bt < 1 || $bc < 0 || $bc > $bt) {
                throw $fail('blocks');
            }
            $blocks[] = ['id' => $id, 'title' => self::str($block['title'] ?? null, 120), 'correct' => $bc, 'total' => $bt];
        }
        $track = $raw['track'] ?? null;
        return [
            'testId' => $testId, 'title' => self::str($raw['title'] ?? null, 160),
            'track' => in_array($track, ['university', 'lyceum', 'presidential'], true) ? $track : null,
            'percent' => (int)round($correct / $total * 100), 'correct' => $correct, 'total' => $total,
            'blocks' => $blocks, 'takenAt' => $takenAt,
        ];
    }

    private static function str(mixed $v, int $max): ?string
    {
        return is_string($v) && trim($v) !== '' ? mb_substr(trim($v), 0, $max) : null;
    }

    /** @param list<array> $results cleaned results, any order */
    public static function compute(array $results): array
    {
        usort($results, static fn (array $a, array $b): int => strcmp($a['takenAt'], $b['takenAt']));
        $byTest = [];
        $blocks = [];
        $sum = 0;
        $best = null;
        foreach ($results as $r) {
            $p = (int)$r['percent'];
            $sum += $p;
            $best = $best === null ? $p : max($best, $p);
            $t = &$byTest[$r['testId']];
            $t ??= ['testId' => $r['testId'], 'title' => $r['title'] ?? null, 'attempts' => 0, 'best' => $p, 'last' => $p, 'first' => $p, 'trend' => 0];
            $t['attempts']++;
            $t['best'] = max($t['best'], $p);
            $t['last'] = $p;
            $t['title'] = $r['title'] ?? $t['title'];
            $t['trend'] = $t['last'] - $t['first'];
            unset($t);
            foreach ($r['blocks'] ?? [] as $b) {
                $k = $r['testId'] . "\x1F" . $b['id'];
                $blocks[$k] ??= ['testId' => $r['testId'], 'blockId' => $b['id'], 'title' => null, 'correct' => 0, 'total' => 0];
                $blocks[$k]['correct'] += $b['correct'];
                $blocks[$k]['total'] += $b['total'];
                $blocks[$k]['title'] = $b['title'] ?? $blocks[$k]['title'];
            }
        }
        $byTest = array_values($byTest);
        usort($byTest, static fn (array $a, array $b): int => strcmp($a['testId'], $b['testId']));
        $blocks = array_map(static fn (array $b): array => $b + ['share' => $b['total'] ? round($b['correct'] / $b['total'], 4) : 0.0], array_values($blocks));
        $tie = static fn (array $a, array $b): int => [$a['testId'], $a['blockId']] <=> [$b['testId'], $b['blockId']];
        $weak = array_values(array_filter($blocks, static fn (array $b): bool => $b['share'] < 0.6));
        usort($weak, static fn (array $a, array $b): int => ($a['share'] <=> $b['share']) ?: $tie($a, $b));
        $strong = array_values(array_filter($blocks, static fn (array $b): bool => $b['share'] >= 0.8));
        usort($strong, static fn (array $a, array $b): int => ($b['share'] <=> $a['share']) ?: $tie($a, $b));
        return [
            'attempts' => count($results),
            'averagePercent' => $results === [] ? 0 : (int)round($sum / count($results)),
            'bestPercent' => $best ?? 0,
            'byTest' => $byTest,
            'weakBlocks' => array_slice($weak, 0, 5),
            'strongBlocks' => array_slice($strong, 0, 5),
        ];
    }
}
