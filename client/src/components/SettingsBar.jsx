import { useEffect, useState } from 'react';
import * as api from '../api.js';

// ADO base URL + PAT are saved on the local server (server/data/settings.json, git-ignored) and used by default.
export default function SettingsBar({ settings, setSettings, project, setProject, typedPat, setTypedPat }) {
  const [base, setBase] = useState(settings.adoBaseUrl || '');
  const [projects, setProjects] = useState([]);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(false);
  const [show, setShow] = useState(true);
  const locked = settings.hasPat && !editing; // saved PAT is displayed read-only
  useEffect(() => setBase(settings.adoBaseUrl || ''), [settings.adoBaseUrl]);
  useEffect(() => {
    if (settings.hasPat && settings.adoBaseUrl) api.adoProjects().then((r) => setProjects(r.projects || [])).catch(() => {});
  }, [settings.hasPat, settings.adoBaseUrl]);

  const save = async (extra = {}) => {
    try {
      setSettings(await api.saveSettings({ adoBaseUrl: base, pat: typedPat, ...extra }));
      setTypedPat('');
      setEditing(false);
      setMsg('Saved.');
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div className="card patbar">
      <div className="fields">
        <label>ADO base URL <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://dev.azure.com/Org" /></label>
        <label>Azure PAT {locked && <small>(saved — locked)</small>}
          <div className="patfield">
            <input type={show ? 'text' : 'password'} disabled={locked} value={locked ? settings.pat || '' : typedPat}
              onChange={(e) => setTypedPat(e.target.value)} placeholder="paste PAT" autoComplete="off" spellCheck={false} />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            {locked && <button type="button" onClick={() => { setEditing(true); setTypedPat(''); }}>Change</button>}
          </div></label>
        <label>ADO project
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">— select —</option>
            {projects.map((p) => <option key={p}>{p}</option>)}
            {project && !projects.includes(project) && <option>{project}</option>}
          </select></label>
      </div>
      <div className="row">
        <button type="button" onClick={() => save()}>Save as default</button>
        {editing && <button type="button" className="link" onClick={() => { setEditing(false); setTypedPat(''); }}>cancel</button>}
        {settings.hasPat && <button type="button" className="link danger" onClick={() => save({ pat: '', clearPat: true })}>forget saved PAT</button>}
        <small>{msg || 'Stored locally on this machine only (server/data/settings.json), never committed.'}</small>
      </div>
    </div>
  );
}
