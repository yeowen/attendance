<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    if (!empty($_SESSION['admin_id'])) {
        json_response([
            'authenticated' => true,
            'username' => $_SESSION['admin_username']
        ]);
    } else {
        json_response(['authenticated' => false], 401);
    }
}

if ($method === 'POST') {
    $input = get_json_input();
    $action = $input['action'] ?? 'login';

    if ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        json_response(['message' => 'Logged out successfully.']);
    }

    if ($action === 'login') {
        $username = trim($input['username'] ?? '');
        $password = $input['password'] ?? '';

        if ($username === '' || $password === '') {
            json_response(['error' => 'Username and password are required.'], 400);
        }

        $stmt = $pdo->prepare("SELECT id, username, password_hash FROM admins WHERE username = ?");
        $stmt->execute([$username]);
        $admin = $stmt->fetch();

        // Auto-seed or fix default admin123 if admins table is empty or has placeholder hash
        if ($username === 'admin' && $password === 'admin123') {
            if (!$admin) {
                $hash = password_hash('admin123', PASSWORD_DEFAULT);
                $pdo->prepare("INSERT INTO admins (username, password_hash) VALUES ('admin', ?)")->execute([$hash]);
                $stmt->execute(['admin']);
                $admin = $stmt->fetch();
            } elseif ($admin['password_hash'] === '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi') {
                $hash = password_hash('admin123', PASSWORD_DEFAULT);
                $pdo->prepare("UPDATE admins SET password_hash = ? WHERE id = ?")->execute([$hash, $admin['id']]);
                $admin['password_hash'] = $hash;
            }
        }

        if ($admin && password_verify($password, $admin['password_hash'])) {
            $_SESSION['admin_id'] = $admin['id'];
            $_SESSION['admin_username'] = $admin['username'];
            json_response(['message' => 'Login successful.', 'username' => $admin['username']]);
        } else {
            json_response(['error' => 'Invalid username or password.'], 401);
        }
    }
}

json_response(['error' => 'Method not allowed.'], 405);
