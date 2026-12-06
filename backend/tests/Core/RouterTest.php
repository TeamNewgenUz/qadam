<?php
declare(strict_types=1);

use Qadam\Core\Request;
use Qadam\Core\Response;
use Qadam\Core\Router;
use Qadam\Tests\TestCase;

final class RouterTest extends TestCase
{
    private function router(): Router
    {
        $router = new Router();
        $router->add('GET', '/api/items/{id}', static fn (Request $r): Response => Response::data(['id' => $r->param('id')]));
        $router->add('DELETE', '/api/items/{id}', static fn (Request $r): Response => Response::data(['deleted' => $r->param('id')]));
        $router->add('GET', '/api/plans/{key}/marks', static fn (Request $r): Response => Response::data(['key' => $r->param('key')]));
        return $router;
    }

    public function testParamIsUrlDecoded(): void
    {
        $res = $this->router()->dispatch(new Request('GET', '/api/items/AL-01%3A3940000%3Aingliz-tili'));
        $this->assertSame(200, $res->status());
        $this->assertSame('AL-01:3940000:ingliz-tili', $res->body()['data']['id']);
    }

    public function testRawColonAndPipeInParam(): void
    {
        $res = $this->router()->dispatch(new Request('GET', '/api/plans/AL-01%7CAL-01%3A3910002%7C2027%2F2028/marks'));
        $this->assertSame('AL-01|AL-01:3910002|2027/2028', $res->body()['data']['key']);
        $res = $this->router()->dispatch(new Request('GET', '/api/items/AL-01:3910002'));
        $this->assertSame('AL-01:3910002', $res->body()['data']['id']);
    }

    public function testParamDoesNotCrossSlash(): void
    {
        $this->assertError(404, 'not_found', $this->router()->dispatch(new Request('GET', '/api/items/a/b')));
    }

    public function testNotFound(): void
    {
        $this->assertError(404, 'not_found', $this->router()->dispatch(new Request('GET', '/api/nope')));
    }

    public function testMethodNotAllowedListsAllow(): void
    {
        $res = $this->router()->dispatch(new Request('POST', '/api/items/1'));
        $this->assertError(405, 'method_not_allowed', $res);
        $this->assertSame('GET, DELETE', $res->header('Allow'));
    }

    public function testRegexCharactersInPatternAreLiteral(): void
    {
        $router = new Router();
        $router->add('GET', '/api/a.b', static fn (): Response => Response::data(1));
        $this->assertError(404, 'not_found', $router->dispatch(new Request('GET', '/api/aXb')));
        $this->assertSame(200, $router->dispatch(new Request('GET', '/api/a.b'))->status());
    }

    public function testModuleRoutesAndAppAutoload(): void
    {
        $modules = Qadam\Core\App::modules();
        $this->assertSame('Qadam\\Core\\CoreModule', $modules[0]);
        $this->assertSame('Qadam\\Auth\\Module', $modules[1]);
    }
}
