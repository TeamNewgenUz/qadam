<?php
declare(strict_types=1);

namespace Qadam\Tests;

use Qadam\Auth\ArraySession;
use Qadam\Core\App;
use Qadam\Core\Clock;
use Qadam\Core\Config;
use Qadam\Core\Db;
use Qadam\Core\Migrator;
use Qadam\Core\Request;
use Qadam\Core\Response;

final class AssertionFailed extends \Exception {}

/**
 * Base class for backend/tests/**\/*Test.php. Every test method gets a fresh in-memory SQLite with all migrations applied.
 * Helpers: $this->pdo, $this->app(), $this->call(method, path, body, headers) — one ArraySession per test acts as the browser cookie.
 */
abstract class TestCase
{
    protected \PDO $pdo;
    protected ArraySession $session;
    private ?App $app = null;

    public function setUpDatabase(): void
    {
        Config::reset();
        Config::override(['log.dir' => sys_get_temp_dir() . '/qadam-test-logs']);
        Clock::freeze(null);
        $this->pdo = Db::connect('sqlite::memory:');
        Db::setPdo($this->pdo);
        (new Migrator($this->pdo, Migrator::defaultDir()))->migrate();
        $this->session = new ArraySession();
        $this->app = null;
    }

    public function setUp(): void {}
    public function tearDown(): void {}

    protected function app(): App
    {
        return $this->app ??= new App(fn (Request $r) => $this->session);
    }

    /** Sends a request through the full App. $body array -> JSON; string -> raw. Unsafe methods get the CSRF token unless $csrf=false. */
    protected function call(string $method, string $path, mixed $body = null, array $headers = [], bool $csrf = true, string $ip = '127.0.0.1'): Response
    {
        if ($csrf && in_array(strtoupper($method), ['POST', 'PUT', 'PATCH', 'DELETE'], true) && !isset($headers['X-CSRF-Token'])) {
            $headers['X-CSRF-Token'] = \Qadam\Auth\Csrf::token($this->session);
        }
        $raw = is_string($body) ? $body : ($body === null ? '' : json_encode($body, JSON_UNESCAPED_UNICODE));
        $query = [];
        parse_str((string)parse_url($path, PHP_URL_QUERY), $query);
        $request = new Request($method, (string)parse_url($path, PHP_URL_PATH), $query, $headers + ['Content-Type' => 'application/json'], $raw, $ip);
        return $this->app()->handle($request);
    }

    // ---- assertions ----
    protected function fail(string $message): never
    {
        throw new AssertionFailed($message);
    }

    protected function assertTrue(mixed $value, string $message = ''): void
    {
        if ($value !== true) {
            $this->fail($message ?: 'Expected true, got ' . var_export($value, true));
        }
    }

    protected function assertFalse(mixed $value, string $message = ''): void
    {
        if ($value !== false) {
            $this->fail($message ?: 'Expected false, got ' . var_export($value, true));
        }
    }

    protected function assertSame(mixed $expected, mixed $actual, string $message = ''): void
    {
        if ($expected !== $actual) {
            $this->fail(($message ? $message . ': ' : '') . 'expected ' . self::dump($expected) . ', got ' . self::dump($actual));
        }
    }

    /** Loose for arrays: key order does not matter. */
    protected function assertEquals(mixed $expected, mixed $actual, string $message = ''): void
    {
        if (self::normalize($expected) != self::normalize($actual)) {
            $this->fail(($message ? $message . ': ' : '') . 'expected ' . self::dump($expected) . ', got ' . self::dump($actual));
        }
    }

    protected function assertNull(mixed $value, string $message = ''): void
    {
        $this->assertSame(null, $value, $message);
    }

    protected function assertCount(int $count, array $value, string $message = ''): void
    {
        $this->assertSame($count, count($value), $message ?: 'count');
    }

    protected function assertArrayHasKey(string|int $key, array $array, string $message = ''): void
    {
        if (!array_key_exists($key, $array)) {
            $this->fail($message ?: 'Missing key ' . $key . ' in ' . self::dump($array));
        }
    }

    protected function assertStringContains(string $needle, string $haystack, string $message = ''): void
    {
        if (!str_contains($haystack, $needle)) {
            $this->fail($message ?: 'Expected to find ' . self::dump($needle) . ' in ' . self::dump($haystack));
        }
    }

    /** @param class-string<\Throwable> $class */
    protected function assertThrows(string $class, callable $fn, string $message = ''): \Throwable
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            if ($e instanceof $class) {
                return $e;
            }
            $this->fail(($message ? $message . ': ' : '') . 'expected ' . $class . ', got ' . $e::class . ': ' . $e->getMessage());
        }
        $this->fail(($message ? $message . ': ' : '') . 'expected ' . $class . ', nothing thrown');
    }

    /** Status + contract error shape in one go. */
    protected function assertError(int $status, string $code, Response $response): void
    {
        $this->assertSame($status, $response->status(), 'status for ' . $code . ' ' . $response->encode());
        $this->assertSame($code, $response->body()['error']['code'] ?? null, 'error.code');
        $this->assertTrue(is_string($response->body()['error']['message'] ?? null), 'error.message');
    }

    private static function normalize(mixed $v): mixed
    {
        if (!is_array($v)) {
            return $v;
        }
        if (!array_is_list($v)) {
            ksort($v);
        }
        return array_map([self::class, 'normalize'], $v);
    }

    private static function dump(mixed $v): string
    {
        return (string)json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
