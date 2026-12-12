<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

// Public visitor check-in
if ($method === 'POST') {
    $input = get_json_input();
    $token = trim($input['token'] ?? '');
    $visitorName = trim($input['visitor_name'] ?? '');
    $extraData = $input['extra_data'] ?? [];

    if ($token === '' || $visitorName === '') {
        json_response(['error' => 'Name and valid QR token are required.'], 400);
    }

    $stmt = $pdo->prepare("SELECT id, title, is_active FROM schedules WHERE token = ?");
    $stmt->execute([$token]);
    $schedule = $stmt->fetch();

    if (!$schedule) {
        json_response(['error' => 'Invalid or expired QR code.'], 404);
    }
    if ((int)$schedule['is_active'] !== 1) {
        json_response(['error' => 'This schedule is currently closed for attendance.'], 403);
    }

    // Prevent duplicate name in the same schedule
    $dup = $pdo->prepare("SELECT id FROM attendances WHERE schedule_id = ? AND LOWER(TRIM(visitor_name)) = LOWER(?) LIMIT 1");
    $dup->execute([$schedule['id'], $visitorName]);
    if ($dup->fetch()) {
        json_response(['error' => 'You have already submitted your attendance for this schedule.'], 409);
    }

    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $extraJson = !empty($extraData) ? json_encode($extraData) : null;
    $insert = $pdo->prepare("INSERT INTO attendances (schedule_id, visitor_name, ip_address, extra_data) VALUES (?, ?, ?, ?)");
    $insert->execute([$schedule['id'], $visitorName, $ip, $extraJson]);

    json_response([
        'message' => 'Attendance recorded!',
        'visitor_name' => $visitorName,
        'schedule_title' => $schedule['title']
    ], 201);
}

// Admin-only logs & CSV export
require_admin_api();

if ($method === 'GET') {
    $filterScheduleId = !empty($_GET['schedule_id']) ? (int)$_GET['schedule_id'] : null;

    $sql = "SELECT a.id, a.visitor_name, a.extra_data, a.scanned_at, s.title AS schedule_title, s.event_date
            FROM attendances a
            JOIN schedules s ON a.schedule_id = s.id";
    $params = [];
    if ($filterScheduleId) {
        $sql .= " WHERE a.schedule_id = ?";
        $params[] = $filterScheduleId;
    }
    $sql .= " ORDER BY a.scanned_at DESC LIMIT 200";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    if (isset($_GET['export']) && $_GET['export'] === 'csv') {
        date_default_timezone_set('Asia/Manila');
        header('Content-Type: application/vnd.ms-excel; charset=utf-8');
        header('Content-Disposition: attachment; filename="attendance_report_' . date('Y-m-d_His') . '.xls"');
        echo "\xEF\xBB\xBF"; // UTF-8 BOM
        ?>
        <html>
        <head>
            <meta charset="UTF-8">
            <style>
                table { border-collapse: collapse; font-family: 'Segoe UI', Arial, sans-serif; font-size: 12px; }
                .title { font-size: 16px; font-weight: bold; color: #1e3a8a; padding: 10px 0; }
                th { background-color: #1e3a8a; color: #ffffff; font-weight: bold; padding: 8px 12px; border: 1px solid #cbd5e1; text-align: left; }
                td { padding: 7px 12px; border: 1px solid #cbd5e1; }
                tr:nth-child(even) td { background-color: #f8fafc; }
            </style>
        </head>
        <body>
            <table>
                <tr><td colspan="6" class="title" style="border:none;">JSML QR Attendance Report &mdash; <?= date('M d, Y h:i A') ?></td></tr>
                <tr>
                    <th>#</th>
                    <th>Visitor Name</th>
                    <th>Details</th>
                    <th>Schedule</th>
                    <th>Event Date</th>
                    <th>Scanned At</th>
                </tr>
                <?php foreach ($rows as $idx => $row):
                    $details = '-';
                    if (!empty($row['extra_data'])) {
                        $parsed = json_decode($row['extra_data'], true);
                        if (is_array($parsed)) {
                            $parts = [];
                            foreach ($parsed as $k => $v) {
                                if ($v !== '') $parts[] = ucfirst($k) . ': ' . $v;
                            }
                            if ($parts) $details = implode(' | ', $parts);
                        }
                    }
                ?>
                <tr>
                    <td><?= $idx + 1 ?></td>
                    <td><strong><?= htmlspecialchars($row['visitor_name']) ?></strong></td>
                    <td><?= htmlspecialchars($details) ?></td>
                    <td><?= htmlspecialchars($row['schedule_title']) ?></td>
                    <td><?= htmlspecialchars($row['event_date']) ?></td>
                    <td><?= htmlspecialchars(date('M d, Y h:i A', strtotime($row['scanned_at'] . ' UTC'))) ?></td>
                </tr>
                <?php endforeach; ?>
            </table>
        </body>
        </html>
        <?php
        exit;
    }

    json_response(['attendances' => $rows]);
}

if ($method === 'DELETE') {
    $input = get_json_input();
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    if (!$id) {
        json_response(['error' => 'Attendance ID is required.'], 400);
    }
    $stmt = $pdo->prepare("DELETE FROM attendances WHERE id = ?");
    $stmt->execute([$id]);
    json_response(['message' => 'Attendance record deleted.']);
}

json_response(['error' => 'Method not allowed.'], 405);
