<?php
declare(strict_types=1);

namespace Qadam\Core;

use Qadam\Auth\Auth;
use Qadam\Auth\Csrf;
use Qadam\Auth\NativeSession;
use Qadam\Auth\SessionStore;

/**
 * Builds the router (Core, Auth, and Catalog\Module / Plans\Module when those classes exist) and handles one request:
 * body size check -> session + current user -> CSRF for POST/PUT/PATCH/DELETE -> route -> errors in contract shape.
 */
final class App
{
    private Router $router;
    /** @var callable(Request): SessionStore */
    private $sessionFactory;

    /** @param class-string<Module>[]|null $modules */
    public function __construct(?callable $sessionFactory = null, ?array $modules = null)
    {
        $this->sessionFactory = $sessionFactory ?? static fn (Request $r): SessionStore => new NativeSession($r->isSecure());
        $this->router = new Router();
        foreach ($modules ?? self::modules() as $module) {
            $this->router->addModule($module);
        }
    }

    /** @return class-string<Module>[] */
    public static function modules(): array
    {
        $modules = [CoreModule::class, \Qadam\Auth\Module::class];
        foreach (['Qadam\\Catalog\\Module', 'Qadam\\Plans\\Module', 'Qadam\\Practice\\Module', 'Qadam\\Ai\\Module'] as $optional) {
            if (class_exists($optional) && is_subclass_of($optional, Module::class)) {
                $modules[] = $optional;
            }
        }
        return $modules;
    }

    public function router(): Router
    {
        return $this->router;
    }

    public function handle(Request $request): Response
    {
        try {
            $request->assertBodySize();
            $session = ($this->sessionFactory)($request);
            Auth::boot($request, $session);
            Csrf::verify($request, $session);
            return $this->router->dispatch($request);
        } catch (HttpException $e) {
            return $e->toResponse();
        } catch (\Throwable $e) {
            return ErrorHandler::response($e);
        }
    }
}
