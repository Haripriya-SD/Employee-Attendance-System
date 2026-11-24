'use client';
import { useState } from 'react';

export default function ChangePassword() {
  const [msg, setMsg] = useState({ text: '', bad: false });

  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    if (f.get('next') !== f.get('again')) return setMsg({ text: 'The new passwords do not match.', bad: true });
    const res = await fetch('/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current: f.get('current'), next: f.get('next') }),
    });
    const data = await res.json();
    if (res.ok) window.location.href = '/dashboard?toast=pwchanged';
    else setMsg({ text: data.error, bad: true });
  }

  return (
    <>
      <h1>🔐 Change password</h1>
      <p className="sub">Use at least 8 characters.</p>
      <form className="card grid" onSubmit={submit} style={{ maxWidth: 420, display: 'grid' }}>
        <label>Current password<input name="current" type="password" required autoComplete="current-password" /></label>
        <label>New password<input name="next" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label>Repeat new password<input name="again" type="password" required minLength={8} autoComplete="new-password" /></label>
        <button className="btn">Save new password</button>
        <p className="err" role="alert">{msg.text}</p>
      </form>
    </>
  );
}
