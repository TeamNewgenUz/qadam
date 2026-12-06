<?php
declare(strict_types=1);

use Qadam\Catalog\Importer;
use Qadam\Catalog\Normalizer;
use Qadam\Catalog\SqliteCatalogRepository;

$backend = dirname(__DIR__, 2);
$autoload = $backend . '/src/autoload.php';
if (is_file($autoload)) {
    require_once $autoload;
} else {
    // This suite can run before the Core branch is available.
    spl_autoload_register(static function (string $class) use ($backend): void {
        $prefix = 'Qadam\\Catalog\\';
        if (str_starts_with($class, $prefix)) {
            require $backend . '/src/Catalog/' . substr($class, strlen($prefix)) . '.php';
        }
    });
}

/** Compare object keys independent of JSON serialization order. Arrays retain order. */
function canonicalCatalogFixture(mixed $value): mixed
{
    if (!is_array($value)) {
        return $value;
    }
    if (!array_is_list($value)) {
        ksort($value, SORT_STRING);
    }
    return array_map(canonicalCatalogFixture(...), $value);
}

function assertCatalogSame(mixed $expected, mixed $actual, string $message): void
{
    if (canonicalCatalogFixture($expected) !== canonicalCatalogFixture($actual)) {
        throw new RuntimeException($message . "\nExpected: " . json_encode($expected, JSON_UNESCAPED_UNICODE)
            . "\nActual: " . json_encode($actual, JSON_UNESCAPED_UNICODE));
    }
}

