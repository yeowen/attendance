document.addEventListener('DOMContentLoaded', async () => {
    // Redirect to admin only if already authenticated
    try {
        const res = await fetch('../backend/auth.php', { credentials: 'same-origin' });
        if (res.ok) {
            const data = await res.json();
            if (data.authenticated) {
                window.location.replace('admin.html');
                return;
            }
        }
    } catch (err) {
        // Ignore network error on initial check
    }

    document.body.classList.add('ready');

    const togglePassword = document.getElementById('togglePassword');
    const passwordInput = document.getElementById('password');
    if (togglePassword && passwordInput) {
        togglePassword.addEventListener('click', () => {
            const isHidden = passwordInput.type === 'password';
            passwordInput.type = isHidden ? 'text' : 'password';
            togglePassword.style.color = isHidden ? '#2563eb' : '#64748b';
        });
    }

    const form = document.getElementById('loginForm');
    const errorBox = document.getElementById('loginError');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorBox.classList.remove('show');

        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;

        try {
            const res = await fetch('../backend/auth.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'login', username, password })
            });
            const data = await res.json();

            if (res.ok) {
                window.location.href = 'admin.html';
            } else {
                errorBox.textContent = data.error || 'Login failed.';
                errorBox.classList.add('show');
            }
        } catch (err) {
            errorBox.textContent = 'Network error. Please try again.';
            errorBox.classList.add('show');
        }
    });
});
