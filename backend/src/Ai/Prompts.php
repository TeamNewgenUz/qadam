<?php
declare(strict_types=1);

namespace Qadam\Ai;

/** System prompts and the catalog context the model is grounded in (docs/07 §0). */
final class Prompts
{
    public const TRACKS = [
        'university' => ['ru' => 'поступление в университет (бакалавриат), тест в формате DTM/BMBA', 'uz' => 'universitetga (bakalavriat) kirish, DTM/BMBA formatidagi test'],
        'lyceum' => ['ru' => 'поступление в академический лицей после 9 класса', 'uz' => '9-sinfdan keyin akademik litseyga kirish'],
        'presidential' => ['ru' => 'поступление в Президентскую школу после 4–7 класса', 'uz' => '4–7-sinfdan keyin Prezident maktabiga kirish'],
    ];

    private static function language(string $lang): string
    {
        return $lang === 'uz' ? 'Отвечай на узбекском языке (латиница).' : 'Отвечай на русском языке.';
    }

    public static function chat(string $lang, ?array $context): string
    {
        $rules = "Ты — ИИ-помощник Qadam для абитуриентов Узбекистана: академические лицеи, Президентские школы, университеты.\n"
            . "Помогаешь разобраться в условиях приёма, документах, сроках, подготовке к тестам и выборе программы.\n"
            . "Правила:\n"
            . "- Квоты, сроки, требования и ссылки бери ТОЛЬКО из блока «Данные каталога». Если там нет ответа — прямо скажи «Нужно уточнить» и назови, где проверить (официальный источник из данных или сайт учреждения). Ничего не выдумывай.\n"
            . "- Архивные даты прошлых лет — не сроки нового приёма; неизвестная дата — «Дата уточняется».\n"
            . "- Не обещай поступление и не давай вероятностей зачисления.\n"
            . "- Отвечай кратко и по шагам, без HTML и Markdown-таблиц.\n"
            . "- Вопросы не про образование и поступление вежливо отклоняй.\n"
            . self::language($lang);
        return $context === null ? $rules : $rules . "\n\nДанные каталога (JSON):\n" . json_encode($context, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** Compact, model-friendly view of a catalog program (+ institution, + evaluation for a signed-in user). */
    public static function programContext(array $program, ?array $institution, ?array $evaluation): array
    {
        $requirements = array_map(static fn (array $r): array => array_filter([
            'label' => $r['label'] ?? null, 'kind' => $r['kind'] ?? null, 'optional' => $r['optional'] ?? null,
            'confidence' => $r['confidence'] ?? null, 'deadline' => $r['deadline'] ?? null, 'note' => $r['note'] ?? null,
            'source' => isset($r['source']['url']) ? ($r['source']['label'] ?? '') . ' ' . $r['source']['url'] : null,
            'archivedDeadlines' => $r['archivedDeadlines'] ?? null,
        ], static fn ($v) => $v !== null && $v !== []), $program['requirements'] ?? []);
        return array_filter([
            'program' => $program['name'] ?? null, 'programId' => $program['id'] ?? null, 'code' => $program['code'] ?? null,
            'institution' => $program['institutionName'] ?? ($institution['name'] ?? null),
            'category' => $program['category'] ?? null, 'region' => $program['region'] ?? null, 'city' => $program['city'] ?? null,
            'dataMode' => $program['dataMode'] ?? null, 'admissionCycle' => $program['admissionCycle'] ?? null,
            'cycleState' => $program['cycleState'] ?? null, 'quota' => $program['quota'] ?? null,
            'previousQuota' => $program['previousQuota'] ?? null, 'languages' => $program['languages'] ?? null,
            'subjects' => $program['subjects'] ?? null, 'deadline' => $program['deadline'] ?? null,
            'applicationWindow' => $program['applicationWindow'] ?? null, 'applicationUrl' => $program['applicationUrl'] ?? null,
            'websites' => array_values(array_filter([$institution['websiteLyceum'] ?? null, $institution['websiteUniversity'] ?? null])),
            'requirements' => $requirements,
            'sources' => array_map(static fn (array $s): string => trim(($s['label'] ?? '') . ' ' . ($s['url'] ?? '')), $program['sources'] ?? []),
            'userCheck' => $evaluation,
        ], static fn ($v) => $v !== null && $v !== []);
    }

    public static function generate(string $track, string $subject, int $count, string $difficulty, string $lang): array
    {
        $level = ['easy' => 'лёгкий', 'medium' => 'средний', 'hard' => 'сложный'][$difficulty];
        $system = "Ты составляешь тренировочные тесты Qadam. Вопросы оригинальные, не копируй официальные банки заданий.\n"
            . "Каждый вопрос: ровно 4 варианта, один верный, короткое объяснение (why). Факты и вычисления должны быть верными.\n"
            . "Верни ТОЛЬКО JSON вида {\"title\": string, \"questions\": [{\"q\": string, \"options\": [string,string,string,string], \"answer\": 0-3, \"why\": string}]}.\n"
            . self::language($lang);
        $user = sprintf("Направление: %s. Предмет: %s. Уровень: %s. Количество вопросов: %d. Вопросы на уровне реального вступительного теста для этого направления.",
            self::TRACKS[$track]['ru'], $subject, $level, $count);
        return [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]];
    }

    public static function analyze(array $results, array $analytics, ?array $goal, string $lang): array
    {
        $system = "Ты — наставник Qadam по подготовке к вступительным тестам в лицеи и университеты Узбекистана.\n"
            . "По результатам пробных тестов и готовой статистике дай честный разбор: что получается, что слабо, конкретный план на 1–2 недели.\n"
            . "Опирайся только на переданные цифры, не выдумывай баллы. Не обещай поступление.\n"
            . "Верни ТОЛЬКО JSON вида {\"summary\": string, \"strengths\": [string], \"weaknesses\": [string], \"plan\": [{\"step\": string, \"why\": string}]} — не больше 6 пунктов в каждом списке.\n"
            . self::language($lang);
        $data = ['analytics' => $analytics, 'recentResults' => array_slice($results, 0, 20)];
        if ($goal !== null) {
            $data['goal'] = $goal;
        }
        return [['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]];
    }
}
