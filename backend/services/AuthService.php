<?php
/**
 * Haustor.ba - Authentication Service (JWT)
 *
 * Handles user registration, login credential verification, JWT signing,
 * and JWT verification using firebase/php-jwt and JWT_SECRET from config.php.
 */

use Firebase\JWT\ExpiredException;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;

require_once __DIR__ . '/../dao/UserDao.php';
require_once __DIR__ . '/../middleware/LoggingMiddleware.php';

class AuthService
{
    private const ALLOWED_ROLES = ['resident', 'manager'];
    private const JWT_ALGORITHM = 'HS256';
    private const DEFAULT_TTL = 7200;
    private const DEFAULT_ISSUER = 'haustor.ba';

    private ?UserDao $userDao;
    private ?LoggingMiddleware $logger;
    private string $jwtSecret;
    private int $ttl;
    private string $issuer;

    public function __construct(
        ?UserDao $userDao = null,
        ?LoggingMiddleware $logger = null,
        ?string $jwtSecret = null,
        ?int $ttl = null,
        ?string $issuer = null
    ) {
        $this->userDao = $userDao;
        $this->logger = $logger;

        $secret = $jwtSecret ?? (defined('JWT_SECRET') ? (string) JWT_SECRET : '');
        if (trim($secret) === '') {
            throw new RuntimeException('JWT secret is not configured.');
        }

        $this->jwtSecret = $secret;
        $resolvedTtl = $ttl ?? (defined('JWT_EXPIRATION_SECONDS') ? (int) JWT_EXPIRATION_SECONDS : self::DEFAULT_TTL);
        $this->ttl = max(300, $resolvedTtl);
        $this->issuer = $issuer ?? (defined('JWT_ISSUER') ? (string) JWT_ISSUER : self::DEFAULT_ISSUER);
    }

    /**
     * Register a new user account with bcrypt password hashing and return a signed JWT.
     */
    public function register(array $data): array
    {
        $fullName = isset($data['full_name']) ? trim((string) $data['full_name']) : '';
        if ($fullName === '' || mb_strlen($fullName) > 100) {
            throw new InvalidArgumentException('Field "full_name" is required and must be at most 100 characters.', 400);
        }

        $email = isset($data['email']) ? strtolower(trim((string) $data['email'])) : '';
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 150) {
            throw new InvalidArgumentException('A valid "email" address is required.', 400);
        }

        if ($this->getUserDao()->get_by_email($email) !== null) {
            throw new InvalidArgumentException('A user with this email already exists.', 409);
        }

        $password = isset($data['password']) ? (string) $data['password'] : '';
        if (strlen($password) < 6) {
            throw new InvalidArgumentException('Field "password" is required and must be at least 6 characters long.', 400);
        }

        $role = isset($data['role']) && trim((string) $data['role']) !== ''
            ? trim((string) $data['role'])
            : 'resident';
        if (!in_array($role, self::ALLOWED_ROLES, true)) {
            throw new InvalidArgumentException('Field "role" must be either "resident" or "manager".', 400);
        }

        $phone = null;
        if (array_key_exists('phone', $data) && $data['phone'] !== null && trim((string) $data['phone']) !== '') {
            $phone = trim((string) $data['phone']);
            if (mb_strlen($phone) > 30) {
                throw new InvalidArgumentException('Field "phone" must be at most 30 characters.', 400);
            }
        }

        $user = $this->getUserDao()->add([
            'full_name'     => $fullName,
            'email'         => $email,
            'password_hash' => password_hash($password, PASSWORD_BCRYPT),
            'phone'         => $phone,
            'role'          => $role,
        ]);

        $token = $this->issueToken($user);

        if (class_exists('Flight')) {
            Flight::set('auth_user', [
                'id'        => (int) $user['id'],
                'email'     => (string) $user['email'],
                'full_name' => (string) $user['full_name'],
                'role'      => (string) $user['role'],
            ]);
        }

        $this->logInfoEvent('AUTH_REGISTER', 'User registered successfully', (string) $user['email'], (string) $user['role']);

