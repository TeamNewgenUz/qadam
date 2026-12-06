<?php
declare(strict_types=1);

namespace Qadam\Core;

/** Decision logic for backend/dev-router.php (php -S): kept here so it can be unit-tested. */
final class DevRouter
{
    public const STATIC_EXT = ['html', 'js', 'css', 'json', 'png', 'webp', 'woff2', 'svg', 'jpg', 'jpeg', 'ico'];

    /**
     * @return array{0: string, 1: ?string} ['api', null] | ['static', absolute file path] | ['deny', null]
     */
    public static function decide(string $uri, string $root): array
    {
        $path = rawurldecode((string)(parse_url($uri, PHP_URL_PATH) ?: '/'));
        if ($path === '/api' || str_starts_with($path, '/api/')) {
            return ['api', null];
        }
        if ($path === '/' || $path === '') {
            $path = '/index.html';
        }
        $segments = explode('/', trim($path, '/'));
        foreach ($segments as $segment) {
            if ($segment === '' || $segment[0] === '.') {      // dotfiles, .git, "..": never served
                return ['deny', null];
            }
        }
        if (in_array($segments[0], ['backend', 'node_modules', 'tests', 'tasks', 'docs'], true)) {
            return ['deny', null];
        }
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        if (!in_array($ext, self::STATIC_EXT, true)) {
            return ['deny', null];
        }
        $realRoot = realpath($root);
        $file = realpath($root . $path);
        if ($realRoot === false || $file === false || !is_file($file) || !str_starts_with($file, $realRoot . DIRECTORY_SEPARATOR)) {
            return ['deny', null];
        }
        return ['static', $file];
    }
}
