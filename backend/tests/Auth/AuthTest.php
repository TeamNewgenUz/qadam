<?php
declare(strict_types=1);

use Qadam\Auth\Auth;
use Qadam\Core\Clock;
use Qadam\Core\HttpException;
use Qadam\Core\Request;
use Qadam\Tests\TestCase;

final class AuthTest extends TestCase
{
    private const PASS = 'correct-horse-9';

    private function register(string $email = 'Ali@Example.uz ', string $password = self::PASS, ?string $name = 'Ali'): Qadam\Core\Response
    {
        return $this->call('POST', '/api/auth/register', ['email' => $email, 'password' => $password, 'name' => $name]);
    }

    public function testCsrfTokenIsStable(): void
    {
        $a = $this->call('GET', '/api/auth/csrf')->body()['data']['token'];
        $b = $this->call('GET', '/api/auth/csrf')->body()['data']['token'];
        $this->assertSame(64, strlen($a));
        $this->assertSame($a, $b);
    }

    public function testRegisterNormalizesEmailAndSignsIn(): void
    {
        $res = $this->register();
        $this->assertSame(201, $res->status());
        $user = $res->body()['data']['user'];
        $this->assertSame('ali@example.uz', $user['email']);
        $this->assertSame('Ali', $user['name']);
        $this->assertSame(['email', 'id', 'name'], (function () use ($user) { $k = array_keys($user); sort($k); return $k; })());
        $this->assertSame($user, $this->call('GET', '/api/auth/me')->body()['data']['user']);
        $hash = $this->pdo->query('SELECT password_hash FROM users')->fetchColumn();
        $this->assertTrue(password_verify(self::PASS, $hash));
    }

    public function testDuplicateEmailIs409(): void
    {
        $this->register();
        $this->call('POST', '/api/auth/logout');
        $this->assertError(409, 'conflict', $this->register('ALI@example.uz'));
    }

    public function testValidationIs422WithFieldDetails(): void
    {
        $res = $this->call('POST', '/api/auth/register', ['email' => 'not-an-email', 'password' => 'short', 'name' => str_repeat('x', 101)]);
        $this->assertError(422, 'validation_failed', $res);
        $details = $res->body()['error']['details'];
        foreach (['email', 'password', 'name'] as $field) {
            $this->assertArrayHasKey($field, $details);
        }
        $this->assertError(422, 'validation_failed', $this->call('POST', '/api/auth/register', ['email' => 'a@b.uz', 'password' => 123456789012]));
        $this->assertError(400, 'bad_request', $this->call('POST', '/api/auth/register', [1, 2]));
        $this->assertError(400, 'bad_request', $this->call('POST', '/api/auth/register', '{oops'));
        $this->assertSame(0, (int)$this->pdo->query('SELECT COUNT(*) FROM users')->fetchColumn());
    }

    public function testLoginLogoutMe(): void
    {
        $this->register();
        $this->call('POST', '/api/auth/logout');
        $this->assertError(401, 'unauthorized', $this->call('GET', '/api/auth/me'));

        $before = $this->session->id();
        $res = $this->call('POST', '/api/auth/login', ['email' => ' ALI@example.uz', 'password' => self::PASS]);
        $this->assertSame(200, $res->status());
        $this->assertSame('ali@example.uz', $res->body()['data']['user']['email']);
        $this->assertFalse($before === $this->session->id(), 'session id regenerated on login');
        $this->assertTrue($this->pdo->query('SELECT last_login_at FROM users')->fetchColumn() !== null);
        $this->assertSame(200, $this->call('GET', '/api/auth/me')->status());

        $out = $this->call('POST', '/api/auth/logout');
        $this->assertSame('{"data":{}}', $out->encode());
        $this->assertError(401, 'unauthorized', $this->call('GET', '/api/auth/me'));
    }

    public function testWrongPasswordAndUnknownEmailLookTheSame(): void
    {
        $this->register();
        $this->call('POST', '/api/auth/logout');
        $wrong = $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => 'wrong-password-1']);
        $unknown = $this->call('POST', '/api/auth/login', ['email' => 'nobody@example.uz', 'password' => 'wrong-password-1']);
        $this->assertError(401, 'unauthorized', $wrong);
        $this->assertSame($wrong->encode(), $unknown->encode());
        $this->assertError(422, 'validation_failed', $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz']));
    }

    public function testPasswordNeverInResponses(): void
    {
        $bodies = [
            $this->register()->encode(),
            $this->call('GET', '/api/auth/me')->encode(),
            $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => self::PASS])->encode(),
            $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => 'wrong-password-1'])->encode(),
        ];
        foreach ($bodies as $body) {
            $this->assertFalse(str_contains($body, self::PASS), 'password leaked: ' . $body);
            $this->assertFalse(str_contains($body, '$2y$') || str_contains($body, '$argon'), 'hash leaked');
            $this->assertFalse(str_contains($body, 'password_hash'), 'hash field leaked');
        }
    }

    public function testRateLimitSixthAttemptIs429(): void
    {
        $this->register();
        $this->call('POST', '/api/auth/logout');
        $baseline = (int)$this->pdo->query('SELECT COUNT(*) FROM rate_limits')->fetchColumn();   // the sign-up throttle row
        Clock::freeze(1_800_000_000);
        for ($i = 1; $i <= 5; $i++) {
            $this->assertError(401, 'unauthorized', $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => 'wrong-password-' . $i]));
        }
        $blocked = $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => self::PASS]);
        $this->assertError(429, 'rate_limited', $blocked);
        $this->assertSame('900', $blocked->header('Retry-After'));

        // Another IP or another email is a different key.
        $this->assertSame(200, $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => self::PASS], [], true, '10.0.0.2')->status());

        // Window passes -> allowed again, and success clears the counter.
        Clock::freeze(1_800_000_000 + 901);
        $this->assertSame(200, $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => self::PASS])->status());
        $this->assertSame($baseline, (int)$this->pdo->query('SELECT COUNT(*) FROM rate_limits')->fetchColumn(), 'a successful login clears its own counter');
        $this->assertFalse(str_contains((string)$this->pdo->query('SELECT GROUP_CONCAT(`key`) FROM rate_limits')->fetchColumn(), 'ali'), 'keys are hashed');
    }

    public function testRehashOnLogin(): void
    {
        $this->register();
        $weak = password_hash(self::PASS, PASSWORD_BCRYPT, ['cost' => 4]);
        $this->pdo->prepare('UPDATE users SET password_hash = ?')->execute([$weak]);
        $this->assertSame(200, $this->call('POST', '/api/auth/login', ['email' => 'ali@example.uz', 'password' => self::PASS])->status());
        $this->assertFalse($weak === $this->pdo->query('SELECT password_hash FROM users')->fetchColumn());
    }

    public function testRequireHelperFor401(): void
    {
        $e = $this->assertThrows(HttpException::class, fn () => Auth::require(new Request('GET', '/api/profile')));
        $this->assertSame(401, $e->status);
        $this->register();
        $r = new Request('GET', '/api/profile');
        Auth::boot($r, $this->session);
        $this->assertSame('ali@example.uz', Auth::require($r)['email']);
    }

    public function testDeletedUserSessionIsAnonymous(): void
    {
        $this->register();
        $this->pdo->exec('DELETE FROM users');
        $this->assertError(401, 'unauthorized', $this->call('GET', '/api/auth/me'));
    }
}
