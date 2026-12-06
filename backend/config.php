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
    // AI (docs/07_AI_CONTRACT.md). Keys go in the repository-root .env (see .env.example) or config.local.php — never here.
    // Unset (null) here = taken from .env / environment: AI_PROVIDER, OPENAI_MODEL, GROQ_MODEL (defaults gpt-4.1-mini, llama-3.3-70b-versatile).
    'ai.default' => null,                                     // 'openai' | 'groq'
    'ai.openai.model' => null,
    'ai.groq.model' => null,
    'ai.timeout' => 30,                                       // seconds per provider call
    'ai.rate.anon' => 10,                                     // AI calls per hour per IP
    'ai.rate.user' => 60,                                     // AI calls per hour per account
    'ai.rate.window' => 3600,
];
