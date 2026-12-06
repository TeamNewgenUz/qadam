<?php
declare(strict_types=1);

use Qadam\Core\App;
use Qadam\Core\Request;
use Qadam\Core\Response;
use Qadam\Core\Router;
use Qadam\Tests\TestCase;

final class AppTest extends TestCase
{
    public function testHealth(): void
    {
        $res = $this->call('GET', '/api/health');
        $this->assertSame(200, $res->status());
        $data = $res->body()['data'];
        $this->assertSame('ok', $data['status']);
        $this->assertTrue($data['db']);
        $this->assertSame(['loaded' => false], $data['catalog']);
        $this->assertTrue((bool)preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $data['time']));
    }

    public function testHealthSeesCatalogTable(): void
    {
        // Simulates BE-2's table only to check health's read; not BE-2's schema.
        if (!in_array('institutions', $this->pdo->query("SELECT name FROM sqlite_master WHERE type='table'")->fetchAll(PDO::FETCH_COLUMN), true)) {
            $this->pdo->exec('CREATE TABLE institutions (id VARCHAR(64) PRIMARY KEY)');
        }
        $this->pdo->exec("INSERT INTO institutions (id) VALUES ('T-1')");
        $this->assertSame(['loaded' => true], $this->call('GET', '/api/health')->body()['data']['catalog']);
    }

    public function testUncaughtErrorIs500WithoutDetails(): void
    {
        $app = new App(fn () => $this->session, []);
        $app->router()->add('GET', '/api/boom', static function (): Response {
            throw new RuntimeException('secret internal detail /var/db');
        });
        $res = $app->handle(new Request('GET', '/api/boom'));
        $this->assertError(500, 'server_error', $res);
        $this->assertFalse(str_contains($res->encode(), 'secret'), 'no internal detail in body');
    }

    public function testUnknownApiRouteAndMethod(): void
    {
        $this->assertError(404, 'not_found', $this->call('GET', '/api/does-not-exist'));
        $this->assertError(405, 'method_not_allowed', $this->call('DELETE', '/api/health'));
    }

    public function testRouterIsExposedForModules(): void
    {
        $this->assertTrue($this->app()->router() instanceof Router);
    }
}
