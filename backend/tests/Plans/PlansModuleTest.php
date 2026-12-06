<?php
declare(strict_types=1);

use Qadam\Core\Response;
use Qadam\Tests\TestCase;

/**
 * BE-3 · Plans\Module — haqiqiy Core (App, Router, CSRF, sessiya) va haqiqiy katalog importi orqali.
 * `php backend/tests/run.php Plans` (BE-1 umumiy runneri). Catalog moduli yo'q bo'lsa — testlar o'tkazib yuboriladi.
 */
final class PlansModuleTest extends TestCase
{
    private const PID = 'AL-01:3910002';
    private const PASS = 'correct-horse-9';

    private bool $catalog = false;

    public function setUp(): void
    {
        $root = dirname(__DIR__, 3);
        if (!class_exists(\Qadam\Catalog\Importer::class) || !is_file($root . '/akademik_litseylar_uz.json')) {
            return;
        }
        (new \Qadam\Catalog\Importer($this->pdo))->importFile($root . '/akademik_litseylar_uz.json');
        $this->catalog = true;
    }

    private function key(string $cycle = '2027/2028'): string
    {
        return 'AL-01|' . self::PID . '|' . $cycle;
    }

    private function path(string $cycle = '2027/2028', string $suffix = ''): string
    {
        return '/api/plans/' . rawurlencode($this->key($cycle)) . $suffix;
    }

    private function register(string $email): void
    {
        $this->assertSame(201, $this->call('POST', '/api/auth/register', ['email' => $email, 'password' => self::PASS])->status());
    }

    private function data(Response $r): mixed
    {
        return $r->body()['data'] ?? null;
    }

    public function testEvaluateIsPublic(): void
    {
        if (!$this->catalog) { return; }
        $r = $this->call('POST', '/api/evaluate', ['programId' => self::PID, 'profile' => ['grade' => 'grade9', 'schoolRecord' => 'no']]);
        $this->assertSame(200, $r->status());
        $statuses = array_column($this->data($r)['results'], 'status', 'id');
        $this->assertSame(['done', 'needed', 'unknown'], [$statuses['grade'], $statuses['school-record'], $statuses['photo']]);
        $this->assertSame(404, $this->call('POST', '/api/evaluate', ['programId' => 'AL-01:YOQ'])->status());
        $this->assertSame(422, $this->call('POST', '/api/evaluate', ['programId' => self::PID, 'cycle' => '2099/2100'])->status());
    }

    public function testCsrfAndAuthAreEnforced(): void
    {
        if (!$this->catalog) { return; }
        $this->assertSame(403, $this->call('POST', '/api/evaluate', ['programId' => self::PID], [], false)->status(), 'CSRF tokensiz POST');
        $this->assertSame(401, $this->call('GET', '/api/profile')->status());
        $this->assertSame(401, $this->call('GET', '/api/plans')->status());
        $this->assertSame(401, $this->call('PUT', $this->path(), ['programId' => self::PID])->status());
        $this->assertSame(401, $this->call('POST', '/api/import/local-state', [])->status());
    }

