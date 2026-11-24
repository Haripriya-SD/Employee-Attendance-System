import { q, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { hash, hasKey } from '@/lib/crypto';

const bad = (error, status = 400) => Response.json({ error }, { status });
const s = (v) => (typeof v === 'string' ? v.trim() : '');

// Add a person by hand (for example someone terminated before this system existed)
export async function POST(req) {
  const me = await requireAdmin();
  if (!me) return bad('Only Admin can manage the blacklist.', 403);
  if (!hasKey()) return bad('Server setting ENCRYPTION_KEY is missing.', 500);
  const b = await req.json().catch(() => ({}));
  const aadhaar = s(b.aadhaar).replace(/[\s-]/g, ''), phone = s(b.phone), name = s(b.full_name), date = s(b.blacklisted_on), reason = s(b.reason);
  if (!name) return bad('Name is required.');
  if (!/^\d{12}$/.test(aadhaar)) return bad('Aadhaar number must be 12 digits.');
  if (phone && !/^[6-9]\d{9}$/.test(phone)) return bad('Mobile number must be 10 digits.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return bad('Choose the date.');
  if (reason.length < 5) return bad('Please write the reason (at least 5 characters).');
  try {
    const [row] = await q(
      `INSERT INTO blacklist(aadhaar_hash, aadhaar_last4, full_name, phone, employee_code, blacklisted_on, reason, added_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [hash(aadhaar), aadhaar.slice(-4), name, phone || null, s(b.employee_code) || null, date, reason, me.id]);
    await audit(me.id, 'blacklist_add', 'blacklist', row.id, { name });
    return Response.json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return bad('This person is already on the blacklist.', 409);
    throw e;
  }
}

// Remove a person from the blacklist (reason required, kept in history)
export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return bad('Only Admin can manage the blacklist.', 403);
  const { id, reason = '' } = await req.json().catch(() => ({}));
  if (reason.trim().length < 5) return bad('Please give a reason (at least 5 characters) for removing this person.');
  const rows = await q('UPDATE blacklist SET removed_at = now(), removed_by = $1, removal_reason = $2 WHERE id = $3 AND removed_at IS NULL RETURNING full_name', [me.id, reason.trim(), id]);
  if (!rows.length) return bad('This entry was already removed.', 409);
  await audit(me.id, 'blacklist_remove', 'blacklist', id, { reason });
  return Response.json({ ok: true, name: rows[0].full_name });
}
