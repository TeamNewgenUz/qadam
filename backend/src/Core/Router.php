<?php
declare(strict_types=1);

namespace Qadam\Core;

final class Router
{
    /** @var array<int, array{method: string, pattern: string, regex: string, names: string[], handler: callable}> */
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler): void
    {
        preg_match_all('/\{([A-Za-z_][A-Za-z0-9_]*)\}/', $pattern, $m);
        $regex = '#^' . preg_replace_callback(
            '/\{[A-Za-z_][A-Za-z0-9_]*\}|[^{]+/',
            static fn (array $part): string => $part[0][0] === '{' ? '([^/]+)' : preg_quote($part[0], '#'),
            $pattern
        ) . '$#';
        $this->routes[] = ['method' => strtoupper($method), 'pattern' => $pattern, 'regex' => $regex, 'names' => $m[1], 'handler' => $handler];
    }

    /** @param class-string<Module> $module */
    public function addModule(string $module): void
    {
        foreach ($module::routes() as [$method, $pattern, $handler]) {
            $this->add($method, $pattern, $handler);
        }
    }

    /** @return array{0: ?callable, 1: array<string, string>, 2: string[]} [handler, params, allowedMethods] */
    public function match(string $method, string $path): array
    {
        $allowed = [];
        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $path, $m)) {
                continue;
            }
            if ($route['method'] !== strtoupper($method)) {
                $allowed[] = $route['method'];
                continue;
            }
            $params = [];
            foreach ($route['names'] as $i => $name) {
                $params[$name] = rawurldecode($m[$i + 1]);
            }
            return [$route['handler'], $params, []];
        }
        return [null, [], array_values(array_unique($allowed))];
    }

    public function dispatch(Request $request): Response
    {
        [$handler, $params, $allowed] = $this->match($request->method(), $request->path());
        if ($handler === null) {
            if ($allowed !== []) {
                return Response::error('method_not_allowed', 'Метод не поддерживается.', 405)
                    ->withHeader('Allow', implode(', ', $allowed));
            }
            return Response::error('not_found', 'Не найдено.', 404);
        }
        $response = $handler($request->withParams($params));
        if (!$response instanceof Response) {
            throw new \UnexpectedValueException('Route handler must return Qadam\\Core\\Response');
        }
        return $response;
    }
}
