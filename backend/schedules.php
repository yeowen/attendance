<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

// Public lookup by token for visitor scan page
if ($method === 'GET' && isset($_GET['token'])) {
    $token = trim($_GET['token']);
    $stmt = $pdo->prepare("SELECT id, title, event_date, start_time, end_time, is_active, custom_fields FROM schedules WHERE token = ?");
    $stmt->execute([$token]);
    $schedule = $stmt->fetch();

    if (!$schedule) {
        json_response(['error' => 'Invalid or expired QR code.'], 404);
    }
    $schedule['custom_fields'] = $schedule['custom_fields'] ? json_decode($schedule['custom_fields'], true) : [];
    json_response(['schedule' => $schedule]);
}

// All other operations require admin session
require_admin_api();

if ($method === 'GET') {
    $schedules = $pdo->query("
        SELECT s.*, COUNT(a.id) AS total_scans
        FROM schedules s
        LEFT JOIN attendances a ON s.id = a.schedule_id
        GROUP BY s.id
        ORDER BY s.event_date DESC, s.start_time DESC, s.id DESC
    ")->fetchAll();
    json_response(['schedules' => $schedules]);
}

if ($method === 'POST') {
    $input = get_json_input();
    $title = trim($input['title'] ?? '');
    $eventDate = $input['event_date'] ?? '';
    $startTime = $input['start_time'] ?? '';
    $endTime = $input['end_time'] ?? '';
    $customFields = $input['custom_fields'] ?? [];

    if ($title === '' || $eventDate === '' || $startTime === '' || $endTime === '') {
        json_response(['error' => 'All schedule fields are required.'], 400);
    }

    $token = bin2hex(random_bytes(8));
    $customFieldsJson = json_encode(is_array($customFields) ? $customFields : []);
    $stmt = $pdo->prepare("INSERT INTO schedules (title, event_date, start_time, end_time, token, custom_fields) VALUES (?, ?, ?, ?, ?, ?)");
    $stmt->execute([$title, $eventDate, $startTime, $endTime, $token, $customFieldsJson]);

    json_response([
        'message' => 'Schedule and QR code generated successfully!',
        'id' => $pdo->lastInsertId(),
        'token' => $token
    ], 201);
}

if ($method === 'PATCH') {
    $input = get_json_input();
    $id = (int)($input['id'] ?? 0);
    if (!$id) {
        json_response(['error' => 'Schedule ID is required.'], 400);
    }

    if (isset($input['qr_color']) && isset($input['qr_bg'])) {
        $qrLogo = $input['qr_logo'] ?? null;
        try {
            $stmt = $pdo->prepare("UPDATE schedules SET qr_color = ?, qr_bg = ?, qr_logo = ? WHERE id = ?");
            $stmt->execute([$input['qr_color'], $input['qr_bg'], $qrLogo, $id]);
        } catch (PDOException $e) {
            try {
                $pdo->exec("ALTER TABLE schedules ADD COLUMN qr_logo MEDIUMTEXT NULL");
                $stmt = $pdo->prepare("UPDATE schedules SET qr_color = ?, qr_bg = ?, qr_logo = ? WHERE id = ?");
                $stmt->execute([$input['qr_color'], $input['qr_bg'], $qrLogo, $id]);
            } catch (PDOException $e2) {
                json_response(['error' => 'Failed to save QR settings.'], 500);
            }
        }
        json_response(['message' => 'QR style & logo saved!']);
    }

    $stmt = $pdo->prepare("UPDATE schedules SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?");
    $stmt->execute([$id]);
    json_response(['message' => 'Schedule status updated.']);
}

if ($method === 'DELETE') {
    $input = get_json_input();
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    if (!$id) {
        json_response(['error' => 'Schedule ID is required.'], 400);
    }

    $stmt = $pdo->prepare("DELETE FROM schedules WHERE id = ?");
    $stmt->execute([$id]);
    json_response(['message' => 'Schedule deleted.']);
}

json_response(['error' => 'Method not allowed.'], 405);
