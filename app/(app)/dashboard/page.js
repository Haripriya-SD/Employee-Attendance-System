import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { EDITABLE, MONTHS, todayIST } from '@/lib/attendance';
import { cycleFromParams, getStartDay, rangeText } from '@/lib/cycle';
import { Donut, Legend, StackedBars, HBars } from '@/components/Charts';

const C = { P: '#17a06a', H: '#f59e0b', A: '#e11d48', N: '#94a3b8' };
const PALETTE = ['#6d28d9', '#0d9488', '#e11d48', '#f59e0b', '#2563eb', '#db2777'];
const ACTIVITY = {
  login: ['🔐', 'signed in'], password_change: ['🔑', 'changed their password'], password_reset: ['🔑', 'reset a password'],
  submit_onboarding: ['📨', 'submitted an employee for approval'], approve_onboarding: ['✅', 'approved an employee'],
  reject_onboarding: ['🗑️', 'rejected an onboarding request'], attendance_save: ['🗓️', 'saved attendance'],
  attendance_import: ['📤', 'uploaded attendance'], status_change: ['🔄', 'changed an employee status'],
};
const ENT = { employee: 'an employee', location: 'a location', user: 'a user', shift: 'a shift', vendor: 'a vendor' };

function describe(a) {
  const who = (a.email || 'someone').split('@')[0], ent = ENT[a.entity] || a.entity || 'something';
  if (ACTIVITY[a.action]) return [ACTIVITY[a.action][0], `${who} ${ACTIVITY[a.action][1]}`];
  if (a.action === 'create') return ['➕', `${who} created ${ent}`];
  if (a.action === 'activate') return ['✅', `${who} activated ${ent}`];
  if (a.action === 'deactivate') return ['😴', `${who} deactivated ${ent}`];
  return ['📝', `${who} ${a.action.replace(/_/g, ' ')} (${ent})`];
}

