<?php
declare(strict_types=1);

use Qadam\Catalog\Importer;
use Qadam\Tests\TestCase;

/**
 * BE-2 · Catalog\Module through the real Core (App, Router, CSRF): `php backend/tests/run.php Catalog`.
 * The catalog is imported from akademik_litseylar_uz.json into the per-test in-memory database.
 */
final class CatalogModuleTest extends TestCase
{
    private const PID = 'AL-01:3910002';

    private string $raw;

    public function setUp(): void
    {
        $this->raw = dirname(__DIR__, 3) . '/akademik_litseylar_uz.json';
    }

    private function load(): void
    {
        (new Importer($this->pdo))->importFile($this->raw);
    }

    public function testRoutesAnswer503BeforeImportAndIsLoadedFollowsTheData(): void
    {
        $this->assertFalse(\Qadam\Catalog\Module::isLoaded());
        $this->assertError(503, 'catalog_unavailable', $this->call('GET', '/api/catalog/institutions'));
        $this->load();
        $this->assertTrue(\Qadam\Catalog\Module::isLoaded());
        $this->assertSame(200, $this->call('GET', '/api/catalog/meta')->status());
    }

    public function testUnknownCycleIsRejected(): void
    {
        $this->load();
        $path = '/api/catalog/programs/' . rawurlencode(self::PID);
        foreach (['2099/2100', '2025/2026', 'abc'] as $cycle) {
            $this->assertError(422, 'validation_failed', $this->call('GET', $path . '?cycle=' . rawurlencode($cycle)));
        }
        $this->assertSame('2027/2028', $this->call('GET', $path . '?cycle=2027%2F2028')->body()['data']['admissionCycle']);
        $this->assertSame('2026/2027', $this->call('GET', $path)->body()['data']['admissionCycle']);
        $this->assertError(404, 'not_found', $this->call('GET', '/api/catalog/programs/AL-01%3AYOQ'));
    }

    public function testSummaryViewIsSmallAndFullViewKeepsTheOldShape(): void
    {
        $this->load();
        $summary = $this->call('GET', '/api/catalog/institutions?limit=100');       // default view
        $explicit = $this->call('GET', '/api/catalog/institutions?limit=100&view=summary');
        $full = $this->call('GET', '/api/catalog/institutions?limit=100&view=full');
        $this->assertSame($summary->encode(), $explicit->encode(), 'summary is the default');
        $this->assertTrue(strlen($full->encode()) >= 5 * strlen($summary->encode()),
            'summary must be >= 5x smaller: ' . strlen($summary->encode()) . ' vs ' . strlen($full->encode()));

        $card = $summary->body()['data'][0];
        $this->assertSame(['id', 'code', 'name', 'languages', 'subjects', 'quota', 'admissionCycle'],
            array_keys(array_intersect_key($card['programs'][0], array_flip(['id', 'code', 'name', 'languages', 'subjects', 'quota', 'admissionCycle']))));
        $this->assertFalse(array_key_exists('requirements', $card['programs'][0]));
        $this->assertFalse(array_key_exists('sources', $card['programs'][0]));
        $this->assertFalse(array_key_exists('requirements', $card), 'no card-level requirements either');
        $this->assertTrue(array_key_exists('requirements', $full->body()['data'][0]['programs'][0]), 'full keeps requirements');
        $this->assertSame($summary->body()['meta'], $full->body()['meta']);
        $this->assertSame(count($full->body()['data'][0]['programs']), count($card['programs']), 'same programs, fewer fields');
        $this->assertError(422, 'validation_failed', $this->call('GET', '/api/catalog/institutions?view=huge'));

        // single card and program endpoints are always complete
        $one = $this->call('GET', '/api/catalog/institutions/AL-01')->body()['data'];
        $this->assertTrue(array_key_exists('requirements', $one['programs'][0]));
    }

