import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { describeChanges, lookupMaps } from '@/lib/requestText';

const fmt = (d) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TAG = { pending: ['tag warn', '⏳ Waiting for Admin'], approved: ['tag', '✅ Approved'], rejected: ['tag gray', '🚫 Rejected'] };

export default async function Requests() {
  const me = await currentUser();
  if (!me) redirect('/login');
  const isAdmin = me.role === 'admin';
  const maps = await lookupMaps(q);
  const changes = await q(
    `SELECT c.id, c.request_type, c.payload, c.reason, c.status::text AS status, c.requested_at AS at, c.review_note, c.reviewed_at,
            e.employee_code, e.full_name, u.email AS requested_by, r.email AS reviewed_by
       FROM change_requests c LEFT JOIN employees e ON e.id = c.entity_id JOIN users u ON u.id = c.requested_by LEFT JOIN users r ON r.id = c.reviewed_by
      WHERE ($1::boolean OR c.requested_by = $2) ORDER BY c.requested_at DESC LIMIT 100`, [isAdmin, me.id]);
  const pendingNew = await q(
    `SELECT o.id, o.created_at AS at, e.employee_code, e.full_name, u.email AS requested_by
       FROM onboarding_requests o JOIN employees e ON e.id = o.employee_id JOIN users u ON u.id = o.requested_by
      WHERE o.status = 'pending' AND ($1::boolean OR o.requested_by = $2) ORDER BY o.created_at DESC`, [isAdmin, me.id]);

  const items = [
    ...pendingNew.map((p) => ({ key: `o${p.id}`, at: p.at, title: '🆕 New employee', who: `${p.employee_code} ${p.full_name}`, status: 'pending', requested_by: p.requested_by, lines: [] })),
    ...changes.map((c) => c.request_type === 'onboarding'
      ? { key: `c${c.id}`, at: c.at, title: '🆕 New employee', who: `${c.payload.code} ${c.payload.name}`, status: c.status, requested_by: c.requested_by, note: c.review_note, by: c.reviewed_by, lines: [] }
      : { key: `c${c.id}`, at: c.at, title: '✏️ Employee change', who: `${c.employee_code || ''} ${c.full_name || ''}`, status: c.status, requested_by: c.requested_by, reason: c.reason, note: c.review_note, by: c.reviewed_by,
          lines: describeChanges(c.payload, maps) }),
  ].sort((a, b) => b.at - a.at);

  return (
    <>
      <h1>📬 {isAdmin ? 'All requests' : 'My requests'}</h1>
      <p className="sub">{isAdmin ? 'Everything Location HR has sent you, newest first.' : 'What you sent to Admin, and what Admin replied.'} <Link href="/employees/new"><u>Add an employee</u></Link></p>
      <div className="card">
        <table>
          <thead><tr><th>Request</th><th>Details</th>{isAdmin && <th>Sent by</th>}<th>Status</th><th>Admin&rsquo;s reply</th></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={5} className="off">No requests yet. 🕊️</td></tr>}
            {items.map((r) => (
              <tr key={r.key}>
                <td>{r.title}<br /><span className="off">{fmt(r.at)}</span></td>
                <td><b>{r.who}</b>{r.lines.map((l) => <div key={l.label}>{l.label}: {String(l.from)} → <b>{String(l.to)}</b></div>)}{r.reason && <div className="off">Reason: {r.reason}</div>}</td>
                {isAdmin && <td>{r.requested_by}</td>}
                <td><span className={TAG[r.status][0]}>{TAG[r.status][1]}</span></td>
                <td>{r.status === 'pending' ? <span className="off">—</span> : r.note || <span className="off">{r.status === 'approved' ? 'Approved' : '—'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
