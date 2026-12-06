<?php
declare(strict_types=1);

use Qadam\Catalog\Importer;
use Qadam\Core\Db;

require dirname(__DIR__) . '/src/autoload.php';

$options = getopt('', ['json:', 'help'], $rest);
if (isset($options['help'])) {
    fwrite(STDOUT, "Запуск: php backend/bin/import-catalog.php [--json=PATH]\n");
    exit(0);
}
if ($options === false || $rest !== count($argv) || (isset($argv[1]) && !isset($options['json']))
    || (isset($options['json']) && (!is_string($options['json']) || $options['json'] === ''))) {
    fwrite(STDERR, "Запуск: php backend/bin/import-catalog.php [--json=PATH]\n");
    exit(2);
}

try {
    $path = $options['json'] ?? dirname(__DIR__, 2) . '/akademik_litseylar_uz.json';
    $result = (new Importer(Db::pdo()))->importFile($path);
    $counts = $result['counts'];
    printf("Лицеи: %d. Программы: %d. Пропущено: %d.\n",
        $counts['loadedLyceums'], $counts['programs'], $counts['skipped']);
    foreach ($result['skipped'] as $row) {
        fprintf(STDERR, "[%s] %s\n", $row['id'] ?? $row['index'], $row['reason']);
    }
} catch (InvalidArgumentException $error) {
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
} catch (Throwable $error) {
    fwrite(STDERR, 'Импорт не выполнен. Проверьте подключение к SQLite и выполните миграции. ' . $error->getMessage() . "\n");
    exit(1);
}
