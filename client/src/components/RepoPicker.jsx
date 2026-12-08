import { useEffect, useState } from 'react';
import * as api from '../api.js';

// Repo + branch dropdowns for the selected ADO project. Reports { url, branch } (url is the repo's web URL).
export default function RepoPicker({ project, hasPat, onChange }) {
  const [repos, setRepos] = useState([]);
  const [repoId, setRepoId] = useState('');
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setRepos([]); setRepoId(''); setBranches([]); setBranch(''); setErr(''); onChange({ url: '', branch: '' });
    if (!project || !hasPat) return;
    setLoading(true);
    api.adoRepos(project).then((r) => setRepos(r.repos)).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [project, hasPat]); // eslint-disable-line

  const pickRepo = (id) => {
    setRepoId(id); setBranches([]); setBranch(''); setErr('');
    const repo = repos.find((r) => r.id === id);
    if (!repo) return onChange({ url: '', branch: '' });
    onChange({ url: repo.url, branch: repo.defaultBranch });
    setBranch(repo.defaultBranch);
    api.adoBranches(project, id).then((r) => setBranches(r.branches)).catch((e) => setErr(e.message));
  };
  const pickBranch = (b) => { setBranch(b); onChange({ url: repos.find((r) => r.id === repoId)?.url || '', branch: b }); };
  const repo = repos.find((r) => r.id === repoId);

  if (!project) return <div className="warn">Select an ADO project at the top of the page to list its repositories.</div>;
  return (
    <>
      <div className="fields">
        <label>Repository <small>{loading ? 'loading…' : `${repos.length} in ${project}`}</small>
          <select value={repoId} onChange={(e) => pickRepo(e.target.value)}>
            <option value="">— select repository —</option>
            {repos.map((r) => <option key={r.id} value={r.id}>{r.name} — {r.url}</option>)}
          </select></label>
        <label>Branch <small>{branches.length ? `${branches.length} branches` : ''}</small>
          <select value={branch} onChange={(e) => pickBranch(e.target.value)} disabled={!repoId}>
            {branch && !branches.includes(branch) && <option>{branch}</option>}
            {branches.map((b) => <option key={b}>{b}</option>)}
          </select></label>
      </div>
      {repo && <small>URL: <a href={repo.url} target="_blank" rel="noreferrer">{repo.url}</a> · default branch: {repo.defaultBranch || '—'}</small>}
      {err && <div className="error">{err}</div>}
    </>
  );
}
