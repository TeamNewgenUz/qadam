<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * Rejalar (plans, plan_marks). HAMMA so'rov (user_id, plan_key) bo'yicha — boshqa foydalanuvchi rejasi "topilmadi".
 * Saqlanadigan narsa: belgilar, shaxsiy muddatlar, goal, userSubmitted. Vazifalar saqlanmaydi.
 */
final class PlanRepository
{
    public function __construct(private \PDO $pdo)
    {
    }

    /** @return array<int, array<string,mixed>>  plans qatorlari (eng yangisi birinchi) */
    public function listRows(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY created_at DESC, plan_key ASC');
        $st->execute([$userId]);
        return $st->fetchAll(\PDO::FETCH_ASSOC);
    }

    public function row(int $userId, string $key): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM plans WHERE user_id = ? AND plan_key = ?');
        $st->execute([$userId, $key]);
        $r = $st->fetch(\PDO::FETCH_ASSOC);
        return $r === false ? null : $r;
    }

    /** PlanBuilder::createPlan() uchun `existing` tuzilmasi. */
    public function existing(int $userId, string $key): ?array
    {
        $row = $this->row($userId, $key);
        if ($row === null) {
            return null;
        }
        $manual = [];
        $personal = [];
        $st = $this->pdo->prepare('SELECT task_id, checked, checked_at, personal_deadline FROM plan_marks WHERE user_id = ? AND plan_key = ? ORDER BY task_id');
        $st->execute([$userId, $key]);
        foreach ($st->fetchAll(\PDO::FETCH_ASSOC) as $m) {
            if ((int)$m['checked'] === 1) {
                $manual[$m['task_id']] = ['checked' => true, 'at' => $m['checked_at']];
            }
            if ($m['personal_deadline'] !== null) {
                $personal[$m['task_id']] = $m['personal_deadline'];
            }
        }
        return [
            'manual' => $manual,
            'personalDeadlines' => $personal,
            'goal' => $row['goal'],
            'userSubmitted' => $row['user_submitted_at'] !== null ? ['checked' => true, 'at' => $row['user_submitted_at']] : null,
            'createdAt' => $row['created_at'],
            'updatedAt' => $row['updated_at'],
        ];
    }

    /** Yaratadi yoki yangilaydi (belgilarga tegmaydi). @return bool true — yangi yaratildi */
    public function upsert(int $userId, string $key, string $institutionId, string $programId, string $cycle, ?string $goal, string $now, bool $keepGoalIfNull = false): bool
    {
        $row = $this->row($userId, $key);
        if ($row === null) {
            $st = $this->pdo->prepare('INSERT INTO plans (user_id, plan_key, institution_id, program_id, cycle, goal, user_submitted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)');
            $st->execute([$userId, $key, $institutionId, $programId, $cycle, $goal, $now, $now]);
            return true;
        }
        $newGoal = ($goal === null && $keepGoalIfNull) ? $row['goal'] : $goal;
        $st = $this->pdo->prepare('UPDATE plans SET goal = ?, updated_at = ? WHERE user_id = ? AND plan_key = ?');
        $st->execute([$newGoal, $now, $userId, $key]);
        return false;
    }

    public function setMark(int $userId, string $key, string $taskId, bool $checked, string $at, string $now): void
    {
        $m = $this->mark($userId, $key, $taskId);
        if ($checked) {
            if ($m === null) {
                $this->pdo->prepare('INSERT INTO plan_marks (user_id, plan_key, task_id, checked, checked_at, personal_deadline) VALUES (?, ?, ?, 1, ?, NULL)')
                    ->execute([$userId, $key, $taskId, $at]);
            } elseif ((int)$m['checked'] !== 1) {
                $this->pdo->prepare('UPDATE plan_marks SET checked = 1, checked_at = ? WHERE user_id = ? AND plan_key = ? AND task_id = ?')
                    ->execute([$at, $userId, $key, $taskId]);
            }
        } elseif ($m !== null) {
            if ($m['personal_deadline'] === null) {
                $this->deleteMark($userId, $key, $taskId);
            } else {
                $this->pdo->prepare('UPDATE plan_marks SET checked = 0, checked_at = NULL WHERE user_id = ? AND plan_key = ? AND task_id = ?')
                    ->execute([$userId, $key, $taskId]);
            }
        }
        $this->touch($userId, $key, $now);
    }

    public function setPersonalDeadline(int $userId, string $key, string $taskId, ?string $date, string $now): void
    {
        $m = $this->mark($userId, $key, $taskId);
        if ($date !== null) {
            if ($m === null) {
                $this->pdo->prepare('INSERT INTO plan_marks (user_id, plan_key, task_id, checked, checked_at, personal_deadline) VALUES (?, ?, ?, 0, NULL, ?)')
                    ->execute([$userId, $key, $taskId, $date]);
            } else {
                $this->pdo->prepare('UPDATE plan_marks SET personal_deadline = ? WHERE user_id = ? AND plan_key = ? AND task_id = ?')
                    ->execute([$date, $userId, $key, $taskId]);
            }
        } elseif ($m !== null) {
            if ((int)$m['checked'] === 1) {
                $this->pdo->prepare('UPDATE plan_marks SET personal_deadline = NULL WHERE user_id = ? AND plan_key = ? AND task_id = ?')
                    ->execute([$userId, $key, $taskId]);
            } else {
                $this->deleteMark($userId, $key, $taskId);
            }
        }
        $this->touch($userId, $key, $now);
    }

    public function setSubmitted(int $userId, string $key, ?string $at, string $now): void
    {
        $this->pdo->prepare('UPDATE plans SET user_submitted_at = ?, updated_at = ? WHERE user_id = ? AND plan_key = ?')
            ->execute([$at, $now, $userId, $key]);
    }

    public function delete(int $userId, string $key): bool
    {
        $this->pdo->prepare('DELETE FROM plan_marks WHERE user_id = ? AND plan_key = ?')->execute([$userId, $key]);
        $st = $this->pdo->prepare('DELETE FROM plans WHERE user_id = ? AND plan_key = ?');
        $st->execute([$userId, $key]);
        return $st->rowCount() > 0;
    }

    private function mark(int $userId, string $key, string $taskId): ?array
    {
        $st = $this->pdo->prepare('SELECT checked, personal_deadline FROM plan_marks WHERE user_id = ? AND plan_key = ? AND task_id = ?');
        $st->execute([$userId, $key, $taskId]);
        $r = $st->fetch(\PDO::FETCH_ASSOC);
        return $r === false ? null : $r;
    }

    private function deleteMark(int $userId, string $key, string $taskId): void
    {
        $this->pdo->prepare('DELETE FROM plan_marks WHERE user_id = ? AND plan_key = ? AND task_id = ?')->execute([$userId, $key, $taskId]);
    }

    private function touch(int $userId, string $key, string $now): void
    {
        $this->pdo->prepare('UPDATE plans SET updated_at = ? WHERE user_id = ? AND plan_key = ?')->execute([$now, $userId, $key]);
    }
}
