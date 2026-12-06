<?php
declare(strict_types=1);

/**
 * BE-3 testlari — mustaqil ishga tushirish:  php backend/tests/Plans/run.php
 * (BE-1 umumiy runner'i `backend/tests/run.php` chiqqach shu fayllar ham unga ulanadi; bu skript doim ishlaydi.)
 * JS bilan paritet: backend/tests/fixtures/evaluate-cases.json (backend/tools/gen-fixtures.js, logic.js dan).
 */

$root = dirname(__DIR__, 3);
foreach (['Js', 'Evaluator', 'Deadlines', 'PlanBuilder'] as $c) {
    require_once $root . '/backend/src/Plans/' . $c . '.php';
}
// qolgan Plans klasslari (repository/modul) bo'lsa, yuklanadi
foreach (glob($root . '/backend/src/Plans/*.php') as $f) {
    if (basename($f) === 'Module.php' && !interface_exists('Qadam\\Core\\Module')) {
        continue; // HTTP adapter: BE-1 Core kerak (integratsiyada tekshiriladi)
    }
    require_once $f;
}

use Qadam\Plans\Evaluator;
use Qadam\Plans\PlanBuilder;
use Qadam\Plans\Deadlines;

final class T
{
    public static int $pass = 0;
    public static int $fail = 0;
    public static array $failures = [];

    public static function ok(bool $cond, string $name, string $detail = ''): void
    {
        if ($cond) { self::$pass++; return; }
        self::$fail++;
        self::$failures[] = $name . ($detail !== '' ? "\n    " . $detail : '');
    }

    public static function eq(mixed $expected, mixed $actual, string $name): void
    {
        $e = self::canon($expected);
        $a = self::canon($actual);
        $same = $e === $a;
        self::ok($same, $name, $same ? '' : self::diff($e, $a));
    }

    /** null qiymatlar tushiriladi, kalitlar tartiblanadi; JS {} va [] farqi yo'qoladi. */
    public static function canon(mixed $v): mixed
    {
        if (!is_array($v)) {
            return $v;
        }
        $out = [];
        foreach ($v as $k => $x) {
            if ($x === null) { continue; }
            $out[$k] = self::canon($x);
        }
        if (array_is_list($v)) {
            return array_values($out);
        }
        ksort($out);
        return $out;
    }

    private static function diff(mixed $e, mixed $a, string $path = ''): string
    {
        if (is_array($e) && is_array($a)) {
            foreach (array_unique(array_merge(array_keys($e), array_keys($a))) as $k) {
                $d = self::diff($e[$k] ?? '<yo‘q>', $a[$k] ?? '<yo‘q>', $path . '/' . $k);
                if ($d !== '') { return $d; }
            }
            return '';
        }
        return $e === $a ? '' : $path . ': kutilgan ' . json_encode($e, JSON_UNESCAPED_UNICODE) . ' · haqiqiy ' . json_encode($a, JSON_UNESCAPED_UNICODE);
    }

    public static function section(string $s): void { echo "· $s\n"; }
}

// ---------- 1. JS bilan paritet ----------
T::section('JS paritet (evaluate-cases.json)');
$fx = json_decode((string)file_get_contents($root . '/backend/tests/fixtures/evaluate-cases.json'), true, 512, JSON_THROW_ON_ERROR);
T::ok(count($fx['cases']) >= 40, 'fixture ≥ 40 holat', 'holatlar: ' . count($fx['cases']));
$seenCodes = [];
foreach ($fx['cases'] as $c) {
    $name = $c['name'];
    $res = Evaluator::evaluate($c['program'], $c['profile']);
    $picked = array_map(static fn (array $r): array => [
        'id' => $r['id'], 'label' => $r['label'] ?? null, 'field' => $r['field'] ?? null, 'kind' => $r['kind'] ?? null,
        'optional' => $r['optional'] ?? null, 'status' => $r['status'], 'reasonCode' => $r['reasonCode'],
        'reason' => $r['reason'], 'source' => $r['source'],
    ], $res);
    T::eq($c['expectEvaluate'], $picked, "evaluate · $name");
    foreach ($res as $r) { $seenCodes[$r['reasonCode']] = true; }
    $plan = PlanBuilder::createPlan($c['program'], $c['profile'], $c['existing'], ['now' => $c['now'], 'at' => $c['at']]);
    T::eq($c['expectPlan'], $plan, "plan · $name");
}
foreach (['match', 'mismatch', 'profile-missing', 'profile-invalid', 'value-unclear', 'optional-not-held', 'unverified-rule', 'no-profile-field', 'not-applicable'] as $code) {
    T::ok(isset($seenCodes[$code]), "fixture reasonCode qamrovi: $code");
}

