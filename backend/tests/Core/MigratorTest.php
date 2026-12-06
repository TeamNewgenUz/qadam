<?php
declare(strict_types=1);

use Qadam\Core\Db;
use Qadam\Core\Migrator;
use Qadam\Tests\TestCase;

final class MigratorTest extends TestCase
{
    private function tempDir(array $files): string
    {
        $dir = sys_get_temp_dir() . '/qadam-mig-' . bin2hex(random_bytes(4));
        mkdir($dir);
        foreach ($files as $name => $sql) {
            file_put_contents("$dir/$name", $sql);
        }
        return $dir;
    }

    public function testCoreTablesExistAndForeignKeysOn(): void
    {
        $tables = $this->pdo->query("SELECT name FROM sqlite_master WHERE type = 'table'")->fetchAll(PDO::FETCH_COLUMN);
        foreach (['users', 'rate_limits', 'schema_migrations'] as $t) {
            $this->assertTrue(in_array($t, $tables, true), "table $t");
        }
        $this->assertSame(1, (int)$this->pdo->query('PRAGMA foreign_keys')->fetchColumn());
        $versions = $this->pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
        $this->assertTrue(in_array('001_core', $versions, true));
    }

    public function testRerunIsSafe(): void
    {
        $this->assertSame([], (new Migrator($this->pdo, Migrator::defaultDir()))->migrate());
    }

    public function testNumericOrderAndOnce(): void
    {
        $pdo = Db::connect('sqlite::memory:');
        $dir = $this->tempDir([
            '010_c.sql' => "INSERT INTO t (v) VALUES ('c');",
            '002_b.sql' => "-- comment; with semicolon\nINSERT INTO t (v) VALUES ('b');",
            '001_a.sql' => "CREATE TABLE t (v VARCHAR(10));\nINSERT INTO t (v) VALUES ('a');",
            'notes.sql' => 'garbage',
        ]);
        $m = new Migrator($pdo, $dir);
        $this->assertSame(['001_a', '002_b', '010_c'], $m->migrate());
        $this->assertSame([], $m->migrate());
        $this->assertSame(['a', 'b', 'c'], $pdo->query('SELECT v FROM t ORDER BY rowid')->fetchAll(PDO::FETCH_COLUMN));
    }

    public function testFailedMigrationRollsBack(): void
    {
        $pdo = Db::connect('sqlite::memory:');
        $dir = $this->tempDir([
            '001_a.sql' => 'CREATE TABLE t (v VARCHAR(10));',
            '002_bad.sql' => "INSERT INTO t (v) VALUES ('x');\nINSERT INTO missing_table VALUES (1);",
        ]);
        $this->assertThrows(RuntimeException::class, fn () => (new Migrator($pdo, $dir))->migrate());
        $this->assertSame(0, (int)$pdo->query('SELECT COUNT(*) FROM t')->fetchColumn(), 'partial insert rolled back');
        $this->assertSame(['001_a'], $pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN));
    }

    public function testCliOnFileDatabase(): void
    {
        $db = sys_get_temp_dir() . '/qadam-cli-' . bin2hex(random_bytes(4)) . '.sqlite';
        $local = dirname(__DIR__, 2) . '/config.local.php';
        if (is_file($local)) {
            return; // do not overwrite a developer's local config
        }
        file_put_contents($local, "<?php return ['db.dsn' => 'sqlite:$db'];");
        try {
            $bin = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(dirname(__DIR__, 2) . '/bin/migrate.php');
            exec("$bin 2>&1", $out1, $c1);
            exec("$bin 2>&1", $out2, $c2);
        } finally {
            unlink($local);
        }
        $this->assertSame(0, $c1, implode("\n", $out1));
        $this->assertStringContains('001_core', implode("\n", $out1));
        $this->assertSame(0, $c2);
        $this->assertSame('Nothing to migrate.', $out2[0] ?? '');
        unlink($db);
    }
}
