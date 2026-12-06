<?php
declare(strict_types=1);

use Qadam\Tests\TestCase;

final class CsrfTest extends TestCase
{
    public function testUnsafeMethodsNeedToken(): void
    {
        $body = ['email' => 'a@b.uz', 'password' => 'long-enough-1'];
        $this->assertError(403, 'csrf_failed', $this->call('POST', '/api/auth/register', $body, [], false));
        $this->call('GET', '/api/auth/csrf');
        $this->assertError(403, 'csrf_failed', $this->call('POST', '/api/auth/register', $body, ['X-CSRF-Token' => str_repeat('0', 64)]));
        $this->assertError(403, 'csrf_failed', $this->call('POST', '/api/auth/logout', null, [], false));
        foreach (['PUT', 'PATCH', 'DELETE'] as $method) {
            $this->assertError(403, 'csrf_failed', $this->call($method, '/api/anything', null, [], false));
        }
        $this->assertSame(201, $this->call('POST', '/api/auth/register', $body)->status());
    }

    public function testSafeMethodsDoNotNeedToken(): void
    {
        $this->assertSame(200, $this->call('GET', '/api/health', null, [], false)->status());
    }

    public function testTokenSurvivesLogin(): void
    {
        $token = $this->call('GET', '/api/auth/csrf')->body()['data']['token'];
        $this->call('POST', '/api/auth/register', ['email' => 'a@b.uz', 'password' => 'long-enough-1'], ['X-CSRF-Token' => $token]);
        // api.js caches the token: the same one keeps working after sign-in (session id rotated, data kept).
        $this->assertSame(200, $this->call('POST', '/api/auth/logout', null, ['X-CSRF-Token' => $token])->status());
    }
}
