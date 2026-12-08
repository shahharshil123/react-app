import { useState } from 'react';
import * as api from '../api.js';

// Close-out flow for an ADO bug: commit the fix to each pipeline's branch, then update the bug.
// Nothing is written until the "I confirm" box is ticked; Preview shows the exact payload first.
export default function FinishPanel({ task, defaultPat = '' }) {
  const m = JSON.parse(task.meta);
  const [pat, setPat] = useState(defaultPat === '__saved__' ? '' : defaultPat);
  const [pipes, setPipes] = useState([]);       // [{...pipeline, selected, branch}]
  const [files, setFiles] = useState([]);       // [{file, path}]
  const [message, setMessage] = useState(`Fix ${m.key}: ${m.title}`);
  const [commitOut, setCommitOut] = useState(null);
  const [f, setF] = useState({
    assignedTo: m.createdByEmail || m.createdBy || '', state: 'Fixed', managementStatus: 'Green', eta: new Date().toLocaleDateString('en-CA'), // today = the date the bug is fixed
    comment: `Fixed in commit(s) linked to this bug. Changes: <summary>. Ready for retest.`,
  });
  const [updOut, setUpdOut] = useState(null);
  const [ok1, setOk1] = useState(false);
  const [ok2, setOk2] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const run = async (name, fn) => { setBusy(name); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(''); };

  const loadPipes = () => run('pipes', async () => {
    const r = await api.adoPipelines(task.id, pat);
    setPipes(r.pipelines.map((p) => ({ ...p, selected: !!p.suggested })));
  });

  const commitForm = (dryRun) => {
    const fd = new FormData();
    fd.append('pat', pat); fd.append('message', message); fd.append('dryRun', dryRun);
    fd.append('targets', JSON.stringify(pipes.filter((p) => p.selected).map(({ repoId, repoName, branch }) => ({ repoId, repoName, branch }))));
    fd.append('paths', JSON.stringify(files.map((x) => x.path)));
    files.forEach((x) => fd.append('files', x.file));
    return fd;
  };
  const commit = (dryRun) => run('commit', async () => setCommitOut(await api.adoCommit(task.id, commitForm(dryRun))));
  const update = (dryRun) => run('update', async () => setUpdOut(await api.adoUpdate(task.id, { pat, ...f, dryRun })));

  return (
    <div className="finish">
      <h3>Close out {m.system} #{m.key}</h3>
      <label>Azure PAT <small>(Work Items R/W, Code R/W, Build R — used for these calls only, never stored)</small>
        <input type="password" value={pat} onChange={(e) => setPat(e.target.value)} autoComplete="off" /></label>
      {err && <div className="error">{err}</div>}

      <h4>1. Commit the fix to each pipeline's branch</h4>
      <p className="hint">Only pipelines matching the bug's area are pre-selected — tick any others deliberately.</p>
      <button type="button" onClick={loadPipes} disabled={(!pat && !defaultPat) || busy}>{busy === 'pipes' ? 'Loading…' : 'Load pipelines'}</button>
      {pipes.length > 0 && (
        <table className="grid mini">
          <thead><tr><th></th><th>Pipeline</th><th>Repo</th><th>Branch</th></tr></thead>
          <tbody>{pipes.map((p, i) => (
            <tr key={p.id}>
              <td><input type="checkbox" checked={p.selected} onChange={(e) => setPipes(pipes.map((x, j) => (j === i ? { ...x, selected: e.target.checked } : x)))} /></td>
              <td>{p.name}</td><td>{p.repoName}</td>
              <td><input value={p.branch} onChange={(e) => setPipes(pipes.map((x, j) => (j === i ? { ...x, branch: e.target.value } : x)))} /></td>
            </tr>))}</tbody>
        </table>
      )}
      <label>Fixed files <small>(set the path of each file inside the repo)</small>
        <input type="file" multiple onChange={(e) => setFiles([...files, ...[...e.target.files].map((file) => ({ file, path: file.name }))])} /></label>
      {files.map((x, i) => (
        <div key={i} className="filerow"><input value={x.path} onChange={(e) => setFiles(files.map((y, j) => (j === i ? { ...y, path: e.target.value } : y)))} />
          <button type="button" className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>remove</button></div>))}
      <label>Commit message <input value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      <div className="row">
        <button type="button" onClick={() => commit(true)} disabled={busy}>Preview</button>
        <label className="radio"><input type="checkbox" checked={ok1} onChange={(e) => setOk1(e.target.checked)} /> I confirm: push to the selected branches</label>
        <button type="button" className="primary" onClick={() => commit(false)} disabled={!ok1 || busy}>Commit</button>
      </div>
      {commitOut && <pre className="out">{JSON.stringify(commitOut, null, 2)}</pre>}

      <h4>2. Update the ADO bug</h4>
      <div className="fields">
        <label>Assigned to <small>(bug creator{m.createdBy ? `: ${m.createdBy}` : ''})</small> <input value={f.assignedTo} onChange={(e) => setF({ ...f, assignedTo: e.target.value })} /></label>
        <label>State <input list="states" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} />
          <datalist id="states"><option>Active</option><option>Fixed</option><option>Resolved</option><option>Reopen</option><option>Closed</option></datalist></label>
        <label>Management status <input list="mstat" value={f.managementStatus} onChange={(e) => setF({ ...f, managementStatus: e.target.value })} />
          <datalist id="mstat"><option>Red</option><option>Yellow</option><option>Green</option></datalist></label>
        <label>ETA <small>(date fixed)</small> <input type="date" value={f.eta} onChange={(e) => setF({ ...f, eta: e.target.value })} /></label>
      </div>
      <label>Comment (added to Discussion) <textarea rows={3} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></label>
      <div className="row">
        <button type="button" onClick={() => update(true)} disabled={(!pat && !defaultPat) || busy}>Preview</button>
        <label className="radio"><input type="checkbox" checked={ok2} onChange={(e) => setOk2(e.target.checked)} /> I confirm: update bug #{m.key} in ADO</label>
        <button type="button" className="primary" onClick={() => update(false)} disabled={!ok2 || (!pat && !defaultPat) || busy}>Update bug</button>
      </div>
      {updOut && <pre className="out">{JSON.stringify(updOut, null, 2)}</pre>}
    </div>
  );
}
