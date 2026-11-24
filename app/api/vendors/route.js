import { q, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

const deny = () => Response.json({ error: 'Only Admin can manage vendors.' }, { status: 403 });
const bad = (error) => Response.json({ error }, { status: 400 });

export async function POST(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const b = await req.json().catch(() => ({}));
  const s = (v) => (typeof v === 'string' ? v.trim() : '');
  const name = s(b.name), email = s(b.email), gstin = s(b.gstin).toUpperCase();
  const pct = b.service_charge_pct === '' || b.service_charge_pct == null ? 0 : Number(b.service_charge_pct);
  if (!name) return bad('Vendor name is required.');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad('Enter a valid vendor email.');
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) return bad('GSTIN must be 15 letters and numbers.');
  if (!(pct >= 0 && pct <= 100)) return bad('Service charge must be between 0 and 100.');
  const [row] = await q(
    'INSERT INTO vendors(name, contact_person, phone, email, gstin, service_charge_pct) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [name, s(b.contact_person) || null, s(b.phone) || null, email || null, gstin || null, pct]
  );
  await audit(me.id, 'create', 'vendor', row.id, { name });
  return Response.json({ ok: true });
}

export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const { id, is_active } = await req.json().catch(() => ({}));
  await q('UPDATE vendors SET is_active = $1 WHERE id = $2', [!!is_active, id]);
  await audit(me.id, is_active ? 'activate' : 'deactivate', 'vendor', id, null);
  return Response.json({ ok: true });
}