// ---------- 2. Xatti-harakat (fixture'dan mustaqil) ----------
T::section('xatti-harakat');
$byName = static function (string $n) use ($fx): array {
    foreach ($fx['cases'] as $c) { if ($c['name'] === $n) { return $c; } }
    throw new RuntimeException("fixture yo'q: $n");
};
$P = $byName('hammasi mos')['program'];
$NOW = '2026-12-06';

T::ok(Evaluator::isEmptyProfile(null) && Evaluator::isEmptyProfile([]) && Evaluator::isEmptyProfile(['grade' => '', 'photo' => null]), 'bo‘sh profil aniqlanadi');
T::ok(!Evaluator::isEmptyProfile(['education' => 'grade9']), 'eski education kaliti o‘qiladi');
$res = Evaluator::evaluate($P, ['grade' => 'grade9', 'schoolRecord' => 'no', 'photo' => '']);
$st = array_column($res, 'status', 'id');
T::eq(['done', 'needed', 'unknown'], [$st['grade'], $st['school-record'], $st['photo']], 'done / needed / unknown bitta profilda');
T::ok(!in_array('info-passing-scores', array_column($res, 'id'), true), 'info talab baholanmaydi');
$certNo = array_column(Evaluator::evaluate($P, ['certificate' => 'no']), 'status', 'id')['certificate'];
T::eq('unknown', $certNo, 'ixtiyoriy sertifikat yo‘qligi needed emas');
T::eq('unknown', array_column(Evaluator::evaluate($P, ['grade' => 'graduate']), 'status', 'id')['grade'], 'graduate -> unknown (aniq emas)');

$s = Evaluator::summarize($res, ['grade' => 'grade9'], true);
T::eq(['done' => 1, 'needed' => 1, 'unknown' => 4, 'total' => 6, 'emptyProfile' => false], $s, 'summarize');
T::ok(Evaluator::summarize([], null, true)['emptyProfile'] === true, 'summarize: bo‘sh profil belgisi');

