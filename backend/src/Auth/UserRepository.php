<?php
declare(strict_types=1);

namespace Qadam\Auth;

use Qadam\Core\Clock;

final class UserRepository
{
    public function __construct(private \PDO $pdo) {}

    /** Row including password_hash — never return it to a client; use publicUser(). */
    public function findByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare('SELECT id, email, name, password_hash FROM users WHERE email = ?');
        $stmt->execute([$email]);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }

    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT id, email, name FROM users WHERE id = ?');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        return $row === false ? null : self::publicUser($row);
    }

    /** @throws \PDOException on duplicate email (UNIQUE) */
    public function create(string $email, ?string $name, string $hash): array
    {
        $this->pdo->prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$email, $name, $hash, Clock::iso()]);
        return ['id' => (int)$this->pdo->lastInsertId(), 'email' => $email, 'name' => $name];
    }

    public function updateHash(int $id, string $hash): void
    {
        $this->pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$hash, $id]);
    }

    public function touchLogin(int $id): void
    {
        $this->pdo->prepare('UPDATE users SET last_login_at = ? WHERE id = ?')->execute([Clock::iso(), $id]);
    }

    /** @return array{id: int, email: string, name: ?string} */
    public static function publicUser(array $row): array
    {
        return ['id' => (int)$row['id'], 'email' => (string)$row['email'], 'name' => $row['name'] === null ? null : (string)$row['name']];
    }
}
