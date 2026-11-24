// Pay cycle: for example the cycle for "November 2026" is 26 Oct 2026 to 25 Nov 2026
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);

export function cycleFor(year, month, startDay = 1) {
  const from = startDay > 1 ? Date.UTC(year, month - 2, startDay) : Date.UTC(year, month - 1, 1);
  const last = startDay > 1 ? Date.UTC(year, month - 1, startDay - 1) : Date.UTC(year, month, 0);
  const dates = [];
  for (let t = from; t <= last; t += 86400000) dates.push(isoOf(t));
  return { year, month, startDay, from: dates[0], last: dates[dates.length - 1], to: isoOf(last + 86400000), dates };
}
export const fmtShort = (iso) => `${parseInt(iso.slice(8), 10)} ${MON[parseInt(iso.slice(5, 7), 10) - 1]}`;
export const rangeText = (c) => `${fmtShort(c.from)} ${c.from.slice(0, 4)} – ${fmtShort(c.last)} ${c.last.slice(0, 4)}`;
export const cycleLabel = (c) => `${FULL[c.month - 1]} ${c.year}`;
export const ddmmyyyy = (iso) => `${iso.slice(8)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

// Which cycle is today in? (a cycle is named after the month it ends in)
export function currentCycle(today, startDay) {
  let y = parseInt(today.slice(0, 4), 10), m = parseInt(today.slice(5, 7), 10);
  if (startDay > 1 && parseInt(today.slice(8, 10), 10) >= startDay) { m += 1; if (m > 12) { m = 1; y += 1; } }
  return { year: y, month: m };
}
export async function getStartDay(q) {
  try { const r = await q('SELECT payroll_cycle_start_day AS d FROM company_settings WHERE id = 1'); const d = r[0]?.d; return d >= 1 && d <= 28 ? d : 1; } catch { return 1; }
}
export function cycleFromParams(sp, today, startDay) {
  const cur = currentCycle(today, startDay);
  const m = parseInt(sp.month, 10);
  return cycleFor(parseInt(sp.year, 10) || cur.year, m >= 1 && m <= 12 ? m : cur.month, startDay);
}

// ---- reading a sheet that people already use ----
export const normId = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');  // KCHS-1001 and KCHS1001 are the same person
const ID_HEADER = /^\s*emp(loyee)?[\s._-]*(code|id|no\.?)\s*$/i;
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) if (rows[i].some((c) => ID_HEADER.test(String(c ?? '')))) return i;
  return 0;
}
export const idColumn = (header) => Math.max(0, header.findIndex((c) => ID_HEADER.test(String(c ?? ''))));

function mk(y, mo, d) {
  const t = Date.UTC(y, mo - 1, d);
  return new Date(t).getUTCMonth() === mo - 1 && new Date(t).getUTCDate() === d ? { iso: isoOf(t), explicit: true } : null;
}
// Understands 26-10-2026, 26/10/2026, 2026-10-26, 26-Oct, 26 Oct 2026 and plain day numbers (26)
export function parseHeaderDate(cell, cycle) {
  const raw = String(cell ?? '').trim();
  if (!raw) return null;
  let m;
  if ((m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/))) return mk(+m[1], +m[2], +m[3]);
  if ((m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    if (b > 12 && a <= 12) [a, b] = [b, a]; // month/day/year written the American way
    return mk(y, b, a);
  }
  if ((m = raw.match(/^(\d{1,2})[-/. ]+([A-Za-z]{3,9})(?:[-/. ,]+(\d{2,4}))?$/))) {
    const mo = MONTH_NAMES[m[2].slice(0, 3).toLowerCase()];
    if (!mo) return null;
    const day = +m[1];
    let y = m[3] ? +m[3] : null;
    if (y !== null && y < 100) y += 2000;
    if (y === null) { const hit = cycle.dates.find((d) => +d.slice(5, 7) === mo && +d.slice(8) === day); y = hit ? +hit.slice(0, 4) : cycle.year; }
    return mk(y, mo, day);
  }
  if (/^\d{1,2}$/.test(raw)) {
    const day = +raw;
    if (day < 1 || day > 31) return null;
    return { iso: cycle.dates.find((d) => +d.slice(8) === day) || null, explicit: false, day };
  }
  return null;
}