        return [
            'token'      => $token,
            'token_type' => 'Bearer',
            'expires_in' => $this->ttl,
            'user'       => $user,
        ];
    }

    /**
     * Authenticate a user by email and password and return a signed JWT.
     */
    public function login(array $data): array
    {
        $email = isset($data['email']) ? strtolower(trim((string) $data['email'])) : '';
        $password = isset($data['password']) ? (string) $data['password'] : '';

        if ($email === '' || $password === '') {
            throw new InvalidArgumentException('Both "email" and "password" are required.', 400);
        }

        $userRecord = $this->getUserDao()->get_by_email($email);
        if (
            $userRecord === null ||
            !isset($userRecord['password_hash']) ||
            !password_verify($password, (string) $userRecord['password_hash'])
        ) {
            throw new RuntimeException('Invalid email or password.', 401);
        }

        unset($userRecord['password_hash']);

        $token = $this->issueToken($userRecord);

        if (class_exists('Flight')) {
            Flight::set('auth_user', [
                'id'        => (int) $userRecord['id'],
                'email'     => (string) $userRecord['email'],
                'full_name' => (string) $userRecord['full_name'],
                'role'      => (string) $userRecord['role'],
            ]);
        }

        $this->logInfoEvent('AUTH_LOGIN', 'User logged in successfully', (string) $userRecord['email'], (string) $userRecord['role']);

        return [
            'token'      => $token,
            'token_type' => 'Bearer',
            'expires_in' => $this->ttl,
            'user'       => $userRecord,
        ];
    }

    /**
     * Retrieve the authenticated user's latest profile from the database.
     */
    public function me(array $authUser): array
    {
        $userId = isset($authUser['id']) ? (int) $authUser['id'] : 0;
        if ($userId <= 0) {
            throw new RuntimeException('Invalid authentication context.', 401);
        }

        $user = $this->getUserDao()->get_by_id($userId);
        if ($user === null) {
            throw new RuntimeException('Authenticated user account no longer exists.', 401);
        }

        return $user;
    }

    /**
     * Sign a new JWT containing minimal non-sensitive identity claims.
     */
    public function issueToken(array $user): string
    {
        $now = time();
        $payload = [
            'iss'       => $this->issuer,
            'iat'       => $now,
            'exp'       => $now + $this->ttl,
            'sub'       => (int) $user['id'],
            'email'     => (string) $user['email'],
            'full_name' => (string) ($user['full_name'] ?? ''),
            'role'      => (string) $user['role'],
        ];

        return JWT::encode($payload, $this->jwtSecret, self::JWT_ALGORITHM);
    }

    /**
     * Decode and validate a JWT signature, expiration, and required claims.
     */
    public function verifyToken(string $token): array
    {
        $cleanToken = trim($token);
        if ($cleanToken === '') {
            throw new RuntimeException('Authentication token is required.', 401);
        }

        try {
            $decoded = JWT::decode($cleanToken, new Key($this->jwtSecret, self::JWT_ALGORITHM));
        } catch (ExpiredException $e) {
            throw new RuntimeException('Authentication token has expired.', 401);
        } catch (Throwable $e) {
            throw new RuntimeException('Invalid authentication token.', 401);
        }

        $sub = isset($decoded->sub) ? (int) $decoded->sub : 0;
        $email = isset($decoded->email) ? trim((string) $decoded->email) : '';
        $role = isset($decoded->role) ? trim((string) $decoded->role) : '';

        if ($sub <= 0 || $email === '' || !in_array($role, self::ALLOWED_ROLES, true)) {
            throw new RuntimeException('Invalid authentication token payload.', 401);
        }

        return [
            'id'        => $sub,
            'email'     => $email,
            'full_name' => isset($decoded->full_name) ? (string) $decoded->full_name : '',
            'role'      => $role,
        ];
    }

    private function getUserDao(): UserDao
    {
        if ($this->userDao === null) {
            $this->userDao = new UserDao();
        }
        return $this->userDao;
    }

    private function logInfoEvent(string $event, string $details, string $user, string $role): void
    {
        $logger = $this->logger ?? new LoggingMiddleware();
        $logger->logEvent($event, $details, $user, $role);
    }
}
