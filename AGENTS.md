# AGENTS.md - Haustor.ba System Architecture & Agent Rules

## Project Overview
- **Project Name:** Haustor.ba (Apartment building management and direct maintenance reporting)
- **Target Course:** IT-2001 Web Programming
- **Architecture:** Strict Single Page Application (SPA) frontend separated from a pure PHP FlightPHP REST backend. **No mixed PHP/HTML code is permitted.**

---

## Core Technical Stack & Layers

### 1. Frontend (SPA)
- Pure client-side Single Page Application (HTML5, CSS3/Bootstrap 5, Vanilla JS).
- Communicates with the backend exclusively via asynchronous RESTful JSON API calls (`fetch` in `frontend/js/api.js`) with JWT `Authorization: Bearer <token>` headers.
- Dynamically loads views from `frontend/views/` without full-page reloads and adapts navigation/controls by authenticated user role (`resident` vs `manager`).

### 2. Backend (FlightPHP REST API)
- Built with **FlightPHP** following a strict layered architecture (100% pure PHP — no HTML/JS files in `backend/`):
  - **Routes (`backend/routes/`):** Define HTTP endpoints (`auth.php`, `users.php`, `buildings.php`, `apartments.php`, `categories.php`, `maintenance_requests.php`, `geocoding.php`), enforce JWT/RBAC middleware, parse request inputs, invoke service methods, and return JSON responses with appropriate HTTP status codes.
  - **Services (`backend/services/`):** Encapsulate all business logic, validation, authentication (`AuthService`), and third-party API integrations (`GeocodingService`).
  - **DAO (`backend/dao/`):** Data Access Objects responsible exclusively for database operations.
  - **Middleware (`backend/middleware/`):** Handle cross-cutting concerns including JWT authentication and role authorization (`AuthMiddleware.php`), request/event logging (`LoggingMiddleware.php`), and safe JSON error handling (`ErrorMiddleware.php`).
  - **Config (`backend/config/`):** Environment configuration (`config.example.php` template and git-ignored local `config.php`).

### 3. Database Layer
- **MySQL** relational database accessed **exclusively** through **PHP PDO prepared statements** via the dedicated DAO layer (`BaseDao` and entity-specific DAOs).
- String interpolation of user input in SQL queries is strictly forbidden.

### 4. Authentication & Authorization
- **JWT-based authentication** using `firebase/php-jwt` (`HS256`, secret loaded from `JWT_SECRET` in `backend/config/config.php`), `POST /auth/register` (`password_hash`), `POST /auth/login` (`password_verify`), and `GET /auth/me`.
- **Role-based middleware (`AuthMiddleware.php`)** enforcing `401 Unauthorized` for missing/invalid/expired tokens and `403 Forbidden` for unauthorized roles/ownership:
  - `resident` — Can view buildings, categories, geocoding search, their own assigned apartments, and submit/view/edit/cancel their own `pending` maintenance requests.
  - `manager` — Full CRUD administrative control over `users`, `buildings` (including Nominatim geocoding), `apartments`, `categories`, and all `maintenance_requests` statuses/resolution notes.

### 5. External API Integration
- **OpenStreetMap Nominatim** address geocoding is handled strictly within `backend/services/GeocodingService.php` and exposed via `GET /geocode` and `POST /buildings/@id/geocode`.
- Implements explicit HTTP timeout configuration (`NOMINATIM_TIMEOUT`, default `5s`), audit logging to `info.log`/`error.log`, and graceful fallback handling (`fallback: true`, empty results) so external service outages never crash core application flows.

---

## Directory Layout

```text
haustor.ba/
├── backend/
│   ├── config/       # config.example.php (tracked) & local config.php (git-ignored)
│   ├── dao/          # PDO Data Access Objects (BaseDao + 5 entity DAOs)
│   ├── middleware/   # AuthMiddleware, LoggingMiddleware, ErrorMiddleware
│   ├── routes/       # FlightPHP REST routes (auth, 5 entities, geocoding)
│   ├── services/     # AuthService, GeocodingService + 5 entity services
│   ├── logs/         # info.log, error.log (git-ignored except .gitkeep)
│   ├── .htaccess     # Apache rewrite + Authorization header passthrough
│   ├── haustor.sql   # MySQL schema and Bosnian seed data
│   └── index.php     # FlightPHP API bootstrap & entrypoint
├── frontend/
│   ├── css/          # Stylesheets (style.css)
│   ├── js/           # api.js (AJAX/JWT client), views.js (CRUD/UI), app.js (router)
│   ├── static/       # Static assets
│   ├── views/        # Modular HTML view templates (login, register, dashboards, map)
│   └── index.html    # Main SPA entry shell
├── docs/             # openapi.yaml, index.html (pure static Swagger UI), DATABASE_SCHEMA.md, erd.pdf, AI_LOG.md
├── AGENTS.md         # System architecture and AI coding rules
├── README.md         # Project overview and setup instructions
└── .gitignore        # Git ignore definitions
```

---

## Coding Rules for AI Agents

1. **Prepared Statements Only:** Always use PDO prepared statements (`prepare()` and `execute()` with bound parameters) inside DAO classes. Never concatenate variables directly into SQL strings.
2. **Strict Separation of Concerns:** Keep business logic inside `backend/services/` classes. Routes should only handle HTTP input/output, and DAOs should only execute database queries. Never mix HTML into PHP files.
3. **Standardized JSON & HTTP Codes:** Always return structured JSON responses (`Flight::json(...)`) with standard HTTP status codes (`200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `500 Internal Server Error`).
4. **Zero Database Error Leakage:** Never expose raw PDOExceptions, SQL queries, or stack traces to the client. Catch exceptions, log detailed diagnostics internally, and return a safe, user-friendly JSON error message.
5. **Comprehensive Logging:** Log all incoming API requests (timestamp, method, URI, status, user, role, outcome), successful logins/registrations, and external API calls to `backend/logs/info.log`; log all unhandled exceptions, DB errors, failed logins, `401`/`403` rejections, and external API failures to `backend/logs/error.log`.
6. **Configuration Hygiene:** Never hardcode credentials or API keys in source files. Always read secrets from `backend/config/config.php`.
