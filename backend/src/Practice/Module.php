<?php
declare(strict_types=1);

namespace Qadam\Practice;

use Qadam\Auth\Auth;
use Qadam\Core\Clock;
use Qadam\Core\Db;
use Qadam\Core\Module as ModuleContract;
use Qadam\Core\Request;
use Qadam\Core\Response;

/** /api/practice/*: a signed-in user's practice results and their analytics (docs/07 §1–2). */
final class Module implements ModuleContract
{
    public static function routes(): array
    {
        return [
            ['POST', '/api/practice/results', [self::class, 'save']],
            ['GET', '/api/practice/results', static fn (Request $r): Response => Response::data(self::results((int)Auth::require($r)['id']))],
            ['GET', '/api/practice/analytics', static fn (Request $r): Response =>
                Response::data(Analytics::compute(self::results((int)Auth::require($r)['id'])))],
        ];
    }

    public static function save(Request $r): Response
    {
        $uid = (int)Auth::require($r)['id'];
        $result = Analytics::clean($r->json());
        // Same test + same moment = the same attempt: re-sending it replaces, never duplicates.
        $pdo = Db::pdo();
        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM practice_results WHERE user_id = ? AND test_id = ? AND taken_at = ?')
                ->execute([$uid, $result['testId'], $result['takenAt']]);
            $pdo->prepare('INSERT INTO practice_results (user_id, test_id, taken_at, percent, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$uid, $result['testId'], $result['takenAt'], $result['percent'],
                    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), Clock::iso()]);
            // Keep the newest MAX_RESULTS per user.
            $pdo->prepare('DELETE FROM practice_results WHERE user_id = ? AND taken_at NOT IN (
                SELECT taken_at FROM (SELECT taken_at FROM practice_results WHERE user_id = ? ORDER BY taken_at DESC LIMIT ' . Analytics::MAX_RESULTS . ') AS keep)')
                ->execute([$uid, $uid]);
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return Response::data(['result' => $result], null, 201);
    }

    /** @return list<array> newest first */
    public static function results(int $uid): array
    {
        $st = Db::pdo()->prepare('SELECT payload FROM practice_results WHERE user_id = ? ORDER BY taken_at DESC, test_id LIMIT ' . Analytics::MAX_RESULTS);
        $st->execute([$uid]);
        return array_map(static fn (string $json): array => json_decode($json, true, 64, JSON_THROW_ON_ERROR), $st->fetchAll(\PDO::FETCH_COLUMN));
    }
}
