<?php
declare(strict_types=1);

use Qadam\Core\Config;
use Qadam\Core\Request;
use Qadam\Tests\TestCase;

/** BE-1 integrator security pass: content type, sign-up throttling, session fixation, no secrets in responses/logs. */
final class SecurityTest extends TestCase
{
    private const PASS = 'correct-horse-9';

    public function testOnlyJsonBodiesAreAccepted(): void
    {
        foreach (['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', ''] as $type) {
            $res = $this->call('POST', '/api/auth/login', '{"email":"a@b.co","password":"x"}', ['Content-Type' => $type]);
            $this->assertError(415, 'unsupported_media_type', $res);
        }
        // JSON variants are fine (401 = reached the handler)
        foreach (['application/json', 'application/json; charset=utf-8', 'APPLICATION/JSON', 'application/vnd.api+json'] as $type) {
            $this->assertSame(401, $this->call('POST', '/api/auth/login', '{"email":"a@b.co","password":"x"}', ['Content-Type' => $type])->status(), $type);
        }
        $this->assertSame(401, $this->call('POST', '/api/auth/login', '{"email":"a@b.co","password":"x"}')->status(), 'default test header');
        $this->assertSame(200, $this->call('GET', '/api/health', null, ['Content-Type' => 'text/plain'])->status(), 'no body, no content-type rule');
    }

    public function testOversizedBodyIs413BeforeAnythingElse(): void
    {
        $big = str_repeat('a', 262145);
        $this->assertError(413, 'payload_too_large', $this->call('POST', '/api/auth/login', '{"x":"' . $big . '"}'));
        $this->assertError(413, 'payload_too_large', $this->call('POST', '/api/auth/login', '{}', ['Content-Length' => '300000']));
    }

    public function testSignupsAreThrottledPerIp(): void
    {
        Config::override(['auth.register_max' => 3]);
        for ($i = 1; $i <= 3; $i++) {
            $this->assertSame(201, $this->call('POST', '/api/auth/register', ['email' => "u$i@example.test", 'password' => self::PASS], [], true, '203.0.113.9')->status());
            $this->call('POST', '/api/auth/logout', null, [], true, '203.0.113.9');
        }
        $blocked = $this->call('POST', '/api/auth/register', ['email' => 'u4@example.test', 'password' => self::PASS], [], true, '203.0.113.9');
        $this->assertError(429, 'rate_limited', $blocked);
        $this->assertTrue((int)$blocked->header('Retry-After') > 0, 'Retry-After');
        $other = $this->call('POST', '/api/auth/register', ['email' => 'u5@example.test', 'password' => self::PASS], [], true, '203.0.113.10');
        $this->assertSame(201, $other->status(), 'another IP is unaffected');
    }

    public function testNoSecretsInResponsesOrStorage(): void
    {
        $reg = $this->call('POST', '/api/auth/register', ['email' => 'leak@example.test', 'password' => self::PASS, 'name' => 'Leak']);
        $this->assertSame(201, $reg->status());
        $login = $this->call('POST', '/api/auth/login', ['email' => 'leak@example.test', 'password' => self::PASS]);
        foreach ([$reg, $login, $this->call('GET', '/api/auth/me')] as $res) {
            $text = $res->encode();
            $this->assertFalse(str_contains($text, self::PASS), 'password in response');
            $this->assertFalse(stripos($text, 'hash') !== false || str_contains($text, '$2y$') || str_contains($text, '$argon'), 'hash in response');
        }
        $stored = (string)$this->pdo->query("SELECT password_hash FROM users WHERE email = 'leak@example.test'")->fetchColumn();
        $this->assertTrue(password_verify(self::PASS, $stored) && $stored !== self::PASS, 'password is stored hashed');
        // the same message for unknown e-mail and wrong password
        $a = $this->call('POST', '/api/auth/login', ['email' => 'nobody@example.test', 'password' => self::PASS]);
        $b = $this->call('POST', '/api/auth/login', ['email' => 'leak@example.test', 'password' => 'wrong-password-1']);
        $this->assertSame($a->encode(), $b->encode(), 'login errors do not reveal which accounts exist');
        $logs = glob(sys_get_temp_dir() . '/qadam-test-logs/*') ?: [];
        foreach ($logs as $file) {
            $this->assertFalse(str_contains((string)file_get_contents($file), self::PASS), 'password in log ' . $file);
        }
    }

    public function testLoginRegeneratesTheSession(): void
    {
        $this->call('GET', '/api/auth/csrf');
        $before = $this->session->id();
        $this->call('POST', '/api/auth/register', ['email' => 'fix@example.test', 'password' => self::PASS]);
        $this->assertTrue($this->session->id() !== $before || $before === '', 'session id changes on sign-in');
    }

    public function testBehindAProxyTheRequestIsSecure(): void
    {
        $_SERVER['HTTP_X_FORWARDED_PROTO'] = 'https';
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_SERVER['REQUEST_URI'] = '/api/health';
        try {
            $this->assertTrue(Request::fromGlobals()->isSecure(), 'X-Forwarded-Proto: https');
            $_SERVER['HTTP_X_FORWARDED_PROTO'] = 'http';
            $this->assertFalse(Request::fromGlobals()->isSecure(), 'plain http stays insecure');
        } finally {
            unset($_SERVER['HTTP_X_FORWARDED_PROTO'], $_SERVER['REQUEST_METHOD'], $_SERVER['REQUEST_URI']);
        }
    }
}
