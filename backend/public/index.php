<?php
declare(strict_types=1);

// Front controller for /api/*.
require dirname(__DIR__) . '/src/autoload.php';

use Qadam\Core\App;
use Qadam\Core\ErrorHandler;
use Qadam\Core\Request;

ErrorHandler::register();
(new App())->handle(Request::fromGlobals())->send();
