'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function ApprovalsClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');

  async function act(r, action) {
    let note = '';
    if (action === 'reject') {
      note = window.prompt(`Reason for rejecting ${r.employee_code}:`) || '';
      if (note.trim().length < 3) return;
    }
    const res = await fetch('/api/approvals', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action, note }) });
    const data = await res.json();
    setError(res.ok ? '' : data.error);
    if (res.ok) toast.ok(action === 'approve' ? `✅ ${r.full_name} approved successfully! Welcome aboard 🎉` : `🗑️ Request for ${r.full_name} rejected and removed.`);
    router.refresh();
  }

  if (rows.length === 0) return <div className="card"><p className="off">Nothing waiting for approval.</p></div>;
  return (
    <div className="card">
      <p className="err" role="alert">{error}</p>
      <table>
        <thead><tr><th>Employee</th><th>Location</th><th>Shift</th><th>Type</th><th>Submitted by</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><b>{r.employee_code}</b> {r.full_name}<br /><span className="off">Joining {r.date_of_joining}{r.phone ? ` · ${r.phone}` : ''}{r.aadhaar_last4 ? ` · Aadhaar ••••${r.aadhaar_last4}` : ''}</span></td>
              <td>{r.location}</td><td>{r.shift}</td>
              <td>{r.vendor ? `Contract (${r.vendor})` : 'Direct'}</td>
              <td>{r.requested_by}<br /><span className="off">{r.created_at}</span></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="btn ghost" onClick={() => act(r, 'approve')}>Approve</button>{' '}
                <button className="btn ghost" onClick={() => act(r, 'reject')}>Reject</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
