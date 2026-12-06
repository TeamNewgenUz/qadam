<?php
declare(strict_types=1);

namespace Qadam\Auth;

interface SessionStore
{
    public function get(string $key): mixed;
    public function set(string $key, mixed $value): void;
    public function remove(string $key): void;
    /** New session id, data kept (login): defends against session fixation. */
    public function regenerate(): void;
    /** Drop all data and the cookie (logout). */
    public function destroy(): void;
    public function id(): string;
}
