<?php
declare(strict_types=1);

// Defaults. Override any key in backend/config.local.php (gitignored), which returns an array of the same shape.
return [
    'env' => 'production',                                    // 'dev' only affects nothing security-relevant
    'db.dsn' => 'sqlite:' . __DIR__ . '/storage/qadam.sqlite',
    'db.user' => null,
    'db.password' => null,
    'log.dir' => __DIR__ . '/storage/logs',
    'session.name' => 'qadam_sid',
    'request.max_body' => 256 * 1024,                         // bytes
    'auth.password_min' => 10,
    'auth.login_max_attempts' => 5,
    'auth.login_window' => 15 * 60,                           // seconds
];
