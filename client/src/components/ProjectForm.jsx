import { useState } from 'react';
import DropZone from './DropZone.jsx';

export default function ProjectForm({ onScan, busy }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('new');
  const [repoUrl, setRepoUrl] = useState('');
  const [pat, setPat] = useState('');
  const [files, setFiles] = useState([]);
  const [linkText, setLinkText] = useState('');
  const [error, setError] = useState('');

  const links = linkText.split(/\s+/).filter(Boolean);

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Please enter a project name.');
    if (type === 'existing' && (!repoUrl.trim() || !pat.trim())) return setError('Existing project needs an Azure repo link and a PAT.');
    if (type === 'new' && !files.length && !links.length) return setError('Upload requirement files or paste at least one link.');
    const fd = new FormData();
    fd.append('name', name);
    fd.append('projectType', type);
    fd.append('repoUrl', type === 'existing' ? repoUrl : '');
    fd.append('pat', pat);
    fd.append('links', JSON.stringify(links));
    files.forEach((f) => fd.append('files', f));
    onScan(fd);
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>1. Project</h2>
      <label>
        Project name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Customer Portal" />
      </label>

      <fieldset>
        <legend>Is this a new or an existing project?</legend>
        <label className="radio"><input type="radio" name="type" checked={type === 'new'} onChange={() => setType('new')} /> New project</label>
        <label className="radio"><input type="radio" name="type" checked={type === 'existing'} onChange={() => setType('existing')} /> Existing project</label>
      </fieldset>

      {type === 'existing' ? (
        <>
          <label>
            Azure DevOps repo link
            <input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://dev.azure.com/org/project/_git/repo" />
          </label>
          <label>
            Personal Access Token (PAT) <small>— needs Code (Read) scope; used for this scan only, never stored</small>
            <input type="password" value={pat} onChange={(e) => setPat(e.target.value)} autoComplete="off" />
          </label>
        </>
      ) : (
        <p className="hint">Upload the requirement files below (docs, specs, user stories).</p>
      )}

      <h2>2. Sources</h2>
      <DropZone files={files} onChange={setFiles} />
      <label>
        Paste Azure links <small>(wiki pages, work items, files — one per line)</small>
        <textarea rows={3} value={linkText} onChange={(e) => setLinkText(e.target.value)} placeholder="https://dev.azure.com/..." />
      </label>
      {type === 'new' && links.length > 0 && (
        <label>
          PAT for Azure links <small>(optional)</small>
          <input type="password" value={pat} onChange={(e) => setPat(e.target.value)} autoComplete="off" />
        </label>
      )}

      {error && <div className="error">{error}</div>}
      <button className="primary" disabled={busy}>{busy ? 'Scanning…' : 'Scan & Generate Tasks'}</button>
    </form>
  );
}
