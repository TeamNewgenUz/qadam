<?php
declare(strict_types=1);

namespace Qadam\Core;

/** GET /api/health (public). */
final class CoreModule implements Module
{
    public static function routes(): array
    {
        return [
            ['GET', '/api/health', static fn (Request $r): Response => Response::data(self::health())],
        ];
    }

    public static function health(): array
    {
        $db = false;
        $catalog = false;
        try {
            $pdo = Db::pdo();
            $db = (int)$pdo->query('SELECT 1')->fetchColumn() === 1;
            // Catalog = BE-2: loaded only after a completed import (not merely when the tables exist).
            try {
                $catalog = class_exists(\Qadam\Catalog\Module::class) && \Qadam\Catalog\Module::isLoaded();
            } catch (\Throwable) {
                $catalog = false;
            }
        } catch (\Throwable $e) {
            ErrorHandler::log($e);
        }
        return ['status' => 'ok', 'time' => Clock::iso(), 'db' => $db, 'catalog' => ['loaded' => $catalog]];
    }
}
