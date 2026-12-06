<?php
declare(strict_types=1);

namespace Qadam\Plans;

/** Plan -> JSON shakli: bo'sh `manual`/`personalDeadlines` `{}` bo'lib chiqsin (PHP'da bo'sh massiv `[]` bo'lib ketadi). */
final class Presenter
{
    public static function plan(array $plan): array
    {
        foreach (['manual', 'personalDeadlines'] as $k) {
            if (!isset($plan[$k]) || $plan[$k] === []) {
                $plan[$k] = new \stdClass();
            }
        }
        return $plan;
    }

    /** Katalogdan yo'qolgan dastur rejasi: belgilar saqlanadi, lekin vazifalarni hisoblab bo'lmaydi. */
    public static function unavailable(array $row): array
    {
        return [
            'key' => $row['plan_key'], 'institutionId' => $row['institution_id'], 'programId' => $row['program_id'], 'cycle' => $row['cycle'],
            'unavailable' => true, 'message' => 'Программа больше не доступна в каталоге.',
            'goal' => $row['goal'], 'tasks' => [], 'manual' => new \stdClass(), 'personalDeadlines' => new \stdClass(),
            'userSubmitted' => $row['user_submitted_at'] !== null ? ['checked' => true, 'at' => $row['user_submitted_at'], 'by' => 'user'] : null,
            'officialApplication' => ['state' => 'not-integrated', 'note' => 'Интеграции с официальным порталом нет; отметка пользователя не является ответом портала.'],
            'progress' => ['done' => 0, 'total' => 0, 'percent' => 0, 'message' => 'В этом плане пока нет задач'],
            'nextDeadline' => null, 'createdAt' => $row['created_at'], 'updatedAt' => $row['updated_at'],
        ];
    }
}
