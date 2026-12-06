<?php
declare(strict_types=1);

namespace Qadam\Core;

/**
 * Response::json($body) sends $body AS IS (pass the full envelope: ['data' => …, 'meta' => …]).
 * Response::data($data, $meta) builds that envelope; Response::error() builds {"error": {code, message, details?}}.
 */
final class Response
{
    /** @var array<string, string> */
    private array $headers = [
        'Content-Type' => 'application/json; charset=utf-8',
        'X-Content-Type-Options' => 'nosniff',
        'Cache-Control' => 'no-store',
    ];

    private function __construct(private array $body, private int $status) {}

    public static function json(array $body, int $status = 200): self
    {
        return new self($body, $status);
    }

    public static function data(mixed $data, ?array $meta = null, int $status = 200): self
    {
        $body = ['data' => $data];
        if ($meta !== null) {
            $body['meta'] = $meta;
        }
        return new self($body, $status);
    }

    /** @param array<string, mixed> $details */
    public static function error(string $code, string $message, int $status, array $details = []): self
    {
        $error = ['code' => $code, 'message' => $message];
        if ($details !== []) {
            $error['details'] = $details;
        }
        return new self(['error' => $error], $status);
    }

    public function withHeader(string $name, string $value): self
    {
        $copy = clone $this;
        $copy->headers[$name] = $value;
        return $copy;
    }

    public function status(): int { return $this->status; }
    public function body(): array { return $this->body; }
    /** @return array<string, string> */
    public function headers(): array { return $this->headers; }
    public function header(string $name): ?string
    {
        foreach ($this->headers as $key => $value) {
            if (strcasecmp($key, $name) === 0) {
                return $value;
            }
        }
        return null;
    }

    public function encode(): string
    {
        $body = $this->body === [] ? new \stdClass() : $this->body;
        return (string)json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    public function send(): void
    {
        if (!headers_sent()) {
            http_response_code($this->status);
            foreach ($this->headers as $name => $value) {
                header($name . ': ' . $value);
            }
        }
        echo $this->encode();
    }
}
