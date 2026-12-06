<?php
declare(strict_types=1);

/**
 * Fast end-to-end check against a RUNNING server (docs/06 §8). Needs the curl extension.
 *
 *   php backend/bin/migrate.php && php backend/bin/import-catalog.php
 *   php -S 127.0.0.1:8080 -t . backend/dev-router.php &
 *   php backend/bin/smoke.php --base=http://127.0.0.1:8080
 *
 * Creates throw-away accounts (smoke-*@example.test) in the target database. Prints ✔/✖ per step; exit 1 on any failure.
 */
$base = 'http://127.0.0.1:8080';
foreach (array_slice($argv, 1) as $arg) {
    if (str_starts_with($arg, '--base=')) {
        $base = rtrim(substr($arg, 7), '/');
    }
}
if (!function_exists('curl_init')) {
    fwrite(STDERR, "The curl extension is required.\n");
    exit(2);
}

final class Smoke
{
    public int $failed = 0;
    public int $passed = 0;
    private string $jar;
    private string $csrf = '';

    public function __construct(private string $base)
    {
        $this->jar = tempnam(sys_get_temp_dir(), 'qadam-smoke-');
    }

    public function __destruct()
    {
        @unlink($this->jar);
    }

    /** @return array{0:int,1:mixed,2:array<string,string>} status, decoded JSON (or raw text), lower-case headers */
    public function call(string $method, string $path, mixed $body = null, array $headers = [], bool $csrf = true, bool $json = true): array
    {
        $ch = curl_init($this->base . $path);
        $send = ['Accept: application/json'];
        if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            if ($csrf) {
                $send[] = 'X-CSRF-Token: ' . $this->token();
            }
            if ($body !== null) {
                $send[] = 'Content-Type: ' . ($headers['Content-Type'] ?? 'application/json');
            }
        }
        foreach ($headers as $name => $value) {
            if ($name !== 'Content-Type') {
                $send[] = "$name: $value";
            }
        }
        $headerLines = [];
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $send,
            CURLOPT_COOKIEJAR => $this->jar, CURLOPT_COOKIEFILE => $this->jar, CURLOPT_TIMEOUT => 20,
            CURLOPT_HEADERFUNCTION => static function ($c, string $line) use (&$headerLines): int {
                if (str_contains($line, ':')) {
                    [$k, $v] = explode(':', $line, 2);
                    $headerLines[strtolower(trim($k))] = trim($v);
                }
                return strlen($line);
            },
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, is_string($body) ? $body : json_encode($body, JSON_UNESCAPED_UNICODE));
        }
        $raw = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        $decoded = $json && is_string($raw) ? json_decode($raw, true) : null;
        return [$status, $decoded ?? $raw, $headerLines];
    }

    /** A fresh token for the current session (the session changes on login/logout). */
    public function token(bool $refresh = false): string
    {
        if ($refresh || $this->csrf === '') {
            [, $body] = $this->call('GET', '/api/auth/csrf');
            $this->csrf = (string)($body['data']['token'] ?? '');
        }
        return $this->csrf;
    }

    public function newSession(): void
    {
        file_put_contents($this->jar, '');
        $this->csrf = '';
    }

    public function check(string $label, bool $ok, string $detail = ''): bool
    {
        $ok ? $this->passed++ : $this->failed++;
        echo ($ok ? "  ✔ " : "  ✖ ") . $label . ($ok || $detail === '' ? '' : "  — $detail") . "\n";
        return $ok;
    }
}

$s = new Smoke($base);
$id = bin2hex(random_bytes(4));
$pass = 'smoke-pass-' . $id;
$email = "smoke-$id@example.test";
$other = "smoke-$id-b@example.test";
$pid = 'AL-01:3910002';
$key = rawurlencode("AL-01|$pid|2027/2028");
$short = static fn (mixed $v): string => substr(json_encode($v, JSON_UNESCAPED_UNICODE) ?: (string)$v, 0, 160);

