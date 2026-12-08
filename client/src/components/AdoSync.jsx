import { useState } from 'react';
import * as api from '../api.js';

// Push generated tasks into ADO, and pull ADO tasks back so they can be picked for the day.
export default function AdoSync({ projectId, shared, onChanged }) {
  const { pat, adoUrl, setAdoUrl } = shared;
  const [type, setType] = useState('Task');
  const [tags, setTags] = useState('');
  const [scope, setScope] = useState('tag');
  const [out, setOut] = useState(null);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const run = async (name, fn) => { setBusy(name); setErr(''); try { setOut(await fn()); } catch (e) { setErr(e.message); } setBusy(''); };
  const create = (dryRun) => run('c', async () => {
    const r = await api.adoCreateTasks(projectId, { pat, adoProjectUrl: adoUrl, workItemType: type, tags, dryRun });
    if (!dryRun) onChanged();
    return r;
  });
  const fetchBack = () => run('f', async () => {
    const r = await api.adoFetchTasks(projectId, { pat, adoProjectUrl: adoUrl, scope });
    onChanged();
    return r;
  });

  return (
    <div className="card">
      <h2>ADO sync</h2>
      <p className="hint">1) Create the generated tasks in Azure DevOps. 2) Fetch them back, then pick the ones to work on today in the grid below.</p>
      <div className="fields">
        <label>ADO project URL <input value={adoUrl} onChange={(e) => setAdoUrl(e.target.value)} placeholder="https://dev.azure.com/Org/Project" /></label>
        <label>Work item type
          <select value={type} onChange={(e) => setType(e.target.value)}><option>Task</option><option>User Story</option><option>Product Backlog Item</option></select>
        </label>
        <label>Extra tags <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="optional" /></label>
      </div>
      <div className="row">
        <button type="button" onClick={() => create(true)} disabled={!pat || !adoUrl || busy}>Preview creation</button>
        <label className="radio"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I confirm: create these work items in ADO</label>
        <button type="button" className="primary" onClick={() => create(false)} disabled={!ok || !pat || !adoUrl || busy}>{busy === 'c' ? 'Working…' : 'Create tasks in ADO'}</button>
      </div>
      <div className="row">
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="tag">Tasks created by this app (tag ProjectAnalyzer)</option>
          <option value="mine">All tasks assigned to me</option>
        </select>
        <button type="button" onClick={fetchBack} disabled={!pat || !adoUrl || busy}>{busy === 'f' ? 'Fetching…' : 'Fetch tasks from ADO'}</button>
      </div>
      {!pat && <div className="warn">Enter your Azure PAT at the top of the page first.</div>}
      {err && <div className="error">{err}</div>}
      {out && <pre className="out">{JSON.stringify(out, null, 2)}</pre>}
    </div>
  );
}