    public function testPaginationEdges(): void
    {
        $this->load();
        foreach (['page=0', 'page=-1', 'page=abc', 'page=1.5', 'page=', 'limit=0', 'limit=-5', 'limit=x'] as $query) {
            $response = $this->call('GET', '/api/catalog/institutions?' . $query);
            // an empty value means "not provided" (defaults), everything else is invalid
            $this->assertSame(str_ends_with($query, '=') ? 200 : 422, $response->status(), $query);
        }
        $clamped = $this->call('GET', '/api/catalog/institutions?limit=1000')->body();
        $this->assertSame(100, $clamped['meta']['limit'], 'limit above 100 is clamped to 100');
        $this->assertSame(73, $clamped['meta']['total']);
        $this->assertCount(73, $clamped['data']);
        $past = $this->call('GET', '/api/catalog/institutions?limit=24&page=99')->body();
        $this->assertSame([], $past['data'], 'a page past the end is empty, not an error');
        $this->assertSame(73, $past['meta']['total']);
        $filtered = $this->call('GET', '/api/catalog/institutions?category=presidential&limit=1&page=2')->body();
        $this->assertSame(2, $filtered['meta']['total'], 'total is counted after filtering');
        $this->assertCount(1, $filtered['data']);
    }

    /** Re-running the import must not touch user plans (they reference program ids without foreign keys). */
    public function testReimportKeepsUserPlans(): void
    {
        if (!class_exists(\Qadam\Plans\Module::class)) {
            return;                       // Plans (BE-3) not in this checkout
        }
        $this->load();
        $this->assertSame(201, $this->call('POST', '/api/auth/register', ['email' => 'reimport@example.test', 'password' => 'correct-horse-9'])->status());
        $key = rawurlencode('AL-01|' . self::PID . '|2027/2028');
        $this->assertTrue(in_array($this->call('PUT', "/api/plans/$key", ['programId' => self::PID, 'cycle' => '2027/2028'])->status(), [200, 201], true), 'plan created');
        $this->assertSame(200, $this->call('POST', "/api/plans/$key/marks", ['taskId' => 'entrance-test', 'checked' => true])->status());

        $snapshot = fn () => [
            $this->pdo->query('SELECT * FROM plans ORDER BY 1, 2')->fetchAll(PDO::FETCH_ASSOC),
            $this->pdo->query('SELECT * FROM plan_marks ORDER BY 1, 2, 3')->fetchAll(PDO::FETCH_ASSOC),
        ];
        $before = $snapshot();
        $this->assertTrue($before[0] !== [] && $before[1] !== [], 'plan and mark exist');

        $importer = new Importer($this->pdo);
        $importer->importFile($this->raw);
        $importer->importFile($this->raw);
        $this->assertSame($before, $snapshot(), 'import does not touch plans / plan_marks');
        $list = $this->call('GET', '/api/plans');
        $this->assertSame(200, $list->status());
        $this->assertCount(1, $list->body()['data']);
        $this->assertFalse($list->body()['data'][0]['unavailable'] ?? false, 'the program is still in the catalog');

        // a catalog that no longer has the program: the plan degrades to unavailable, never a 500
        $trimmed = json_decode(file_get_contents($this->raw), true, 512, JSON_THROW_ON_ERROR);
        foreach ($trimmed['lyceums'] as &$lyceum) {
            if (($lyceum['id'] ?? null) === 'AL-01') {
                $lyceum['directions'] = array_values(array_filter(
                    $lyceum['directions'],
                    static fn (array $d): bool => ($d['code'] ?? null) !== '3910002',
                ));
            }
        }
        unset($lyceum);
        $file = tempnam(sys_get_temp_dir(), 'qadam-trim-');
        try {
            file_put_contents($file, json_encode($trimmed, JSON_UNESCAPED_UNICODE));
            $importer->importFile($file);
        } finally {
            unlink($file);
        }
        $after = $this->call('GET', '/api/plans');
        $this->assertSame(200, $after->status());
        $this->assertSame(true, $after->body()['data'][0]['unavailable'] ?? null, 'removed program -> unavailable plan');
        $this->assertSame($before[1], $snapshot()[1], 'marks survive a catalog without the program');
    }
}