// reja: qayta yaratish dublikat bermaydi, belgilar saqlanadi
$plan = PlanBuilder::createPlan($P, ['grade' => 'grade9', 'schoolRecord' => 'no'], null, ['now' => $NOW]);
$ids = array_column($plan['tasks'], 'id');
T::ok(count($ids) === count(array_unique($ids)), 'vazifa ID lari noyob');
T::ok(!in_array('certificate', $ids, true) && !in_array('info-passing-scores', $ids, true), 'ixtiyoriy/info vazifa emas');
$plan = PlanBuilder::setManualMark($plan, 'entrance-test', true, '2026-12-06T10:00:00Z');
$plan = PlanBuilder::setManualMark($plan, 'school-record', true);
$again = PlanBuilder::createPlan($P, ['grade' => 'grade9', 'schoolRecord' => 'no'], $plan, ['now' => $NOW]);
T::eq($ids, array_column($again['tasks'], 'id'), 'qayta yaratish: vazifalar o‘zgarmaydi');
T::eq(3, $again['progress']['done'], 'progress: avto + 2 qo‘lda');
T::eq('AL-01|AL-01:3910002|2026/2027', $again['key'], 'plan kaliti');
$unmarked = PlanBuilder::setManualMark($again, 'entrance-test', false);
T::ok(!isset($unmarked['manual']['entrance-test']) && $unmarked['progress']['done'] === 2, 'belgi olib tashlanadi');
$sub = PlanBuilder::setUserSubmitted($again, true, 'bugun');
T::ok($sub['userSubmitted']['by'] === 'user' && $sub['officialApplication']['state'] === 'not-integrated' && $sub['progress']['done'] === 3, 'userSubmitted rasmiy holat/progressni o‘zgartirmaydi');
$withPd = PlanBuilder::setPersonalDeadline($again, 'entrance-test', '2027-06-01');
T::ok(($withPd['tasks'][array_search('entrance-test', $ids, true)]['deadline']['state'] ?? '') === 'closed', 'tasdiqlangan (yopiq) muddat shaxsiy bilan almashmaydi');
$bad = PlanBuilder::setPersonalDeadline($withPd, 'entrance-test', 'xato');
T::ok(!isset($bad['personalDeadlines']['entrance-test']), 'noto‘g‘ri shaxsiy sana o‘chiriladi');

// 2027/2028: eski sana faol emas
$next = $byName('2027/2028 grade9')['program'];
$np = PlanBuilder::createPlan($next, ['grade' => 'grade9'], null, ['now' => $NOW]);
T::ok($np['nextDeadline'] === null, '2027/2028: nextDeadline null (arxiv faol emas)');
$ap = array_values(array_filter($np['tasks'], static fn ($t) => $t['id'] === 'apply-portal'))[0];
T::ok($ap['deadline']['state'] === 'unknown' && $ap['deadline']['archive']['cycle'] === '2026/2027', 'noma‘lum sana + arxiv alohida');
$pd = PlanBuilder::setPersonalDeadline($np, 'apply-portal', '2027-06-01');
$apPd = array_values(array_filter($pd['tasks'], static fn ($t) => $t['id'] === 'apply-portal'))[0];
T::ok($apPd['deadline']['state'] === 'personal' && $apPd['deadline']['label'] === 'Личный' && $pd['nextDeadline'] === null, 'shaxsiy muddat «Личный», faol deadline emas');

// ariza holati
T::eq('closed', Deadlines::applicationState($P, $NOW)['state'], 'ariza: 2026/2027 yopiq');
T::ok(Deadlines::applicationState($P, $NOW)['canApply'] === false, 'yopiq: ariza o‘chirilgan');
T::eq('unknown', Deadlines::applicationState($next, $NOW)['state'], 'ariza: 2027/2028 noma‘lum');
T::eq('2026-12-06', Deadlines::todayIso('2026-12-06T23:30:00-05:00') === '2026-12-07' ? '2026-12-06' : 'x', 'todayIso UTC ga o‘tkazadi (sinov)');
T::eq('2026-12-07', Deadlines::todayIso('2026-12-06T23:30:00-05:00'), 'todayIso: -05:00 → UTC kuni');

// vazifasiz plan
$empty = PlanBuilder::createPlan(['id' => 'X:1', 'institutionId' => 'X', 'admissionCycle' => '2027/2028', 'requirements' => []], [], null, ['now' => $NOW]);
T::ok($empty['progress']['total'] === 0 && str_contains($empty['progress']['message'], 'нет задач'), 'vazifasiz plan: tushunarli xabar');

require __DIR__ . '/api_tests.php';
run_api_tests($fx);
require __DIR__ . '/catalog_integration.php';
run_catalog_integration();

echo "\n";
foreach (T::$failures as $f) { echo "✖ $f\n"; }
printf("%s  o‘tdi: %d · xato: %d\n", T::$fail === 0 ? '✔' : '✖', T::$pass, T::$fail);
exit(T::$fail === 0 ? 0 : 1);
