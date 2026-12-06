<?php
declare(strict_types=1);

namespace Qadam\Core;

interface Module
{
    /**
     * @return array<int, array{0: string, 1: string, 2: callable}>
     *   [method, pattern, handler(Request $r): Response]; pattern like '/api/catalog/institutions/{id}'
     */
    public static function routes(): array;
}
