<?php
/**
 * Haustor.ba - Authentication REST Routes
 *
 * Endpoints:
 *   POST /auth/register
 *   POST /auth/login
 *   GET  /auth/me
 */

Flight::route('POST /auth/register', function (): void {
    $data = Flight::getJsonBody();
    $result = Flight::authService()->register($data);
    Flight::json($result, 201);
});

Flight::route('POST /auth/login', function (): void {
    $data = Flight::getJsonBody();
    $result = Flight::authService()->login($data);
    Flight::json($result, 200);
});

Flight::route('GET /auth/me', function (): void {
    $authUser = Flight::requireAuth();
    $profile = Flight::authService()->me($authUser);
    Flight::json($profile, 200);
});
