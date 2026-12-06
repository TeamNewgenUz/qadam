<?php
declare(strict_types=1);

namespace Qadam\Core;

/** Uncaught errors -> 500 server_error without internal details; the details go to backend/storage/logs/. */
final class ErrorHandler
{
    public static function register(): void
    {
        ini_set('display_errors', '0');
        error_reporting(E_ALL);
        set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
            if (!(error_reporting() & $severity)) {
                return false;
            }
            throw new \ErrorException($message, 0, $severity, $file, $line);
        });
        set_exception_handler(static function (\Throwable $e): void {
            self::response($e)->send();
        });
    }

    public static function response(\Throwable $e): Response
    {
        self::log($e);
        return Response::error('server_error', 'Внутренняя ошибка сервера. Попробуйте позже.', 500);
    }

    /** Never pass request bodies or passwords here: only the exception itself is written. */
    public static function log(\Throwable $e): void
    {
        $dir = (string)Config::get('log.dir', dirname(__DIR__, 2) . '/storage/logs');
        $line = sprintf("[%s] %s: %s at %s:%d\n%s\n", gmdate('Y-m-d\TH:i:s\Z'), $e::class, $e->getMessage(), $e->getFile(), $e->getLine(), $e->getTraceAsString());
        if ((is_dir($dir) || @mkdir($dir, 0775, true)) && @file_put_contents($dir . '/app.log', $line, FILE_APPEND | LOCK_EX) !== false) {
            return;
        }
        error_log($line);
    }
}
