<?php
declare(strict_types=1);

namespace Qadam\Catalog;

use PDO;

final class SqliteCatalogRepository implements CatalogRepository
{
    public function __construct(private readonly PDO $db)
    {
    }

    public function isLoaded(): bool
    {
        try {
            return is_string($this->metadata('imported_at'));
        } catch (\PDOException) {
            return false;                        // no catalog_meta table yet (migration not applied)
        }
    }

    public function meta(): array
    {
        $statement = $this->db->query("SELECT `key`, value FROM catalog_meta WHERE `key` IN (
            'imported_at', 'counts', 'categories', 'confidence_legend'
        )");
        $meta = array_map(
            static fn (string $value): mixed => json_decode($value, true, 512, JSON_THROW_ON_ERROR),
            $statement->fetchAll(PDO::FETCH_KEY_PAIR),
        );
        $counts = $meta['counts'];
        return [
            'cycle' => Normalizer::DATA_CYCLE, 'nextCycle' => Normalizer::NEXT_CYCLE,
            'counts' => $meta['categories'],
            'stats' => ['loadedLyceums' => $counts['loadedLyceums'], 'programs' => $counts['programs'], 'skipped' => $counts['skipped']],
            'importedAt' => $meta['imported_at'], 'confidenceLegend' => $meta['confidence_legend'],
        ];
    }

    public function findInstitution(string $id): ?array
    {
        return $this->payload('SELECT payload FROM institutions WHERE id = ?', $id);
    }

    /** Unknown cycles (anything but Cycles::KNOWN) yield null, never a silently re-labelled program. */
    public function findProgram(string $programId, ?string $cycle = null): ?array
    {
        if ($cycle !== null && !in_array($cycle, Cycles::KNOWN, true)) {
            return null;
        }
        if ($cycle === null) {
            return $this->payload('SELECT payload FROM programs WHERE id = ?', $programId);
        }
        $statement = $this->db->prepare(
            "SELECT p.payload, m.value AS next_requirements FROM programs p
             LEFT JOIN catalog_meta m ON m.`key` = 'next_requirements' WHERE p.id = ?"
        );
        $statement->execute([$programId]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            return null;
        }
        $program = self::decode($row['payload']);
        $requirements = $cycle === Normalizer::NEXT_CYCLE && $program['dataMode'] === 'catalog' && $row['next_requirements'] !== null
            ? self::decode($row['next_requirements'])
            : null;
        return Cycles::programForCycle($program, $cycle, $requirements);
    }

    public function institutions(
        ?string $category, ?string $region, ?string $query, ?string $mode, int $page, int $limit,
    ): array {
        $filters = $values = [];
        if ($category !== null) {
            $filters[] = 'category = ?';
            $values[] = $category;
        }
        if ($mode !== null) {
            $filters[] = 'data_mode = ?';
            $values[] = $mode;
        }
        $where = $filters === [] ? '' : ' WHERE ' . implode(' AND ', $filters);
        $statement = $this->db->prepare('SELECT region, payload FROM institutions' . $where . ' ORDER BY sort, id');
        $statement->execute($values);
        $needle = Normalizer::fold($query);
        $region = Normalizer::fold($region);
        $total = 0;
        $data = [];
        while ($row = $statement->fetch(PDO::FETCH_ASSOC)) {
            if ($region !== '' && Normalizer::fold($row['region']) !== $region) {
                continue;
            }
            $institution = self::decode($row['payload']);
            if ($needle !== '' && !self::matchesQuery($institution, $needle)) {
                continue;
            }
            if (intdiv($total, $limit) + 1 === $page) {
                $data[] = $institution;
            }
            ++$total;
        }
        return ['data' => $data, 'meta' => compact('total', 'page', 'limit')];
    }

    public function regions(?string $category): array
    {
        $sql = "SELECT DISTINCT region FROM institutions WHERE region IS NOT NULL AND region <> ''";
        $statement = $this->db->prepare($category === null ? $sql : $sql . ' AND category = ?');
        $statement->execute($category === null ? [] : [$category]);
        $regions = $statement->fetchAll(PDO::FETCH_COLUMN);
        // The Uzbek alphabet sorts these letters and digraphs after Z, in this order.
        $sortKey = static fn (string $name): string => strtr(Normalizer::fold($name), [
            "o'" => '{1', "g'" => '{2', 'sh' => '{3', 'ch' => '{4',
        ]);
        usort($regions, static fn (string $left, string $right): int => $sortKey($left) <=> $sortKey($right));
        return $regions;
    }

    private static function matchesQuery(array $card, string $needle): bool
    {
        $parts = [$card['name'], $card['attachedTo'], $card['region'], $card['city'], $card['id']];
        foreach ($card['programs'] as $program) {
            $parts[] = $program['name'];
            $parts[] = $program['code'];
        }
        return str_contains(Normalizer::fold(implode(' | ', $parts)), $needle);
    }

    private function metadata(string $key): mixed
    {
        $statement = $this->db->prepare('SELECT value FROM catalog_meta WHERE `key` = ?');
        $statement->execute([$key]);
        $json = $statement->fetchColumn();
        return $json === false ? null : json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    }

    private function payload(string $sql, string $key): ?array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute([$key]);
        $json = $statement->fetchColumn();
        return $json === false ? null : self::decode($json);
    }

    private static function decode(string $json): array
    {
        return json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    }
}
