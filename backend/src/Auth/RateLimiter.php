<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\Clock;

/** Fixed window counter in table rate_limits(`key`, hits, window_start). Keys are hashed: no emails or IPs stored in clear. */
final class RateLimiter
{
    public function __construct(private \PDO $pdo, private int $max, private int $window) {}

    public static function key(string ...$parts): string
    {
        return hash('sha256', implode("\x1F", $parts));
    }

    /** Seconds until the next attempt is allowed, or 0 if allowed now. */
    public function retryAfter(string $key): int
    {
        $row = $this->row($key);
        $now = Clock::now();
        if ($row === null || $now - (int)$row['window_start'] >= $this->window || (int)$row['hits'] < $this->max) {
            return 0;
        }
        return max(1, (int)$row['window_start'] + $this->window - $now);
    }

    public function hit(string $key): void
    {
        $row = $this->row($key);
        $now = Clock::now();
        if ($row === null) {
            $this->pdo->prepare('INSERT INTO rate_limits (`key`, hits, window_start) VALUES (?, 1, ?)')->execute([$key, $now]);
        } elseif ($now - (int)$row['window_start'] >= $this->window) {
            $this->pdo->prepare('UPDATE rate_limits SET hits = 1, window_start = ? WHERE `key` = ?')->execute([$now, $key]);
        } else {
            $this->pdo->prepare('UPDATE rate_limits SET hits = hits + 1 WHERE `key` = ?')->execute([$key]);
        }
    }

    public function clear(string $key): void
    {
        $this->pdo->prepare('DELETE FROM rate_limits WHERE `key` = ?')->execute([$key]);
    }

    private function row(string $key): ?array
    {
        $stmt = $this->pdo->prepare('SELECT hits, window_start FROM rate_limits WHERE `key` = ?');
        $stmt->execute([$key]);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }
}
