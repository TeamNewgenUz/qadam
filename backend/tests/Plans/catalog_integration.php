<?php
declare(strict_types=1);

/**
 * BE-3 ↔ BE-2 integratsiya: Api + HAQIQIY SqliteCatalogRepository + haqiqiy JSON importi.
 * Qadam\Catalog\* mavjud bo'lmasa (feat/be-catalog hali birlashmagan) — o'tkazib yuboriladi.
 */

use Qadam\Plans\Api;

function run_catalog_integration(): void
{
    $root = dirname(__DIR__, 3);
    if (!is_file($root . '/backend/src/Catalog/Importer.php') || !is_file($root . '/backend/migrations/002_catalog.sql')) {
        echo "· katalog integratsiyasi: o‘tkazib yuborildi (Catalog moduli yo‘q)\n";
        return;
    }
    T::section('katalog integratsiyasi (haqiqiy import + SqliteCatalogRepository)');
    spl_autoload_register(static function (string $c) use ($root): void {
        if (str_starts_with($c, 'Qadam\\Catalog\\') && is_file($f = $root . '/backend/src/Catalog/' . substr($c, 14) . '.php')) {
            require_once $f;
        }
    });
    $pdo = new PDO('sqlite::memory:');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_login_at TEXT NULL)');
    $pdo->exec("INSERT INTO users (id, email, password_hash, created_at) VALUES (1, 'a@example.com', 'x', '2026-12-01T00:00:00Z'), (2, 'b@example.com', 'x', '2026-12-01T00:00:00Z')");
    $pdo->exec((string)file_get_contents($root . '/backend/migrations/002_catalog.sql'));
    $pdo->exec((string)file_get_contents($root . '/backend/migrations/003_plans.sql'));
    $res = (new \Qadam\Catalog\Importer($pdo))->importFile($root . '/akademik_litseylar_uz.json');
    T::eq(259, $res['counts']['programs'] ?? null, 'import: 259 dastur');

    $repo = new \Qadam\Catalog\SqliteCatalogRepository($pdo);
    $api = new Api($pdo, $repo, static fn (): string => '2026-12-06T10:00:00Z');
    $u1 = ['id' => 1];
    $u2 = ['id' => 2];
    $D = static fn (array $r): mixed => $r['body']['data'] ?? null;

    // evaluate: haqiqiy dastur, JS fixture bilan bir xil natija (hammasi mos profil)
    $pid = 'AL-01:3940000:ingliz-tili';
    $r = $api->evaluate(null, ['programId' => $pid, 'profile' => ['grade' => 'grade9', 'schoolRecord' => 'no']]);
    T::eq(200, $r['status'], 'haqiqiy katalog: evaluate 200');
    $st = array_column($D($r)['results'], 'status', 'id');
    T::eq(['done', 'needed', 'unknown'], [$st['grade'], $st['school-record'], $st['photo']], 'haqiqiy katalog: statuslar');
    T::eq(6, $D($r)['summary']['total'], 'haqiqiy katalog: 6 baholanadigan talab');

    // fixture bilan paritet: katalogdan kelgan dastur, JS (data.js) dasturi bilan bir xil natija beradi
    $fx = json_decode((string)file_get_contents($root . '/backend/tests/fixtures/evaluate-cases.json'), true);
    foreach ($fx['cases'] as $c) {
        if ($c['name'] === 'hammasi mos') {
            $fromDb = $repo->findProgram('AL-01:3910002');
            $a = Qadam\Plans\Evaluator::evaluate($fromDb, $c['profile']);
            $b = Qadam\Plans\Evaluator::evaluate($c['program'], $c['profile']);
            T::eq(array_column($b, 'status', 'id'), array_column($a, 'status', 'id'), 'katalog dasturi == data.js dasturi (statuslar)');
            T::eq(array_column($b, 'reason', 'id'), array_column($a, 'reason', 'id'), 'katalog dasturi == data.js dasturi (sabablar)');
        }
        if ($c['name'] === '2027/2028 grade9') {
            $a = Qadam\Plans\PlanBuilder::createPlan($repo->findProgram('AL-01:3910002', '2027/2028'), $c['profile'], null, ['now' => $c['now'], 'at' => $c['at']]);
            T::eq($c['expectPlan'], $a, 'katalog 2027/2028 rejasi == data.js (JS fixture)');
        }
    }

    // reja yaratish va 2027/2028 (sana noma'lum) oqimi
    $key = 'AL-01|' . $pid . '|2027/2028';
    $r = $api->putPlan($u1, $key, ['programId' => $pid, 'cycle' => '2027/2028']);
    T::eq(200, $r['status'], 'haqiqiy katalog: plan PUT 200');
    T::ok($D($r)['nextDeadline'] === null && $D($r)['application']['state'] === 'unknown', '2027/2028: faol muddat yo‘q, "Дата уточняется"');
    $r = $api->putPlan($u1, 'AL-01|' . $pid . '|2026/2027', ['programId' => $pid, 'cycle' => '2026/2027']);
    T::eq('closed', $D($r)['application']['state'] ?? null, '2026/2027: ariza yopiq');
    T::eq(404, $api->mark($u2, $key, ['taskId' => 'photo', 'checked' => true])['status'], 'haqiqiy katalog: boshqa foydalanuvchi 404');
    T::eq(404, $api->evaluate(null, ['programId' => 'AL-01:YOQ'])['status'], 'haqiqiy katalog: noma’lum dastur 404');
    $r = $api->evaluate(null, ['programId' => $pid, 'cycle' => '2099/2100']);
    T::eq(422, $r['status'], 'noma’lum sikl: 422');
    T::eq(422, $api->putPlan($u1, 'AL-01|' . $pid . '|2099/2100', ['programId' => $pid, 'cycle' => '2099/2100'])['status'], 'noma’lum sikl: plan PUT 422');

    // import: bitta dasturli demo muassasa; ko'p dasturli litsey — noaniq
    $r = $api->importLocalState($u1, ['profile' => ['grade' => 'grade4'], 'plans' => ['DEMO-PM-01' => ['grade' => true], 'AL-01' => ['grade' => true], 'technopolis' => ['grade' => true]]]);
    T::eq(200, $r['status'], 'haqiqiy katalog: import 200');
    $why = array_column($D($r)['skipped'], 'reason', 'institutionId');
    T::eq(['AL-01' => 'ambiguous_program', 'technopolis' => 'institution_not_found'], $why, 'import: ko‘p dasturli litsey noaniq, eski demo ID topilmadi');
    T::eq(1, $D($r)['imported']['plans'], 'import: demo reja yaratildi');
    $plans = $D($api->listPlans($u1));
    $demo = array_values(array_filter($plans, static fn ($p) => str_starts_with($p['key'], 'DEMO-PM-01|')));
    T::ok(count($demo) === 1 && ($demo[0]['cycle'] ?? '') !== '', 'import: demo reja kaliti katalog dasturidan');
}
