<?php
declare(strict_types=1);

namespace Qadam\Ai;

/** Parses and validates what a model returned; nothing unchecked reaches the client (docs/07 §1). */
final class Output
{
    /** A JSON object from model text (tolerates ```json fences and prose around it). */
    public static function json(string $text): array
    {
        $text = trim($text);
        if (preg_match('/```(?:json)?\s*(\{.*\})\s*```/s', $text, $m)) {
            $text = $m[1];
        } elseif (($start = strpos($text, '{')) !== false && ($end = strrpos($text, '}')) !== false && $end > $start) {
            $text = substr($text, $start, $end - $start + 1);
        }
        $value = json_decode($text, true);
        if (!is_array($value) || array_is_list($value)) {
            throw AiException::make('ai_bad_output', 'ИИ вернул ответ в неверном формате. Попробуйте ещё раз.', 502);
        }
        return $value;
    }

    public static function text(mixed $value, int $max): ?string
    {
        if (!is_string($value) && !is_int($value) && !is_float($value)) {
            return null;
        }
        $value = trim(preg_replace('/\s+/u', ' ', (string)$value) ?? '');
        if ($value === '') {
            return null;
        }
        return mb_strlen($value) > $max ? rtrim(mb_substr($value, 0, $max - 1)) . '…' : $value;
    }

    /** @return list<array{id:string, q:string, options:list<string>, answer:int, why:string}> */
    public static function questions(array $raw, int $count): array
    {
        $out = [];
        foreach (is_array($raw['questions'] ?? null) ? $raw['questions'] : [] as $item) {
            if (!is_array($item) || count($out) >= $count) {
                continue;
            }
            $q = self::text($item['q'] ?? $item['question'] ?? null, 600);
            $why = self::text($item['why'] ?? $item['explanation'] ?? null, 600);
            $options = is_array($item['options'] ?? null) ? array_values($item['options']) : [];
            $options = array_map(static fn ($o) => self::text($o, 200), $options);
            $answer = $item['answer'] ?? null;
            if (is_string($answer) && preg_match('/^[0-3]$/', $answer)) {
                $answer = (int)$answer;
            }
            if ($q === null || $why === null || count($options) !== 4 || in_array(null, $options, true)
                || count(array_unique($options)) !== 4 || !is_int($answer) || $answer < 0 || $answer > 3) {
                continue;
            }
            $out[] = ['id' => 'q' . (count($out) + 1), 'q' => $q, 'options' => $options, 'answer' => $answer, 'why' => $why];
        }
        if (count($out) < min(3, $count)) {
            throw AiException::make('ai_bad_output', 'ИИ составил слишком мало корректных вопросов. Попробуйте ещё раз.', 502);
        }
        return $out;
    }

    /** @return array{summary:string, strengths:list<string>, weaknesses:list<string>, plan:list<array{step:string, why:string}>} */
    public static function analysis(array $raw): array
    {
        $list = static function (mixed $items): array {
            $out = [];
            foreach (is_array($items) ? $items : [] as $item) {
                if (($t = self::text($item, 300)) !== null && count($out) < 6) {
                    $out[] = $t;
                }
            }
            return $out;
        };
        $plan = [];
        foreach (is_array($raw['plan'] ?? null) ? $raw['plan'] : [] as $item) {
            $step = self::text(is_array($item) ? ($item['step'] ?? null) : $item, 300);
            if ($step !== null && count($plan) < 6) {
                $plan[] = ['step' => $step, 'why' => self::text(is_array($item) ? ($item['why'] ?? null) : null, 300) ?? ''];
            }
        }
        $summary = self::text($raw['summary'] ?? null, 1500);
        if ($summary === null) {
            throw AiException::make('ai_bad_output', 'ИИ не вернул разбор. Попробуйте ещё раз.', 502);
        }
        return ['summary' => $summary, 'strengths' => $list($raw['strengths'] ?? []), 'weaknesses' => $list($raw['weaknesses'] ?? []), 'plan' => $plan];
    }
}
