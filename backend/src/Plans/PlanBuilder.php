<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * Reja qurish — logic.js: createPlan / progress / nextDeadline / setManualMark / ... nusxasi.
 * Sof funksiyalar: DB yo'q. Saqlanadigan narsa faqat belgilar, shaxsiy muddatlar, goal, userSubmitted;
 * vazifalar va holatlar har safar dastur + profil bo'yicha qayta hisoblanadi.
 */
final class PlanBuilder
{
    public static function planKey(array $program): string
    {
        $part = static fn (string $k): string => ($program[$k] ?? null) === null ? '' : Js::str($program[$k]);
        return implode('|', [$part('institutionId'), $part('id'), $part('admissionCycle')]);
    }

    /** Vazifaga aylanadigan talablar: info va ixtiyoriy (optional) emas. */
    public static function planned(array $subject): array
    {
        $out = [];
        foreach (($subject['requirements'] ?? []) as $r) {
            if (is_array($r) && ($r['kind'] ?? null) !== 'info' && !Js::truthy($r['optional'] ?? null)) {
                $out[] = $r;
            }
        }
        return $out;
    }

    /**
     * @param array|null $existing {manual:{taskId:{checked,at}}, personalDeadlines:{taskId:date}, goal, userSubmitted, createdAt, updatedAt}
     * @param array $opts {now?: string|DateTimeInterface, at?: string}
     */
    public static function createPlan(array $program, mixed $profile, ?array $existing = null, array $opts = []): array
    {
        $now = $opts['now'] ?? null;
        $at = $opts['at'] ?? null;
        $prev = $existing ?? [];
        $manual = Js::shallowCopy($prev['manual'] ?? null);
        $personal = Js::shallowCopy($prev['personalDeadlines'] ?? null);
        $evals = [];
        foreach (Evaluator::evaluate($program, $profile) as $e) {
            $evals[$e['id']] = $e;            // dublikat ID: oxirgisi (logic.js bilan bir xil)
        }
        $seen = [];
        $tasks = [];
        foreach (self::planned($program) as $req) {
            $id = $req['id'] ?? null;
            if (!is_string($id) && !is_int($id)) {
                continue;
            }
            if (isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            $ev = $evals[$id];
            $mRaw = $manual[$id] ?? null;
            $m = is_array($mRaw) && Js::truthy($mRaw['checked'] ?? null) ? $mRaw : null;
            $tasks[] = [
                'id' => $id, 'label' => $req['label'] ?? null, 'field' => Js::or($req['field'] ?? null, null),
                'status' => $ev['status'], 'reasonCode' => $ev['reasonCode'], 'reason' => $ev['reason'], 'source' => $ev['source'],
                'manual' => $m ? ['checked' => true, 'at' => Js::or($m['at'] ?? null, null)] : null,
                'done' => $ev['status'] === Evaluator::DONE || $m !== null,
                'doneBy' => $ev['status'] === Evaluator::DONE ? 'profile' : ($m ? 'user' : null),
                'deadline' => Deadlines::deadlineFor($program, $req, $now, $personal[$id] ?? null),
            ];
        }
        $us = $prev['userSubmitted'] ?? null;
        $plan = [
            'key' => self::planKey($program),
            'institutionId' => $program['institutionId'] ?? null,
            'programId' => $program['id'] ?? null,
            'cycle' => $program['admissionCycle'] ?? null,
            'goal' => array_key_exists('goal', $prev) ? $prev['goal'] : null,
            'tasks' => $tasks, 'manual' => $manual, 'personalDeadlines' => $personal,
            'userSubmitted' => Js::truthy($us) ? ['checked' => true, 'at' => Js::or(is_array($us) ? ($us['at'] ?? null) : null, null), 'by' => 'user'] : null,
            'officialApplication' => ['state' => 'not-integrated', 'note' => 'Интеграции с официальным порталом нет; отметка пользователя не является ответом портала.'],
            'application' => Deadlines::applicationState($program, $now),
            'createdAt' => Js::or($prev['createdAt'] ?? null, Js::or($at, null)),
            'updatedAt' => Js::or($at, Js::or($prev['updatedAt'] ?? null, null)),
        ];
        $plan['progress'] = self::progress($plan);
        $plan['nextDeadline'] = self::nextDeadline($plan);
        return $plan;
    }

    /** {done,total,percent,message}. Vazifalar yo'q -> tushunarli xabar. */
    public static function progress(array $plan): array
    {
        $tasks = $plan['tasks'] ?? [];
        $total = count($tasks);
        $done = 0;
        foreach ($tasks as $t) {
            if (!empty($t['done'])) {
                $done++;
            }
        }
        return [
            'done' => $done, 'total' => $total,
            'percent' => $total ? Js::round($done * 100 / $total) : 0,
            'message' => $total ? $done . ' из ' . $total . ' выполнено' : 'В этом плане пока нет задач',
        ];
    }

    /** Eng yaqin TASDIQLANGAN (open) muddat; shaxsiy yoki arxiv sana hisobga olinmaydi. */
    public static function nextDeadline(array $plan): ?array
    {
        $best = null;
        foreach (($plan['tasks'] ?? []) as $t) {
            $d = $t['deadline'] ?? null;
            if (!empty($t['done']) || !is_array($d) || ($d['state'] ?? null) !== 'open') {
                continue;
            }
            if ($best === null || $d['date'] < $best['date']) {
                $best = ['taskId' => $t['id'], 'date' => $d['date'], 'cycle' => $d['cycle'], 'label' => $d['label']];
            }
        }
        return $best;
    }

    /** Qo'lda belgi (immutable). checked=false -> belgi olib tashlanadi. */
    public static function setManualMark(array $plan, string $taskId, bool $checked, ?string $at = null): array
    {
        if ($checked) {
            $plan['manual'][$taskId] = ['checked' => true, 'at' => $at];
        } else {
            unset($plan['manual'][$taskId]);
        }
        return self::refresh($plan);
    }

    public static function setPersonalDeadline(array $plan, string $taskId, ?string $isoDate): array
    {
        if (Js::isIso($isoDate)) {
            $plan['personalDeadlines'][$taskId] = $isoDate;
        } else {
            unset($plan['personalDeadlines'][$taskId]);
        }
        return self::refresh($plan);
    }

    /** Foydalanuvchi belgisi — rasmiy holat (officialApplication) o'zgarmaydi. */
    public static function setUserSubmitted(array $plan, bool $checked, ?string $at = null): array
    {
        $plan['userSubmitted'] = $checked ? ['checked' => true, 'at' => $at, 'by' => 'user'] : null;
        return $plan;
    }

    private static function refresh(array $p): array
    {
        foreach ($p['tasks'] as &$t) {
            $mRaw = $p['manual'][$t['id']] ?? null;
            $m = is_array($mRaw) && Js::truthy($mRaw['checked'] ?? null) ? $mRaw : null;
            $t['manual'] = $m ? ['checked' => true, 'at' => Js::or($m['at'] ?? null, null)] : null;
            $t['done'] = $t['status'] === Evaluator::DONE || $m !== null;
            $t['doneBy'] = $t['status'] === Evaluator::DONE ? 'profile' : ($m ? 'user' : null);
            $st = $t['deadline']['state'] ?? null;
            if ($st !== 'open' && $st !== 'closed') {
                $pd = $p['personalDeadlines'][$t['id']] ?? null;
                $arch = $t['deadline']['archive'] ?? null;
                $cycle = $t['deadline']['cycle'] ?? null;
                $t['deadline'] = Js::isIso($pd)
                    ? ['state' => 'personal', 'date' => $pd, 'from' => null, 'cycle' => $cycle, 'label' => 'Личный', 'archived' => false, 'archive' => $arch, 'personal' => true]
                    : ['state' => 'unknown', 'date' => null, 'from' => null, 'cycle' => $cycle, 'label' => Deadlines::TBD, 'archived' => false, 'archive' => $arch, 'personal' => false];
            }
        }
        unset($t);
        $p['progress'] = self::progress($p);
        $p['nextDeadline'] = self::nextDeadline($p);
        return $p;
    }
}
