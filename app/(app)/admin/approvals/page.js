import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { describeChanges, lookupMaps } from '@/lib/requestText';
import ApprovalsClient from './ApprovalsClient';
import ChangeRequestsClient from './ChangeRequestsClient';

const fmt = (d) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

export default async function Approvals() {
  if (!(await requireAdmin())) redirect('/dashboard');
  const rows = await q(`
    SELECT o.id, e.employee_code, e.full_name, e.father_name, e.phone, e.date_of_joining, e.aadhaar_last4,
           l.name AS location, s.name AS shift, v.name AS vendor, u.email AS requested_by, o.created_at
      FROM onboarding_requests o
      JOIN employees e ON e.id = o.employee_id JOIN locations l ON l.id = e.location_id
      LEFT JOIN shifts s ON s.id = e.default_shift_id LEFT JOIN vendors v ON v.id = e.vendor_id
      JOIN users u ON u.id = o.requested_by
     WHERE o.status = 'pending' ORDER BY o.created_at`);
  const changes = await q(`
    SELECT c.id, c.payload, c.reason, c.requested_at, e.employee_code, e.full_name, l.name AS location, u.email AS requested_by
      FROM change_requests c JOIN employees e ON e.id = c.entity_id JOIN locations l ON l.id = c.location_id JOIN users u ON u.id = c.requested_by
     WHERE c.status = 'pending' AND c.request_type = 'employee_edit' ORDER BY c.requested_at`);
  const maps = await lookupMaps(q);
  return (
    <>
      <h1>✅ Approvals</h1>
      <p className="sub">Things Location HR sent to you. Nothing changes until you approve it.</p>
      <h2 className="panel-h">🆕 New employees ({rows.length})</h2>
      <ApprovalsClient rows={rows.map((r) => ({ ...r, created_at: fmt(r.created_at) }))} />
      <h2 className="panel-h">✏️ Employee changes ({changes.length})</h2>
      <ChangeRequestsClient rows={changes.map((c) => ({ id: c.id, employee: `${c.employee_code} ${c.full_name}`, location: c.location, reason: c.reason,
        requested_by: c.requested_by, at: fmt(c.requested_at), changes: describeChanges(c.payload, maps) }))} />
    </>
  );
}
