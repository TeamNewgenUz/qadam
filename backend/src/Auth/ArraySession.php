<?php
declare(strict_types=1);

namespace Qadam\Auth;

/** In-memory session for tests: keep one instance across requests to act like a browser with a cookie. */
final class ArraySession implements SessionStore
{
    private array $data = [];
    private string $id;

    public function __construct()
    {
        $this->id = bin2hex(random_bytes(8));
    }

    public function get(string $key): mixed { return $this->data[$key] ?? null; }
    public function set(string $key, mixed $value): void { $this->data[$key] = $value; }
    public function remove(string $key): void { unset($this->data[$key]); }
    public function regenerate(): void { $this->id = bin2hex(random_bytes(8)); }
    public function destroy(): void { $this->data = []; $this->id = bin2hex(random_bytes(8)); }
    public function id(): string { return $this->id; }
}
