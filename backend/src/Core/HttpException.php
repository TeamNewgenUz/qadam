<?php
declare(strict_types=1);

namespace Qadam\Core;

/** Throw anywhere in a handler: App turns it into Response::error(code, message, status, details). */
final class HttpException extends \RuntimeException
{
    /** @param array<string, string> $headers */
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly int $status,
        public readonly array $details = [],
        public readonly array $headers = []
    ) {
        parent::__construct($message, $status);
    }

    public function toResponse(): Response
    {
        $response = Response::error($this->errorCode, $this->getMessage(), $this->status, $this->details);
        foreach ($this->headers as $name => $value) {
            $response = $response->withHeader($name, $value);
        }
        return $response;
    }
}
