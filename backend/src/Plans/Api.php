<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * Profil / tekshiruv / reja / import — HTTP'dan mustaqil mantiq.
 * Har metod ['status' => int, 'body' => array] qaytaradi (body: {"data":…,"meta"?:…} yoki {"error":{code,message,details?}}).
 * Module.php shuni Core\Response ga o'giradi. Autentifikatsiya (kim kirgan) — chaqiruvchi beradi: $user = ['id'=>int,…] | null.
 *
 * Katalogga FAQAT $catalog->findProgram($id, $cycle) va ->findInstitution($id) orqali kiradi
 * (Qadam\Catalog\CatalogRepository, BE-2).
 */
final class Api
{
    /** Katalog sikllari (data.js: CYCLE_DATA, CYCLE_NEXT). Boshqa sikl uchun reja/tekshiruv yo'q. */
    public const CYCLES = ['2026/2027', '2027/2028'];

    /** @var callable():string */
    private $clock;
    private ProfileRepository $profiles;
    private PlanRepository $plans;

    /** @param object $catalog Qadam\Catalog\CatalogRepository */
    public function __construct(private \PDO $pdo, private object $catalog, ?callable $clock = null)
    {
        $this->clock = $clock ?? static fn (): string => gmdate('Y-m-d\TH:i:s\Z');
        $this->profiles = new ProfileRepository($pdo);
        $this->plans = new PlanRepository($pdo);
    }

    // ---------- profil ----------

