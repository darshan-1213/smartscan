// Check authentication status on dashboard load
async function checkAuth() {
  try {
    const res = await fetch('/api/auth/check', { credentials: 'include' });
    const data = await res.json();
    if (!data.authenticated) {
      window.location.href = '/';
    } else {
      document.getElementById('userName').innerText = data.username;
    }
  } catch (err) {
    window.location.href = '/';
  }
}

// Logout function
async function logout() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  window.location.href = '/';
}