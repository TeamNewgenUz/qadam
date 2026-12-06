<?php
declare(strict_types=1);

namespace Qadam\Core;

/**
 * Applies backend/migrations/NNN_*.sql in number order, each once (tracked in schema_migrations), each in a transaction.
 * Safe to run again: already applied versions are skipped.
 */
final class Migrator
{
    public function __construct(private \PDO $pdo, private string $dir) {}

    public static function defaultDir(): string
    {
        return dirname(__DIR__, 2) . '/migrations';
    }

    /** @return string[] versions applied by this run */
    public function migrate(): array
    {
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(191) NOT NULL PRIMARY KEY, applied_at VARCHAR(32) NOT NULL)');
        $done = array_flip($this->pdo->query('SELECT version FROM schema_migrations')->fetchAll(\PDO::FETCH_COLUMN));
        $applied = [];
        foreach ($this->files() as $version => $file) {
            if (isset($done[$version])) {
                continue;
            }
            $this->pdo->beginTransaction();
            try {
                foreach (self::statements((string)file_get_contents($file)) as $sql) {
                    $this->pdo->exec($sql);
                }
                $insert = $this->pdo->prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)');
                $insert->execute([$version, gmdate('Y-m-d\TH:i:s\Z')]);
                if ($this->pdo->inTransaction()) {   // MySQL commits implicitly on DDL
                    $this->pdo->commit();
                }
            } catch (\Throwable $e) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                throw new \RuntimeException('Migration ' . $version . ' failed: ' . $e->getMessage(), 0, $e);
            }
            $applied[] = $version;
        }
        return $applied;
    }

    /** @return array<string, string> version (file name without .sql) => path, sorted by leading number */
    public function files(): array
    {
        $files = [];
        foreach (glob($this->dir . '/*.sql') ?: [] as $path) {
            if (preg_match('/^(\d+)_[A-Za-z0-9_-]+$/', basename($path, '.sql'))) {
                $files[basename($path, '.sql')] = $path;
            }
        }
        uksort($files, static fn (string $a, string $b): int => [(int)$a, $a] <=> [(int)$b, $b]);
        return $files;
    }

    /** Splits a SQL file into statements; drops "--" comment lines. Keep ';' out of string literals in migrations. */
    public static function statements(string $sql): array
    {
        $lines = array_filter(preg_split('/\R/', $sql), static fn (string $l): bool => !str_starts_with(ltrim($l), '--'));
        return array_values(array_filter(array_map('trim', explode(';', implode("\n", $lines))), static fn (string $s): bool => $s !== ''));
    }
}
