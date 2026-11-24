export const fmtDate = (s) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export async function findActive(db, aadhaarHash) {
  const r = await db.query('SELECT id, full_name, blacklisted_on, reason FROM blacklist WHERE aadhaar_hash = $1 AND removed_at IS NULL', [aadhaarHash]);
  return r.rows[0] || null;
}
export const blockedText = (b) => `⛔ Blacklisted: ${b.full_name} was blacklisted on ${fmtDate(b.blacklisted_on)}. Reason: ${b.reason}. Only Admin can clear this.`;
