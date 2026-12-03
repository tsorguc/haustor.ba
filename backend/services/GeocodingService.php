<?php
/**
 * Haustor.ba - External Geocoding Service (OpenStreetMap Nominatim)
 *
 * Handles address geocoding via the OpenStreetMap Nominatim API with explicit
 * timeout configuration and graceful error/fallback handling so external API
 * outages never crash core application flows.
 */

require_once __DIR__ . '/../middleware/LoggingMiddleware.php';

class GeocodingService
{
    private const DEFAULT_BASE_URL = 'https://nominatim.openstreetmap.org';
    private const DEFAULT_TIMEOUT = 5;
    private const DEFAULT_USER_AGENT = 'Haustor.ba/1.0 (IT-2001 Web Programming)';

    private string $baseUrl;
    private int $timeout;
    private string $userAgent;
    private string $errorLogFile;

    public function __construct(
        ?string $baseUrl = null,
        ?int $timeout = null,
        ?string $userAgent = null,
        ?string $errorLogFile = null
    ) {
        $resolvedBaseUrl = $baseUrl ?? (defined('NOMINATIM_BASE_URL') ? (string) NOMINATIM_BASE_URL : self::DEFAULT_BASE_URL);
        $resolvedTimeout = $timeout ?? (defined('NOMINATIM_TIMEOUT') ? (int) NOMINATIM_TIMEOUT : self::DEFAULT_TIMEOUT);
        $resolvedUserAgent = $userAgent ?? (defined('NOMINATIM_USER_AGENT') ? (string) NOMINATIM_USER_AGENT : self::DEFAULT_USER_AGENT);

        $this->baseUrl = rtrim($resolvedBaseUrl, '/');
        $this->timeout = max(1, min(15, $resolvedTimeout));
        $this->userAgent = $resolvedUserAgent !== '' ? $resolvedUserAgent : self::DEFAULT_USER_AGENT;
        $this->errorLogFile = $errorLogFile ?? (__DIR__ . '/../logs/error.log');
    }

