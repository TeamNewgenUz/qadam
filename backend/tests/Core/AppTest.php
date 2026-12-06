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

    /** catalog.loaded follows Catalog\Module::isLoaded(): false until an import completes, even if tables/rows exist. */
    public function testHealthCatalogLoadedFollowsTheImport(): void
    {
        $loaded = fn (): bool => $this->call('GET', '/api/health')->body()['data']['catalog']['loaded'];
        $this->assertFalse($loaded(), 'migrated but empty');
        if (!class_exists(\Qadam\Catalog\Importer::class)) {
            return;                                                     // Catalog (BE-2) not in this checkout
        }
        $this->pdo->exec("INSERT INTO institutions (id, category, data_mode, name, payload, sort) VALUES ('T-1', 'lyceum', 'catalog', 'T', '{}', 0)");
        $this->assertFalse($loaded(), 'a row without the import marker is not a loaded catalog');
        $this->pdo->exec('DELETE FROM institutions');
        $file = tempnam(sys_get_temp_dir(), 'qadam-health-');
        try {
            file_put_contents($file, json_encode(['lyceums' => [['id' => 'AL-01', 'name' => 'Birinchi', 'directions' => []]]]));
            (new \Qadam\Catalog\Importer($this->pdo))->importFile($file);
        } finally {
            unlink($file);
        }
        $this->assertTrue($loaded(), 'after a completed import');
    }

    public function testHealthSurvivesWithoutTables(): void
    {
        \Qadam\Core\Db::setPdo(new PDO('sqlite::memory:', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]));
        $res = $this->call('GET', '/api/health');
        $this->assertSame(200, $res->status());
        $this->assertSame(['loaded' => false], $res->body()['data']['catalog']);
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