echo "Smoke: $base\n\n1. Server and catalog\n";
[$st, $b] = $s->call('GET', '/api/health');
$s->check('GET /api/health → 200, db, catalog.loaded', $st === 200 && ($b['data']['db'] ?? false) === true && ($b['data']['catalog']['loaded'] ?? false) === true, $short($b));
[$st, $b] = $s->call('GET', '/api/catalog/meta');
$s->check('catalog: 69 lyceums, 259 programs', ($b['data']['counts']['lyceum'] ?? 0) === 69 && ($b['data']['stats']['programs'] ?? 0) === 259, $short($b['data'] ?? $b));
[$st, $b] = $s->call('GET', '/api/catalog/programs/' . rawurlencode('AL-01:3940000:ingliz-tili'));
$s->check('AL-01:3940000:ingliz-tili quota 52 (2026/2027)', ($b['data']['quota']['total'] ?? null) === 52, $short($b['data']['quota'] ?? $b));
[$st, $b] = $s->call('GET', '/api/catalog/programs/' . rawurlencode('AL-01:3940000:ingliz-tili') . '?cycle=2027%2F2028');
$s->check('next cycle: quota null, previousQuota kept', array_key_exists('total', $b['data']['quota'] ?? []) && $b['data']['quota']['total'] === null && ($b['data']['previousQuota']['total'] ?? null) === 52, $short($b['data']['quota'] ?? $b));
[$st] = $s->call('GET', '/api/catalog/programs/' . rawurlencode($pid) . '?cycle=2099%2F2100');
$s->check('unknown cycle → 422', $st === 422, "status $st");
[$st, $b] = $s->call('GET', '/api/catalog/institutions?q=' . rawurlencode('oʻzbekiston') . '&limit=100');
$s->check('apostrophe search finds the same cards as o\'zbekiston', $st === 200 && ($b['meta']['total'] ?? 0) > 0 && ($s->call('GET', '/api/catalog/institutions?q=' . rawurlencode("o'zbekiston") . '&limit=100')[1]['meta']['total'] ?? -1) === $b['meta']['total']);
[$st, $b] = $s->call('GET', '/api/catalog/institutions?mode=demo');
$s->check('demo cards flagged dataMode:"demo"', ($b['meta']['total'] ?? 0) === 4 && ($b['data'][0]['dataMode'] ?? '') === 'demo', $short($b['meta'] ?? $b));

[$st, $b] = $s->call('GET', '/api/ai/status');
$s->check('GET /api/ai/status → 200 (AI ' . (($b['data']['enabled'] ?? false) ? 'enabled' : 'not configured') . ')', $st === 200 && is_array($b['data']['providers'] ?? null), $short($b));

echo "\n2. Protection\n";
[$st, $b] = $s->call('POST', '/api/auth/login', ['email' => $email, 'password' => 'x'], [], false);
$s->check('POST without CSRF token → 403', $st === 403, "status $st");
[$st] = $s->call('POST', '/api/auth/login', '{"email":"a@b.co","password":"x"}', ['Content-Type' => 'text/plain']);
$s->check('non-JSON Content-Type → 415', $st === 415, "status $st");
[$st] = $s->call('GET', '/api/plans');
$s->check('anonymous GET /api/plans → 401', $st === 401, "status $st");
[$st, $b] = $s->call('POST', '/api/evaluate', ['programId' => $pid, 'profile' => ['grade' => 'grade9', 'schoolRecord' => 'no']]);
$st2 = array_column($b['data']['results'] ?? [], 'status', 'id');
$s->check('anonymous POST /api/evaluate is open (done/needed/unknown)', $st === 200 && ($st2['grade'] ?? '') === 'done' && ($st2['school-record'] ?? '') === 'needed', $short($st2));
foreach (['/backend/config.php', '/.git/config', '/tasks/status/BE-1.md', '/.env', '/backend/storage/qadam.sqlite'] as $private) {
    [$st] = $s->call('GET', $private, null, [], true, false);
    $s->check("GET $private is not served", $st === 404, "status $st");
}
[$st] = $s->call('GET', '/akademik_litseylar_uz.json', null, [], true, false);
$s->check('GET /akademik_litseylar_uz.json served', $st === 200, "status $st");
[$st] = $s->call('GET', '/index.html', null, [], true, false);
$s->check('GET /index.html served', $st === 200, "status $st");

echo "\n3. Account\n";
[$st, $b] = $s->call('POST', '/api/auth/register', ['email' => $email, 'password' => $pass, 'name' => 'Smoke']);
$s->check('register → 201, signed in', $st === 201 && ($b['data']['user']['email'] ?? '') === $email, $short($b));
$s->check('response carries no password or hash', !str_contains(json_encode($b), $pass) && !str_contains(json_encode($b), '$2y$') && !str_contains(json_encode($b), '$argon'));
[$st, $b] = $s->call('GET', '/api/auth/me');
$s->check('me → 200', $st === 200 && ($b['data']['user']['email'] ?? '') === $email);
[$st] = $s->call('POST', '/api/auth/register', ['email' => $email, 'password' => $pass]);
$s->check('duplicate e-mail → 409', $st === 409, "status $st");
$s->call('POST', '/api/auth/logout', new stdClass());
$s->token(true);
[$st] = $s->call('GET', '/api/auth/me');
$s->check('logout → me 401', $st === 401, "status $st");
[$st] = $s->call('POST', '/api/auth/login', ['email' => $email, 'password' => 'wrong-password-1']);
[$st2, $b2] = $s->call('POST', '/api/auth/login', ['email' => "nobody-$id@example.test", 'password' => 'wrong-password-1']);
$s->check('wrong password and unknown e-mail look the same (401)', $st === 401 && $st2 === 401);
[$st, $b] = $s->call('POST', '/api/auth/login', ['email' => $email, 'password' => $pass]);
$s->check('login → 200', $st === 200, $short($b));
$s->token(true);

