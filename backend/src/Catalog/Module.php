<?php
declare(strict_types=1);

namespace Qadam\Catalog;

use InvalidArgumentException;
use Qadam\Core\Db;
use Qadam\Core\Module as ModuleContract;
use Qadam\Core\Request;
use Qadam\Core\Response;

final class Module implements ModuleContract
{
    private const MAX_LIMIT = 100;

    public static function repository(): CatalogRepository
    {
        return new SqliteCatalogRepository(Db::pdo());
    }

    public static function isLoaded(): bool
    {
        return (new SqliteCatalogRepository(Db::pdo()))->isLoaded();
    }

    public static function routes(): array
    {
        return [
            ['GET', '/api/catalog/meta', self::endpoint(static fn (SqliteCatalogRepository $repo): Response =>
                Response::json(['data' => $repo->meta()]))],
            ['GET', '/api/catalog/institutions', self::endpoint(self::institutions(...))],
            ['GET', '/api/catalog/institutions/{id}', self::endpoint(self::institution(...))],
            ['GET', '/api/catalog/programs/{programId}', self::endpoint(self::program(...))],
            ['GET', '/api/catalog/regions', self::endpoint(static fn (SqliteCatalogRepository $repo, Request $request): Response =>
                Response::json(['data' => $repo->regions(self::option($request, 'category', Normalizer::CATEGORIES))]))],
        ];
    }

    private static function endpoint(callable $handle): callable
    {
        return static function (Request $request) use ($handle): Response {
            $repo = new SqliteCatalogRepository(Db::pdo());
            if (!$repo->isLoaded()) {
                return Response::error('catalog_unavailable', 'Каталог пока не загружен.', 503);
            }
            try {
                return $handle($repo, $request);
            } catch (InvalidArgumentException $error) {
                return Response::error('validation_failed', $error->getMessage(), 422);
            }
        };
    }

    private static function institutions(SqliteCatalogRepository $repo, Request $request): Response
    {
        $category = self::option($request, 'category', Normalizer::CATEGORIES);
        $mode = self::option($request, 'mode', ['catalog', 'demo']);
        $page = self::positiveInt($request, 'page', 1);
        $limit = min(self::MAX_LIMIT, self::positiveInt($request, 'limit', 24));
        $view = self::option($request, 'view', ['summary', 'full']) ?? 'summary';
        $result = $repo->institutions($category, self::query($request, 'region'), self::query($request, 'q'), $mode, $page, $limit);
        if ($view === 'summary') {
            $result['data'] = array_map(self::summary(...), $result['data']);
        }
        return Response::json($result);
    }

    /**
     * List cards without the heavy fields: per-program `requirements`/`sources`, and the card-level `requirements`
     * (a legacy copy of programs[0].requirements) and `sources`. Fetch a card or program for those.
     */
    public static function summary(array $card): array
    {
        unset($card['requirements'], $card['sources']);
        $keep = array_flip(['id', 'code', 'name', 'languages', 'subjects', 'quota', 'admissionCycle']);
        $card['programs'] = array_map(static fn (array $program): array => array_intersect_key($program, $keep), $card['programs']);
        return $card;
    }

    private static function institution(SqliteCatalogRepository $repo, Request $request): Response
    {
        $card = $repo->findInstitution((string) $request->param('id'));
        return $card === null ? Response::error('not_found', 'Учреждение не найдено.', 404) : Response::json(['data' => $card]);
    }

    private static function program(SqliteCatalogRepository $repo, Request $request): Response
    {
        $cycle = self::option($request, 'cycle', Cycles::KNOWN);
        $program = $repo->findProgram((string) $request->param('programId'), $cycle);
        return $program === null ? Response::error('not_found', 'Программа не найдена.', 404) : Response::json(['data' => $program]);
    }

    private static function query(Request $request, string $name): ?string
    {
        $value = $request->query($name);
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) {
            throw new InvalidArgumentException("Недопустимое значение параметра $name.");
        }
        return $value;
    }

    private static function option(Request $request, string $name, array $choices): ?string
    {
        $value = self::query($request, $name);
        if ($value !== null && !in_array($value, $choices, true)) {
            throw new InvalidArgumentException("Недопустимое значение параметра $name.");
        }
        return $value;
    }

    private static function positiveInt(Request $request, string $name, int $default): int
    {
        $value = self::query($request, $name);
        if ($value === null) {
            return $default;
        }
        $number = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($number === false) {
            throw new InvalidArgumentException("Параметр $name должен быть положительным целым числом.");
        }
        return $number;
    }
}
