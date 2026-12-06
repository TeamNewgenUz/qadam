<?php
declare(strict_types=1);

namespace Qadam\Core;

final class Request
{
    /** @var array<string, string> lower-case header name => value */
    private array $headers = [];
    /** @var array<string, string> */
    private array $params = [];
    private ?array $user = null;
    private bool $jsonParsed = false;
    private mixed $jsonValue = null;

    /**
     * @param array<string, mixed>  $query
     * @param array<string, string> $headers
     */
    public function __construct(
        private string $method,
        private string $path,
        private array $query = [],
        array $headers = [],
        private string $body = '',
        private string $ip = '127.0.0.1',
        private bool $secure = false
    ) {
        $this->method = strtoupper($method);
        $this->path = '/' . ltrim($path, '/');
        foreach ($headers as $name => $value) {
            $this->headers[strtolower((string)$name)] = (string)$value;
        }
    }

    public static function fromGlobals(): self
    {
        $headers = [];
        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $headers[str_replace('_', '-', substr($key, 5))] = (string)$value;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $headers['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
        }
        $max = (int)Config::get('request.max_body', 256 * 1024);
        // Read at most max+1 bytes: enough to detect an oversized body without loading it all.
        $body = (string)file_get_contents('php://input', false, null, 0, $max + 1);
        $path = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
        // Behind a TLS-terminating proxy the cookie must still be Secure (a forged header only makes one's own cookie stricter).
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (int)($_SERVER['SERVER_PORT'] ?? 0) === 443
            || strtolower(trim(explode(',', (string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))[0])) === 'https';
        return new self(
            (string)($_SERVER['REQUEST_METHOD'] ?? 'GET'),
            $path,
            $_GET,
            $headers,
            $body,
            (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'),
            $secure
        );
    }

    public function method(): string { return $this->method; }
    public function path(): string { return $this->path; }
    public function ip(): string { return $this->ip; }
    public function isSecure(): bool { return $this->secure; }
    public function rawBody(): string { return $this->body; }

    public function query(string $name, mixed $default = null): mixed
    {
        return $this->query[$name] ?? $default;
    }

    public function header(string $name, ?string $default = null): ?string
    {
        return $this->headers[strtolower($name)] ?? $default;
    }

    /** Path parameter from the route pattern, already URL-decoded ('AL-01%3A3940000' -> 'AL-01:3940000'). */
    public function param(string $name, ?string $default = null): ?string
    {
        return $this->params[$name] ?? $default;
    }

    /** @param array<string, string> $params */
    public function withParams(array $params): self
    {
        $copy = clone $this;
        $copy->params = $params;
        return $copy;
    }

    /**
     * Decoded JSON body: array/scalar, or null for an empty body.
     * Invalid JSON -> HttpException 400 bad_request; body over request.max_body -> 413 payload_too_large;
     * a non-empty body whose Content-Type is not application/json -> 415 unsupported_media_type.
     */
    public function json(): mixed
    {
        if (!$this->jsonParsed) {
            $this->assertBodySize();
            $this->jsonParsed = true;
            if (trim($this->body) === '') {
                $this->jsonValue = null;
            } else {
                // Only JSON bodies are accepted: a plain HTML form (text/plain, urlencoded, multipart) can never reach a handler.
                if (!preg_match('~^application/(?:json|[\w.+-]+\+json)\s*(?:;|$)~i', trim((string)$this->header('content-type')))) {
                    throw new HttpException('unsupported_media_type', 'Ожидается Content-Type: application/json.', 415);
                }
                try {
                    $this->jsonValue = json_decode($this->body, true, 64, JSON_THROW_ON_ERROR);
                } catch (\JsonException) {
                    throw new HttpException('bad_request', 'Некорректный JSON в теле запроса.', 400);
                }
            }
        }
        return $this->jsonValue;
    }

    public function assertBodySize(): void
    {
        $max = (int)Config::get('request.max_body', 256 * 1024);
        $declared = (int)($this->header('content-length') ?? 0);
        if (strlen($this->body) > $max || $declared > $max) {
            throw new HttpException('payload_too_large', 'Слишком большой запрос (не больше 256 КБ).', 413);
        }
    }

    /** Signed-in user ['id' => int, 'email' => string, 'name' => ?string] or null (filled by Auth middleware). */
    public function user(): ?array { return $this->user; }

    public function setUser(?array $user): void { $this->user = $user; }
}
