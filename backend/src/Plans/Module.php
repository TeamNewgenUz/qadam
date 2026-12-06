<?php
declare(strict_types=1);

namespace Qadam\Plans;

use Qadam\Core\Db;
use Qadam\Core\Module as CoreModule;
use Qadam\Core\Request;
use Qadam\Core\Response;

/**
 * HTTP adapteri (docs/06 §3, §6): marshrutlarni Core'ga beradi, mantiq — Plans\Api da.
 * Bu fayl BE-1 Core (Request/Response/Db/Module) kerak; integratsiyada tekshiriladi (tests/Plans/run.php uni yuklamaydi).
 * Auth: `$r->user()` (BE-1 Auth middleware); CSRF — BE-1 middleware (POST/PUT/DELETE).
 */
final class Module implements CoreModule
{
    private static ?Api $api = null;
    private static ?\PDO $apiPdo = null;

    /** Testlar uchun almashtirish. */
    public static function useApi(?Api $api): void
    {
        self::$api = $api;
        self::$apiPdo = null;
    }

    /** Api Db::pdo() ga bog'langan: ulanish almashsa (testlar, qayta ulanish) eskirgan PDO ishlatilmaydi. */
    private static function api(): Api
    {
        $pdo = Db::pdo();
        if (self::$api === null || (self::$apiPdo !== null && self::$apiPdo !== $pdo)) {
            self::$api = new Api($pdo, \Qadam\Catalog\Module::repository());   // BE-2: CatalogRepository
            self::$apiPdo = $pdo;
        }
        return self::$api;
    }

    /** Api natijasi -> Core\Response. Muvaffaqiyatda {"data":…,"meta"?:…} aynan shu shaklda yuboriladi. */
    private static function send(array $r): Response
    {
        if ($r['status'] >= 400) {
            $e = $r['body']['error'];
            return Response::error((string)$e['code'], (string)$e['message'], (int)$r['status'], $e['details'] ?? []);
        }
        return Response::json($r['body'], (int)$r['status']);
    }

    /** @return array<int, array{0:string,1:string,2:callable}> */
    public static function routes(): array
    {
        return [
            ['POST', '/api/evaluate', static fn (Request $r): Response => self::send(self::api()->evaluate($r->user(), $r->json()))],

            ['GET', '/api/profile', static fn (Request $r): Response => self::send(self::api()->getProfile($r->user()))],
            ['PUT', '/api/profile', static fn (Request $r): Response => self::send(self::api()->putProfile($r->user(), $r->json()))],

            ['GET', '/api/plans', static fn (Request $r): Response => self::send(self::api()->listPlans($r->user()))],
            ['PUT', '/api/plans/{key}', static fn (Request $r): Response => self::send(self::api()->putPlan($r->user(), (string)$r->param('key'), $r->json()))],
            ['DELETE', '/api/plans/{key}', static fn (Request $r): Response => self::send(self::api()->deletePlan($r->user(), (string)$r->param('key')))],
            ['POST', '/api/plans/{key}/marks', static fn (Request $r): Response => self::send(self::api()->mark($r->user(), (string)$r->param('key'), $r->json()))],
            ['PUT', '/api/plans/{key}/personal-deadline', static fn (Request $r): Response => self::send(self::api()->personalDeadline($r->user(), (string)$r->param('key'), $r->json()))],
            ['POST', '/api/plans/{key}/submitted', static fn (Request $r): Response => self::send(self::api()->submitted($r->user(), (string)$r->param('key'), $r->json()))],

            ['POST', '/api/import/local-state', static fn (Request $r): Response => self::send(self::api()->importLocalState($r->user(), $r->json()))],
        ];
    }
}
