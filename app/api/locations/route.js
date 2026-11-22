import { q, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

export async function POST(req) {
  const me = await requireAdmin();
  if (!me) return Response.json({ error: 'Only Admin can manage locations.' }, { status: 403 });
  const { code = '', name = '', city = '', state = '' } = await req.json().catch(() => ({}));
  if (!code.trim() || !name.trim()) return Response.json({ error: 'Code and name are required.' }, { status: 400 });
  try {
    const [row] = await q(
      'INSERT INTO locations(code, name, city, state) VALUES ($1,$2,$3,$4) RETURNING id',
      [code.trim().toUpperCase(), name.trim(), city.trim() || null, state.trim() || null]
    );
    await audit(me.id, 'create', 'location', row.id, { code, name });
    return Response.json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return Response.json({ error: 'That location code already exists.' }, { status: 409 });
    throw e;
  }
}

// Turn a location on or off (locations are never deleted; history stays intact)
export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return Response.json({ error: 'Only Admin can manage locations.' }, { status: 403 });
  const { id, is_active } = await req.json().catch(() => ({}));
  await q('UPDATE locations SET is_active = $1 WHERE id = $2', [!!is_active, id]);
  await audit(me.id, is_active ? 'activate' : 'deactivate', 'location', id, null);
  return Response.json({ ok: true });
}
