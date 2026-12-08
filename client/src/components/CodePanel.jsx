import { useState } from 'react';
import * as api from '../api.js';
import RepoPicker from './RepoPicker.jsx';

// Implement one task in a repo (Azure repo or local path):
// propose -> review -> push to a branch -> update the ADO task.
export default function CodePanel({ task, shared, isBug = false, onApplied }) {
  const { pat, adoUrl, project, hasPat } = shared;
  const [repoType, setRepoType] = useState('azure');
  const [repoUrl, setRepoUrl] = useState('');
  const [localPath, setLocalPath] = useState('');
  const [baseBranch, setBaseBranch] = useState('main');
  const [branch, setBranch] = useState(isBug ? `bugfix/ado-${JSON.parse(task.meta || '{}').key || task.id}` : `feature/${task.ado_id ? 'ado-' + task.ado_id : 'task-' + task.id}`);
  const [instructions, setInstructions] = useState('');
  const [proposal, setProposal] = useState(null);
  const [newState, setNewState] = useState('Resolved');
  const [ok, setOk] = useState(false);
  const [out, setOut] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const repo = repoType === 'local' ? { type: 'local', path: localPath } : { type: 'azure', url: repoUrl, branch: baseBranch };
  const run = async (name, fn) => { setBusy(name); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(''); };

  const propose = () => run('p', async () => { setOut(null); setOk(false); setProposal(await api.codePropose(task.id, { repo, pat, instructions })); });
  const apply = (dryRun) => run('a', async () => {
    const r = await api.codeApply(task.id, {
    repo, pat, branch, baseBranch, changes: proposal.changes, adoProjectUrl: isBug ? '' : adoUrl, newState: isBug ? '' : newState, dryRun,
    });
    setOut(r);
    if (!dryRun && r.ok && onApplied) onApplied({ changes: proposal.changes, branch }); // lets the Update ADO bug card promote these files
  });

  return (
    <div className="finish">
      <h3>{isBug ? 'Implement fix' : 'Implement this task'}</h3>
      {isBug && <p className="hint">Claude reads the bug (description, repro steps, comments) and the repo, proposes a fix for you to review, then pushes it to a bug-fix branch. Afterwards use <b>Close out</b> below to set State, assignee, ETA and the comment.</p>}
      <fieldset>
        <legend>Repo</legend>
        <label className="radio"><input type="radio" checked={repoType === 'azure'} onChange={() => setRepoType('azure')} /> Azure repo</label>
        <label className="radio"><input type="radio" checked={repoType === 'local'} onChange={() => setRepoType('local')} /> Local path</label>
      </fieldset>
      {repoType === 'azure'
        ? (<>
            <RepoPicker project={project} hasPat={hasPat} onChange={({ url, branch }) => { setRepoUrl(url); if (branch) setBaseBranch(branch); }} />
            {!project && <label>Azure repo URL <input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://dev.azure.com/Org/Project/_git/Repo" /></label>}
          </>)
        : <label>Local repo path <input value={localPath} onChange={(e) => setLocalPath(e.target.value)} placeholder="D:\code\my-repo" /></label>}
      <div className="fields">
        <label>Base branch <input value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} /></label>
        <label>Push to branch <input value={branch} onChange={(e) => setBranch(e.target.value)} /></label>
        {!isBug && <label>ADO state after push <input value={newState} onChange={(e) => setNewState(e.target.value)} /></label>}
      </div>
      <label>Extra instructions <small>(optional)</small>
        <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </label>
      <button type="button" onClick={propose} disabled={busy}>{busy === 'p' ? 'Generating…' : 'Propose code changes'}</button>
      {err && <div className="error">{err}</div>}

      {proposal && (
        <>
          <p><strong>Summary:</strong> {proposal.summary}</p>
          {proposal.changes.map((c) => (
            <details key={c.path}>
              <summary>{c.before == null ? 'NEW' : 'EDIT'} · {c.path}</summary>
              <div className="diff">
                {c.before != null && <div><b>Before</b><pre>{c.before}</pre></div>}
                <div><b>After</b><pre>{c.content}</pre></div>
              </div>
            </details>
          ))}
          <div className="row">
            <button type="button" onClick={() => apply(true)} disabled={busy}>Preview push</button>
            <label className="radio">
              <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I reviewed the changes: push to <b>{branch}</b>{!isBug && task.ado_id ? ` and update ADO #${task.ado_id}` : ''}
            </label>
            <button type="button" className="primary" onClick={() => apply(false)} disabled={!ok || busy}>{busy === 'a' ? 'Pushing…' : 'Apply & push'}</button>
          </div>
        </>
      )}
      {out && <pre className="out">{JSON.stringify(out, null, 2)}</pre>}
    </div>
  );
}
