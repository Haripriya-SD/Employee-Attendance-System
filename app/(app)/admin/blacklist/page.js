import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { fmtDate } from '@/lib/blacklist';
import BlacklistClient from './BlacklistClient';

export default async function Blacklist() {
  if (!(await requireAdmin())) redirect('/dashboard');
  const rows = await q(`SELECT b.id, b.full_name, b.aadhaar_last4, b.phone, b.employee_code, b.location_name, b.blacklisted_on, b.reason, u.email AS added_by
      FROM blacklist b LEFT JOIN users u ON u.id = b.added_by WHERE b.removed_at IS NULL ORDER BY b.blacklisted_on DESC, b.id DESC`);
  const history = await q(`SELECT b.full_name, b.employee_code, b.blacklisted_on, b.removal_reason, b.removed_at, u.email AS removed_by
      FROM blacklist b LEFT JOIN users u ON u.id = b.removed_by WHERE b.removed_at IS NOT NULL ORDER BY b.removed_at DESC LIMIT 20`);
  return (
    <>
      <h1>⛔ Blacklist</h1>
      <p className="sub">People who must not be hired again. Anyone adding an employee with a matching Aadhaar is stopped and sees the reason. Only you can clear an entry.</p>
      <BlacklistClient rows={rows.map((r) => ({ ...r, date: fmtDate(r.blacklisted_on) }))} />
      {history.length > 0 && (
        <details className="card">
          <summary>🕘 Removed from the blacklist ({history.length})</summary>
          <table><thead><tr><th>Name</th><th>Blacklisted on</th><th>Removed</th><th>Reason for removal</th></tr></thead>
            <tbody>{history.map((h, i) => <tr key={i}><td>{h.full_name} {h.employee_code && <span className="off">({h.employee_code})</span>}</td><td>{fmtDate(h.blacklisted_on)}</td>
              <td>{h.removed_at.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })} by {(h.removed_by || '').split('@')[0]}</td><td>{h.removal_reason}</td></tr>)}</tbody></table>
        </details>
      )}
    </>
  );
}