    public function testProfileAndPlanFlow(): void
    {
        if (!$this->catalog) { return; }
        $this->register('a@example.com');
        $this->assertSame(200, $this->call('PUT', '/api/profile', ['grade' => 'grade9', 'schoolRecord' => 'no'])->status());
        $this->assertSame(422, $this->call('PUT', '/api/profile', ['grade' => 'nope'])->status());

        $r = $this->call('PUT', $this->path(), ['programId' => self::PID, 'cycle' => '2027/2028']);
        $this->assertSame(200, $r->status());
        $plan = $this->data($r);
        $this->assertSame($this->key(), $plan['key']);
        $this->assertSame('unknown', $plan['application']['state'], '2027/2028: «Дата уточняется»');
        $this->assertTrue($plan['nextDeadline'] === null);

        $r = $this->call('POST', $this->path('2027/2028', '/marks'), ['taskId' => 'entrance-test', 'checked' => true]);
        $this->assertSame(200, $r->status());
        $this->assertSame(2, $this->data($r)['progress']['done']);

        $r = $this->call('PUT', $this->path('2027/2028', '/personal-deadline'), ['taskId' => 'apply-portal', 'date' => '2027-06-01']);
        $tasks = array_column($this->data($r)['tasks'], null, 'id');
        $this->assertSame('personal', $tasks['apply-portal']['deadline']['state']);
        $this->assertSame(422, $this->call('PUT', $this->path('2027/2028', '/personal-deadline'), ['taskId' => 'apply-portal', 'date' => '2027-02-30'])->status());

        $r = $this->call('POST', $this->path('2027/2028', '/submitted'), ['checked' => true]);
        $this->assertSame('not-integrated', $this->data($r)['officialApplication']['state']);
        $this->assertSame(2, $this->data($r)['progress']['done'], 'foydalanuvchi belgisi progressni o‘zgartirmaydi');

        $this->call('PUT', $this->path(), ['programId' => self::PID, 'cycle' => '2027/2028']);   // qayta PUT: dublikat yo'q, belgilar saqlanadi
        $list = $this->data($this->call('GET', '/api/plans'));
        $this->assertCount(1, $list);
        $this->assertSame(2, $list[0]['progress']['done']);

        $this->assertSame(200, $this->call('DELETE', $this->path())->status());
        $this->assertSame(404, $this->call('DELETE', $this->path())->status());
    }

    public function testClosedCycleAndEmptyObjectsEncoding(): void
    {
        if (!$this->catalog) { return; }
        $this->register('a@example.com');
        $r = $this->call('PUT', $this->path('2026/2027'), ['programId' => self::PID, 'cycle' => '2026/2027']);
        $this->assertSame('closed', $this->data($r)['application']['state']);
        $this->assertFalse($this->data($r)['application']['canApply']);
        $this->assertStringContains('"manual":{}', $r->encode());
        $this->assertStringContains('"personalDeadlines":{}', $r->encode());
    }

    public function testOtherUserCannotTouchPlan(): void
    {
        if (!$this->catalog) { return; }
        $this->register('a@example.com');
        $this->call('PUT', $this->path(), ['programId' => self::PID, 'cycle' => '2027/2028']);
        $this->call('POST', '/api/auth/logout', []);
        $this->register('b@example.com');
        $this->assertSame([], $this->data($this->call('GET', '/api/plans')));
        $this->assertSame(404, $this->call('POST', $this->path('2027/2028', '/marks'), ['taskId' => 'photo', 'checked' => true])->status());
        $this->assertSame(404, $this->call('DELETE', $this->path())->status());
    }

    public function testImportLocalState(): void
    {
        if (!$this->catalog) { return; }
        $this->register('a@example.com');
        $state = ['profile' => ['grade' => 'grade4'], 'plans' => ['DEMO-PM-01' => ['grade' => true], 'AL-01' => ['grade' => true], 'technopolis' => ['grade' => true]]];
        $r = $this->call('POST', '/api/import/local-state', $state);
        $this->assertSame(200, $r->status());
        $this->assertSame(['profile' => true, 'plans' => 1], $this->data($r)['imported']);
        $reasons = array_column($this->data($r)['skipped'], 'reason', 'institutionId');
        $this->assertSame(['AL-01' => 'ambiguous_program', 'technopolis' => 'institution_not_found'], $reasons);
        $this->call('POST', '/api/import/local-state', $state);                      // takror: dublikat yo'q
        $this->assertCount(1, $this->data($this->call('GET', '/api/plans')));
        $this->assertSame(400, $this->call('POST', '/api/import/local-state', 'matn')->status(), 'buzuq JSON -> 400 (Core)');
        $this->assertSame(422, $this->call('POST', '/api/import/local-state', ['plans' => [1, 2]])->status());
    }
}
