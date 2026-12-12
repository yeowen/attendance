let currentFilterScheduleId = null;
let currentQrScheduleId = null;
let currentQrUrl = '';
let currentQrTitle = '';
let currentQrLogoSrc = '../assets/qr-logo.png';

document.addEventListener('DOMContentLoaded', async () => {
    // Require per-tab session so closing tab & opening a new tab requires login
    if (sessionStorage.getItem('qr_admin_tab') !== '1') {
        window.location.replace('login.html');
        return;
    }

    // Check auth before revealing dashboard
    try {
        const res = await fetch('../backend/auth.php', { credentials: 'same-origin' });
        if (!res.ok) {
            window.location.replace('login.html');
            return;
        }
        const data = await res.json();
        if (!data.authenticated) {
            window.location.replace('login.html');
            return;
        }
        document.getElementById('adminUsername').textContent = data.username || 'Admin';
        document.body.classList.add('ready');
    } catch {
        window.location.replace('login.html');
        return;
    }

    // Set default date to today
    document.getElementById('event_date').value = new Date().toISOString().split('T')[0];

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', async () => {
        sessionStorage.removeItem('qr_admin_tab');
        await fetch('../backend/auth.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'logout' })
        });
        window.location.href = 'login.html';
    });

    // Settings modal
    document.getElementById('settingsBtn').addEventListener('click', () => {
        document.getElementById('settingsAlert').className = 'alert';
        document.getElementById('settingsForm').reset();
        document.getElementById('settingsModal').classList.add('open');
    });

    document.getElementById('closeSettingsBtn').addEventListener('click', () => {
        document.getElementById('settingsModal').classList.remove('open');
    });

    document.getElementById('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const alertEl = document.getElementById('settingsAlert');
        const res = await fetch('../backend/auth.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'change_password',
                current_password: document.getElementById('current_password').value,
                new_password: document.getElementById('new_password').value
            })
        });
        const data = await res.json();
        alertEl.textContent = res.ok ? data.message : (data.error || 'Failed to update password.');
        alertEl.className = `alert show ${res.ok ? 'alert-success' : 'alert-error'}`;
        if (res.ok) document.getElementById('settingsForm').reset();
    });

    // Create schedule
    document.getElementById('scheduleForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const customFields = Array.from(document.querySelectorAll('input[name="custom_field"]:checked')).map(cb => cb.value);
        const payload = {
            title: document.getElementById('title').value.trim(),
            event_date: document.getElementById('event_date').value,
            start_time: document.getElementById('start_time').value,
            end_time: document.getElementById('end_time').value,
            custom_fields: customFields
        };

        const res = await fetch('../backend/schedules.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (res.ok) {
            showAlert(data.message, 'success');
            document.getElementById('title').value = '';
            loadSchedules();
        } else {
            showAlert(data.error || 'Failed to create schedule.', 'error');
        }
    });

    // Show all logs button
    document.getElementById('showAllLogsBtn').addEventListener('click', () => {
        currentFilterScheduleId = null;
        document.getElementById('logsScheduleSelect').value = '';
        loadLogs();
    });

    document.getElementById('logsScheduleSelect').addEventListener('change', (e) => {
        currentFilterScheduleId = e.target.value ? Number(e.target.value) : null;
        loadLogs();
    });

    // Modal buttons
    document.getElementById('closeQrBtn').addEventListener('click', () => {
        document.getElementById('qrModal').classList.remove('open');
    });

    document.getElementById('copyQrBtn').addEventListener('click', () => {
        navigator.clipboard.writeText(currentQrUrl).then(() => {
            alert('Scan link copied to clipboard!');
        });
    });

    document.getElementById('qrColorDark').addEventListener('input', renderQrCode);
    document.getElementById('qrColorLight').addEventListener('input', renderQrCode);

    document.getElementById('changeQrLogoBtn').addEventListener('click', () => {
        document.getElementById('qrLogoInput').click();
    });

    document.getElementById('qrLogoInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            currentQrLogoSrc = ev.target.result;
            renderQrCode();
        };
        reader.readAsDataURL(file);
    });

    document.getElementById('resetQrLogoBtn').addEventListener('click', () => {
        currentQrLogoSrc = '../assets/qr-logo.png';
        document.getElementById('qrLogoInput').value = '';
        renderQrCode();
    });

    document.getElementById('saveQrColorBtn').addEventListener('click', async () => {
        if (!currentQrScheduleId) return;
        const qr_color = document.getElementById('qrColorDark').value;
        const qr_bg = document.getElementById('qrColorLight').value;
        const res = await fetch('../backend/schedules.php', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentQrScheduleId, qr_color, qr_bg, qr_logo: currentQrLogoSrc })
        });
        const data = await res.json();
        if (res.ok) {
            showAlert(data.message, 'success');
            loadSchedules();
        }
    });

    document.getElementById('downloadQrBtn').addEventListener('click', () => {
        const canvas = document.querySelector('#qrcode canvas');
        const img = document.querySelector('#qrcode img');
        const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : null);
        if (!dataUrl) return;
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = currentQrTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase() + '_qr.png';
        a.click();
    });

    loadSchedules();
    loadLogs();

    // Auto-refresh logs & scan counts every 5 seconds
    setInterval(() => {
        loadSchedules();
        loadLogs();
    }, 5000);
});

