import { Fragment, useMemo, useState } from 'react';
import CodePanel from './CodePanel.jsx';

const today = () => new Date().toISOString().slice(0, 10);

export default function TaskGrid({ shared, tasks, onTogglePlan, onToggleDone, onBulk, date, setDate }) {
  const [filter, setFilter] = useState({ q: '', category: '', priority: '' });
  const [open, setOpen] = useState(null);

  const categories = useMemo(() => [...new Set(tasks.map((t) => t.category))].sort(), [tasks]);
  const visible = tasks.filter((t) =>
    (!filter.category || t.category === filter.category) &&
    (!filter.priority || t.priority === filter.priority) &&
    (!filter.q || (t.title + t.source).toLowerCase().includes(filter.q.toLowerCase())));

  const planned = tasks.filter((t) => t.planned_date === date);
  const plannedHrs = planned.reduce((n, t) => n + (t.estimate_hrs || 0), 0);
  const allVisiblePlanned = visible.length > 0 && visible.every((t) => t.planned_date === date);

  return (
    <div className="card">
      <div className="gridbar">
        <h2>Tasks ({tasks.length})</h2>
        <label className="inline">Plan for day <input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></label>
        <input placeholder="Search…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        <select value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={filter.priority} onChange={(e) => setFilter({ ...filter, priority: e.target.value })}>
          <option value="">All priorities</option>
          <option>High</option><option>Medium</option><option>Low</option>
        </select>
      </div>

      <div className="daysummary">
        <strong>{planned.length}</strong> task{planned.length === 1 ? '' : 's'} selected for {date} · ~{plannedHrs}h
        {planned.length > 0 && <button className="link" onClick={() => onBulk(planned.map((t) => t.id), null)}>clear day</button>}
      </div>

      <div className="tablewrap">
        <table className="grid">
          <thead>
            <tr>
              <th><input type="checkbox" title="Select all visible for this day" checked={allVisiblePlanned}
                onChange={(e) => onBulk(visible.filter((t) => !t.done).map((t) => t.id), e.target.checked ? date : null)} /></th>
              <th>Done</th><th>#</th><th>ADO</th><th>Task</th><th>Category</th><th>Priority</th><th>Est. (h)</th><th>Planned</th><th>Source</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((t) => (
              <Fragment key={t.id}>
                <tr className={`${t.done ? 'done' : ''} ${t.planned_date === date ? 'sel' : ''}`}>
                  <td><input type="checkbox" checked={t.planned_date === date} disabled={!!t.done} onChange={() => onTogglePlan(t, date)} /></td>
                  <td><input type="checkbox" checked={!!t.done} onChange={() => onToggleDone(t)} /></td>
                  <td>{t.id}</td>
                  <td>{t.ado_id ? <a href={JSON.parse(t.meta || '{}').url} target="_blank" rel="noreferrer">#{t.ado_id}</a> : '—'}{t.ado_state ? <small> {t.ado_state}</small> : null}</td>
                  <td><button className="link title" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? '▾' : '▸'} {t.title}</button></td>
                  <td><span className="tag">{t.category}</span></td>
                  <td><span className={`pri ${t.priority}`}>{t.priority}</span></td>
                  <td>{t.estimate_hrs}</td>
                  <td>{t.planned_date || '—'}</td>
                  <td className="src" title={t.source}>{t.source}</td>
                </tr>
                {open === t.id && <tr className="details"><td colSpan={10}><pre>{t.details}</pre><CodePanel task={t} shared={shared} /></td></tr>}
              </Fragment>
            ))}
            {!visible.length && <tr><td colSpan={10} className="empty">No tasks match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
