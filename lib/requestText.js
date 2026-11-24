import { LABELS } from './employee';

// Turns stored ids into names so people can read "Shift: General → Night"
export function describeChanges(payload, maps) {
  const show = (k, v) => {
    if (v === null || v === undefined || v === '') return '(empty)';
    if (k === 'location_id') return maps.loc[v] || v;
    if (k === 'vendor_id') return maps.vendor[v] || v;
    if (k === 'default_shift_id') return maps.shift[v] || v;
    return v;
  };
  return Object.keys(payload.new || {}).map((k) => ({ label: LABELS[k] || k, from: show(k, payload.old?.[k]), to: show(k, payload.new[k]) }));
}

export async function lookupMaps(q) {
  const [l, v, s] = await Promise.all([q('SELECT id::text AS id, name FROM locations'), q('SELECT id::text AS id, name FROM vendors'), q('SELECT id::text AS id, name FROM shifts')]);
  const mk = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.name]));
  return { loc: mk(l), vendor: mk(v), shift: mk(s) };
}
