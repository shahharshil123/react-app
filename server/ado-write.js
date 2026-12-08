// Write-back to Azure DevOps: update a bug, list pipelines, push a commit to each pipeline's branch.
// Every route supports dryRun=true so the UI can show exactly what will happen before anything is changed.
import express from 'express';
import db from './db.js';
import { basic } from './tickets.js';
import { resolvePat } from './settings.js';

const enc = encodeURIComponent;
export const root = (org, project) => `https://dev.azure.com/${enc(org)}/${enc(project)}`;

export async function ado(url, pat, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...basic(pat), ...(opts.headers || {}) } });
  if (r.status === 401 || r.status === 203) throw new Error('Azure DevOps rejected the PAT (401) — check its scopes.');
  if (!r.ok) throw new Error(`Azure DevOps ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json();
}

const meta = (taskId) => {
  const t = db.prepare('SELECT meta FROM tasks WHERE id=?').get(taskId);
  const m = t?.meta ? JSON.parse(t.meta) : null;
  if (!m || m.system !== 'ADO') throw new Error('This task is not an ADO work item.');
  return m;
};

// Display name -> reference name (custom fields like "Management Status" / "ETA" have org-specific ref names)
async function resolveFields(org, project, pat, names) {
  const all = (await ado(`${root(org, project)}/_apis/wit/fields?api-version=7.1`, pat)).value || [];
  const out = {};
  for (const n of names) {
    const f = all.find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (!f) throw new Error(`Field "${n}" was not found in this project.`);
    out[n] = f.referenceName;
  }
  return out;
}

export function adoRoutes(upload) {
  const r = express.Router();
  const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ error: e.message }));

  // ----- update the bug -----
  r.post('/tasks/:id/update', wrap(async (req, res) => {
    const m = meta(req.params.id);
    const { pat, assignedTo, managementStatus, comment, dryRun } = req.body;
    // Defaults: state "Fixed", ETA = the day the bug is fixed (today)
    const state = req.body.state || 'Fixed';
    const eta = req.body.eta || new Date().toISOString().slice(0, 10);
    if (!pat) throw new Error('PAT is required (Work Items: Read & Write).');
    const ops = [];
    const add = (path, value) => ops.push({ op: 'add', path: `/fields/${path}`, value });
    // Default: hand the bug back to the person who created it
    const assignee = assignedTo || m.createdByEmail || m.createdBy;
    if (assignee) add('System.AssignedTo', assignee);
    if (state) add('System.State', state);
    if (managementStatus || eta) {
      const f = await resolveFields(m.org, m.project, pat, [managementStatus && 'Management Status', eta && 'ETA'].filter(Boolean));
      if (managementStatus) add(f['Management Status'], managementStatus);
      if (eta) add(f.ETA, eta);
    }
    if (comment) add('System.History', comment.replace(/\n/g, '<br>')); // shows up in Discussion
    if (!ops.length) throw new Error('Nothing to update.');
    if (dryRun) return res.json({ dryRun: true, workItem: m.key, ops });
    await ado(`${root(m.org, m.project)}/_apis/wit/workitems/${m.key}?api-version=7.1`, pat, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify(ops),
    });
    res.json({ ok: true, workItem: m.key, ops });
  }));

  // ----- pipelines (each with the repo + branch it builds) -----
  r.post('/tasks/:id/pipelines', wrap(async (req, res) => {
    const m = meta(req.params.id);
    const { pat } = req.body;
    if (!pat) throw new Error('PAT is required (Build: Read, Code: Read).');
    const defs = (await ado(`${root(m.org, m.project)}/_apis/build/definitions?api-version=7.1&$top=200&includeAllProperties=true`, pat)).value || [];
    // Suggest only pipelines whose name/repo matches the bug's area (e.g. MyClopay\Pricing) — never all by default
    const key = (m.area || '').split('\\').pop().toLowerCase();
    const out = [];
    for (const d of defs) {
      const repo = d.repository || {};
      if (repo.type !== 'TfsGit') continue; // only Azure Repos can be pushed to through this API
      out.push({
        suggested: !!key && key !== m.project.toLowerCase() && `${d.name} ${repo.name}`.toLowerCase().includes(key),
        id: d.id, name: d.name, repoId: repo.id, repoName: repo.name,
        branch: (repo.defaultBranch || 'refs/heads/main').replace('refs/heads/', ''),
      });
    }
    res.json({ project: m.project, pipelines: out });
  }));

  // ----- commit changed files to the selected repo/branch targets -----
  r.post('/tasks/:id/commit', upload.array('files'), wrap(async (req, res) => {
    const m = meta(req.params.id);
    const { message } = req.body;
    const pat = resolvePat(req.body.pat);
    const dryRun = req.body.dryRun === 'true';
    const targets = JSON.parse(req.body.targets || '[]'); // [{repoId, repoName, branch}]
    const paths = JSON.parse(req.body.paths || '[]');     // repo path for each uploaded file, same order
    const files = req.files || [];
    if (!pat) throw new Error('PAT is required (Code: Read & Write).');
    if (!targets.length) throw new Error('Select at least one pipeline/branch.');
    if (!files.length) throw new Error('Add the fixed files to commit.');
    const seen = new Set();
    const uniq = targets.filter((t) => !seen.has(t.repoId + t.branch) && seen.add(t.repoId + t.branch));
    const msg = `${message || `Fix ${m.key}`}\n\nRelated work items: #${m.key}`;
    const plan = uniq.map((t) => ({ repo: t.repoName, branch: t.branch, files: paths.map((p) => p.replace(/^\/?/, '/')) }));
    if (dryRun) return res.json({ dryRun: true, plan, message: msg });

    const results = [];
    for (const t of uniq) {
      try {
        const base = `${root(m.org, m.project)}/_apis/git/repositories/${enc(t.repoId)}`;
        const refs = (await ado(`${base}/refs?filter=heads/${enc(t.branch)}&api-version=7.1`, pat)).value || [];
        const ref = refs.find((x) => x.name === `refs/heads/${t.branch}`);
        if (!ref) throw new Error(`Branch ${t.branch} not found.`);
        const changes = [];
        for (let i = 0; i < files.length; i++) {
          const p = paths[i].replace(/^\/?/, '/');
          const exists = await fetch(`${base}/items?path=${enc(p)}&versionDescriptor.version=${enc(t.branch)}&versionDescriptor.versionType=branch&api-version=7.1`, { headers: basic(pat) }).then((x) => x.ok);
          changes.push({ changeType: exists ? 'edit' : 'add', item: { path: p }, newContent: { content: files[i].buffer.toString('base64'), contentType: 'base64encoded' } });
        }
        await ado(`${base}/pushes?api-version=7.1`, pat, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refUpdates: [{ name: ref.name, oldObjectId: ref.objectId }], commits: [{ comment: msg, changes }] }),
        });
        results.push({ repo: t.repoName, branch: t.branch, ok: true });
      } catch (e) { results.push({ repo: t.repoName, branch: t.branch, ok: false, error: e.message }); }
    }
    res.json({ results });
  }));

  return r;
}
