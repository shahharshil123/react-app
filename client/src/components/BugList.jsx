// Bugs/incidents found in a scan. Selecting one shows its details; "Implement fix" and "Close out"
// are separate cards (rendered by App) for the selected bug.
export default function BugList({ bugs, selected, onSelect }) {
  if (!bugs.length) return null;
  return (
    <div className="card">
      <h2>Bugs / incidents ({bugs.length})</h2>
      {bugs.map((b) => {
        const m = b.meta ? JSON.parse(b.meta) : {};
        const open = selected === b.id;
        return (
          <div key={b.id} className="bug">
            <button className="link title" onClick={() => onSelect(open ? null : b.id)}>
              {open ? '▾' : '▸'} {b.title} <span className={`pri ${b.priority}`}>{b.priority}</span>
            </button>
            {m.url && <a href={m.url} target="_blank" rel="noreferrer"> open ↗</a>}
            {open && <pre>{b.details}</pre>}
          </div>
        );
      })}
    </div>
  );
}