    public function getProfile(?array $user): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        return self::ok($this->profiles->get((int)$user['id']));
    }

    public function putProfile(?array $user, mixed $body): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        if (!is_array($body)) {
            return self::err('validation_failed', 'Ожидается объект профиля.', 422);
        }
        [$clean, $errors] = ProfileValidator::validate($body);
        if ($errors) {
            return self::err('validation_failed', 'Некоторые значения профиля недопустимы.', 422, ['fields' => $errors]);
        }
        $this->profiles->put((int)$user['id'], $clean, ($this->clock)());
        return self::ok($this->profiles->get((int)$user['id']));
    }

    // ---------- tekshiruv (ochiq) ----------

    /** POST /api/evaluate — anonim ham mumkin. profil: tanada, bo'lmasa kirgan foydalanuvchining saqlangani. */
    public function evaluate(?array $user, mixed $body): array
    {
        if (!is_array($body) || !is_string($body['programId'] ?? null) || $body['programId'] === '') {
            return self::err('validation_failed', 'Укажите programId.', 422, ['fields' => ['programId' => 'required']]);
        }
        $cycle = $body['cycle'] ?? null;
        if ($cycle !== null && !in_array($cycle, self::CYCLES, true)) {
            return self::err('validation_failed', 'Некорректный цикл набора.', 422, ['fields' => ['cycle' => 'invalid_value']]);
        }
        $program = $this->catalog->findProgram($body['programId'], $cycle);
        if (!is_array($program)) {
            return self::err('not_found', 'Программа не найдена.', 404);
        }
        if (array_key_exists('profile', $body) && $body['profile'] !== null) {
            if (!is_array($body['profile'])) {
                return self::err('validation_failed', 'Профиль должен быть объектом.', 422, ['fields' => ['profile' => 'invalid_value']]);
            }
            $profile = $body['profile'];
        } elseif ($user !== null) {
            $profile = $this->profiles->get((int)$user['id']);
        } else {
            $profile = [];
        }
        $results = Evaluator::evaluate($program, $profile);
        return self::ok([
            'results' => array_map([self::class, 'publicResult'], $results),
            'summary' => Evaluator::summarize($results, $profile, true),
        ]);
    }

    // ---------- rejalar ----------

    public function listPlans(?array $user): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        $uid = (int)$user['id'];
        $profile = $this->profiles->get($uid);
        $out = [];
        foreach ($this->plans->listRows($uid) as $row) {
            $out[] = $this->present($uid, $row, $profile);
        }
        return self::ok($out, ['total' => count($out)]);
    }

    /** PUT /api/plans/{key} — upsert; belgilar saqlanadi, dublikat yo'q. */
    public function putPlan(?array $user, string $key, mixed $body): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        $parts = self::parseKey($key);
        if ($parts === null || !is_array($body)) {
            return self::err('validation_failed', 'Некорректный ключ плана.', 422, ['fields' => ['key' => 'invalid_value']]);
        }
        $programId = $body['programId'] ?? null;
        $cycle = $body['cycle'] ?? $parts['cycle'];
        $goal = $body['goal'] ?? null;
        $fields = [];
        if (!is_string($programId) || $programId === '') { $fields['programId'] = 'required'; }
        if (!in_array($cycle, self::CYCLES, true)) { $fields['cycle'] = 'invalid_value'; }
        if ($goal !== null && (!is_string($goal) || mb_strlen($goal) > 200)) { $fields['goal'] = 'invalid_value'; }
        if ($fields) {
            return self::err('validation_failed', 'Проверьте поля запроса.', 422, ['fields' => $fields]);
        }
        $program = $this->catalog->findProgram($programId, $cycle);
        if (!is_array($program)) {
            return self::err('not_found', 'Программа не найдена.', 404);
        }
        if (PlanBuilder::planKey($program) !== $key) {
            return self::err('validation_failed', 'Ключ плана не соответствует программе и циклу.', 422, ['fields' => ['key' => 'mismatch']]);
        }
        $uid = (int)$user['id'];
        $this->plans->upsert($uid, $key, (string)$program['institutionId'], (string)$program['id'], (string)$program['admissionCycle'],
            $goal, ($this->clock)(), array_key_exists('goal', $body) === false);
        return self::ok($this->present($uid, $this->plans->row($uid, $key), $this->profiles->get($uid)), null, 200);
    }

    public function mark(?array $user, string $key, mixed $body): array
    {
        return $this->withPlan($user, $key, function (int $uid, array $row, array $program) use ($body, $key): array {
            $taskId = is_array($body) ? ($body['taskId'] ?? null) : null;
            $checked = is_array($body) ? ($body['checked'] ?? null) : null;
            if (!is_string($taskId) || !is_bool($checked)) {
                return self::err('validation_failed', 'Нужны taskId (строка) и checked (bool).', 422, ['fields' => ['taskId' => 'required', 'checked' => 'required']]);
            }
            if (!$this->isTask($program, $taskId)) {
                return self::err('validation_failed', 'Такой задачи в плане нет.', 422, ['fields' => ['taskId' => 'unknown_task']]);
            }
            $now = ($this->clock)();
            $this->plans->setMark($uid, $key, $taskId, $checked, self::cleanAt($body['at'] ?? null, $now), $now);
            return $this->planResponse($uid, $key);
        });
    }

    public function personalDeadline(?array $user, string $key, mixed $body): array
    {
        return $this->withPlan($user, $key, function (int $uid, array $row, array $program) use ($body, $key): array {
            $taskId = is_array($body) ? ($body['taskId'] ?? null) : null;
            $date = is_array($body) && array_key_exists('date', $body) ? $body['date'] : false;
            if (!is_string($taskId) || ($date !== null && !Js::isIso($date)) || $date === false) {
                return self::err('validation_failed', 'Нужны taskId и date (YYYY-MM-DD или null).', 422, ['fields' => ['taskId' => 'required', 'date' => 'invalid_value']]);
            }
            if ($date !== null && !self::validDate($date)) {
                return self::err('validation_failed', 'Некорректная дата.', 422, ['fields' => ['date' => 'invalid_value']]);
            }
            if (!$this->isTask($program, $taskId)) {
                return self::err('validation_failed', 'Такой задачи в плане нет.', 422, ['fields' => ['taskId' => 'unknown_task']]);
            }
            $this->plans->setPersonalDeadline($uid, $key, $taskId, $date, ($this->clock)());
            return $this->planResponse($uid, $key);
        });
    }

    /** Foydalanuvchi belgisi "Подано через портал". Rasmiy holatni o'zgartirmaydi. */
    public function submitted(?array $user, string $key, mixed $body): array
    {
        return $this->withPlan($user, $key, function (int $uid) use ($body, $key): array {
            $checked = is_array($body) ? ($body['checked'] ?? null) : null;
            if (!is_bool($checked)) {
                return self::err('validation_failed', 'Нужен checked (bool).', 422, ['fields' => ['checked' => 'required']]);
            }
            $now = ($this->clock)();
            $this->plans->setSubmitted($uid, $key, $checked ? $now : null, $now);
            return $this->planResponse($uid, $key);
        });
    }

    public function deletePlan(?array $user, string $key): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        $uid = (int)$user['id'];
        return $this->plans->delete($uid, $key) ? self::ok(new \stdClass()) : self::notFound();
    }

    // ---------- import (qadam.demo.v1) ----------

    /**
     * POST /api/import/local-state — {profile, selected, plans:{<institutionId>:{<reqId>:bool}}}.
     * Idempotent: mavjud belgilarni o'chirmaydi (faqat true larni qo'shadi), profilda faqat bo'sh maydonlarni to'ldiradi.
     * Noaniq (ko'p dasturli) muassasa kaliti taxmin qilinmaydi -> skipped.
     */
    public function importLocalState(?array $user, mixed $body): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        if (!is_array($body) || array_is_list($body) && $body !== []) {
            return self::err('validation_failed', 'Ожидается объект состояния qadam.demo.v1.', 422);
        }
        $profileIn = $body['profile'] ?? [];
        $plansIn = $body['plans'] ?? [];
        if (($profileIn !== null && !is_array($profileIn)) || ($plansIn !== null && !is_array($plansIn)) || (is_array($plansIn) && $plansIn !== [] && array_is_list($plansIn))) {
            return self::err('validation_failed', 'Поля profile и plans должны быть объектами.', 422);
        }
        $uid = (int)$user['id'];
        $now = ($this->clock)();
        $skipped = [];
        $importedProfile = false;
        $importedPlans = 0;

        $this->pdo->beginTransaction();
        try {
            // profil: faqat yaroqli va hozircha bo'sh maydonlar
            if (is_array($profileIn) && $profileIn) {
                [$clean, $errors] = ProfileValidator::validate($profileIn);
                foreach ($errors as $field => $code) {
                    $skipped[] = ['scope' => 'profile', 'field' => $field, 'reason' => 'invalid_profile_value'];
                }
                $current = $this->profiles->get($uid);
                $merged = $current;
                foreach ($clean as $k => $v) {
                    if ($v !== '' && $current[$k] === '') {
                        $merged[$k] = $v;
                        $importedProfile = true;
                    }
                }
                if ($importedProfile) {
                    $this->profiles->put($uid, $merged, $now);
                }
            }
            foreach ((is_array($plansIn) ? $plansIn : []) as $instId => $marks) {
                $instId = (string)$instId;
                if (str_contains($instId, '|')) {
                    $skipped[] = ['institutionId' => $instId, 'reason' => 'unsupported_key'];
                    continue;
                }
                if (!is_array($marks)) {
                    $skipped[] = ['institutionId' => $instId, 'reason' => 'invalid_plan'];
                    continue;
                }
                $inst = $this->catalog->findInstitution($instId);
                if (!is_array($inst)) {
                    $skipped[] = ['institutionId' => $instId, 'reason' => 'institution_not_found'];
                    continue;
                }
                $programs = is_array($inst['programs'] ?? null) ? array_values($inst['programs']) : [];
                if (count($programs) !== 1) {
                    $skipped[] = ['institutionId' => $instId, 'reason' => 'ambiguous_program'];
                    continue;
                }
                $program = $programs[0];
                $key = PlanBuilder::planKey($program);
                $this->plans->upsert($uid, $key, (string)$program['institutionId'], (string)$program['id'], (string)$program['admissionCycle'], null, $now, true);
                foreach ($marks as $taskId => $value) {
                    if ($value !== true) {
                        continue;                       // false/boshqa qiymatlar mavjud belgini o'chirmaydi
                    }
                    if (!$this->isTask($program, (string)$taskId)) {
                        $skipped[] = ['institutionId' => $instId, 'taskId' => (string)$taskId, 'reason' => 'unknown_task'];
                        continue;
                    }
                    $this->plans->setMark($uid, $key, (string)$taskId, true, $now, $now);
                }
                $importedPlans++;
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
        return self::ok(['imported' => ['profile' => $importedProfile, 'plans' => $importedPlans], 'skipped' => $skipped]);
    }

    // ---------- ichki ----------

    private function withPlan(?array $user, string $key, callable $fn): array
    {
        if (($e = $this->requireUser($user)) !== null) {
            return $e;
        }
        $uid = (int)$user['id'];
        $row = $this->plans->row($uid, $key);
        if ($row === null) {
            return self::notFound();                     // boshqa foydalanuvchi rejasi ham shu javobni oladi
        }
        $program = $this->catalog->findProgram((string)$row['program_id'], (string)$row['cycle']);
        if (!is_array($program)) {
            return self::err('not_found', 'Программа этого плана больше не доступна в каталоге.', 404);
        }
        return $fn($uid, $row, $program);
    }

    private function planResponse(int $uid, string $key): array
    {
        return self::ok($this->present($uid, $this->plans->row($uid, $key), $this->profiles->get($uid)));
    }

    /** Saqlangan qator -> joriy profil bilan qayta hisoblangan plan (JSON shakli). */
    private function present(int $uid, array $row, array $profile): array
    {
        $key = (string)$row['plan_key'];
        $program = $this->catalog->findProgram((string)$row['program_id'], (string)$row['cycle']);
        if (!is_array($program)) {
            return Presenter::unavailable($row);
        }
        $existing = $this->plans->existing($uid, $key);
        $plan = PlanBuilder::createPlan($program, $profile, $existing, ['now' => ($this->clock)(), 'at' => ($this->clock)()]);
        $plan['createdAt'] = $row['created_at'];
        $plan['updatedAt'] = $row['updated_at'];
        return Presenter::plan($plan);
    }

    private function isTask(array $program, string $taskId): bool
    {
        foreach (PlanBuilder::planned($program) as $r) {
            if (($r['id'] ?? null) === $taskId) {
                return true;
            }
        }
        return false;
    }

    /** `institutionId|programId|cycle` -> qismlar yoki null. */
    public static function parseKey(string $key): ?array
    {
        $p = explode('|', $key);
        // 003_plans.sql: plan_key VARCHAR(191), institution_id 64, program_id 128, cycle 16
        if (strlen($key) > 191 || count($p) !== 3 || $p[0] === '' || $p[1] === '' || $p[2] === ''
            || strlen($p[0]) > 64 || strlen($p[1]) > 128 || strlen($p[2]) > 16) {
            return null;
        }
        return ['institutionId' => $p[0], 'programId' => $p[1], 'cycle' => $p[2]];
    }

    private static function validDate(string $d): bool
    {
        $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $d);
        return $dt !== false && $dt->format('Y-m-d') === $d;
    }

    /** Mijoz bergan `at` faqat ISO-8601 bo'lsa olinadi, aks holda server vaqti. */
    private static function cleanAt(mixed $at, string $fallback): string
    {
        if (is_string($at) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/', $at) === 1) {
            return $at;
        }
        return $fallback;
    }

    private static function publicResult(array $r): array
    {
        return [
            'id' => $r['id'], 'label' => $r['label'] ?? null, 'field' => $r['field'] ?? null, 'accepted' => $r['accepted'] ?? [],
            'kind' => $r['kind'] ?? 'profile', 'optional' => (bool)($r['optional'] ?? false),
            'status' => $r['status'], 'reasonCode' => $r['reasonCode'], 'reason' => $r['reason'], 'source' => $r['source'],
        ];
    }

    private function requireUser(?array $user): ?array
    {
        return $user === null || !isset($user['id']) ? self::err('unauthorized', 'Требуется вход в аккаунт.', 401) : null;
    }

    private static function notFound(): array
    {
        return self::err('not_found', 'План не найден.', 404);
    }

    public static function ok(mixed $data, ?array $meta = null, int $status = 200): array
    {
        $body = ['data' => $data];
        if ($meta !== null) {
            $body['meta'] = $meta;
        }
        return ['status' => $status, 'body' => $body];
    }

    public static function err(string $code, string $message, int $status, array $details = []): array
    {
        $e = ['code' => $code, 'message' => $message];
        if ($details) {
            $e['details'] = $details;
        }
        return ['status' => $status, 'body' => ['error' => $e]];
    }
}
