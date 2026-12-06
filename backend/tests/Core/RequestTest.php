<?php
declare(strict_types=1);

use Qadam\Core\HttpException;
use Qadam\Core\Request;
use Qadam\Core\Response;
use Qadam\Tests\TestCase;

final class RequestTest extends TestCase
{
    public function testJsonObject(): void
    {
        $r = new Request('POST', '/x', [], ['Content-Type' => 'application/json'], '{"name":"Oʻzbek","n":1}');
        $this->assertSame(['name' => 'Oʻzbek', 'n' => 1], $r->json());
    }

    public function testEmptyBodyIsNull(): void
    {
        $this->assertNull((new Request('POST', '/x', [], [], '  '))->json());
    }

    public function testInvalidJsonIs400(): void
    {
        $e = $this->assertThrows(HttpException::class, fn () => (new Request('POST', '/x', [], ['Content-Type' => 'application/json'], '{bad'))->json());
        $this->assertSame(400, $e->status);
        $this->assertSame('bad_request', $e->errorCode);
    }

    public function testTooLargeIs413(): void
    {
        $e = $this->assertThrows(HttpException::class, fn () => (new Request('POST', '/x', [], [], str_repeat('a', 256 * 1024 + 1)))->json());
        $this->assertSame(413, $e->status);
        $e = $this->assertThrows(HttpException::class, fn () => (new Request('POST', '/x', [], ['Content-Length' => '999999'], '{}'))->json());
        $this->assertSame(413, $e->status);
    }

    public function testTooLargeThroughApp(): void
    {
        $this->assertError(413, 'payload_too_large', $this->call('POST', '/api/auth/login', str_repeat(' ', 300 * 1024)));
    }

    public function testHeadersCaseInsensitiveAndQuery(): void
    {
        $r = new Request('get', '/api/x', ['q' => 'tosh'], ['X-CSRF-Token' => 'abc']);
        $this->assertSame('GET', $r->method());
        $this->assertSame('abc', $r->header('x-csrf-token'));
        $this->assertSame('tosh', $r->query('q'));
        $this->assertNull($r->query('missing'));
    }

    public function testResponseShapeAndHeaders(): void
    {
        $res = Response::data(['name' => 'Toshkent shahri ‘ʻ’'], ['total' => 1]);
        $this->assertSame('{"data":{"name":"Toshkent shahri ‘ʻ’"},"meta":{"total":1}}', $res->encode());
        $this->assertSame('nosniff', $res->header('X-Content-Type-Options'));
        $this->assertSame('application/json; charset=utf-8', $res->header('content-type'));
        // json() sends the envelope as given (no double wrapping)
        $this->assertSame('{"data":[1]}', Response::json(['data' => [1]])->encode());
        $this->assertSame('{"error":{"code":"x","message":"m","details":{"f":"bad"}}}', Response::error('x', 'm', 422, ['f' => 'bad'])->encode());
    }
}
