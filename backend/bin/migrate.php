<?php
declare(strict_types=1);

// php backend/bin/migrate.php — applies new backend/migrations/NNN_*.sql to the configured database (safe to re-run).
require dirname(__DIR__) . '/src/autoload.php';

use Qadam\Core\Db;
use Qadam\Core\Migrator;

if (PHP_SAPI !== 'cli') {
    exit(1);
}
try {
    $applied = (new Migrator(Db::pdo(), Migrator::defaultDir()))->migrate();
    echo $applied === [] ? "Nothing to migrate.\n" : 'Applied: ' . implode(', ', $applied) . "\n";
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
