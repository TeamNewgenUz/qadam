<?php
declare(strict_types=1);

/** BE-3: HTTP'siz Api testlari (in-memory SQLite + 003 migratsiya). run.php dan chaqiriladi. */

use Qadam\Plans\Api;

/** Katalog stubi: fixture'dagi dasturlar (BE-2 CatalogRepository interfeysini taqlid qiladi). */
final class StubCatalog
{
    /** @var array<string,array<string,array>> programId => cycle => program */
    public array $programs = [];
    /** @var array<string,array> */
    public array $institutions = [];

    public function findProgram(string $programId, ?string $cycle = null): ?array
    {
        $byCycle = $this->programs[$programId] ?? null;
        if ($byCycle === null) { return null; }
        if ($cycle === null) { return reset($byCycle) ?: null; }
        return $byCycle[$cycle] ?? null;
    }

    public function findInstitution(string $id): ?array
    {
        return $this->institutions[$id] ?? null;
    }
}

function make_env(array $fx): array
{
    $pdo = new PDO('sqlite::memory:');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->exec('PRAGMA foreign_keys = ON');
    // 001 (BE-1) hali bo'lmasligi mumkin: kontraktdagi users jadvali
    $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_login_at TEXT NULL)');
    $pdo->exec((string)file_get_contents(dirname(__DIR__, 2) . '/migrations/003_plans.sql'));
    foreach ([1, 2] as $i) {
        $pdo->exec("INSERT INTO users (id, email, password_hash, created_at) VALUES ($i, 'u$i@example.com', 'x', '2026-12-01T00:00:00Z')");
    }
    $find = static function (string $n) use ($fx): array {
        foreach ($fx['cases'] as $c) { if ($c['name'] === $n) { return $c['program']; } }
        throw new RuntimeException($n);
    };
    $P = $find('hammasi mos');                 // AL-01:3910002, 2026/2027
    $PN = $find('2027/2028 grade9');           // o'sha dastur, 2027/2028
    $DEMO = $find('demo PM bo‘sh');            // DEMO-PM-01:DEMO-A, 2027/2028
    $P2 = $find('boshqa dastur (3940000 fransuz)'); // AL-27:3940000:fransuz-tili
    $cat = new StubCatalog();
    $cat->programs[$P['id']] = [$P['admissionCycle'] => $P, $PN['admissionCycle'] => $PN];
    $cat->programs[$DEMO['id']] = [$DEMO['admissionCycle'] => $DEMO];
    $cat->programs[$P2['id']] = [$P2['admissionCycle'] => $P2];
    $cat->institutions['AL-01'] = ['id' => 'AL-01', 'programs' => [$P, $P2]];              // ko'p dasturli (noaniq)
    $cat->institutions['DEMO-PM-01'] = ['id' => 'DEMO-PM-01', 'programs' => [$DEMO]];      // bitta dasturli
    $tick = 0;
    $clock = static function () use (&$tick): string { return sprintf('2026-12-06T10:%02d:%02dZ', intdiv(++$tick, 60) % 60, $tick % 60); };
    return ['pdo' => $pdo, 'api' => new Api($pdo, $cat, $clock), 'cat' => $cat, 'P' => $P, 'PN' => $PN, 'DEMO' => $DEMO, 'P2' => $P2];
}

