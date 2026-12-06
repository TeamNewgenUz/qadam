<?php
declare(strict_types=1);

namespace Qadam\Core;

/**
 * Settings from the environment and from the repository-root `.env` file (gitignored; see `.env.example`).
 * A real environment variable always wins over the file. Values are kept in this process only (no putenv),
 * and `.env` is never served by the dev router (dotfiles are denied).
 */
final class Env
{
    /** @var array<string, string>|null values parsed from .env */
    private static ?array $file = null;

    public static function get(string $name): ?string
    {
        $real = getenv($name);
        if (is_string($real) && $real !== '') {
            return $real;
        }
        self::$file ??= self::parseFile(dirname(__DIR__, 3) . '/.env');
        $value = self::$file[$name] ?? null;
        return $value === null || $value === '' ? null : $value;
    }

    /** Tests: replace the .env contents for this process (null = read the file again). */
    public static function override(?array $values): void
    {
        self::$file = $values;
    }

    /** @return array<string, string> */
    public static function parseFile(string $path): array
    {
        if (!is_file($path) || !is_readable($path)) {
            return [];
        }
        return self::parse((string)file_get_contents($path));
    }

    /**
     * KEY=value lines. Supports `export KEY=…`, blank lines, `#` comments, "double quotes" (with \n \" \\ escapes),
     * 'single quotes' (literal) and `value # comment` for unquoted values. Invalid lines are ignored.
     * @return array<string, string>
     */
    public static function parse(string $text): array
    {
        $out = [];
        foreach (preg_split('/\r\n|\r|\n/', $text) ?: [] as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#') {
                continue;
            }
            if (!preg_match('/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/', $line, $m)) {
                continue;
            }
            $value = $m[2];
            if ($value !== '' && $value[0] === '"' && preg_match('/^"((?:[^"\\\\]|\\\\.)*)"/', $value, $q)) {
                $value = strtr($q[1], ['\\n' => "\n", '\\"' => '"', '\\\\' => '\\']);
            } elseif ($value !== '' && $value[0] === "'" && preg_match("/^'([^']*)'/", $value, $q)) {
                $value = $q[1];
            } else {
                $value = trim((string)preg_replace('/\s+#.*$/', '', $value));
            }
            $out[$m[1]] = $value;
        }
        return $out;
    }
}
