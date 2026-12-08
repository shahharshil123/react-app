import { useEffect, useState, useCallback } from 'react';
import ProjectForm from './components/ProjectForm.jsx';
import TaskGrid from './components/TaskGrid.jsx';
import BugList from './components/BugList.jsx';
import AdoSync from './components/AdoSync.jsx';
import * as api from './api.js';

export default function App() {
  const [projects, setProjects] = useState([]);
  const [current, setCurrent] = useState(null); // {project, tasks, sources}
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [pat, setPat] = useState(''); // kept in memory only
  const [adoUrl, setAdoUrl] = useState(() => localStorage.getItem('adoUrl') || '');
  const shared = { pat, adoUrl, setAdoUrl: (v) => { setAdoUrl(v); localStorage.setItem('adoUrl', v); } };
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const refreshList = useCallback(() => api.listProjects().then(setProjects).catch(() => {}), []);
  const open = useCallback((id) => api.getProject(id).then(setCurrent).catch((e) => setError(e.message)), []);
  useEffect(() => { refreshList(); }, [refreshList]);

  const scan = async (fd) => {
    setBusy(true); setError(''); setWarnings([]);
    try {
      const r = await api.scanProject(fd);
      setWarnings(r.warnings || []);
      await open(r.projectId);
      refreshList();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const updateTask = (t) => setCurrent((c) => ({ ...c, tasks: c.tasks.map((x) => (x.id === t.id ? t : x)) }));
  const togglePlan = async (t, d) => updateTask(await api.patchTask(t.id, { planned_date: t.planned_date === d ? null : d }));
  const toggleDone = async (t) => updateTask(await api.patchTask(t.id, { done: !t.done }));
  const bulk = async (ids, d) => { await api.bulkPlan(ids, d); open(current.project.id); };
  const remove = async (id) => {
    if (!confirm('Delete this project and its tasks?')) return;
    await api.deleteProject(id);
    if (current?.project.id === id) setCurrent(null);
    refreshList();
  };

  return (
    <div className="app">
      <header><h1>Project Analyzer</h1><p>Scan requirements or an Azure DevOps repo → get a plannable task list.</p></header>
      <div className="card patbar"><label>Azure PAT <small>(kept in memory only — never stored; shared by the panels below)</small><input type="password" value={pat} onChange={(e) => setPat(e.target.value)} autoComplete="off" /></label></div>
      <div className="layout">
        <aside className="card">
          <h2>Projects</h2>
          {!projects.length && <p className="hint">No projects yet.</p>}
          <ul className="projects">
            {projects.map((p) => (
              <li key={p.id} className={current?.project.id === p.id ? 'active' : ''}>
                <button className="link" onClick={() => open(p.id)}>{p.name} <span className="tag">{p.type}</span></button>
                <small>{p.summary}</small>
                <button className="link danger" onClick={() => remove(p.id)}>delete</button>
              </li>
            ))}
          </ul>
        </aside>

        <main>
          <ProjectForm onScan={scan} busy={busy} />
          {error && <div className="error">{error}</div>}
          {warnings.length > 0 && <div className="warn">{warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>}

          {current && (
            <>
              <div className="card">
                <h2>{current.project.name}</h2>
                <p>{current.project.summary}</p>
                <p className="mdlinks">
                  Reference files:&nbsp;
                  <a href={`/api/projects/${current.project.id}/md/analysis`} target="_blank" rel="noreferrer">PROJECT_ANALYSIS.md</a> ·{' '}
                  <a href={`/api/projects/${current.project.id}/md/tasks`} target="_blank" rel="noreferrer">TASKS.md</a>
                  <small> (also saved in server/workspace/)</small>
                </p>
              </div>
              <BugList shared={shared} bugs={current.tasks.filter((t) => t.kind === 'bug')} />
              <AdoSync projectId={current.project.id} shared={shared} onChanged={() => open(current.project.id)} />
              <TaskGrid shared={shared} tasks={current.tasks.filter((t) => t.kind !== 'bug')} date={date} setDate={setDate} onTogglePlan={togglePlan} onToggleDone={toggleDone} onBulk={bulk} />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
