<?php
declare(strict_types=1);

namespace Qadam\Catalog;

interface CatalogRepository
{
    public function findProgram(string $programId, ?string $cycle = null): ?array;

    public function findInstitution(string $id): ?array;
}
