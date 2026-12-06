<?php
declare(strict_types=1);

namespace Qadam\Catalog;

final class DemoCatalog
{
    private const NOTICE = 'ДЕМО — не реальные данные';
    private const SOURCE = ['label' => self::NOTICE, 'url' => null, 'year' => null, 'confidence' => 'unverified'];

    public static function institutions(): array
    {
        $grade4 = self::requirement('grade', 'Окончить 4-й класс (демо)', 'grade', ['grade4']);
        $grade11 = self::requirement('grade', 'Завершить среднее образование (демо)', 'grade', ['grade11', 'graduate']);
        $record = self::requirement('school-record', 'Подготовить табель успеваемости (демо)', 'schoolRecord', ['yes']);
        $diploma = self::requirement('school-record', 'Подготовить аттестат или диплом (демо)', 'schoolRecord', ['yes']);
        $photo = self::requirement('photo', 'Подготовить фото для заявки (демо)', 'photo', ['yes']);
        $certificate = self::requirement('certificate', 'Языковой сертификат (демо, условие не подтверждено)', 'certificate', ['yes']);
        $certificate['confidence'] = 'unverified';
        $certificate['note'] = self::NOTICE . ': неподтверждённое условие — показывает статус «Нужно уточнить»';

        return [
            self::institution('DEMO-PM-01', 'presidential', 'Демо: Президентская школа (образец 1)', 'Toshkent shahri', 'Toshkent',
                'DEMO-A', 'Математика и английский язык (демо)', [$grade4, $record, $photo, $certificate], ['Matematika', 'Ingliz tili']),
            self::institution('DEMO-PM-02', 'presidential', 'Демо: Президентская школа (образец 2)', 'Samarqand viloyati', 'Samarqand',
                'DEMO-A', 'Общий профиль (демо)', [$grade4, $record, $photo], ['Matematika', 'Ona tili']),
            self::institution('DEMO-UN-01', 'university', 'Демо: Университет (образец 1)', 'Toshkent shahri', 'Toshkent',
                'DEMO-BAK', 'Компьютерные науки (демо)', [$grade11, $diploma, $certificate], ['Matematika', 'Fizika']),
            self::institution('DEMO-UN-02', 'university', 'Демо: Университет (образец 2)', 'Farg‘ona viloyati', 'Farg‘ona',
                'DEMO-BAK', 'Гуманитарный профиль (демо)', [$grade11, $diploma, $photo], ['Tarix', 'Ingliz tili']),
        ];
    }

    private static function requirement(string $id, string $label, string $field, array $accepted): array
    {
        return compact('id', 'label', 'field', 'accepted') + [
            'kind' => 'profile', 'optional' => false, 'demo' => true,
            'scope' => ['cycles' => ['*'], 'note' => 'демо'], 'source' => self::SOURCE,
            'confidence' => 'official', 'deadline' => null, 'archivedDeadlines' => [], 'note' => self::NOTICE,
        ];
    }

    private static function institution(
        string $id, string $category, string $name, string $region, string $city, string $code,
        string $programName, array $requirements, array $subjects,
    ): array {
        $quota = Normalizer::quota(null, null, null);
        $program = [
            'id' => "$id:$code", 'institutionId' => $id, 'institutionName' => $name,
            'category' => $category, 'region' => $region, 'city' => $city, 'dataMode' => 'demo',
            'code' => $code, 'name' => $programName, 'block' => null, 'targetForeignLanguage' => null,
            'languages' => [], 'language' => null, 'subjects' => $subjects, 'quota' => $quota,
            'admissionCycle' => Normalizer::NEXT_CYCLE, 'cycleState' => 'unknown', 'deadline' => null,
            'applicationUrl' => null, 'applicationPortal' => null, 'applicationWindow' => null,
            'sources' => [self::SOURCE], 'requirements' => $requirements, 'unknown' => [], 'demoNotice' => self::NOTICE,
        ];
        return Normalizer::withCompatibility(compact('id', 'category', 'name', 'region', 'city') + [
            'dataMode' => 'demo', 'attachedTo' => null, 'address' => null, 'locationNote' => null,
            'websiteUniversity' => null, 'websiteLyceum' => null, 'applicationUrl' => null,
            'languages' => [], 'seats' => $quota, 'seatsPrevious' => $quota, 'durationYears' => null,
            'passingScores' => null, 'sources' => [self::SOURCE], 'programs' => [$program], 'demoNotice' => self::NOTICE,
        ]);
    }
}
