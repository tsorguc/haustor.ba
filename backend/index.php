<?php
/**
 * Haustor.ba - FlightPHP REST API Entry Point
 *
 * Bootstraps configuration, Composer autoloading, logging and error middleware,
 * lazy service bindings, and CRUD routes for all core entities.
 */

ini_set('display_errors', '0');

$autoloadPath = __DIR__ . '/../vendor/autoload.php';
if (!file_exists($autoloadPath)) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error'  => 'Backend dependencies are not installed. Run "composer install".',
        'status' => 500,
    ]);
    exit;
}

require_once $autoloadPath;

// Load environment configuration
$configPath = __DIR__ . '/config/config.php';
if (file_exists($configPath)) {
    require_once $configPath;
} else {
    require_once __DIR__ . '/config/config.example.php';
}

require_once __DIR__ . '/middleware/LoggingMiddleware.php';
require_once __DIR__ . '/middleware/ErrorMiddleware.php';
require_once __DIR__ . '/middleware/AuthMiddleware.php';

// Basic CORS headers for SPA / AJAX clients
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Configure FlightPHP error handling
Flight::set('flight.handle_errors', true);
Flight::set('flight.log_errors', false);
Flight::set('auth_user', null);

// Register request logging and JSON error middleware
$loggingMiddleware = new LoggingMiddleware();
$loggingMiddleware->register();

$errorMiddleware = new ErrorMiddleware($loggingMiddleware);
$errorMiddleware->register();

// Map helper for safely reading JSON or form request payloads
Flight::map('getJsonBody', function (): array {
    $rawBody = trim((string) Flight::request()->getBody());

    if ($rawBody !== '') {
        $decoded = json_decode($rawBody, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
            throw new InvalidArgumentException('Invalid JSON request body.', 400);
        }
        return $decoded;
    }

    $data = Flight::request()->data->getData();
    return is_array($data) ? $data : [];
});

// Lazily register service layer instances
Flight::register('authService', AuthService::class, [null, $loggingMiddleware]);
Flight::register('authMiddleware', AuthMiddleware::class);
Flight::register('userService', UserService::class);
Flight::register('buildingService', BuildingService::class);
Flight::register('apartmentService', ApartmentService::class);
Flight::register('categoryService', CategoryService::class);
Flight::register('maintenanceRequestService', MaintenanceRequestService::class);
Flight::register('geocodingService', GeocodingService::class);

// Map reusable JWT authentication and role-based authorization helpers
Flight::map('requireAuth', function (): array {
    return Flight::authMiddleware()->requireAuth();
});

Flight::map('requireRole', function (array $allowedRoles): array {
    return Flight::authMiddleware()->requireRole($allowedRoles);
});

// Root API health endpoint
Flight::route('GET /', function (): void {
    Flight::json([
        'name'      => 'Haustor.ba REST API',
        'status'    => 'ok',
        'endpoints' => [
            '/auth/register',
            '/auth/login',
            '/auth/me',
            '/users',
            '/buildings',
            '/apartments',
            '/categories',
            '/maintenance-requests',
            '/geocode',
        ],
    ], 200);
});

// Load route definitions
require_once __DIR__ . '/routes/auth.php';
require_once __DIR__ . '/routes/users.php';
require_once __DIR__ . '/routes/buildings.php';
require_once __DIR__ . '/routes/apartments.php';
require_once __DIR__ . '/routes/categories.php';
require_once __DIR__ . '/routes/maintenance_requests.php';
require_once __DIR__ . '/routes/geocoding.php';

Flight::start();
