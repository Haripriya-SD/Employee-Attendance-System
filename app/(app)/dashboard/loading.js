import './dashboard.css';

// Shown instantly while the dashboard numbers load.
export default function Loading() {
  return (
    <>
      <div className="dx-sk" style={{ height: 120, borderRadius: 22, marginBottom: 24 }} />
      <div className="dx-grid">
        {Array.from({ length: 7 }).map((_, i) => <div key={i} className="dx-sk" style={{ height: 124, borderRadius: 20 }} />)}
      </div>
      <div className="dx-two">
        <div className="dx-sk" style={{ height: 260, borderRadius: 20 }} />
        <div className="dx-sk" style={{ height: 260, borderRadius: 20 }} />
      </div>
    </>
  );
}
