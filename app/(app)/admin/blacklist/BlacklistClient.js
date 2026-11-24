'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

const send = (method, body) => fetch('/api/blacklist', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export default function BlacklistClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    const form = e.target;
    const f = Object.fromEntries(new FormData(form));
    const res = await send('POST', f);
    const data = await res.json();
    if (res.ok) { toast.ok(`⛔ ${f.full_name} added to the blacklist.`); form.reset(); setError(''); router.refresh(); } else setError(data.error);
  }
  async function remove(r) {
    const reason = window.prompt(`Why is ${r.full_name} being removed from the blacklist? (min 5 characters)`) || '';
    if (reason.trim().length < 5) return;
    const res = await send('PATCH', { id: r.id, reason });
    const data = await res.json();
    if (res.ok) { toast.ok(`✅ ${r.full_name} removed from the blacklist.`); setError(''); router.refresh(); } else setError(data.error);
  }

  return (
    <>
      <details className="card">
        <summary>➕ Add a person by hand</summary>
        <p className="off">Use this for people who were terminated before this system existed. Terminating an employee with the “blacklist” box ticked adds them automatically.</p>
        <form className="grid" onSubmit={add} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.9rem' }}>
          <label>Full name<input name="full_name" required /></label>
          <label>Aadhaar number<input name="aadhaar" inputMode="numeric" maxLength={14} required autoComplete="off" /></label>
          <label>Mobile (optional)<input name="phone" inputMode="numeric" maxLength={10} /></label>
          <label>Old employee ID (optional)<input name="employee_code" /></label>
          <label>Blacklisted on<input name="blacklisted_on" type="date" required /></label>
          <label>Reason<input name="reason" required placeholder="What happened?" /></label>
          <button className="btn">Add to blacklist</button>
        </form>
      </details>
      <p className="err" role="alert">{error}</p>
      <div className="card">
        <table>
          <thead><tr><th>Person</th><th>Aadhaar</th><th>Blacklisted on</th><th>Reason</th><th>Added by</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="off">The blacklist is empty. 🎈</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td><b>{r.full_name}</b><br /><span className="off">{[r.employee_code, r.location_name, r.phone].filter(Boolean).join(' · ')}</span></td>
                <td>••••{r.aadhaar_last4}</td><td>{r.date}</td><td>{r.reason}</td><td>{(r.added_by || '').split('@')[0]}</td>
                <td><button className="btn ghost" onClick={() => remove(r)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
