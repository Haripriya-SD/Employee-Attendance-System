import { q, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

const T = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (v) => (v && String(v).trim()) || null;
const deny = () => Response.json({ error: 'Only Admin can manage shifts.' }, { status: 403 });

function timeError(start, end) {
  if ((start == null) !== (end == null)) return 'Enter both start and end time, or leave both empty.';
  if (start && (!T.test(start) || !T.test(end))) return 'Use the HH:MM format for times.';
  if (start && start === end) return 'Start and end time cannot be the same.';
  return null;
}

export async function POST(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const b = await req.json().catch(() => ({}));
  const name = (b.name || '').trim();
  const start = clean(b.start_time), end = clean(b.end_time);
  const brk = parseInt(b.break_minutes || 0, 10), grace = parseInt(b.grace_minutes || 0, 10);
  if (!name) return Response.json({ error: 'Shift name is required.' }, { status: 400 });
  if (!(brk >= 0) || !(grace >= 0)) return Response.json({ error: 'Break and grace minutes must be 0 or more.' }, { status: 400 });
  const te = timeError(start, end);
  if (te) return Response.json({ error: te }, { status: 400 });
  try {
    const [row] = await q(
      'INSERT INTO shifts(name, start_time, end_time, break_minutes, grace_minutes, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [name, start, end, brk, grace, me.id]
    );
    await audit(me.id, 'create', 'shift', row.id, { name, start, end });
    return Response.json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return Response.json({ error: 'A shift with this name already exists.' }, { status: 409 });
    throw e;
  }
}

export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const b = await req.json().catch(() => ({}));
  if (typeof b.is_active === 'boolean') {
    await q('UPDATE shifts SET is_active = $1 WHERE id = $2', [b.is_active, b.id]);
    await audit(me.id, b.is_active ? 'activate' : 'deactivate', 'shift', b.id, null);
  }
  if ('start_time' in b || 'end_time' in b) {
    const start = clean(b.start_time), end = clean(b.end_time);
    const te = timeError(start, end);
    if (te) return Response.json({ error: te }, { status: 400 });
    await q('UPDATE shifts SET start_time = $1, end_time = $2 WHERE id = $3', [start, end, b.id]);
    await audit(me.id, 'update_times', 'shift', b.id, { start, end });
  }
  return Response.json({ ok: true });
}
