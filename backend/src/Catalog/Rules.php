<?php
declare(strict_types=1);

namespace Qadam\Catalog;

final class Rules
{
    public readonly array $sources;
    public readonly ?array $window;

    private array $application;
    private mixed $examDates;

    public function __construct(array $raw)
    {
        $this->sources = self::sources($raw['sources'] ?? []);
        $this->application = is_array($raw['national_rules']['application'] ?? null) ? $raw['national_rules']['application'] : [];
        $this->examDates = $raw['national_rules']['entrance_exam']['dates_2026'] ?? null;
        $window = $this->application['window_2026'] ?? null;
        $this->window = is_string($window) && preg_match('/(\d{4}-\d{2}-\d{2})\D+(\d{4}-\d{2}-\d{2})/', $window, $matches)
            ? ['cycle' => Normalizer::DATA_CYCLE, 'open' => $matches[1], 'close' => $matches[2], 'confidence' => 'official']
            : null;
    }

    private static function sources(mixed $items): array
    {
        $cycle = Normalizer::DATA_CYCLE;
        $next = Normalizer::NEXT_CYCLE;
        $sources = [
            'quota' => self::source('Kvota 2026/2027 (OTV)', null, $cycle, 'official', 'quota'),
            'regulation' => self::source('VMQ-320 (05.06.2024)', null, null, 'official', 'regulation'),
            'order' => self::source('OTV buyrug‘i 220-son (26.05.2026)', null, $cycle, 'official', 'order'),
            'exam2027' => self::source('Test tuzilmasi 2027/2028', null, $next, 'media', 'exam'),
        ];
        foreach (is_array($items) ? $items : [] as $item) {
            $link = $item['url'] ?? null;
            if (!is_string($link)) {
                continue;
            }
            $url = Normalizer::safeHttpsUrl($link);
            if (str_contains($link, 'KVOTA_2026')) {
                $title = $item['title'] ?? null;
                $sources['quota'] = self::source(is_string($title) && $title !== '' ? $title : 'Kvota 2026/2027', $url, $cycle, 'official', 'quota');
            }
            if (str_contains($link, 'lex.uz/uz/docs/-6973011')) {
                $sources['regulation'] = self::source('VMQ-320 (05.06.2024) — qabul nizomi', $url, null, 'official', 'regulation');
            }
            if (str_contains($link, 'gov.uz/oz/edu/news/view/171278')) {
                $sources['order'] = self::source('OTV vaziri buyrug‘i 220-son (26.05.2026) — 2026/2027 qabul parametrlari', $url, $cycle, 'official', 'order');
            }
            if (str_contains($link, 'talimxabarlari.uz/82680')) {
                $sources['exam2027'] = self::source('Test tuzilmasi 2027/2028 (OTV e’lonini qayta yozgan)', $url, $next, 'media', 'exam');
            }
        }
        return $sources;
    }

    private static function source(string $label, ?string $url, ?string $year, string $confidence, string $kind): array
    {
        return compact('label', 'url', 'year', 'confidence', 'kind');
    }

