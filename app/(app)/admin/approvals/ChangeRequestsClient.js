'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function ChangeRequestsClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');

  async function act(r, action) {
    let note = '';
    if (action === 'reject') {
      note = window.prompt(`Reason for rejecting the change to ${r.employee}:`) || '';
      if (note.trim().length < 3) return;
    }
    const res = await fetch('/api/change-requests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action, note }) });
    const data = await res.json();
    setError(res.ok ? '' : data.error);
    if (res.ok) toast.ok(action === 'approve' ? `✅ Change for ${r.employee} approved and applied! ✨` : `🚫 Change for ${r.employee} rejected. HR will see your reason.`);
    router.refresh();
  }

  if (rows.length === 0) return <div className="card"><p className="off">No employee changes waiting. 🎈</p></div>;
  return (
    <div className="card">
      <p className="err" role="alert">{error}</p>
      <table>
        <thead><tr><th>Employee</th><th>What changes</th><th>Reason</th><th>Sent by</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><b>{r.employee}</b><br /><span className="off">{r.location}</span></td>
              <td>{r.changes.map((c) => <div key={c.label}><b>{c.label}:</b> {String(c.from)} → <b>{String(c.to)}</b></div>)}</td>
              <td>{r.reason}</td>
              <td>{r.requested_by}<br /><span className="off">{r.at}</span></td>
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
