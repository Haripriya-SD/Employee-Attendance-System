// Rules for editing an existing employee (used by Admin's direct edit and by approved change requests)
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const LABELS = {
  full_name: 'Name', father_name: "Father's name", date_of_birth: 'Date of birth', phone: 'Mobile', gender: 'Gender',
  date_of_joining: 'Date of joining', date_of_leaving: 'Date of leaving', location_id: 'Location', vendor_id: 'Vendor', default_shift_id: 'Shift',
};
const OPTIONAL = ['father_name', 'date_of_birth', 'phone', 'gender', 'date_of_leaving', 'vendor_id'];
const IDS = ['location_id', 'vendor_id', 'default_shift_id'];

// Checks the format of the fields that were sent. Only keys in `allowed` are looked at.
export function cleanFields(input, allowed) {
  const v = {};
  const today = new Date().toISOString().slice(0, 10);
  for (const k of allowed) {
    if (!(k in input)) continue;
    let x = typeof input[k] === 'string' ? input[k].trim() : input[k];
    if (x === '' || x === undefined) x = null;
    if (x === null && !OPTIONAL.includes(k)) return { error: `${LABELS[k]} is required.` };
    if (x !== null) {
      if (k === 'phone' && !/^[6-9]\d{9}$/.test(x)) return { error: 'Mobile number must be 10 digits.' };
      if (['date_of_birth', 'date_of_joining', 'date_of_leaving'].includes(k) && (!DATE.test(x) || Number.isNaN(Date.parse(x)))) return { error: `${LABELS[k]} is not a valid date.` };
      if (k === 'date_of_birth' && x >= today) return { error: 'Date of birth must be a past date.' };
      if (k === 'gender' && !['male', 'female'].includes(x)) return { error: 'Choose a gender.' };
      if (IDS.includes(k)) { if (!/^\d+$/.test(String(x))) return { error: `Choose a valid ${LABELS[k].toLowerCase()}.` }; x = String(x); }
    }
    v[k] = x;
  }
  return { values: v };
}

export async function loadEmployee(db, id) {
  const r = await db.query(
    `SELECT id::text AS id, employee_code, status::text AS status, full_name, father_name, date_of_birth, phone, gender::text AS gender,
            date_of_joining, date_of_leaving, location_id::text AS location_id, vendor_id::text AS vendor_id, default_shift_id::text AS default_shift_id
       FROM employees WHERE id = $1`, [id]);
  return r.rows[0] || null;
}

// Only the fields whose value really changed
export function diff(current, values) {
  const out = { old: {}, new: {}, n: 0 };
  for (const [k, x] of Object.entries(values)) {
    if (String(current[k] ?? '') !== String(x ?? '')) { out.old[k] = current[k] ?? null; out.new[k] = x; out.n++; }
  }
  return out;
}

// Looks up the location, shift and vendor that were chosen. Returns an error text or null.
export async function checkRefs(db, changes) {
  const tests = [['location_id', 'locations', 'location'], ['default_shift_id', 'shifts', 'shift'], ['vendor_id', 'vendors', 'vendor']];
  for (const [k, table, word] of tests) {
    if (changes[k]) {
      const r = await db.query(`SELECT 1 FROM ${table} WHERE id = $1 AND is_active`, [changes[k]]);
      if (!r.rowCount) return `That ${word} is not available.`;
    }
  }
  return null;
}

// Writes the changes. `db` must be a client inside a transaction. Returns an error text or null.
export async function applyEdit(db, id, current, changes) {
  const merged = { ...current, ...changes };
  if (merged.date_of_leaving && merged.date_of_leaving < merged.date_of_joining) return 'Date of leaving cannot be before the date of joining.';
  const refErr = await checkRefs(db, changes);
  if (refErr) return refErr;
  if ('date_of_joining' in changes || 'date_of_leaving' in changes) {
    const r = await db.query(
      `SELECT count(*)::int AS n FROM attendance_records WHERE employee_id = $1 AND (work_date < $2::date OR ($3::date IS NOT NULL AND work_date > $3::date))`,
      [id, merged.date_of_joining, merged.date_of_leaving || null]);
    if (r.rows[0].n > 0) return 'This employee already has attendance outside the new joining or leaving dates.';
  }
  const cols = Object.keys(changes).filter((c) => LABELS[c]); // whitelist: column names never come from the user
  if (!cols.length) return null;
  const sets = cols.map((c, i) => `${c} = $${i + 2}`);
  const params = [id, ...cols.map((c) => changes[c])];
  if (cols.includes('vendor_id')) { sets.push(`employment_type = $${params.length + 1}`); params.push(changes.vendor_id ? 'contract' : 'direct'); }
  await db.query(`UPDATE employees SET ${sets.join(', ')} WHERE id = $1`, params);
  return null;
}
