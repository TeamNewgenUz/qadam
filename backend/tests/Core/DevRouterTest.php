<?php
declare(strict_types=1);

use Qadam\Core\DevRouter;
use Qadam\Tests\TestCase;

final class DevRouterTest extends TestCase
{
    private function root(): string
    {
        return dirname(__DIR__, 3);
    }

    public function testApiGoesToFrontController(): void
    {
        $this->assertSame(['api', null], DevRouter::decide('/api/health', $this->root()));
        $this->assertSame(['api', null], DevRouter::decide('/api/catalog/programs/AL-01%3A1?cycle=2027', $this->root()));
    }

    public function testSiteFilesAreServed(): void
    {
        $root = $this->root();
        $this->assertSame(['static', realpath("$root/index.html")], DevRouter::decide('/', $root));
        $this->assertSame('static', DevRouter::decide('/app.js?v=1', $root)[0]);
        $this->assertSame('static', DevRouter::decide('/akademik_litseylar_uz.json', $root)[0]);
        $this->assertSame('static', DevRouter::decide('/assets/qadam-logo.png', $root)[0]);
        $this->assertSame('static', DevRouter::decide('/assets/stitch/manrope-latin.woff2', $root)[0], 'site fonts');
        $this->assertSame('static', DevRouter::decide('/i18n.js', $root)[0]);
        $this->assertSame('static', DevRouter::decide('/api.js', $root)[0]);
    }

    public function testPrivatePathsAreDenied(): void
    {
        $root = $this->root();
        foreach (['/backend/config.php', '/backend/public/index.php', '/backend/storage/qadam.sqlite', '/.git/config', '/.gitignore',
                  '/%2e%2e/etc/passwd', '/assets/../backend/config.php', '/README.md', '/sync.sh', '/missing.js', '/tests/data-logic.test.js'] as $uri) {
            $this->assertSame('deny', DevRouter::decide($uri, $root)[0], $uri);
        }
    }
}
