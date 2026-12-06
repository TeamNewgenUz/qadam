<?php
declare(strict_types=1);

namespace Qadam\Catalog;

use InvalidArgumentException;
use JsonException;
use PDO;
use Throwable;

final class Importer
{
    public function __construct(private readonly PDO $db)
    {
    }

    public function importFile(string $path): array
    {
        if (!is_file($path) || !is_readable($path) || ($bytes = @file_get_contents($path)) === false) {
            throw new InvalidArgumentException("Не удалось прочитать файл каталога: $path");
        }
        try {
            $raw = json_decode($bytes, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $error) {
            throw new InvalidArgumentException('Файл каталога содержит некорректный JSON.', 0, $error);
        }

        $catalog = Normalizer::normalize($raw);
        if ($catalog['institutions'] === []) {
            throw new InvalidArgumentException('В файле каталога нет пригодных записей о лицеях.');
        }
        $institutions = [...$catalog['institutions'], ...DemoCatalog::institutions()];
        $categories = array_fill_keys(Normalizer::CATEGORIES, 0);
        foreach ($institutions as $institution) {
            ++$categories[$institution['category']];
        }
        $counts = $catalog['stats'] + ['skipped' => count($catalog['skipped'])];
        $meta = [
            'imported_at' => gmdate('Y-m-d\TH:i:s\Z'),
            'source_sha256' => hash('sha256', $bytes),
            'counts' => $counts,
            'skipped' => $catalog['skipped'],
            'warnings' => $catalog['warnings'],
            'categories' => $categories,
            'confidence_legend' => $catalog['meta']['confidenceLegend'],
            'next_requirements' => (new Rules($raw))->requirements(Normalizer::NEXT_CYCLE),
        ];
        $this->replaceCatalog($institutions, $meta);
        return ['counts' => $counts, 'skipped' => $catalog['skipped'], 'warnings' => $catalog['warnings']];
    }

    private function replaceCatalog(array $institutions, array $meta): void
    {
        $this->db->beginTransaction();
        try {
            $this->db->exec('DELETE FROM programs');
            $this->db->exec('DELETE FROM institutions');
            $this->db->exec('DELETE FROM catalog_meta');

            $storeInstitution = $this->db->prepare(
                'INSERT INTO institutions (id, category, data_mode, name, region, city, attached_to, website_university, website_lyceum, payload, sort)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $storeProgram = $this->db->prepare(
                'INSERT INTO programs (id, institution_id, code, name, admission_cycle, quota_total, payload) VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            foreach ($institutions as $sort => $institution) {
                $storeInstitution->execute([
                    $institution['id'], $institution['category'], $institution['dataMode'], $institution['name'],
                    $institution['region'], $institution['city'], $institution['attachedTo'], $institution['websiteUniversity'],
                    $institution['websiteLyceum'], self::json($institution), $sort,
                ]);
                foreach ($institution['programs'] as $program) {
                    $storeProgram->execute([
                        $program['id'], $institution['id'], $program['code'], $program['name'],
                        $program['admissionCycle'], $program['quota']['total'], self::json($program),
                    ]);
                }
            }
            $storeMeta = $this->db->prepare('INSERT INTO catalog_meta (`key`, value) VALUES (?, ?)');
            foreach ($meta as $key => $value) {
                $storeMeta->execute([$key, self::json($value)]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    private static function json(mixed $value): string
    {
        return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
