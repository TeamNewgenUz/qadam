<?php
declare(strict_types=1);

/**
 * php backend/tests/run.php [filter]
 * Runs every backend/tests/**\/*Test.php (classes extending Qadam\Tests\TestCase, methods test*),
 * each method on a fresh in-memory SQLite with all migrations. Then runs any standalone module runner
 * backend/tests/<Module>/run.php as a separate process. Exit code 0 = all green, 1 = failures.
 */
$root = dirname(__DIR__);
require $root . '/src/autoload.php';
require __DIR__ . '/TestCase.php';

use Qadam\Tests\TestCase;

$filter = $argv[1] ?? '';
$pass = 0;
$failures = [];
$files = [];
$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(__DIR__, FilesystemIterator::SKIP_DOTS));
foreach ($it as $file) {
    if (str_ends_with($file->getFilename(), 'Test.php')) {
        $files[] = $file->getPathname();
    }
}
sort($files);

foreach ($files as $path) {
    $before = get_declared_classes();
    require_once $path;
    foreach (array_diff(get_declared_classes(), $before) as $class) {
        if (!is_subclass_of($class, TestCase::class) || (new ReflectionClass($class))->isAbstract()) {
            continue;
        }
        foreach (get_class_methods($class) as $method) {
            if (!str_starts_with($method, 'test') || ($filter !== '' && stripos($class . '::' . $method, $filter) === false)) {
                continue;
            }
            /** @var TestCase $test */
            $test = new $class();
            try {
                $test->setUpDatabase();
                $test->setUp();
                $test->$method();
                $test->tearDown();
                $pass++;
                echo '.';
            } catch (Throwable $e) {
                $failures[] = $class . '::' . $method . "\n    " . $e::class . ': ' . $e->getMessage()
                    . ($e instanceof Qadam\Tests\AssertionFailed ? '' : "\n    at " . $e->getFile() . ':' . $e->getLine());
                echo 'F';
            }
        }
    }
}
echo "\n";

// Standalone module runners (e.g. a module that also tests without Core). Skipped when a filter is given.
$external = 0;
if ($filter === '') {
    foreach (glob(__DIR__ . '/*/run.php') ?: [] as $runner) {
        $output = [];
        exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($runner) . ' 2>&1', $output, $code);
        $name = 'backend/tests/' . basename(dirname($runner)) . '/run.php';
        $external++;
        if ($code !== 0) {
            $failures[] = $name . " exited with $code\n    " . implode("\n    ", array_slice($output, -15));
        } else {
            echo "✔ $name\n";
        }
    }
}

foreach ($failures as $i => $f) {
    echo "\n" . ($i + 1) . ') ' . $f . "\n";
}
printf("\n%s  passed: %d, failed: %d%s\n", $failures ? '✘' : '✔', $pass, count($failures), $external ? ", module runners: $external" : '');
exit($failures ? 1 : 0);
