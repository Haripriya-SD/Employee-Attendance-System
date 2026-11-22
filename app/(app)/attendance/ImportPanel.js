'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function ImportPanel({ locationId, month, year }) {
  const router = useRouter();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [res, setRes] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  async function send(confirm) {
    setBusy(true); setDone('');
    const csv = await file.text();
    const r = await fetch('/api/attendance/import', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location_id: locationId, month, year, csv, file_name: file.name, confirm, reason }) });
    const data = await r.json();
    setBusy(false);
    if (!r.ok && !data.rows_total) { setRes({ fatal: data.error }); return; }
    if (confirm && r.ok) { toast.ok(`📤 Upload applied successfully! ${data.cells_new} new, ${data.cells_changed} changed 🎉`); setDone(`Upload applied: ${data.cells_new} new and ${data.cells_changed} changed entries saved.`); setRes(null); setFile(null); router.refresh(); }
    else setRes({ ...data, fatal: r.ok ? '' : data.error });
  }
  function downloadErrors() {
    const lines = ['Row,Employee ID,Problem', ...res.rejected.map((x) => `${x.row},${x.employee},"${x.error.replace(/"/g, '""')}"`)];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = 'attendance-upload-errors.csv'; a.click();
  }

  return (
    <details className="card">
      <summary>Bulk upload (CSV)</summary>
      <p className="off">Download the template above, fill in P / A / H, save as CSV and upload it here. Empty boxes are left unchanged. You see a preview before anything is saved.</p>
      <p><input type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files[0] || null); setRes(null); setDone(''); }} />{' '}
        <button className="btn" disabled={!file || busy} onClick={() => send(false)}>{busy ? 'Checking…' : 'Check file'}</button></p>
      {done && <div className="ok">{done}</div>}
      {res?.fatal && <p className="msg-bad" role="alert">{res.fatal}</p>}
      {res && res.rows_total != null && (
        <>
          <p><b>{res.rows_accepted}</b> of {res.rows_total} rows OK · <b>{res.cells_new}</b> new entries · <b>{res.cells_changed}</b> changes to saved values · <b>{res.rows_rejected}</b> rows rejected</p>
          {res.rejected.length > 0 && (
            <>
              <table><thead><tr><th>Row</th><th>Employee</th><th>Problem</th></tr></thead>
                <tbody>{res.rejected.slice(0, 10).map((x, i) => <tr key={i}><td>{x.row}</td><td>{x.employee}</td><td>{x.error}</td></tr>)}</tbody></table>
              <p><button className="btn ghost" onClick={downloadErrors}>Download full error list</button> Rejected rows are skipped; fix them and upload again.</p>
            </>
          )}
          {res.cells_changed > 0 && <label style={{ maxWidth: 420 }}>Reason for changing saved values<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></label>}
          <p><button className="btn" disabled={busy || (res.cells_new + res.cells_changed === 0)} onClick={() => send(true)}>Confirm and save valid rows</button></p>
        </>
      )}
    </details>
  );
}
