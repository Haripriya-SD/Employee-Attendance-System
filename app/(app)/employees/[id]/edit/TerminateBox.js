'use client';
import { useState } from 'react';

export default function TerminateBox({ id, code, hasAadhaar, today }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bl, setBl] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!window.confirm(`Terminate ${code}${bl ? ' and add to the blacklist' : ''}? This cannot be undone from here.`)) return;
    setBusy(true); setError('');
    const res = await fetch(`/api/employees/${id}/terminate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, blacklist: bl }) });
    const data = await res.json();
    if (res.ok) window.location.href = `/employees?toast=${data.blacklisted ? 'blacklisted' : 'terminated'}`;
    else { setError(data.error); setBusy(false); }
  }

  return (
    <details className="card danger">
      <summary>🛑 Terminate this employee</summary>
      <form onSubmit={submit} style={{ display: 'grid', gap: '.9rem', marginTop: '.9rem', maxWidth: 560 }}>
        <label>Termination date<input name="date" type="date" required defaultValue={today} /></label>
        <label>Reason<input name="reason" required placeholder="What happened?" /></label>
        <label className="chk"><input type="checkbox" checked={bl} onChange={(e) => setBl(e.target.checked)} /> ⛔ Also add to the blacklist (cannot be hired again)</label>
        {bl && !hasAadhaar && <label>Aadhaar number (not on file)<input name="aadhaar" inputMode="numeric" maxLength={14} required autoComplete="off" /></label>}
        <div><button className="btn danger-btn" disabled={busy}>{busy ? 'Saving…' : 'Terminate'}</button></div>
        <p className="err" role="alert">{error}</p>
      </form>
    </details>
  );
}
