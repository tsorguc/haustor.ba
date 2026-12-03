<?php
/**
 * Haustor.ba - JWT Authentication & Role Authorization Middleware
 *
 * Verifies Bearer JWT tokens on protected routes (returning 401 JSON when
 * missing, invalid, or expired) and enforces role-based access control
 * (returning 403 JSON when the authenticated role lacks permission).
 */

require_once __DIR__ . '/../services/AuthService.php';

class AuthMiddleware
{
    private AuthService $authService;

    public function __construct(?AuthService $authService = null)
    {
        $this->authService = $authService ?? new AuthService();
    }

    /**
     * Require a valid JWT Bearer token and store the authenticated user context.
     */
    public function requireAuth(): array
    {
        $token = $this->extractBearerToken();
        if ($token === null) {
            throw new RuntimeException('Authentication token is required.', 401);
        }

        $user = $this->authService->verifyToken($token);

        if (class_exists('Flight')) {
            Flight::set('auth_user', $user);
        }

        return $user;
    }

    /**
     * Require a valid JWT Bearer token AND membership in one of the allowed roles.
     *
     * @param string[] $allowedRoles Allowed role names (e.g. ['manager'])
     * @return array Authenticated user context
     */
    public function requireRole(array $allowedRoles): array
    {
        $user = $this->requireAuth();

        if (!in_array($user['role'], $allowedRoles, true)) {
            throw new RuntimeException('Access denied. Insufficient permissions for this resource.', 403);
        }

        return $user;
    }

    /**
     * Extract a Bearer token from the incoming HTTP Authorization header.
     */
    public function extractBearerToken(): ?string
    {
        $header = $this->resolveAuthorizationHeader();
        if ($header === null || trim($header) === '') {
            return null;
        }

        if (preg_match('/^\s*Bearer\s+(.+)\s*$/i', $header, $matches)) {
            $token = trim($matches[1]);
            return $token !== '' ? $token : null;
        }

        throw new RuntimeException('Malformed Authorization header. Expected "Bearer <token>".', 401);
    }

    private function resolveAuthorizationHeader(): ?string
    {
        if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
            return (string) $_SERVER['HTTP_AUTHORIZATION'];
        }

        if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            return (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }

        if (function_exists('getallheaders')) {
            $headers = getallheaders();
            if (is_array($headers)) {
                foreach ($headers as $name => $value) {
                    if (strtolower((string) $name) === 'authorization' && trim((string) $value) !== '') {
                        return (string) $value;
                    }
                }
            }
        }

        return null;
    }
}
