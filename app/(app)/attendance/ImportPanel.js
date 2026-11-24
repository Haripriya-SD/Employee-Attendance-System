'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import readXlsxFile from 'read-excel-file/browser';
import { useToast } from '@/components/Toast';
import { toRows } from '@/lib/sheet';

export default function ImportPanel({ locationId, month, year, type, range }) {
  const router = useRouter();
  const toast = useToast();
  const isOt = type === 'overtime';
  const [file, setFile] = useState(null);
  const [sheets, setSheets] = useState([]); // for Excel files: all tabs, so you can pick Attendance or OT
  const [pick, setPick] = useState(0);
  const [csv, setCsv] = useState('');
  const [res, setRes] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  async function choose(e) {
    const f = e.target.files[0] || null;
    setFile(f); setRes(null); setDone(''); setSheets([]); setCsv(''); setPick(0);
    if (!f) return;
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const all = await readXlsxFile(f);
        setSheets(all.map((s) => ({ name: s.sheet, rows: toRows(s.data) })));
        // choose the tab whose name looks right; otherwise the first tab (attendance) or second tab (overtime)
        const byName = all.findIndex((s) => (isOt ? /\bot\b|over/i : /att|reg|sheet1/i).test(s.sheet));
        setPick(byName >= 0 ? byName : isOt && all.length > 1 ? 1 : 0);
      } else setCsv(await f.text());
    } catch { setRes({ fatal: 'This file could not be read. Please use an .xlsx or .csv file.' }); }
  }

  async function send(confirm) {
    setBusy(true); setDone('');
    const body = { location_id: locationId, month, year, type, file_name: file.name, confirm, reason };
    if (sheets.length) body.rows = sheets[pick].rows; else body.csv = csv;
    const r = await fetch('/api/attendance/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({ error: 'The server did not reply.' }));
    setBusy(false);
    if (!r.ok && !data.rows_total && data.rows_total !== 0) { setRes({ fatal: data.error }); return; }
    if (confirm && r.ok) { toast.ok(`📤 Upload applied successfully! ${data.cells_new} new, ${data.cells_changed} changed 🎉`); setDone(`Upload applied: ${data.cells_new} new and ${data.cells_changed} changed entries saved.`); setRes(null); setFile(null); setSheets([]); router.refresh(); }
    else setRes({ ...data, fatal: r.ok ? '' : data.error });
  }
  function downloadErrors() {
    const lines = ['Row,Emp Code,Problem', ...res.rejected.map((x) => `${x.row},${x.employee},"${x.error.replace(/"/g, '""')}"`)];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = 'upload-errors.csv'; a.click();
  }

  const ready = file && (sheets.length || csv);
  return (
    <details className="card">
      <summary>📤 Bulk upload {isOt ? 'overtime' : 'attendance'} (Excel or CSV)</summary>
      <p className="off">Upload your own sheet. It needs an <b>Emp Code</b> column and one column per date (like 26-10-2026). Other columns (name, contract, shift, remarks) are ignored. Employee IDs with or without a hyphen both work. Pay cycle: <b>{range}</b>. You see a preview before anything is saved.</p>
      <p><input type="file" accept=".xlsx,.csv,text/csv" onChange={choose} />{' '}
        {sheets.length > 1 && <label style={{ display: 'inline-grid', margin: '0 .5rem' }}>Sheet
          <select value={pick} onChange={(e) => { setPick(Number(e.target.value)); setRes(null); }}>{sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></label>}
        <button className="btn" disabled={!ready || busy} onClick={() => send(false)}>{busy ? 'Checking…' : 'Check file'}</button></p>
      {done && <div className="ok">{done}</div>}
      {res?.fatal && <p className="msg-bad" role="alert">{res.fatal}</p>}
      {res && res.rows_total != null && (
        <>
          <p><b>{res.rows_accepted}</b> of {res.rows_total} rows OK · <b>{res.cells_new}</b> new entries · <b>{res.cells_changed}</b> changes to saved values · <b>{res.rows_rejected}</b> rows rejected</p>
          {res.rejected.length > 0 && (
            <>
              <table><thead><tr><th>Row</th><th>Emp Code</th><th>Problem</th></tr></thead>
                <tbody>{res.rejected.slice(0, 10).map((x, i) => <tr key={i}><td>{x.row}</td><td>{x.employee}</td><td>{x.error}</td></tr>)}</tbody></table>
              <p><button className="btn ghost" onClick={downloadErrors}>Download full error list</button> Rejected rows are skipped; fix them and upload again.</p>
            </>
          )}
          {res.cells_changed > 0 && <label style={{ maxWidth: 420 }}>Reason for changing saved values<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></label>}
          <p><button className="btn" disabled={busy || (res.cells_new + res.cells_changed === 0)} onClick={() => send(true)}>✅ Confirm and save valid rows</button></p>
        </>
      )}
    </details>
  );
}