function run_api_tests(array $fx): void
{
    T::section('Api (profil, tekshiruv, rejalar, import)');
    $e = make_env($fx);
    /** @var Api $api */
    $api = $e['api'];
    $u1 = ['id' => 1, 'email' => 'u1@example.com'];
    $u2 = ['id' => 2, 'email' => 'u2@example.com'];
    $keyP = 'AL-01|AL-01:3910002|2026/2027';
    $keyN = 'AL-01|AL-01:3910002|2027/2028';
    $S = static fn (array $r): int => $r['status'];
    $D = static fn (array $r): mixed => $r['body']['data'] ?? null;
    $taskStatus = static function (array $plan, string $id): ?string {
        foreach ($plan['tasks'] as $t) { if ($t['id'] === $id) { return $t['status']; } }
        return null;
    };

    // --- profil ---
    T::eq(401, $S($api->getProfile(null)), 'profil: anonim -> 401');
    T::eq(401, $S($api->putProfile(null, [])), 'profil PUT: anonim -> 401');
    T::eq(['grade' => '', 'schoolRecord' => '', 'photo' => '', 'certificate' => ''], $D($api->getProfile($u1)), 'profil: boshlang‘ich holat bo‘sh');
    $r = $api->putProfile($u1, ['grade' => 'grade9', 'schoolRecord' => 'no', 'photo' => null, 'certificate' => '', 'evil' => 'x']);
    T::eq(200, $S($r), 'profil PUT 200');
    T::eq(['grade' => 'grade9', 'schoolRecord' => 'no', 'photo' => '', 'certificate' => ''], $D($r), 'profil: null/"" = ko‘rsatilmagan, ortiqcha maydon e’tiborsiz');
    $r = $api->putProfile($u1, ['grade' => 'grade99', 'photo' => 'maybe']);
    T::eq(422, $S($r), 'profil: noto‘g‘ri qiymat -> 422');
    T::eq(['grade' => 'invalid_value', 'photo' => 'invalid_value'], $r['body']['error']['details']['fields'] ?? null, 'profil 422: details.fields');
    T::eq('grade9', $D($api->getProfile($u1))['grade'], 'profil: 422 dan keyin eski qiymat saqlangan');
    T::eq(422, $S($api->putProfile($u1, null)), 'profil: tana yo‘q -> 422');
    T::eq(['grade' => '', 'schoolRecord' => '', 'photo' => '', 'certificate' => ''], $D($api->getProfile($u2)), 'profil: foydalanuvchilar ajratilgan');
    $api->putProfile($u1, ['education' => 'grade4']);
    T::eq('grade4', $D($api->getProfile($u1))['grade'], 'profil: eski education kaliti');
    $api->putProfile($u1, ['grade' => 'grade9', 'schoolRecord' => 'no']);

    // --- evaluate ---
    $r = $api->evaluate(null, ['programId' => 'AL-01:3910002', 'profile' => ['grade' => 'grade9', 'schoolRecord' => 'no']]);
    T::eq(200, $S($r), 'evaluate: anonim ham mumkin');
    $res = array_column($D($r)['results'], 'status', 'id');
    T::eq(['done', 'needed', 'unknown'], [$res['grade'], $res['school-record'], $res['photo']], 'evaluate: statuslar');
    T::ok(!in_array('info-passing-scores', array_keys($res), true), 'evaluate: info yo‘q');
    T::eq(['done' => 1, 'needed' => 1, 'unknown' => 4, 'total' => 6, 'emptyProfile' => false], $D($r)['summary'], 'evaluate: summary');
    $first = $D($r)['results'][0];
    T::ok(isset($first['id'], $first['field'], $first['accepted'], $first['label'], $first['status'], $first['reason'], $first['reasonCode']) && array_key_exists('source', $first), 'evaluate: natija maydonlari');
    $r = $api->evaluate(null, ['programId' => 'AL-01:3910002']);
    T::ok($D($r)['summary']['emptyProfile'] === true && $D($r)['summary']['unknown'] === 6, 'evaluate: profil yo‘q -> bo‘sh profil, hammasi unknown');
    $r = $api->evaluate($u1, ['programId' => 'AL-01:3910002']);
    T::eq(1, $D($r)['summary']['done'], 'evaluate: kirgan foydalanuvchining saqlangan profili ishlatiladi');
    $r = $api->evaluate($u1, ['programId' => 'AL-01:3910002', 'profile' => ['grade' => 'grade11']]);
    T::eq('needed', array_column($D($r)['results'], 'status', 'id')['grade'], 'evaluate: tanadagi profil saqlanganidan ustun');
    T::eq(404, $S($api->evaluate(null, ['programId' => 'YOQ'])), 'evaluate: noma’lum dastur -> 404');
    T::eq(422, $S($api->evaluate(null, [])), 'evaluate: programId yo‘q -> 422');
    T::eq(422, $S($api->evaluate(null, ['programId' => 'AL-01:3910002', 'profile' => 'x'])), 'evaluate: profil obyekt emas -> 422');
    $r = $api->evaluate(null, ['programId' => 'AL-01:3910002', 'cycle' => '2027/2028', 'profile' => ['grade' => 'grade9']]);
    T::eq('unknown', array_column($D($r)['results'], 'status', 'id')['apply-portal'], 'evaluate: 2027/2028 varianti');
    T::eq(422, $S($api->evaluate(null, ['programId' => 'AL-01:3910002', 'cycle' => '2099/2100'])), 'evaluate: noma’lum sikl -> 422');
    T::eq(422, $S($api->putPlan($u1, 'AL-01|AL-01:3910002|2099/2100', ['programId' => 'AL-01:3910002', 'cycle' => '2099/2100'])), 'plan PUT: noma’lum sikl -> 422');

    // --- rejalar ---
    T::eq(401, $S($api->listPlans(null)), 'plans: anonim -> 401');
    T::eq(401, $S($api->putPlan(null, $keyP, ['programId' => 'AL-01:3910002'])), 'plan PUT: anonim -> 401');
    T::eq([], $D($api->listPlans($u1)), 'plans: boshida bo‘sh');
    $r = $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002', 'cycle' => '2026/2027']);
    T::eq(200, $S($r), 'plan PUT: yaratildi');
    $plan = $D($r);
    T::eq($keyP, $plan['key'], 'plan kaliti');
    T::eq(5, count($plan['tasks']), 'plan: 5 vazifa (info/ixtiyoriy yo‘q)');
    T::eq('done', $taskStatus($plan, 'grade'), 'plan: profil bo‘yicha avto done');
    T::eq('closed', $plan['application']['state'], 'plan: ariza yopiq (2026/2027)');
    $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002', 'cycle' => '2026/2027']);
    T::eq(1, count($D($api->listPlans($u1))), 'plan: qayta PUT dublikat bermaydi');
    T::eq(422, $S($api->putPlan($u1, 'AL-01|AL-01:3910002|2027/2028', ['programId' => 'AL-01:3910002', 'cycle' => '2026/2027'])), 'plan PUT: kalit/sikl mos emas -> 422');
    T::eq(422, $S($api->putPlan($u1, 'buzuq-kalit', ['programId' => 'AL-01:3910002'])), 'plan PUT: kalit shakli noto‘g‘ri -> 422');
    T::eq(404, $S($api->putPlan($u1, 'X|YOQ|2026/2027', ['programId' => 'YOQ'])), 'plan PUT: noma’lum dastur -> 404');
    T::eq(422, $S($api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002', 'goal' => str_repeat('x', 201)])), 'plan PUT: goal juda uzun -> 422');
    $r = $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002', 'goal' => 'AL-01 ga kirish']);
    T::eq('AL-01 ga kirish', $D($r)['goal'], 'plan: goal saqlandi');
    $r = $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002']);
    T::eq('AL-01 ga kirish', $D($r)['goal'], 'plan: goal berilmasa saqlanib qoladi');
    $r = $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002', 'goal' => null]);
    T::ok($D($r)['goal'] === null, 'plan: goal=null tozalaydi');

    // belgilar
    $r = $api->mark($u1, $keyP, ['taskId' => 'entrance-test', 'checked' => true]);
    T::eq(200, $S($r), 'mark: 200');
    $t = array_values(array_filter($D($r)['tasks'], static fn ($x) => $x['id'] === 'entrance-test'))[0];
    T::ok($t['done'] === true && $t['doneBy'] === 'user' && $t['manual']['checked'] === true, 'mark: qo‘lda belgi ko‘rinadi (doneBy=user)');
    T::eq(2, $D($r)['progress']['done'], 'mark: progress (avto grade + qo‘lda)');
    $api->putPlan($u1, $keyP, ['programId' => 'AL-01:3910002']);
    T::eq(2, $D($api->listPlans($u1))[0]['progress']['done'], 'belgi qayta PUT dan keyin ham saqlanadi');
    T::eq(422, $S($api->mark($u1, $keyP, ['taskId' => 'yoq-task', 'checked' => true])), 'mark: noma’lum vazifa -> 422');
    T::eq(422, $S($api->mark($u1, $keyP, ['taskId' => 'certificate', 'checked' => true])), 'mark: ixtiyoriy talab vazifa emas -> 422');
    T::eq(422, $S($api->mark($u1, $keyP, ['taskId' => 'photo', 'checked' => 'yes'])), 'mark: checked bool emas -> 422');
    // profil o'zgarsa avto holat qayta hisoblanadi, qo'lda belgi qoladi
    $api->putProfile($u1, ['grade' => 'grade11', 'schoolRecord' => 'yes']);
    $plans = $D($api->listPlans($u1));
    T::eq('needed', $taskStatus($plans[0], 'grade'), 'profil o‘zgardi: avto holat qayta hisoblandi');
    T::eq('done', $taskStatus($plans[0], 'school-record'), 'profil o‘zgardi: school-record done');
    $et = array_values(array_filter($plans[0]['tasks'], static fn ($x) => $x['id'] === 'entrance-test'))[0];
    T::ok($et['manual'] !== null && $et['done'], 'profil o‘zgardi: qo‘lda belgi qoldi');
    $api->putProfile($u1, ['grade' => 'grade9', 'schoolRecord' => 'no']);
    $r = $api->mark($u1, $keyP, ['taskId' => 'entrance-test', 'checked' => false]);
    $et = array_values(array_filter($D($r)['tasks'], static fn ($x) => $x['id'] === 'entrance-test'))[0];
    T::ok($et['manual'] === null && !$et['done'], 'mark: belgi olib tashlandi');
    T::eq(0, count((array)$D($r)['manual']), 'mark: manual bo‘sh');
    T::ok(str_contains(json_encode($D($r), JSON_UNESCAPED_UNICODE), '"manual":{}'), 'JSON: bo‘sh manual {} ko‘rinishida');

    // shaxsiy muddat (keyingi sikl: faol sana yo'q)
    $api->putPlan($u1, $keyN, ['programId' => 'AL-01:3910002', 'cycle' => '2027/2028']);
    $r = $api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal', 'date' => '2027-06-01']);
    T::eq(200, $S($r), 'shaxsiy muddat: 200');
    $ap = array_values(array_filter($D($r)['tasks'], static fn ($x) => $x['id'] === 'apply-portal'))[0];
    T::ok($ap['deadline']['state'] === 'personal' && $ap['deadline']['label'] === 'Личный' && $D($r)['nextDeadline'] === null, 'shaxsiy muddat «Личный», faol deadline emas');
    T::eq(422, $S($api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal', 'date' => '2027-02-30'])), 'shaxsiy muddat: mavjud bo‘lmagan sana -> 422');
    T::eq(422, $S($api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal', 'date' => '01.06.2027'])), 'shaxsiy muddat: format -> 422');
    T::eq(422, $S($api->personalDeadline($u1, $keyN, ['taskId' => 'yoq', 'date' => '2027-06-01'])), 'shaxsiy muddat: noma’lum vazifa -> 422');
    T::eq(422, $S($api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal'])), 'shaxsiy muddat: date majburiy -> 422');
    $r = $api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal', 'date' => null]);
    $ap = array_values(array_filter($D($r)['tasks'], static fn ($x) => $x['id'] === 'apply-portal'))[0];
    T::eq('unknown', $ap['deadline']['state'], 'shaxsiy muddat: olib tashlandi');
    T::eq('2026/2027', $ap['deadline']['archive']['cycle'] ?? null, 'arxiv sana alohida ko‘rinadi');
    // shaxsiy muddat + belgi bir qatorda: birini olib tashlash ikkinchisini yo'qotmaydi
    $api->personalDeadline($u1, $keyN, ['taskId' => 'apply-portal', 'date' => '2027-06-01']);
    $api->mark($u1, $keyN, ['taskId' => 'apply-portal', 'checked' => true]);
    $r = $api->mark($u1, $keyN, ['taskId' => 'apply-portal', 'checked' => false]);
    $ap = array_values(array_filter($D($r)['tasks'], static fn ($x) => $x['id'] === 'apply-portal'))[0];
    T::eq('personal', $ap['deadline']['state'], 'belgi o‘chirilganda shaxsiy muddat qoladi');

    // foydalanuvchi belgisi
    $before = $D($api->listPlans($u1))[0]['progress']['done'];
    $r = $api->submitted($u1, $keyP, ['checked' => true]);
    T::eq(200, $S($r), 'submitted: 200');
    T::ok($D($r)['userSubmitted']['by'] === 'user' && $D($r)['officialApplication']['state'] === 'not-integrated' && $D($r)['progress']['done'] === $before, 'submitted: rasmiy holat va progress o‘zgarmadi');
    $r = $api->submitted($u1, $keyP, ['checked' => false]);
    T::ok($D($r)['userSubmitted'] === null, 'submitted: olib tashlandi');
    T::eq(422, $S($api->submitted($u1, $keyP, [])), 'submitted: checked majburiy -> 422');

    // boshqa foydalanuvchi: 404 (403 emas), ro'yxatda ko'rinmaydi
    T::eq([], $D($api->listPlans($u2)), 'u2: o‘zgalar rejasini ko‘rmaydi');
    foreach ([
        'mark' => $api->mark($u2, $keyP, ['taskId' => 'entrance-test', 'checked' => true]),
        'personal-deadline' => $api->personalDeadline($u2, $keyP, ['taskId' => 'apply-portal', 'date' => '2027-06-01']),
        'submitted' => $api->submitted($u2, $keyP, ['checked' => true]),
        'delete' => $api->deletePlan($u2, $keyP),
    ] as $what => $resp) {
        T::eq(404, $S($resp), "u2: $what -> 404 (mavjudligi oshkor bo‘lmaydi)");
    }
    $api->putPlan($u2, $keyP, ['programId' => 'AL-01:3910002']);
    $api->mark($u2, $keyP, ['taskId' => 'photo', 'checked' => true]);
    $u1done = array_values(array_filter($D($api->listPlans($u1)), static fn ($p) => $p['key'] === $keyP))[0];
    $photo1 = array_values(array_filter($u1done['tasks'], static fn ($x) => $x['id'] === 'photo'))[0];
    T::ok($photo1['manual'] === null, 'u1 belgilari u2 ga aralashmaydi');

    // katalogdan yo'qolgan dastur
    $saved = $e['cat']->programs['AL-01:3910002'];
    unset($e['cat']->programs['AL-01:3910002']);
    $list = $D($api->listPlans($u1));
    T::ok(array_filter($list, static fn ($p) => ($p['unavailable'] ?? false) === true) !== [], 'katalogdan yo‘qolgan dastur: unavailable (500 emas)');
    T::eq(404, $S($api->mark($u1, $keyP, ['taskId' => 'photo', 'checked' => true])), 'yo‘qolgan dastur: mark -> 404');
    $e['cat']->programs['AL-01:3910002'] = $saved;

    // o'chirish
    T::eq(200, $S($api->deletePlan($u1, $keyN)), 'plan DELETE');
    T::eq(404, $S($api->deletePlan($u1, $keyN)), 'plan DELETE: takror -> 404');
    $left = $e['pdo']->query("SELECT COUNT(*) FROM plan_marks WHERE user_id = 1 AND plan_key = '" . $keyN . "'")->fetchColumn();
    T::eq(0, (int)$left, 'plan DELETE: belgilar ham o‘chdi');

    // --- import ---
    T::section('import (qadam.demo.v1)');
    $e2 = make_env($fx);
    $api2 = $e2['api'];
    T::eq(401, $S($api2->importLocalState(null, [])), 'import: anonim -> 401');
    T::eq(422, $S($api2->importLocalState($u1, 'matn')), 'import: tana obyekt emas -> 422');
    T::eq(422, $S($api2->importLocalState($u1, ['plans' => [1, 2]])), 'import: plans ro‘yxat -> 422');
    $state = ['profile' => ['grade' => 'grade4', 'schoolRecord' => 'yes', 'photo' => 'maybe'], 'selected' => 'DEMO-PM-01',
        'plans' => ['DEMO-PM-01' => ['grade' => true, 'photo' => false, 'yoq' => true], 'AL-01' => ['grade' => true], 'technopolis' => ['grade' => true], 'a|b|c' => ['x' => true]]];
    $r = $api2->importLocalState($u1, $state);
    T::eq(200, $S($r), 'import: 200');
    T::eq(['profile' => true, 'plans' => 1], $D($r)['imported'], 'import: profil + 1 reja');
    $reasons = array_map(static fn ($s) => $s['reason'], $D($r)['skipped']);
    sort($reasons);
    T::eq(['ambiguous_program', 'institution_not_found', 'invalid_profile_value', 'unknown_task', 'unsupported_key'], $reasons, 'import: skipped sabablari');
    T::eq(['grade' => 'grade4', 'schoolRecord' => 'yes', 'photo' => '', 'certificate' => ''], $D($api2->getProfile($u1)), 'import: yaroqli profil maydonlari');
    $keyD = 'DEMO-PM-01|DEMO-PM-01:DEMO-A|2027/2028';
    $plans = $D($api2->listPlans($u1));
    T::eq(1, count($plans), 'import: bitta dasturli muassasa rejasi yaratildi');
    T::eq($keyD, $plans[0]['key'], 'import: reja kaliti dasturdan olindi');
    $g = array_values(array_filter($plans[0]['tasks'], static fn ($x) => $x['id'] === 'grade'))[0];
    T::ok($g['manual'] !== null, 'import: true belgi qo‘shildi');
    // idempotent: ikkinchi marta
    $api2->importLocalState($u1, $state);
    T::eq(1, count($D($api2->listPlans($u1))), 'import: takror yuborish dublikat bermaydi');
    $cnt = $e2['pdo']->query('SELECT COUNT(*) FROM plan_marks')->fetchColumn();
    T::eq(1, (int)$cnt, 'import: takror yuborish belgilarni ko‘paytirmaydi');
    // false mavjud belgini o'chirmaydi; saqlangan profilni bo'sh bilan bosmaydi
    $api2->importLocalState($u1, ['profile' => ['grade' => '', 'schoolRecord' => 'no'], 'plans' => ['DEMO-PM-01' => ['grade' => false]]]);
    $plans = $D($api2->listPlans($u1));
    $g = array_values(array_filter($plans[0]['tasks'], static fn ($x) => $x['id'] === 'grade'))[0];
    T::ok($g['manual'] !== null, 'import: false mavjud belgini o‘chirmaydi');
    T::eq(['grade' => 'grade4', 'schoolRecord' => 'yes'], array_intersect_key($D($api2->getProfile($u1)), ['grade' => 1, 'schoolRecord' => 1]), 'import: mavjud profil maydonlari bosilmaydi');
    $r = $api2->importLocalState($u2, ['profile' => [], 'plans' => []]);
    T::eq(['profile' => false, 'plans' => 0], $D($r)['imported'], 'import: bo‘sh holat xato emas');
}
