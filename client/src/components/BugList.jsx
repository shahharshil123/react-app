import { useEffect, useState } from 'react';

// Bugs/incidents found in a scan. Clicking a bug selects it (the Implement fix / Close out cards follow
// the selection and never disappear); clicking the selected bug again only folds/unfolds its details.
export default function BugList({ bugs, selected, onSelect }) {
  const [expanded, setExpanded] = useState(true);
  useEffect(() => setExpanded(true), [selected]);
  if (!bugs.length) return null;
  return (
    <div className="card">
      <h2>Bugs / incidents ({bugs.length})</h2>
      {bugs.map((b) => {
        const m = b.meta ? JSON.parse(b.meta) : {};
        const isSel = selected === b.id;
        return (
          <div key={b.id} className="bug">
            <button className="link title" onClick={() => (isSel ? setExpanded(!expanded) : onSelect(b.id))}>
              {isSel && expanded ? '▾' : '▸'} {b.title} <span className={`pri ${b.priority}`}>{b.priority}</span>
            </button>
            {m.url && <a href={m.url} target="_blank" rel="noreferrer"> open ↗</a>}
            {isSel && expanded && <pre>{b.details}</pre>}
          </div>
        );
      })}
    </div>
  );
}
