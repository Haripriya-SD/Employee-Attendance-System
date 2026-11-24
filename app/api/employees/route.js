import { pool, q, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { encrypt, hash, hasKey } from '@/lib/crypto';
import { findActive, blockedText } from '@/lib/blacklist';

const bad = (error, status = 400) => Response.json({ error }, { status });
const s = (v) => (typeof v === 'string' ? v.trim() : '');

export async function POST(req) {
  const me = await currentUser();
  if (!me) return bad('Not signed in', 401);
  if (!hasKey()) return bad('Server setting ENCRYPTION_KEY is missing. See the Stage 2 instructions.', 500);
  const b = await req.json().catch(() => ({}));

  const code = s(b.employee_code).toUpperCase();
  const name = s(b.full_name), father = s(b.father_name);
  const dob = s(b.date_of_birth), doj = s(b.date_of_joining);
  const phone = s(b.phone), aadhaar = s(b.aadhaar).replace(/[\s-]/g, '');
  const acct = s(b.bank_account).replace(/\s/g, ''), bank = s(b.bank_name), ifsc = s(b.ifsc).toUpperCase();
  const gender = s(b.gender);
  const today = new Date().toISOString().slice(0, 10);

  if (!/^[A-Z]{2,10}-?\d{1,8}$/.test(code)) return bad('Employee ID must look like KCHS1001.');
  if (!name) return bad('Employee name is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doj)) return bad('Date of joining is required.');
  if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob >= today)) return bad('Date of birth must be a past date.');
  if (phone && !/^[6-9]\d{9}$/.test(phone)) return bad('Mobile number must be 10 digits.');
  if (!/^\d{12}$/.test(aadhaar)) return bad('Aadhaar number is required (12 digits).');
  if (gender && !['male', 'female'].includes(gender)) return bad('Choose a gender.');
  if (acct) {
    if (!/^\d{9,18}$/.test(acct)) return bad('Bank account number must be 9 to 18 digits.');
    if (!bank) return bad('Bank name is required when an account number is given.');
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return bad('IFSC code looks wrong (example: SBIN0001234).');
  }

  // Location HR may only add to their own locations
  const locOk = me.role === 'admin' || me.locationIds.map(String).includes(String(b.location_id));
  if (!locOk) return bad('You can only add employees to your own locations.', 403);
  const [loc] = await q('SELECT id FROM locations WHERE id = $1 AND is_active', [b.location_id || 0]);
  if (!loc) return bad('Choose a location.');
  const [shift] = await q('SELECT id FROM shifts WHERE id = $1 AND is_active', [b.shift_id || 0]);
  if (!shift) return bad('Choose a shift.');
  let vendorId = null;
  if (b.vendor_id) {
    const [v] = await q('SELECT id FROM vendors WHERE id = $1 AND is_active', [b.vendor_id]);
    if (!v) return bad('That vendor is not available.');
    vendorId = v.id;
  }

  const [sameId] = await q("SELECT employee_code FROM employees WHERE regexp_replace(upper(employee_code), '[^A-Z0-9]', '', 'g') = $1", [code.replace(/[^A-Z0-9]/g, '')]);
  if (sameId) return bad(`This Employee ID already exists (${sameId.employee_code}).`, 409);

  // Blacklist and duplicate-person checks (by Aadhaar)
  const h = hash(aadhaar);
  const banned = await findActive(pool, h);
  if (banned) return bad(blockedText(banned), 403);
  const [known] = await q('SELECT employee_code, status::text AS status FROM employees WHERE aadhaar_hash = $1', [h]);
  if (known) return bad(`This person is already in the system as ${known.employee_code} (${known.status}). Ask Admin if a re-hire is needed.`, 409);

  const isAdmin = me.role === 'admin';
  const status = isAdmin ? (b.status === 'inactive' ? 'inactive' : 'active') : 'onboarding';
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `INSERT INTO employees(employee_code, full_name, father_name, gender, date_of_birth, phone, location_id,
         vendor_id, employment_type, default_shift_id, date_of_joining, status,
         aadhaar_number_enc, aadhaar_hash, aadhaar_last4)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [code, name, father || null, gender || null, dob || null, phone || null, loc.id, vendorId,
       vendorId ? 'contract' : 'direct', shift.id, doj, status,
       aadhaar ? encrypt(aadhaar) : null, aadhaar ? hash(aadhaar) : null, aadhaar ? aadhaar.slice(-4) : null]
    );
    const id = r.rows[0].id;
    if (acct) {
      await c.query(
        'INSERT INTO employee_bank_details(employee_id, account_holder, bank_name, account_number, ifsc) VALUES ($1,$2,$3,$4,$5)',
        [id, name, bank, encrypt(acct), ifsc]
      );
    }
    if (!isAdmin) await c.query('INSERT INTO onboarding_requests(employee_id, requested_by) VALUES ($1,$2)', [id, me.id]);
    await c.query('COMMIT');
    await audit(me.id, isAdmin ? 'create' : 'submit_onboarding', 'employee', id, { code, name, location_id: loc.id });
    return Response.json({ ok: true, pending: !isAdmin });
  } catch (e) {
    await c.query('ROLLBACK');
    if (e.code === '23505') {
      if (/aadhaar/.test(e.constraint || '')) return bad('This Aadhaar number is already registered.', 409);
      return bad('This Employee ID already exists.', 409);
    }
    throw e;
  } finally {
    c.release();
  }
}

// Admin only: switch an employee between active and inactive
export async function PATCH(req) {
  const me = await currentUser();
  if (!me || me.role !== 'admin') return bad('Only Admin can change employee status.', 403);
  const { id, status } = await req.json().catch(() => ({}));
  if (!['active', 'inactive'].includes(status)) return bad('Invalid status.');
  await q("UPDATE employees SET status = $1 WHERE id = $2 AND status IN ('active','inactive')", [status, id]);
  await audit(me.id, 'status_change', 'employee', id, { status });
  return Response.json({ ok: true });
}
