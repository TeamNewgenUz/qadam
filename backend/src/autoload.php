<?php
declare(strict_types=1);

// Qadam\X\Y -> backend/src/X/Y.php (PSR-4 style, no Composer).
spl_autoload_register(static function (string $class): void {
    $prefix = 'Qadam\\';
    if (strncmp($class, $prefix, strlen($prefix)) !== 0) {
        return;
    }
    $file = __DIR__ . '/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    if (is_file($file)) {
        require $file;
    }
});
