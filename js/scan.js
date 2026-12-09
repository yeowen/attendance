document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';

    const loadingState = document.getElementById('loadingState');
    const errorState = document.getElementById('errorState');
    const formState = document.getElementById('formState');
    const successState = document.getElementById('successState');

    if (!token) {
        loadingState.style.display = 'none';
        document.getElementById('scanErrorMsg').textContent = 'Invalid or missing QR code token.';
        errorState.style.display = 'block';
        return;
    }

    try {
        const res = await fetch(`../backend/schedules.php?token=${encodeURIComponent(token)}`);
        const data = await res.json();
        loadingState.style.display = 'none';

        if (!res.ok || !data.schedule) {
            document.getElementById('scanErrorMsg').textContent = data.error || 'Invalid or expired QR code.';
            errorState.style.display = 'block';
            return;
        }

        const s = data.schedule;
        if (parseInt(s.is_active, 10) !== 1) {
            document.getElementById('scanErrorMsg').textContent = 'This schedule is currently closed for attendance.';
            errorState.style.display = 'block';
            return;
        }

        document.getElementById('scheduleTitle').textContent = s.title;
        document.getElementById('scheduleMeta').textContent = `${s.event_date} • ${formatTime(s.start_time)} - ${formatTime(s.end_time)}`;

        const fieldMeta = {
            email: { label: 'Email Address', type: 'email', placeholder: 'Enter your email' },
            phone: { label: 'Phone Number', type: 'tel', placeholder: 'Enter your phone number' },
            company: { label: 'Company / Organization', type: 'text', placeholder: 'Enter your company or organization' },
            purpose: { label: 'Purpose of Visit', type: 'text', placeholder: 'Enter purpose of visit' }
        };
        const customFields = Array.isArray(s.custom_fields) ? s.custom_fields : [];
        const container = document.getElementById('customFieldsContainer');
        container.innerHTML = customFields.map(key => {
            const cfg = fieldMeta[key];
            if (!cfg) return '';
            return `
                <div class="form-group">
                    <label for="field_${key}">${cfg.label}</label>
                    <input type="${cfg.type}" id="field_${key}" name="${key}" required placeholder="${cfg.placeholder}">
                </div>
            `;
        }).join('');

        formState.style.display = 'block';
        // Warm up attendance.php in background while visitor types their name
        fetch('../backend/attendance.php', { method: 'OPTIONS' }).catch(() => {});

        document.getElementById('scanForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const formError = document.getElementById('formError');
            formError.classList.remove('show');

            const visitorName = document.getElementById('visitor_name').value.trim();
            if (!visitorName) {
                formError.textContent = 'Please enter your name.';
                formError.classList.add('show');
                return;
            }

            const extraData = {};
            customFields.forEach(key => {
                const el = document.getElementById(`field_${key}`);
                if (el) extraData[key] = el.value.trim();
            });

            const submitBtn = e.target.querySelector('button[type="submit"]');
            submitBtn.disabled = true;
            submitBtn.textContent = 'Submitting...';

            const submitRes = await fetch('../backend/attendance.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, visitor_name: visitorName, extra_data: extraData })
            });
            const submitData = await submitRes.json();

            if (submitRes.ok) {
                formState.style.display = 'none';
                document.getElementById('successName').textContent = submitData.visitor_name;
                document.getElementById('successMeta').innerHTML = `Checked in to <strong>${escapeHtml(submitData.schedule_title)}</strong><br>${new Date().toLocaleString()}`;
                successState.style.display = 'block';
            } else {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Submit Attendance';
                formError.textContent = submitData.error || 'Failed to record attendance.';
                formError.classList.add('show');
            }
        });
    } catch (err) {
        loadingState.style.display = 'none';
        document.getElementById('scanErrorMsg').textContent = 'Network error. Please try again.';
        errorState.style.display = 'block';
    }
});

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
