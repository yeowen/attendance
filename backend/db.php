<?php
header('Content-Type: application/json; charset=utf-8');

$host = getenv('DB_HOST') ?: '127.0.0.1';
$port = getenv('DB_PORT') ?: '3306';
$dbname = getenv('DB_NAME') ?: 'attendance_db';
$user = getenv('DB_USER') ?: 'root';
$pass = getenv('DB_PASS') !== false ? getenv('DB_PASS') : '';

$dsn = "mysql:host={$host};port={$port};dbname={$dbname};charset=utf8mb4";

$options = [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
];

// Enable SSL for TiDB Cloud when DB_SSL is not 'false' and host is not local
if ($host !== '127.0.0.1' && $host !== 'localhost' && getenv('DB_SSL') !== 'false') {
    $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = false;
    $ca = getenv('DB_SSL_CA');
    if ($ca && file_exists($ca)) {
        $options[PDO::MYSQL_ATTR_SSL_CA] = $ca;
    } else {
        $caCandidates = [
            '/etc/ssl/certs/ca-certificates.crt',
            '/etc/pki/tls/certs/ca-bundle.crt',
            '/etc/ssl/cert.pem',
        ];
        foreach ($caCandidates as $caPath) {
            if (file_exists($caPath)) {
                $options[PDO::MYSQL_ATTR_SSL_CA] = $caPath;
                break;
            }
        }
    }
}

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// Auto-migrate columns for custom fields if not yet present
try {
    $pdo->query("SELECT custom_fields FROM schedules LIMIT 1");
} catch (PDOException $e) {
    try { $pdo->exec("ALTER TABLE schedules ADD COLUMN custom_fields TEXT NULL"); } catch (PDOException $ignored) {}
}
try {
    $pdo->query("SELECT extra_data FROM attendances LIMIT 1");
} catch (PDOException $e) {
    try { $pdo->exec("ALTER TABLE attendances ADD COLUMN extra_data TEXT NULL"); } catch (PDOException $ignored) {}
}
try {
    $pdo->query("SELECT qr_color FROM schedules LIMIT 1");
} catch (PDOException $e) {
    try { $pdo->exec("ALTER TABLE schedules ADD COLUMN qr_color VARCHAR(20) DEFAULT '#0f172a', ADD COLUMN qr_bg VARCHAR(20) DEFAULT '#ffffff'"); } catch (PDOException $ignored) {}
}

// Stateless HMAC-signed cookie auth (works reliably on Vercel Serverless)
function get_auth_secret(): string {
    return getenv('AUTH_SECRET') ?: hash('sha256', (getenv('DB_PASS') ?: 'local_secret') . '_qr_attendance_key');
}

function set_admin_cookie(int $id, string $username): void {
    $payload = base64_encode(json_encode(['id' => $id, 'username' => $username, 'exp' => time() + 86400 * 7]));
    $sig = hash_hmac('sha256', $payload, get_auth_secret());
    $token = $payload . '.' . $sig;
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    setcookie('qr_admin_token', $token, [
        'expires' => time() + 86400 * 7,
        'path' => '/',
        'httponly' => true,
        'secure' => $isHttps,
        'samesite' => 'Lax'
    ]);
}

function clear_admin_cookie(): void {
    setcookie('qr_admin_token', '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
}

function get_authenticated_admin(): ?array {
    $token = $_COOKIE['qr_admin_token'] ?? '';
    if (!$token || strpos($token, '.') === false) {
        return null;
    }
    [$payload, $sig] = explode('.', $token, 2);
    $expected = hash_hmac('sha256', $payload, get_auth_secret());
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $data = json_decode(base64_decode($payload), true);
    if (!is_array($data) || empty($data['id']) || ($data['exp'] ?? 0) < time()) {
        return null;
    }
    return $data;
}

function json_response(array $data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function get_json_input(): array {
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function require_admin_api(): array {
    $admin = get_authenticated_admin();
    if (!$admin) {
        json_response(['error' => 'Unauthorized. Please log in.'], 401);
    }
    return $admin;
}