    /**
     * Search for geographic coordinates matching a street address or place query.
     *
     * @param string|null $query        Address or place query (required)
     * @param mixed       $limit        Max results (1-10, defaults to 5)
     * @param string|null $countryCodes Optional ISO-3166-1 alpha-2 country filter (defaults to 'ba')
     * @return array Normalized geocoding response with graceful fallback metadata
     */
    public function search(?string $query, $limit = 5, ?string $countryCodes = 'ba'): array
    {
        $cleanQuery = trim((string) $query);
        if ($cleanQuery === '' || mb_strlen($cleanQuery) > 200) {
            throw new InvalidArgumentException(
                'Query parameter "q" is required and must be at most 200 characters.',
                400
            );
        }

        $resolvedLimit = 5;
        if ($limit !== null && $limit !== '') {
            if (filter_var($limit, FILTER_VALIDATE_INT) === false || (int) $limit < 1 || (int) $limit > 10) {
                throw new InvalidArgumentException(
                    'Query parameter "limit" must be an integer between 1 and 10.',
                    400
                );
            }
            $resolvedLimit = (int) $limit;
        }

        $cleanCountryCodes = null;
        if ($countryCodes !== null && trim($countryCodes) !== '') {
            $cleanCountryCodes = strtolower(trim($countryCodes));
            if (!preg_match('/^[a-z]{2}(,[a-z]{2})*$/', $cleanCountryCodes)) {
                throw new InvalidArgumentException(
                    'Query parameter "countrycodes" must contain comma-separated 2-letter country codes (e.g. "ba").',
                    400
                );
            }
        }

        $params = [
            'q'              => $cleanQuery,
            'format'         => 'json',
            'addressdetails' => 1,
            'limit'          => $resolvedLimit,
        ];

        if ($cleanCountryCodes !== null) {
            $params['countrycodes'] = $cleanCountryCodes;
        }

        $url = $this->baseUrl . '/search?' . http_build_query($params);

        try {
            $rawResponse = $this->performHttpGet($url);
            $decoded = json_decode($rawResponse, true);

            if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
                throw new RuntimeException('Invalid JSON payload received from Nominatim.');
            }

            $results = [];
            foreach ($decoded as $item) {
                if (!is_array($item) || !isset($item['lat'], $item['lon'])) {
                    continue;
                }

                $address = is_array($item['address'] ?? null) ? $item['address'] : [];
                $city = $address['city']
                    ?? $address['town']
                    ?? $address['village']
                    ?? $address['municipality']
                    ?? null;

                $results[] = [
                    'display_name' => (string) ($item['display_name'] ?? ''),
                    'latitude'     => round((float) $item['lat'], 7),
                    'longitude'    => round((float) $item['lon'], 7),
                    'city'         => $city !== null ? (string) $city : null,
                    'postal_code'  => isset($address['postcode']) ? (string) $address['postcode'] : null,
                    'country'      => isset($address['country']) ? (string) $address['country'] : null,
                ];
            }

            $this->logExternalCall($cleanQuery, count($results), false);

            return [
                'query'     => $cleanQuery,
                'provider'  => 'OpenStreetMap Nominatim',
                'available' => true,
                'fallback'  => false,
                'results'   => $results,
            ];
        } catch (Throwable $e) {
            $this->logExternalError($cleanQuery, $e->getMessage());
            $this->logExternalCall($cleanQuery, 0, true);

            return [
                'query'     => $cleanQuery,
                'provider'  => 'OpenStreetMap Nominatim',
                'available' => false,
                'fallback'  => true,
                'message'   => 'External geocoding service is temporarily unavailable.',
                'results'   => [],
            ];
        }
    }

    /**
     * Perform an HTTP GET request with explicit connection and transfer timeouts.
     */
    protected function performHttpGet(string $url): string
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            if ($ch === false) {
                throw new RuntimeException('Unable to initialize HTTP client.');
            }

            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS      => 2,
                CURLOPT_CONNECTTIMEOUT => min($this->timeout, 3),
                CURLOPT_TIMEOUT        => $this->timeout,
                CURLOPT_HTTPHEADER     => [
                    'Accept: application/json',
                    'User-Agent: ' . $this->userAgent,
                ],
            ]);

            $body = curl_exec($ch);
            $curlErr = curl_error($ch);
            $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($body === false) {
                throw new RuntimeException('HTTP request failed: ' . $curlErr);
            }

            if ($httpCode < 200 || $httpCode >= 300) {
                throw new RuntimeException('External API returned HTTP status ' . $httpCode);
            }

            return (string) $body;
        }

        $context = stream_context_create([
            'http' => [
                'method'        => 'GET',
                'timeout'       => $this->timeout,
                'ignore_errors' => true,
                'header'        => "Accept: application/json\r\nUser-Agent: {$this->userAgent}\r\n",
            ],
        ]);

        $body = @file_get_contents($url, false, $context);
        if ($body === false) {
            throw new RuntimeException('HTTP stream request failed or timed out.');
        }

        $statusLine = $http_response_header[0] ?? '';
        if (preg_match('/\s(\d{3})\s/', $statusLine, $matches)) {
            $statusCode = (int) $matches[1];
            if ($statusCode < 200 || $statusCode >= 300) {
                throw new RuntimeException('External API returned HTTP status ' . $statusCode);
            }
        }

        return (string) $body;
    }

    private function logExternalCall(string $query, int $resultCount, bool $fallback): void
    {
        $logger = new LoggingMiddleware();
        $logger->logEvent(
            'EXTERNAL_API',
            sprintf(
                'provider=Nominatim | query="%s" | results=%d | fallback=%s',
                $query,
                $resultCount,
                $fallback ? 'true' : 'false'
            )
        );
    }

    private function logExternalError(string $query, string $reason): void
    {
        $logDir = dirname($this->errorLogFile);
        if (!is_dir($logDir)) {
            @mkdir($logDir, 0775, true);
        }

        $entry = sprintf(
            "[%s] [EXTERNAL API ERROR] Nominatim geocode failed for query=\"%s\": %s%s",
            date('Y-m-d H:i:s'),
            str_replace(["\r", "\n"], ' ', $query),
            $reason,
            PHP_EOL
        );

        @file_put_contents($this->errorLogFile, $entry, FILE_APPEND | LOCK_EX);
    }
}
