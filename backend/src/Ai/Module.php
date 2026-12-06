<?php
declare(strict_types=1);

namespace Qadam\Ai;

use Qadam\Auth\RateLimiter;
use Qadam\Core\Config;
use Qadam\Core\Db;
use Qadam\Core\HttpException;
use Qadam\Core\Module as ModuleContract;
use Qadam\Core\Request;
use Qadam\Core\Response;
use Qadam\Practice\Analytics;

/**
 * /api/ai/*: admission assistant chat, AI practice tests and AI analysis over OpenAI or Groq (docs/07_AI_CONTRACT.md).
 * Open to anonymous visitors with a per-IP limit; signed-in users get a larger per-account limit.
 */
final class Module implements ModuleContract
{
    private const CYCLES = ['2026/2027', '2027/2028'];

    public static function routes(): array
    {
        return [
            ['GET', '/api/ai/status', [self::class, 'status']],
            ['POST', '/api/ai/chat', [self::class, 'chat']],
            ['POST', '/api/ai/practice/generate', [self::class, 'generate']],
            ['POST', '/api/ai/analyze', [self::class, 'analyze']],
        ];
    }

    public static function status(Request $r): Response
    {
        $providers = [];
        foreach (Providers::all() as $id => $p) {
            $providers[] = ['id' => $id, 'label' => $p->label, 'model' => $p->model, 'configured' => $p->configured()];
        }
        $default = Providers::defaultId();
        return Response::data([
            'enabled' => $default !== null, 'defaultProvider' => $default, 'providers' => $providers,
            'limits' => ['perHour' => self::limit($r), 'signedIn' => $r->user() !== null],
        ]);
    }

    public static function chat(Request $r): Response
    {
        $body = self::object($r);
        $lang = self::lang($body);
        $messages = $body['messages'] ?? null;
        if (!is_array($messages) || !array_is_list($messages) || $messages === [] || count($messages) > 20) {
            throw self::invalid('messages');
        }
        $clean = [];
        foreach ($messages as $m) {
            $role = is_array($m) ? ($m['role'] ?? null) : null;
            $content = is_array($m) ? ($m['content'] ?? null) : null;
            if (!in_array($role, ['user', 'assistant'], true) || !is_string($content) || trim($content) === '' || mb_strlen($content) > 2000) {
                throw self::invalid('messages');
            }
            $clean[] = ['role' => $role, 'content' => trim($content)];
        }
        if (end($clean)['role'] !== 'user') {
            throw self::invalid('messages');
        }
        [$context, $meta] = self::programContext($r, $body);
        $provider = Providers::pick($body['provider'] ?? null);
        self::throttle($r);
        $reply = $provider->complete([['role' => 'system', 'content' => Prompts::chat($lang, $context)], ...$clean], false, 0.3, 1200);
        return Response::data(['reply' => trim($reply), 'provider' => $provider->id, 'model' => $provider->model, 'context' => $meta]);
    }

    public static function generate(Request $r): Response
    {
        $body = self::object($r);
        $lang = self::lang($body);
        $track = $body['track'] ?? null;
        if (!is_string($track) || !isset(Prompts::TRACKS[$track])) {
            throw self::invalid('track');
        }
        $subject = is_string($body['subject'] ?? null) ? trim(preg_replace('/\s+/u', ' ', $body['subject']) ?? '') : '';
        if ($subject === '' || mb_strlen($subject) > 80) {
            throw self::invalid('subject');
        }
        $count = $body['count'] ?? 5;
        if (!is_int($count) || $count < 3 || $count > 10) {
            throw self::invalid('count');
        }
        $difficulty = $body['difficulty'] ?? 'medium';
        if (!in_array($difficulty, ['easy', 'medium', 'hard'], true)) {
            throw self::invalid('difficulty');
        }
        $provider = Providers::pick($body['provider'] ?? null);
        self::throttle($r);
        $raw = Output::json($provider->complete(Prompts::generate($track, $subject, $count, $difficulty, $lang), true, 0.5, 3000));
        $questions = Output::questions($raw, $count);
        $id = 'ai-' . substr(hash('sha256', $track . $subject . json_encode($questions, JSON_UNESCAPED_UNICODE) . microtime()), 0, 12);
        return Response::data([
            'test' => [
                'id' => $id, 'track' => $track, 'subject' => $subject, 'difficulty' => $difficulty, 'lang' => $lang,
                'title' => Output::text($raw['title'] ?? null, 160) ?? $subject, 'questions' => $questions,
            ],
            'provider' => $provider->id, 'model' => $provider->model,
        ]);
    }

