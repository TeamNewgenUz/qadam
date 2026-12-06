<?php
declare(strict_types=1);

namespace Qadam\Catalog;

final class Cycles
{
    /** Admission cycles the catalog can describe: the published data cycle and the next one. */
    public const KNOWN = [Normalizer::DATA_CYCLE, Normalizer::NEXT_CYCLE];

    public static function programForCycle(array $program, string $cycle, ?array $requirements = null): array
    {
        if ($program['admissionCycle'] === $cycle) {
            return $program;
        }
        $program['admissionCycle'] = $cycle;
        if ($program['dataMode'] === 'demo') {
            return $program;
        }
        $program['previousQuota'] = $program['quota'];
        $program['quota'] = Normalizer::quota(null, null, $cycle);
        $program['deadline'] = $program['applicationWindow'] = $program['applicationUrl'] = null;
        $program['cycleState'] = 'unknown';
        $program['requirements'] = $requirements ?? (new Rules([]))->requirements($cycle);
        return $program;
    }
}