function showAlert(msg, type) {
    const box = document.getElementById('alertBox');
    box.textContent = msg;
    box.className = `alert show alert-${type}`;
    setTimeout(() => box.classList.remove('show'), 4000);
}

function formatScannedAt(utcStr) {
    if (!utcStr) return '-';
    const iso = utcStr.replace(' ', 'T') + 'Z';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return escapeHtml(utcStr);
    return d.toLocaleString('en-US', {
        timeZone: 'Asia/Manila',
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
    });
}

async function deleteAttendance(id) {
    if (!confirm('Delete this visitor attendance record?')) return;
    const res = await fetch('../backend/attendance.php', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
    });
    const data = await res.json();
    if (res.ok) {
        showAlert(data.message, 'success');
        loadSchedules();
        loadLogs();
    }
}

function formatTime(timeStr) {
    const [h, m] = timeStr.split(':');
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const hour12 = hour % 12 || 12;
    return `${hour12}:${m} ${ampm}`;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

async function loadSchedules() {
    const tbody = document.getElementById('schedulesBody');
    const res = await fetch('../backend/schedules.php');
    const data = await res.json();

    if (!res.ok || !data.schedules || data.schedules.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No schedules created yet.</td></tr>';
        document.getElementById('logsScheduleSelect').innerHTML = '<option value="">All schedules</option>';
        return;
    }

    const logsSelect = document.getElementById('logsScheduleSelect');
    const selectedScheduleId = currentFilterScheduleId ? String(currentFilterScheduleId) : '';
    logsSelect.innerHTML = '<option value="">All schedules</option>' + data.schedules.map(s =>
        `<option value="${s.id}">${escapeHtml(s.title)} (${escapeHtml(s.event_date)})</option>`
    ).join('');
    if (selectedScheduleId && data.schedules.some(s => String(s.id) === selectedScheduleId)) {
        logsSelect.value = selectedScheduleId;
    } else if (selectedScheduleId) {
        currentFilterScheduleId = null;
        logsSelect.value = '';
    }

    const baseScanUrl = window.location.href.replace(/admin\.html.*$/, 'scan.html');

    tbody.innerHTML = data.schedules.map(s => {
        const scanUrl = `${baseScanUrl}?token=${encodeURIComponent(s.token)}`;
        const isActive = parseInt(s.is_active, 10) === 1;
        const qrColor = s.qr_color || '#0f172a';
        const qrBg = s.qr_bg || '#ffffff';
        const qrLogo = s.qr_logo || '../assets/qr-logo.png';
        return `
            <tr>
                <td><strong>${escapeHtml(s.title)}</strong></td>
                <td>${escapeHtml(s.event_date)}</td>
                <td>${formatTime(s.start_time)} - ${formatTime(s.end_time)}</td>
                <td><span class="badge ${isActive ? 'badge-active' : 'badge-inactive'}">${isActive ? 'Active' : 'Inactive'}</span></td>
                <td><strong>${s.total_scans}</strong></td>
                <td>
                    <div class="actions">
                        <button class="btn btn-primary btn-sm" onclick="openQrModal(${s.id}, '${escapeHtml(s.title)}', '${escapeHtml(s.event_date)}', '${escapeHtml(scanUrl)}', '${escapeHtml(qrColor)}', '${escapeHtml(qrBg)}', '${escapeHtml(qrLogo)}')">View QR</button>
                        <button class="btn btn-secondary btn-sm" onclick="filterLogs(${s.id})">Logs</button>
                        <button class="btn btn-warning btn-sm" onclick="toggleSchedule(${s.id})">${isActive ? 'Disable' : 'Enable'}</button>
                        <button class="btn btn-danger btn-sm" onclick="deleteSchedule(${s.id})">Delete</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function renderQrCode() {
    const qrContainer = document.getElementById('qrcode');
    const colorDark = document.getElementById('qrColorDark').value || '#0f172a';
    const colorLight = document.getElementById('qrColorLight').value || '#ffffff';
    qrContainer.innerHTML = '';
    new QRCode(qrContainer, {
        text: currentQrUrl,
        width: 220,
        height: 220,
        colorDark,
        colorLight,
        correctLevel: QRCode.CorrectLevel.H
    });

    // Draw centered logo onto the QR canvas
    setTimeout(() => {
        const canvas = qrContainer.querySelector('canvas');
        const imgEl = qrContainer.querySelector('img');
        if (!canvas || !currentQrLogoSrc) return;

        const ctx = canvas.getContext('2d');
        const logo = new Image();
        logo.crossOrigin = 'anonymous';
        logo.onload = () => {
            const size = 48;
            const pad = 5;
            const x = (canvas.width - size) / 2;
            const y = (canvas.height - size) / 2;

            ctx.fillStyle = colorLight;
            ctx.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
            ctx.drawImage(logo, x, y, size, size);

            if (imgEl) {
                imgEl.src = canvas.toDataURL('image/png');
            }
        };
        logo.src = currentQrLogoSrc;
    }, 30);
}

function openQrModal(id, title, date, url, colorDark = '#0f172a', colorLight = '#ffffff', logoSrc = '../assets/qr-logo.png') {
    currentQrScheduleId = id;
    currentQrUrl = url;
    currentQrTitle = title;
    currentQrLogoSrc = logoSrc;
    document.getElementById('qrTitle').textContent = title;
    document.getElementById('qrDate').textContent = 'Date: ' + date;
    document.getElementById('qrUrlText').textContent = url;
    document.getElementById('qrColorDark').value = colorDark;
    document.getElementById('qrColorLight').value = colorLight;
    document.getElementById('qrLogoInput').value = '';
    renderQrCode();
    document.getElementById('qrModal').classList.add('open');
}

async function toggleSchedule(id) {
    const res = await fetch('../backend/schedules.php', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
    });
    const data = await res.json();
    if (res.ok) {
        showAlert(data.message, 'success');
        loadSchedules();
    }
}

async function deleteSchedule(id) {
    if (!confirm('Delete this schedule and all its attendance logs?')) return;
    const res = await fetch('../backend/schedules.php', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
    });
    const data = await res.json();
    if (res.ok) {
        showAlert(data.message, 'success');
        if (currentFilterScheduleId === id) currentFilterScheduleId = null;
        loadSchedules();
        loadLogs();
    }
}

function filterLogs(scheduleId) {
    currentFilterScheduleId = scheduleId;
    document.getElementById('logsScheduleSelect').value = String(scheduleId);
    loadLogs();
    document.getElementById('logs').scrollIntoView({ behavior: 'smooth' });
}

async function loadLogs() {
    const tbody = document.getElementById('logsBody');
    const titleEl = document.getElementById('logsTitle');
    const showAllBtn = document.getElementById('showAllLogsBtn');
    const exportBtn = document.getElementById('exportCsvBtn');

    let url = '../backend/attendance.php';
    if (currentFilterScheduleId) {
        url += `?schedule_id=${currentFilterScheduleId}`;
        const selectedOption = document.querySelector(`#logsScheduleSelect option[value="${currentFilterScheduleId}"]`);
        titleEl.textContent = selectedOption
            ? `Attendance Logs — ${selectedOption.textContent}`
            : 'Attendance Logs';
        showAllBtn.style.display = 'inline-flex';
        exportBtn.href = `../backend/attendance.php?export=csv&schedule_id=${currentFilterScheduleId}`;
    } else {
        titleEl.textContent = 'Visitor Attendance Logs';
        showAllBtn.style.display = 'none';
        exportBtn.href = '../backend/attendance.php?export=csv';
    }

    const res = await fetch(url);
    const data = await res.json();

    if (!res.ok || !data.attendances || data.attendances.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No visitor check-ins recorded yet.</td></tr>';
        return;
    }

    tbody.innerHTML = data.attendances.map((a, idx) => {
        let details = '-';
        if (a.extra_data) {
            try {
                const parsed = JSON.parse(a.extra_data);
                const parts = Object.entries(parsed).filter(([, v]) => v).map(([k, v]) => `${escapeHtml(k)}: ${escapeHtml(v)}`);
                if (parts.length) details = parts.join(' &bull; ');
            } catch {}
        }
        return `
        <tr>
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(a.visitor_name)}</strong></td>
            <td style="font-size:12px; color:#475569;">${details}</td>
            <td>${escapeHtml(a.schedule_title)}</td>
            <td>${escapeHtml(a.event_date)}</td>
            <td>${formatScannedAt(a.scanned_at)}</td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteAttendance(${a.id})">Delete</button></td>
        </tr>
    `;
    }).join('');
}