echo "\n4. Profile, evaluation, plan\n";
[$st, $b] = $s->call('PUT', '/api/profile', ['grade' => 'grade9', 'schoolRecord' => 'no']);
$s->check('PUT /api/profile → 200', $st === 200, $short($b));
[$st] = $s->call('PUT', '/api/profile', ['grade' => 'grade99']);
$s->check('invalid profile → 422', $st === 422, "status $st");
[$st, $b] = $s->call('POST', '/api/evaluate', ['programId' => $pid]);
$s->check('evaluate uses the saved profile', $st === 200 && (array_column($b['data']['results'] ?? [], 'status', 'id')['grade'] ?? '') === 'done');
[$st, $b] = $s->call('PUT', "/api/plans/$key", ['programId' => $pid, 'cycle' => '2027/2028']);
$s->check('PUT plan → 200/201', in_array($st, [200, 201], true), $short($b));
[$st, $b] = $s->call('POST', "/api/plans/$key/marks", ['taskId' => 'entrance-test', 'checked' => true]);
$s->check('mark task → 200', $st === 200, $short($b));
[$st, $b] = $s->call('PUT', "/api/plans/$key/personal-deadline", ['taskId' => 'entrance-test', 'date' => '2027-03-01']);
$s->check('personal deadline → 200', $st === 200, $short($b));
[$st] = $s->call('PUT', "/api/plans/$key/personal-deadline", ['taskId' => 'entrance-test', 'date' => '2027-02-30']);
$s->check('impossible date → 422', $st === 422, "status $st");
[$st, $b] = $s->call('PUT', "/api/plans/$key", ['programId' => $pid, 'cycle' => '2027/2028']);
$marks = json_encode($b['data'] ?? []);
$s->check('re-saving the plan keeps marks, no duplicate', $st === 200 && str_contains($marks, 'entrance-test'));
[$st, $b] = $s->call('GET', '/api/plans');
$s->check('GET /api/plans → exactly one plan', $st === 200 && count($b['data'] ?? []) === 1, $short($b['meta'] ?? $b));

echo "\n5. Import of the old browser state\n";
$legacy = ['profile' => ['education' => 'grade9'], 'plans' => ['DEMO-PM-01' => ['manual' => ['grade' => true]]]];
[$st, $b] = $s->call('POST', '/api/import/local-state', $legacy);
$s->check('import qadam.demo.v1 → 200', $st === 200, $short($b));
[$st, $b2] = $s->call('POST', '/api/import/local-state', $legacy);
[, $listed] = $s->call('GET', '/api/plans');
$s->check('second import does not duplicate', $st === 200 && count($listed['data'] ?? []) === 2, 'plans: ' . count($listed['data'] ?? []));

echo "\n6. Isolation between users\n";
$s->newSession();
[$st] = $s->call('POST', '/api/auth/register', ['email' => $other, 'password' => $pass]);
$s->check('second user registered', $st === 201, "status $st");
[$st] = $s->call('POST', "/api/plans/$key/marks", ['taskId' => 'entrance-test', 'checked' => false]);
$s->check("other user's plan: change → 404 (not 403)", $st === 404, "status $st");
[$st] = $s->call('DELETE', "/api/plans/$key");
$s->check("other user's plan: delete → 404", $st === 404, "status $st");
[, $b] = $s->call('GET', '/api/plans');
$s->check("other user sees no plans", ($b['data'] ?? null) === []);

echo "\n7. Brute-force protection\n";
$s->newSession();
$victim = "smoke-$id-c@example.test";
$codes = [];
for ($i = 1; $i <= 6; $i++) {
    [$st, , $h] = $s->call('POST', '/api/auth/login', ['email' => $victim, 'password' => "wrong-password-$i"]);
    $codes[] = $st;
}
$s->check('attempts 1-5 → 401, the 6th → 429 with Retry-After', array_slice($codes, 0, 5) === [401, 401, 401, 401, 401] && $codes[5] === 429 && (int)($h['retry-after'] ?? 0) > 0, implode(',', $codes));

echo "\n" . ($s->failed === 0 ? '✔ ' : '✖ ') . "{$s->passed} passed, {$s->failed} failed\n";
exit($s->failed === 0 ? 0 : 1);