export default async function Dashboard({ searchParams }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const sp = await searchParams;
  const isAdmin = me.role === 'admin';
  const today = todayIST();
  const cyc = cycleFromParams(sp, today, await getStartDay(q));
  const year = cyc.year, month = cyc.month;

  const locations = isAdmin
    ? await q('SELECT id::text AS id, name FROM locations WHERE is_active ORDER BY name')
    : await q('SELECT id::text AS id, name FROM locations WHERE id = ANY($1::bigint[]) ORDER BY name', [me.locationIds]);
  const loc = locations.find((l) => l.id === sp.location)?.id || '';
  // null = everything (Admin, all locations); otherwise the allowed location ids
  const scope = loc ? [loc] : isAdmin ? null : me.locationIds;
  const from = cyc.from, to = cyc.to;
  const S = 'AND ($1::bigint[] IS NULL OR e.location_id = ANY($1::bigint[]))';

  const [todayRows, eligible, series, joiners, leavers, heads, split, vendors, pending, activity, otRow] = await Promise.all([
    q(`SELECT a.status::text AS s, count(*)::int AS n FROM attendance_records a JOIN employees e ON e.id = a.employee_id
        WHERE a.work_date = $2::date ${S} GROUP BY 1`, [scope, today]),
    q(`SELECT count(*)::int AS n FROM employees e WHERE e.status = ANY($3::employee_status[]) AND e.date_of_joining <= $2::date
          AND (e.date_of_leaving IS NULL OR e.date_of_leaving >= $2::date) ${S}`, [scope, today, EDITABLE]),
    q(`SELECT a.work_date AS d, a.status::text AS s, count(*)::int AS n FROM attendance_records a JOIN employees e ON e.id = a.employee_id
        WHERE a.work_date >= $2::date AND a.work_date < $3::date ${S} GROUP BY 1, 2`, [scope, from, to]),
    q(`SELECT count(*)::int AS n FROM employees e WHERE e.status <> 'onboarding' AND e.date_of_joining >= $2::date AND e.date_of_joining < $3::date ${S}`, [scope, from, to]),
    q(`SELECT count(*)::int AS n FROM employees e WHERE e.date_of_leaving >= $2::date AND e.date_of_leaving < $3::date ${S}`, [scope, from, to]),
    q(`SELECT l.name AS label, count(e.id) FILTER (WHERE e.status = 'active')::int AS value FROM locations l LEFT JOIN employees e ON e.location_id = l.id
        WHERE l.is_active AND ($1::bigint[] IS NULL OR l.id = ANY($1::bigint[])) GROUP BY l.id, l.name ORDER BY value DESC, l.name`, [scope]),
    q(`SELECT e.employment_type::text AS t, count(*)::int AS n FROM employees e WHERE e.status = 'active' ${S} GROUP BY 1`, [scope]),
    q(`SELECT v.name AS label, count(*)::int AS value FROM employees e JOIN vendors v ON v.id = e.vendor_id WHERE e.status = 'active' ${S} GROUP BY v.name ORDER BY value DESC LIMIT 5`, [scope]),
    isAdmin ? q("SELECT ((SELECT count(*) FROM onboarding_requests WHERE status = 'pending') + (SELECT count(*) FROM change_requests WHERE status = 'pending' AND request_type = 'employee_edit'))::int AS n") : Promise.resolve([{ n: 0 }]),
    isAdmin ? q('SELECT a.action, a.entity, a.created_at, u.email FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 8') : Promise.resolve([]),
    q(`SELECT COALESCE(sum(o.hours), 0)::float8 AS h FROM overtime_records o JOIN employees e ON e.id = o.employee_id WHERE o.work_date >= $2::date AND o.work_date < $3::date ${S}`, [scope, from, to]),
  ]);

  const t = { present: 0, half_day: 0, absent: 0 };
  todayRows.forEach((r) => { if (r.s in t) t[r.s] = r.n; });
  const marked = todayRows.reduce((a, r) => a + r.n, 0);
  const notMarked = Math.max(0, eligible[0].n - marked);
  const presentToday = t.present + t.half_day;

  const data = {}, tot = { P: 0, H: 0, A: 0 };
  series.forEach((r) => { const k = { present: 'P', half_day: 'H', absent: 'A' }[r.s]; if (!k) return; (data[r.d] ||= {})[k] = r.n; tot[k] += r.n; });
  const days = cyc.dates;

  const direct = split.find((x) => x.t === 'direct')?.n || 0, contract = split.find((x) => x.t === 'contract')?.n || 0;
  const totalActive = direct + contract;
  const hour = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  const greet = hour < 12 ? '🌅 Good morning' : hour < 17 ? '☀️ Good afternoon' : '🌙 Good evening';
  const name = me.email.split('@')[0];
  const todaySlices = [
    { label: '✅ Present', value: t.present, color: C.P }, { label: '🌗 Half day', value: t.half_day, color: C.H },
    { label: '❌ Absent', value: t.absent, color: C.A }, { label: '⏳ Not marked yet', value: notMarked, color: C.N },
  ];
  const splitSlices = [{ label: '🧑‍💼 Direct staff', value: direct, color: '#6d28d9' }, { label: '🤝 Contract workers', value: contract, color: '#0d9488' }];

  return (
    <>
      <div className="hero">
        <div>
          <h1>{greet}, {name}! 👋</h1>
          <p>{isAdmin ? '👑 Admin · all locations' : '📍 Location HR · your locations'} · {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</p>
        </div>
        <div className="quick">
          <Link href="/employees/new">➕ Add employee</Link><Link href="/attendance">🗓️ Mark attendance</Link>
          {isAdmin && <Link href="/admin/approvals">✅ Approvals{pending[0].n ? ` (${pending[0].n})` : ''}</Link>}
        </div>
      </div>

      <form className="filters" method="get">
        <label>📍 Location<select name="location" defaultValue={loc}><option value="">{isAdmin ? 'All locations' : 'All my locations'}</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>📅 Pay cycle ends in<select name="month" defaultValue={month}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>
        <label>🗓️ Year<select name="year" defaultValue={year}>{[year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button className="btn">Apply</button>
      </form>

      <div className="kpis">
        <div className="kpi g-green"><span className="em">🙋</span><div className="lbl">Present today</div><div className="num">{marked ? presentToday : '—'}</div><div className="cap">{marked ? `${marked} of ${eligible[0].n} marked` : 'Not marked yet'}</div></div>
        <div className="kpi g-blue"><span className="em">🏖️</span><div className="lbl">On leave</div><div className="num">—</div><div className="cap">Leave module coming soon</div></div>
        <div className="kpi g-purple"><span className="em">🎉</span><div className="lbl">New joinees</div><div className="num">{joiners[0].n}</div><div className="cap">{rangeText(cyc)}</div></div>
        <div className="kpi g-rose"><span className="em">👋</span><div className="lbl">Resignations</div><div className="num">{leavers[0].n}</div><div className="cap">{rangeText(cyc)}</div></div>
        <div className="kpi g-teal"><span className="em">👥</span><div className="lbl">Active employees</div><div className="num">{totalActive}</div><div className="cap">{direct} direct · {contract} contract</div></div>
        <div className="kpi g-indigo"><span className="em">⏱️</span><div className="lbl">Overtime hours</div><div className="num">{otRow[0].h}</div><div className="cap">{rangeText(cyc)}</div></div>
        {isAdmin && <div className="kpi g-amber"><span className="em">📨</span><div className="lbl">Waiting for approval</div><div className="num">{pending[0].n}</div><div className="cap">{pending[0].n ? 'Needs your review' : 'All caught up! 🎈'}</div></div>}
      </div>

      <div className="panels">
        <div className="card">
          <h2 className="panel-h">📊 Today&rsquo;s attendance</h2>
          <div className="donut-wrap"><Donut slices={todaySlices} big={marked ? presentToday : '—'} small={marked ? 'present today' : 'not marked'} /><Legend slices={todaySlices} /></div>
        </div>
        <div className="card">
          <h2 className="panel-h">🧩 Workforce mix</h2>
          <div className="donut-wrap"><Donut slices={splitSlices} big={totalActive} small="active staff" /><Legend slices={splitSlices} /></div>
        </div>
        <div className="card panel-wide">
          <h2 className="panel-h">📈 Attendance · {rangeText(cyc)}</h2>
          <div className="chip-row"><span><i style={{ background: C.P }} />Present {tot.P}</span><span><i style={{ background: C.H }} />Half day {tot.H}</span><span><i style={{ background: C.A }} />Absent {tot.A}</span></div>
          {tot.P + tot.H + tot.A === 0 ? <p className="off">No attendance saved for this month yet. 🗓️</p> : <StackedBars days={days} data={data} colors={C} />}
        </div>
        <div className="card">
          <h2 className="panel-h">📍 Active staff by location</h2>
          <HBars rows={heads} colors={PALETTE} />
        </div>
        <div className="card">
          <h2 className="panel-h">🏢 Top vendors (active workers)</h2>
          <HBars rows={vendors} colors={PALETTE.slice().reverse()} />
        </div>
        {isAdmin && (
          <div className="card panel-wide">
            <h2 className="panel-h">⚡ Recent activity</h2>
            {activity.length === 0 ? <p className="off">Nothing yet.</p> : (
              <ul className="feed">
                {activity.map((a, i) => {
                  const [icon, text] = describe(a);
                  return <li key={i}><span>{icon}</span><span>{text}</span><small>{a.created_at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></li>;
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </>
  );
}
