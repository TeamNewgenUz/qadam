<?php
declare(strict_types=1);

// Local server, one origin for the site and the API (run from the repository root):
//   php -S 127.0.0.1:8080 -t . backend/dev-router.php
// Static files: .html .js .css .json .png .webp .woff2 .svg .jpg .jpeg .ico. /api/* -> backend/public/index.php. backend/, dotfiles and the rest -> 404.
require __DIR__ . '/src/autoload.php';

[$kind, $file] = Qadam\Core\DevRouter::decide((string)($_SERVER['REQUEST_URI'] ?? '/'), dirname(__DIR__));

if ($kind === 'api') {
    require __DIR__ . '/public/index.php';
    return true;
}
if ($kind === 'static') {
    $types = ['html' => 'text/html; charset=utf-8', 'js' => 'text/javascript; charset=utf-8', 'css' => 'text/css; charset=utf-8',
        'json' => 'application/json; charset=utf-8', 'png' => 'image/png', 'webp' => 'image/webp', 'woff2' => 'font/woff2', 'svg' => 'image/svg+xml',
        'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'ico' => 'image/x-icon'];
    header('Content-Type: ' . $types[strtolower(pathinfo($file, PATHINFO_EXTENSION))]);
    header('X-Content-Type-Options: nosniff');
    readfile($file);
    return true;
}
http_response_code(404);
header('Content-Type: text/plain; charset=utf-8');
echo 'Not found';
return true;
