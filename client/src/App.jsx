import { useEffect, useState, useCallback } from 'react';
import ProjectForm from './components/ProjectForm.jsx';
import TaskGrid from './components/TaskGrid.jsx';
import BugList from './components/BugList.jsx';
import AdoSync from './components/AdoSync.jsx';
import CodePanel from './components/CodePanel.jsx';
import FinishPanel from './components/FinishPanel.jsx';
import SettingsBar from './components/SettingsBar.jsx';
import SkillBadge from './components/SkillBadge.jsx';
import * as api from './api.js';

export default function App() {
  const [projects, setProjects] = useState([]);
  const [current, setCurrent] = useState(null); // {project, tasks, sources}
  const [selectedBug, setSelectedBug] = useState(null);
  const [rules, setRules] = useState(null); // skill registry from the server
  const [fixes, setFixes] = useState({}); // bugId -> { changes, branch } pushed by Implement fix
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [settings, setSettings] = useState({ adoBaseUrl: '', hasPat: false, patHint: '' });
  const [typedPat, setTypedPat] = useState('');
  const [adoProject, setAdoProject] = useState(() => localStorage.getItem('adoProject') || '');
  useEffect(() => { api.getSkills().then(setRules).catch(() => {}); }, []);
  useEffect(() => { api.getSettings().then(setSettings).catch(() => {}); }, []);
  const pickProject = (v) => { setAdoProject(v); localStorage.setItem('adoProject', v); };
  // '__saved__' tells the server to use the stored PAT
  const shared = {
    project: adoProject, hasPat: settings.hasPat,
    pat: typedPat || (settings.hasPat ? '__saved__' : ''),
    adoUrl: settings.adoBaseUrl && adoProject ? `${settings.adoBaseUrl}/${adoProject}` : '',
  };
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const refreshList = useCallback(() => api.listProjects().then(setProjects).catch(() => {}), []);
  const open = useCallback((id) => api.getProject(id).then(setCurrent).catch((e) => setError(e.message)), []);
  useEffect(() => { refreshList(); }, [refreshList]);
  // Auto-select the first bug when a project is opened
  useEffect(() => { setSelectedBug(current?.tasks.find((t) => t.kind === 'bug')?.id ?? null); }, [current?.project.id]); // eslint-disable-line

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
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="logo">PA</span><div><h1>Project Analyzer</h1><p>Requirements &amp; bug intake → Azure DevOps tasks → code changes</p></div></div>
        <span className={`pill ${settings.hasPat && settings.adoBaseUrl ? 'ok' : 'warnpill'}`}>
          <i />{settings.hasPat && settings.adoBaseUrl ? `ADO connected · ${settings.adoBaseUrl.split('/').pop()}` : 'ADO not configured'}
        </span>
      </header>
      <div className="page">
      <SettingsBar settings={settings} setSettings={setSettings} project={adoProject} setProject={pickProject} typedPat={typedPat} setTypedPat={setTypedPat} />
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
          <ProjectForm onScan={scan} busy={busy} hasPat={settings.hasPat} adoProject={adoProject} rules={rules} />
          {error && <div className="error">{error}</div>}
          {warnings.length > 0 && <div className="warn">{warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>}

          {current && (
            <>
              <div className="card">
                <h2>{current.project.name}</h2>
                <p>{current.project.summary}</p>
                {current.sources.length > 0 && (
                  <details open>
                    <summary>Sources &amp; skills used ({current.sources.length})</summary>
                    <table className="grid mini">
                      <thead><tr><th>Source</th><th>Skill</th><th>Status</th><th>Note</th></tr></thead>
                      <tbody>{current.sources.map((s) => (
                        <tr key={s.id}>
                          <td className="src" title={s.name}>{s.name}</td>
                          <td>{s.skill ? <SkillBadge rules={rules} id={s.skill} /> : '—'}</td>
                          <td><span className={`status st-${s.status || 'read'}`}>{s.status || 'read'}</span></td>
                          <td>{s.note || ''}</td>
                        </tr>))}</tbody>
                    </table>
                  </details>
                )}
                <p className="mdlinks">
                  Reference files:&nbsp;
                  <a href={`/api/projects/${current.project.id}/md/analysis`} target="_blank" rel="noreferrer">PROJECT_ANALYSIS.md</a> ·{' '}
                  <a href={`/api/projects/${current.project.id}/md/tasks`} target="_blank" rel="noreferrer">TASKS.md</a>
                  <small> (also saved in server/workspace/)</small>
                </p>
              </div>
              <BugList bugs={current.tasks.filter((t) => t.kind === 'bug')} selected={selectedBug} onSelect={setSelectedBug} />
              {(() => {
                const bug = current.tasks.find((t) => t.id === selectedBug && t.kind === 'bug');
                const m = bug?.meta ? JSON.parse(bug.meta) : {};
                return bug && m.system === 'ADO' && (
                  <>
                    <div className="card panelcard"><CodePanel key={`fix-${bug.id}`} task={bug} shared={shared} isBug onApplied={(fx) => setFixes((p) => ({ ...p, [bug.id]: fx }))} /></div>
                    <div className="card panelcard"><FinishPanel key={`close-${bug.id}-${fixes[bug.id]?.branch || ''}`} task={bug} shared={shared} fix={fixes[bug.id]} /></div>
                  </>
                );
              })()}
              {/* ADO sync + task grid only appear for new requirements; bug-only scans just show the Bugs panel */}
              {current.tasks.some((t) => t.kind !== 'bug') && (
                <>
                  <AdoSync projectId={current.project.id} shared={shared} onChanged={() => open(current.project.id)} />
                  <TaskGrid shared={shared} tasks={current.tasks.filter((t) => t.kind !== 'bug')} date={date} setDate={setDate} onTogglePlan={togglePlan} onToggleDone={toggleDone} onBulk={bulk} />
                </>
              )}
            </>
          )}
        </main>
      </div>
      </div>
    </div>
  );
}