$fixture = json_decode(file_get_contents(dirname(__DIR__) . '/fixtures/catalog-snapshot.json'), true, 512, JSON_THROW_ON_ERROR);
$rawPath = dirname($backend) . '/akademik_litseylar_uz.json';
$db = new PDO('sqlite::memory:', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('PRAGMA foreign_keys = ON');
$repository = new SqliteCatalogRepository($db);
assertCatalogSame(false, $repository->isLoaded(), 'A clean database without the migration is unloaded.');
$db->exec(file_get_contents($backend . '/migrations/002_catalog.sql'));
assertCatalogSame(false, $repository->isLoaded(), 'The migration alone does not import data.');

$importer = new Importer($db);
$result = $importer->importFile($rawPath);
assertCatalogSame($fixture['stats'] + ['skipped' => 0], $result['counts'], 'Import counts');
assertCatalogSame([], $result['warnings'], 'Source warnings');
assertCatalogSame(true, $repository->isLoaded(), 'Import atomically marks the catalog loaded.');
assertCatalogSame(
    ['lyceum' => 69, 'presidential' => 2, 'university' => 2],
    $repository->meta()['counts'],
    'Real and demo counts',
);
foreach ($fixture['programs'] as $expected) {
    $program = $repository->findProgram($expected['id']);
    $actual = array_intersect_key($program, array_flip(['id', 'quota', 'languages']));
    $actual['requirements'] = array_column($program['requirements'], 'id');
    assertCatalogSame($expected, $actual, 'Program parity: ' . $expected['id']);
}
foreach ($fixture['cards'] as $expected) {
    assertCatalogSame($expected, $repository->findInstitution($expected['id']), 'Full card parity: ' . $expected['id']);
}
$catalog = $repository->institutions(null, null, null, null, 1, 100)['data'];
$digest = hash('sha256', json_encode(canonicalCatalogFixture($catalog), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
assertCatalogSame($fixture['catalogSha256'], $digest, 'Full catalog parity with the JavaScript payload');
assertCatalogSame($fixture['next'], $repository->findProgram($fixture['next']['id'], Normalizer::NEXT_CYCLE), 'Next-cycle parity');
assertCatalogSame(6, count(array_filter($repository->findInstitution('AL-08')['programs'],
    static fn (array $program): bool => $program['code'] === '3940000')), 'Repeated foreign-language directions');
assertCatalogSame($fixture['regions'], $repository->regions(null), 'Regions and their order');

$match = $repository->institutions('lyceum', 'toshkent shahri', "o'zbekiston", 'catalog', 1, 100);
foreach (['OʻZBEKISTON', 'o‘zbekiston'] as $query) {
    assertCatalogSame($match, $repository->institutions('lyceum', 'TOSHKENT SHAHRI', $query, 'catalog', 1, 100), 'Apostrophe and region normalization');
}
assertCatalogSame(true, $match['meta']['total'] > 0, 'Search intersects filters.');
assertCatalogSame([], $repository->institutions('lyceum', null, null, 'demo', 1, 100)['data'], 'Mode and category intersect.');
assertCatalogSame([], $repository->institutions(null, null, '_%', null, 1, 100)['data'], 'Search treats wildcard characters literally.');
assertCatalogSame(69, $repository->institutions('lyceum', null, null, null, 2, 24)['meta']['total'], 'Total is calculated before pagination.');
assertCatalogSame(21, count($repository->institutions('lyceum', null, null, null, 3, 24)['data']), 'Last page length');

$importer->importFile($rawPath);
assertCatalogSame(73, (int) $db->query('SELECT COUNT(*) FROM institutions')->fetchColumn(), 'Reimport replaces data.');
assertCatalogSame(263, (int) $db->query('SELECT COUNT(*) FROM programs')->fetchColumn(), 'Reimport does not duplicate programs.');
$oldHash = $db->query("SELECT value FROM catalog_meta WHERE `key` = 'source_sha256'")->fetchColumn();
$badFile = tempnam(sys_get_temp_dir(), 'qadam-catalog-');
try {
    file_put_contents($badFile, '{ damaged json');
    foreach ([$badFile, $badFile . '.missing'] as $path) {
        try {
            $importer->importFile($path);
            throw new RuntimeException('Invalid input did not fail.');
        } catch (InvalidArgumentException) {
            assertCatalogSame($oldHash, $db->query("SELECT value FROM catalog_meta WHERE `key` = 'source_sha256'")->fetchColumn(), 'Invalid file leaves the previous catalog in place.');
        }
    }
    $db->exec("CREATE TRIGGER reject_program BEFORE INSERT ON programs BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    try {
        $importer->importFile($rawPath);
        throw new RuntimeException('The injected failure was not detected.');
    } catch (PDOException) {
        assertCatalogSame(73, (int) $db->query('SELECT COUNT(*) FROM institutions')->fetchColumn(), 'Failed transaction restores institutions.');
        assertCatalogSame(263, (int) $db->query('SELECT COUNT(*) FROM programs')->fetchColumn(), 'Failed transaction restores programs.');
    }
} finally {
    unlink($badFile);
}

$synthetic = Normalizer::normalize(['lyceums' => [
    ['id' => 'AL-01', 'name' => 'Birinchi', 'website_university' => 'http://example.test', 'website_lyceum' => 'https://example.test',
        'directions' => [
            ['code' => '101', 'name' => 'Zero', 'seats_total' => 0, 'seats_by_language' => ['rus' => 0]],
            ['code' => '102', 'name' => 'Unknown'],
            ['code' => '101', 'name' => 'Duplicate'],
            ['name' => 'No code'],
        ]],
    ['id' => 'AL-01', 'name' => 'Duplicate institution'],
    ['id' => 'AL-02', 'name' => 'Empty directions', 'directions' => []],
    false,
]]);
[$first, $second] = $synthetic['institutions'];
assertCatalogSame(0, $first['programs'][0]['quota']['total'], 'Published zero remains zero.');
assertCatalogSame(null, $first['programs'][1]['quota']['total'], 'Unknown quota remains null.');
assertCatalogSame(null, $first['websiteUniversity'], 'HTTP URL is rejected.');
assertCatalogSame('https://example.test', $first['websiteLyceum'], 'HTTPS URL is retained.');
assertCatalogSame([], $second['programs'], 'Empty directions retain the institution.');
assertCatalogSame(4, count($synthetic['skipped']), 'Malformed and duplicate entries are reported.');

echo "PASS catalog: 69 real institutions, 259 real programs, 4 demo cards, full JS parity, search, pagination and rollback.\n";
