<?php
declare(strict_types=1);

namespace Qadam\Ai;

use Qadam\Core\ErrorHandler;
use Qadam\Core\HttpException;

/** AI failures with a contract error code (docs/07 §3). Provider details ($cause) are only logged, never returned. */
final class AiException
{
    public static function make(string $code, string $message, int $status, ?\Throwable $cause = null): HttpException
    {
        if ($cause !== null) {
            ErrorHandler::log($cause);
        }
        return new HttpException($code, $message, $status);
    }
}
