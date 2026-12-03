<?php
/**
 * Haustor.ba - External Geocoding REST Routes
 *
 * Endpoints:
 *   GET /geocode?q=<address>&limit=<1-10>&countrycodes=<ba>
 */

Flight::route('GET /geocode', function (): void {
    Flight::requireAuth();
    $query = Flight::request()->query['q'];
    $limit = Flight::request()->query['limit'];
    $countryCodes = Flight::request()->query['countrycodes'];

    $result = Flight::geocodingService()->search(
        $query !== null ? (string) $query : null,
        $limit,
        $countryCodes !== null ? (string) $countryCodes : 'ba'
    );

    Flight::json($result, 200);
});
