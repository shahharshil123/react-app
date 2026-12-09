import { useState } from 'react';
import DropZone from './DropZone.jsx';
import SkillBadge, { SkillSummary, fileSkillId, urlRuleOf } from './SkillBadge.jsx';
import RepoPicker from './RepoPicker.jsx';

export default function ProjectForm({ onScan, busy, hasPat, adoProject, rules }) {
  const [type, setType] = useState('new');
  const [repoUrl, setRepoUrl] = useState('');
  const [manual, setManual] = useState(false);
    const [files, setFiles] = useState([]);
  const [linkText, setLinkText] = useState('');
  const [helix, setHelix] = useState({ user: '', pass: '', rest: '', token: '' });
  const [error, setError] = useState('');

  const links = linkText.split(/\s+/).filter(Boolean);
  const hasHelix = links.some((l) => /\.onbmc\.com/i.test(l));
  const hasAdoTicket = links.some((l) => /_workitems\/edit\/\d+/i.test(l));

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (type === 'existing' && !repoUrl.trim()) return setError('Select a repository (or enter its URL).');
    if (!hasPat && (type === 'existing' || hasAdoTicket)) return setError('Save your Azure PAT at the top of the page first.');
    if (type === 'new' && !files.length && !links.length) return setError('Upload requirement files or paste at least one link.');
    if (hasHelix && !helix.token && (!helix.user || !helix.pass)) return setError('Enter your Helix username and password to read Helix tickets.');
    const fd = new FormData();
    fd.append('name', ''); // the server derives a name from the repo / ticket / file
    fd.append('projectType', type);
    fd.append('repoUrl', type === 'existing' ? repoUrl : '');
    fd.append('pat', ''); // the server uses the saved PAT
    fd.append('links', JSON.stringify(links));
    fd.append('helixUser', helix.user);
    fd.append('helixPass', helix.pass);
    fd.append('helixRestUrl', helix.rest);
    fd.append('helixToken', helix.token);
    files.forEach((f) => fd.append('files', f));
    onScan(fd);
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>1. Project</h2>

      <fieldset>
        <legend>Is this a new or an existing project?</legend>
        <label className="radio"><input type="radio" name="type" checked={type === 'new'} onChange={() => setType('new')} /> New project</label>
        <label className="radio"><input type="radio" name="type" checked={type === 'existing'} onChange={() => setType('existing')} /> Existing project</label>
      </fieldset>

      {type === 'existing' ? (
        <>
          {manual ? (
            <label>
              Azure DevOps repo link <small>(<button type="button" className="link" onClick={() => setManual(false)}>pick from project instead</button>)</small>
              <input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://dev.azure.com/org/project/_git/repo" />
            </label>
          ) : (
            <>
              <RepoPicker project={adoProject} hasPat={hasPat}
                onChange={({ url, branch }) => setRepoUrl(url ? `${url}${branch ? `?version=GB${encodeURIComponent(branch)}` : ''}` : '')} />
              <small><button type="button" className="link" onClick={() => setManual(true)}>Enter a repo URL manually</button></small>
            </>
          )}
        </>
      ) : (
        <p className="hint">Upload the requirement files below (docs, specs, user stories).</p>
      )}

      <h2>2. Sources</h2>
      <DropZone files={files} onChange={setFiles} rules={rules} />
      <label>
        Paste ADO bug / Helix ticket / Azure links <small>(one per line)</small>
        <textarea rows={3} value={linkText} onChange={(e) => setLinkText(e.target.value)} placeholder={"https://dev.azure.com/Org/Project/_workitems/edit/16526 https://tenant-smartit.onbmc.com/smartit/app/#/incidentPV/AGG..."} />
      </label>
      {links.length > 0 && rules && (
        <ul className="filelist">
          {links.map((l, i) => (
            <li key={i}><span title={l}>{l}</span><SkillBadge rules={rules} id="web-crawl" extra={urlRuleOf(rules, l)?.label} /></li>
          ))}
        </ul>
      )}

      {hasHelix && (
        <fieldset className="col">
          <legend>Helix login <small>(used for this scan only, never stored)</small></legend>
          <input placeholder="Helix username" value={helix.user} onChange={(e) => setHelix({ ...helix, user: e.target.value })} autoComplete="off" />
          <input type="password" placeholder="Helix password" value={helix.pass} onChange={(e) => setHelix({ ...helix, pass: e.target.value })} autoComplete="off" />
          <input type="password" placeholder="…or an AR-JWT token (for SSO tenants; replaces username/password)" value={helix.token} onChange={(e) => setHelix({ ...helix, token: e.target.value })} autoComplete="off" />
          <input placeholder="Helix REST URL (optional, e.g. https://tenant-restapi.onbmc.com)" value={helix.rest} onChange={(e) => setHelix({ ...helix, rest: e.target.value })} />
        </fieldset>
      )}
      {rules && <SkillSummary rules={rules} ids={[...files.map((x) => fileSkillId(rules, x.name)), ...links.map(() => 'web-crawl'), ...(type === 'existing' && repoUrl ? ['web-crawl'] : [])]} />}
      {error && <div className="error">{error}</div>}
      <button className="primary" disabled={busy}>{busy ? 'Scanning…' : 'Scan & Generate Tasks'}</button>
    </form>
  );
}
