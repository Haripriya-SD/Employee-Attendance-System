'use client';
import { useState } from 'react';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const f = new FormData(e.target);
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: f.get('email'), password: f.get('password') }),
    });
    const data = await res.json().catch(() => ({ error: 'The server did not reply. Please try again in a moment.' }));
    if (res.ok) window.location.href = data.mustChange ? '/account/password' : '/dashboard';
    else { setError(data.error); setBusy(false); }
  }

  return (
    <main className="lg">
      <section className="lg-art">
        <span className="lg-float f1" aria-hidden="true">🗓️</span>
        <span className="lg-float f2" aria-hidden="true">👥</span>
        <span className="lg-float f3" aria-hidden="true">📊</span>
        <span className="lg-float f4" aria-hidden="true">🏢</span>
        <span className="lg-float f5" aria-hidden="true">✅</span>
        <div className="lg-brand">✨ HRMS</div>
        <h1>Your people, attendance and payroll in one place.</h1>
        <p>Fast, secure and simple for every location.</p>
        <ul className="lg-chips">
          <li>🗓️ Daily attendance</li><li>👥 Employee records</li><li>🏢 Vendors &amp; contract staff</li>
          <li>📊 Live dashboard</li><li>🔐 Secure, role-based access</li>
        </ul>
      </section>
      <section className="lg-form">
        <form className="lg-card" onSubmit={submit}>
          <div className="lg-wave" aria-hidden="true">👋</div>
          <h2>Welcome back</h2>
          <p className="off" style={{ margin: 0 }}>Sign in to continue to your HR workspace.</p>
          <label>Email<input name="email" type="email" required autoComplete="username" placeholder="you@company.com" /></label>
          <label>Password
            <span className="lg-pw">
              <input name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" placeholder="Your password" />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? '🙈' : '👁️'}</button>
            </span>
          </label>
          <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in →'}</button>
          <p className="err" role="alert">{error}</p>
        </form>
      </section>
    </main>
  );
}