    public static function analyze(Request $r): Response
    {
        $body = self::object($r);
        $lang = self::lang($body);
        $raw = $body['results'] ?? null;
        if (!is_array($raw) || !array_is_list($raw) || $raw === [] || count($raw) > 50) {
            throw self::invalid('results');
        }
        $results = array_map(Analytics::clean(...), $raw);
        $goal = null;
        if (is_array($body['goal'] ?? null) && isset($body['goal']['programId'])) {
            [$ctx] = self::programContext($r, $body['goal']);
            $goal = $ctx;
        }
        $provider = Providers::pick($body['provider'] ?? null);
        self::throttle($r);
        $analysis = Output::analysis(Output::json($provider->complete(Prompts::analyze($results, Analytics::compute($results), $goal, $lang), true, 0.3, 1500)));
        return Response::data($analysis + ['provider' => $provider->id, 'model' => $provider->model]);
    }

    // ---- helpers ----

    /** @return array{0: ?array, 1: ?array} model context and the short meta echoed to the client */
    private static function programContext(Request $r, array $body): array
    {
        $programId = $body['programId'] ?? null;
        if ($programId === null || $programId === '') {
            return [null, null];
        }
        if (!is_string($programId) || strlen($programId) > 128) {
            throw self::invalid('programId');
        }
        $cycle = $body['cycle'] ?? null;
        if ($cycle !== null && !in_array($cycle, self::CYCLES, true)) {
            throw self::invalid('cycle');
        }
        if (!class_exists(\Qadam\Catalog\Module::class) || !\Qadam\Catalog\Module::isLoaded()) {
            return [null, null];                                       // no catalog: answer without grounding
        }
        $catalog = \Qadam\Catalog\Module::repository();
        $program = $catalog->findProgram($programId, $cycle);
        if ($program === null) {
            throw new HttpException('not_found', 'Программа не найдена.', 404);
        }
        $institution = $catalog->findInstitution((string)($program['institutionId'] ?? ''));
        $evaluation = null;
        $user = $r->user();
        if ($user !== null && class_exists(\Qadam\Plans\Evaluator::class)) {
            $profile = (new \Qadam\Plans\ProfileRepository(Db::pdo()))->get((int)$user['id']);
            $evaluation = array_map(static fn (array $e): array => [
                'requirement' => $e['label'] ?? $e['id'] ?? '', 'status' => $e['status'] ?? 'unknown', 'reason' => $e['reason'] ?? null,
            ], \Qadam\Plans\Evaluator::evaluate($program, $profile));
        }
        $meta = [
            'programId' => $program['id'], 'programName' => $program['name'] ?? null,
            'institutionName' => $program['institutionName'] ?? ($institution['name'] ?? null), 'cycle' => $program['admissionCycle'] ?? $cycle,
        ];
        return [Prompts::programContext($program, $institution, $evaluation), $meta];
    }

    private static function limit(Request $r): int
    {
        return $r->user() !== null ? (int)Config::get('ai.rate.user', 60) : (int)Config::get('ai.rate.anon', 10);
    }

    /** One hit per AI call (after validation, before the paid provider request). */
    private static function throttle(Request $r): void
    {
        $limiter = new RateLimiter(Db::pdo(), self::limit($r), (int)Config::get('ai.rate.window', 3600));
        $user = $r->user();
        $key = RateLimiter::key('ai', $user !== null ? 'user:' . $user['id'] : 'ip:' . $r->ip());
        $wait = $limiter->retryAfter($key);
        if ($wait > 0) {
            throw new HttpException('rate_limited', 'Лимит запросов к ИИ исчерпан. Попробуйте позже.', 429,
                ['retryAfter' => $wait], ['Retry-After' => (string)$wait]);
        }
        $limiter->hit($key);
    }

    private static function object(Request $r): array
    {
        $body = $r->json();
        if (!is_array($body) || (array_is_list($body) && $body !== [])) {
            throw new HttpException('bad_request', 'Ожидается JSON-объект.', 400);
        }
        return $body;
    }

    private static function lang(array $body): string
    {
        $lang = $body['lang'] ?? 'ru';
        if (!in_array($lang, ['ru', 'uz'], true)) {
            throw self::invalid('lang');
        }
        return $lang;
    }

    private static function invalid(string $field): HttpException
    {
        return new HttpException('validation_failed', 'Проверьте параметры запроса.', 422, ['fields' => [$field => 'invalid_value']]);
    }
}
