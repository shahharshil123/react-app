import { useState } from 'react';
import FinishPanel from './FinishPanel.jsx';
import CodePanel from './CodePanel.jsx';

// Bugs/incidents are shown here instead of in the task grid: details + close-out flow.
export default function BugList({ bugs, shared }) {
  const [open, setOpen] = useState(null);
  if (!bugs.length) return null;
  return (
    <div className="card">
      <h2>Bugs / incidents ({bugs.length})</h2>
      {bugs.map((b) => {
        const m = b.meta ? JSON.parse(b.meta) : {};
        return (
          <div key={b.id} className="bug">
            <button className="link title" onClick={() => setOpen(open === b.id ? null : b.id)}>
              {open === b.id ? '▾' : '▸'} {b.title} <span className={`pri ${b.priority}`}>{b.priority}</span>
            </button>
            {m.url && <a href={m.url} target="_blank" rel="noreferrer"> open ↗</a>}
            {open === b.id && (<><pre>{b.details}</pre>{m.system === 'ADO' && <><CodePanel task={b} shared={shared} isBug /><FinishPanel task={b} defaultPat={shared.pat} /></>}</>)}
          </div>
        );
      })}
    </div>
  );
}
