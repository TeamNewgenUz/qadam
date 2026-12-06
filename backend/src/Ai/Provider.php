<?php
declare(strict_types=1);

namespace Qadam\Ai;

/**
 * One chat model behind an OpenAI-compatible Chat Completions endpoint (OpenAI, xAI Grok).
 * The HTTP transport is injectable so tests never call the network.
 */
final class Provider
{
    /** @var callable(string $url, array<string,string> $headers, string $body, int $timeout): array{status:int, body:string} */
    private $transport;

    public function __construct(
        public readonly string $id,
        public readonly string $label,
        private readonly string $url,
        private readonly ?string $key,
        public readonly string $model,
        ?callable $transport = null,
        private readonly int $timeout = 30,
    ) {
        $this->transport = $transport ?? self::curl(...);
    }

    public function configured(): bool
    {
        return $this->key !== null && $this->key !== '';
    }

    /**
     * @param list<array{role:string, content:string}> $messages
     * @return string the assistant's text
     * @throws \Qadam\Core\HttpException ai_unavailable | ai_upstream_error | ai_bad_output
     */
    public function complete(array $messages, bool $json = false, float $temperature = 0.3, int $maxTokens = 1500): string
    {
        if (!$this->configured()) {
            throw AiException::make('ai_unavailable', 'ИИ-провайдер не настроен на сервере.', 503);
        }
        $payload = ['model' => $this->model, 'messages' => $messages, 'temperature' => $temperature, 'max_tokens' => $maxTokens];
        if ($json) {
            $payload['response_format'] = ['type' => 'json_object'];
        }
        try {
            $response = ($this->transport)($this->url, [
                'Authorization' => 'Bearer ' . $this->key,
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
            ], json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $this->timeout);
        } catch (\Qadam\Core\HttpException $e) {
            throw $e;
        } catch (\Throwable $e) {
            throw AiException::make('ai_upstream_error', 'Сервис ИИ не ответил. Попробуйте ещё раз.', 502, $e);
        }
        $status = (int)($response['status'] ?? 0);
        $body = json_decode((string)($response['body'] ?? ''), true);
        if ($status < 200 || $status >= 300 || !is_array($body)) {
            // The provider's message may echo request details; it is logged, never returned to the client.
            throw AiException::make('ai_upstream_error', 'Сервис ИИ вернул ошибку. Попробуйте ещё раз.', 502,
                new \RuntimeException(sprintf('%s HTTP %d: %s', $this->id, $status, substr((string)($response['body'] ?? ''), 0, 500))));
        }
        $text = $body['choices'][0]['message']['content'] ?? null;
        if (!is_string($text) || trim($text) === '') {
            throw AiException::make('ai_bad_output', 'ИИ вернул пустой ответ.', 502);
        }
        return $text;
    }

    /** @return array{status:int, body:string} */
    private static function curl(string $url, array $headers, string $body, int $timeout): array
    {
        if (!function_exists('curl_init')) {
            throw AiException::make('ai_unavailable', 'На сервере нет расширения curl для ИИ.', 503);
        }
        $ch = curl_init($url);
        $lines = [];
        foreach ($headers as $name => $value) {
            $lines[] = $name . ': ' . $value;
        }
        curl_setopt_array($ch, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $lines,
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_FOLLOWLOCATION => false,
        ]);
        $raw = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $error = curl_error($ch);
        curl_close($ch);
        if ($raw === false) {
            throw new \RuntimeException('curl: ' . $error);
        }
        return ['status' => $status, 'body' => (string)$raw];
    }
}