    public function requirements(string $cycle): array
    {
        $dataCycle = Normalizer::DATA_CYCLE;
        $isDataCycle = $cycle === $dataCycle;
        $source = $this->sources;
        $max = $this->application['max_lyceums'] ?? null;
        $max = is_int($max) || is_float($max) ? $max : 3;
        $applicationDeadline = $this->window === null ? null : [
            'date' => $this->window['close'], 'from' => $this->window['open'], 'cycle' => $dataCycle,
            'confidence' => 'official', 'label' => 'Окно подачи ' . $dataCycle,
        ];
        $testDeadline = !$this->examDates ? null : [
            'date' => '2026-07-25', 'from' => '2026-07-24', 'cycle' => $dataCycle,
            'confidence' => 'official', 'label' => 'Тест ' . $this->examDates,
        ];
        $rows = [
            self::requirement('grade', 'profile', 'Окончить 9-й класс', 'grade', ['grade9'], ['*'],
                'Постоянное положение ПКМ-320 (2024): выпускник 9 класса общеобразовательной школы',
                $source['regulation'], 'Принимаются выпускники 9 класса текущего года; возрастного ограничения в источнике нет.')
                + ['unclear' => ['graduate']],
            self::requirement('school-record', 'profile', 'Подготовить документ об образовании (электронное свидетельство 9 класса)', 'schoolRecord', ['yes'], [$dataCycle],
                'Порядок подачи 2026/2027; для следующего цикла не подтверждён', $source['order'],
                'Свидетельство подтягивается из системы автоматически; минимального балла аттестата в документах нет.'),
            self::requirement('photo', 'profile', 'Подготовить фото 3,5×4,5 для заявки', 'photo', ['yes'], [$dataCycle],
                'Требуется при регистрации по свидетельству о рождении (не по ID-карте)', $source['order'],
                'Условие применяется только при регистрации по свидетельству о рождении.')
                + ['conditional' => true],
            self::requirement('certificate', 'profile', 'Языковой или предметный сертификат (по желанию)', 'certificate', ['yes'], ['*'],
                'ПКМ-320, приложение 2: максимальный балл по соответствующему предмету (для иностранного языка — от B1)',
                $source['regulation'], 'Необязательно: отсутствие сертификата не считается невыполненным условием.', optional: true),
            self::requirement('apply-portal', 'action', "Подать заявку через my.edu.uz (не более $max лицеев, один язык обучения)", null, [], ['*'],
                'Окно подачи и порядок опубликованы только для 2026/2027; для следующего цикла не подтверждены',
                $source['order'], $this->application['rule'] ?? null,
                confidence: $isDataCycle ? 'official' : 'unverified',
                deadline: $isDataCycle ? $applicationDeadline : null,
                archived: $isDataCycle ? [] : self::archive($applicationDeadline, 'Окно подачи ' . $dataCycle . ' (архив)')),
            self::requirement('entrance-test', 'action', 'Пройти вступительный тест (60 вопросов, максимум 146 баллов)', null, [],
                [$dataCycle, Normalizer::NEXT_CYCLE], 'Структура теста одинакова для 2026/2027 и 2027/2028; даты известны только для 2026/2027',
                $isDataCycle ? $source['order'] : $source['exam2027'], null,
                confidence: $isDataCycle ? 'official' : 'media', deadline: $isDataCycle ? $testDeadline : null,
                archived: $isDataCycle ? [] : self::archive($testDeadline, 'Тест ' . $dataCycle . ' (архив)')),
            self::requirement('info-passing-scores', 'info', 'Проходные баллы', null, [], ['*'], '', null,
                'Проходные баллы по лицею и направлению в открытых источниках не найдены (null). Прогноза зачисления нет.',
                optional: true, confidence: 'unverified'),
        ];
        return array_values(array_filter($rows, static function (array $row) use ($cycle): bool {
            $cycles = $row['scope']['cycles'];
            return in_array('*', $cycles, true) || in_array($cycle, $cycles, true);
        }));
    }

    private static function requirement(
        string $id, string $kind, string $label, ?string $field, array $accepted,
        array $cycles, string $scopeNote, ?array $source, mixed $note, bool $optional = false,
        string $confidence = 'official', ?array $deadline = null, array $archived = [],
    ): array {
        return compact('id', 'kind', 'label', 'field', 'accepted', 'optional', 'source', 'confidence', 'deadline', 'note')
            + ['scope' => ['cycles' => $cycles, 'note' => $scopeNote], 'archivedDeadlines' => $archived];
    }

    private static function archive(?array $deadline, string $label): array
    {
        return $deadline === null ? [] : [[
            'date' => $deadline['date'], 'from' => $deadline['from'], 'cycle' => $deadline['cycle'], 'label' => $label,
        ]];
    }
}
