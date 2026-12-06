<?php
declare(strict_types=1);

namespace Qadam\Ai;

use Qadam\Core\Config;
use Qadam\Core\Env;
use Qadam\Core\HttpException;

/**
 * The configured providers (docs/07 §4). Keys: backend/config.local.php (`ai.openai.key`, `ai.groq.key`), else the
 * environment or the repository-root `.env` (OPENAI_API_KEY, GROQ_API_KEY). Models: `ai.*.model`, else OPENAI_MODEL /
 * GROQ_MODEL. Default provider: `ai.default`, else AI_PROVIDER. Keys never leave the server.
 */
final class Providers
{
    public const DEFINITIONS = [
        'openai' => ['label' => 'OpenAI', 'url' => 'https://api.openai.com/v1/chat/completions', 'env' => 'OPENAI_API_KEY', 'modelEnv' => 'OPENAI_MODEL', 'model' => 'gpt-4.1-mini'],
        'groq' => ['label' => 'Groq', 'url' => 'https://api.groq.com/openai/v1/chat/completions', 'env' => 'GROQ_API_KEY', 'modelEnv' => 'GROQ_MODEL', 'model' => 'llama-3.3-70b-versatile'],
    ];

    /** @var callable|null tests: fake HTTP transport for every provider */
    private static $transport = null;

    public static function useTransport(?callable $transport): void
    {
        self::$transport = $transport;
    }

    public static function get(string $id): Provider
    {
        $def = self::DEFINITIONS[$id] ?? null;
        if ($def === null) {
            throw new \InvalidArgumentException($id);
        }
        $key = Config::get("ai.$id.key");
        if (!is_string($key) || $key === '') {
            $key = Env::get($def['env']);
        }
        $model = Config::get("ai.$id.model");
        if (!is_string($model) || $model === '') {
            $model = Env::get($def['modelEnv']) ?? $def['model'];
        }
        return new Provider(
            $id, $def['label'], (string)Config::get("ai.$id.url", $def['url']), $key,
            $model, self::$transport, (int)Config::get('ai.timeout', 30),
        );
    }

    /** @return array<string, Provider> */
    public static function all(): array
    {
        $out = [];
        foreach (array_keys(self::DEFINITIONS) as $id) {
            $out[$id] = self::get($id);
        }
        return $out;
    }

    /** The configured default, else the first configured provider, else null. */
    public static function defaultId(): ?string
    {
        $all = self::all();
        $preferred = Config::get('ai.default') ?? Env::get('AI_PROVIDER') ?? 'openai';
        if (is_string($preferred) && isset($all[$preferred]) && $all[$preferred]->configured()) {
            return $preferred;
        }
        foreach ($all as $id => $provider) {
            if ($provider->configured()) {
                return $id;
            }
        }
        return null;
    }

    /** Provider requested by the client (or the default): 422 for an unknown id, 503 when it is not configured. */
    public static function pick(mixed $requested): Provider
    {
        if ($requested !== null && $requested !== '') {
            if (!is_string($requested) || !isset(self::DEFINITIONS[$requested])) {
                throw new HttpException('validation_failed', 'Неизвестный ИИ-провайдер.', 422, ['fields' => ['provider' => 'invalid_value']]);
            }
            $provider = self::get($requested);
        } else {
            $id = self::defaultId();
            if ($id === null) {
                throw AiException::make('ai_unavailable', 'ИИ не настроен на сервере: нет ключа OpenAI или Groq.', 503);
            }
            $provider = self::get($id);
        }
        if (!$provider->configured()) {
            throw AiException::make('ai_unavailable', 'Провайдер ' . $provider->label . ' не настроен на сервере.', 503);
        }
        return $provider;
    }
}
