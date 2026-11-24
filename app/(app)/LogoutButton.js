'use client';

export default function LogoutButton() {
  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }
  return <button className="link" onClick={logout} style={{ color: '#f0a8a3' }}>🚪 Log out</button>;
}
