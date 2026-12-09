import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { SKILLS, URL_RULES, EXT_RULES, skillForFile, classifyUrl } from './skills.js';
import { readFileBySkill } from './readers.js';
import { adoRoutes } from './ado-write.js';
import { taskRoutes } from './ado-tasks.js';
import { getSettings, saveSettings, resolvePat } from './settings.js';
import { basic } from './tickets.js';
import { analyze } from './analyzer.js';
import { fetchAzureRepo, fetchLink } from './azure.js';
import { parseWorkItemUrl, parseHelixUrl, fetchWorkItem, fetchHelix, ticketToText } from './tickets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.join(__dirname, 'workspace');
const app = express();
// Only the local UI may read responses (settings contain the saved PAT)
app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:4000', 'http://127.0.0.1:5173'] }));
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 300 } });

async function readUpload(f) {
  const name = Buffer.from(f.originalname, 'latin1').toString('utf8');
  const skill = skillForFile(name);
  const r = await readFileBySkill(skill, name, f.buffer);
  return { name, text: r.text || '', size: f.size, origin: 'upload', skill, skipped: r.skipped };
}

// One request does everything: collects sources, scans, stores. The PAT lives only in this request.
app.post('/api/scan', upload.array('files'), async (req, res) => {
  const warnings = [];
  try {
    let { name, projectType, repoUrl } = req.body;
    const pat = resolvePat(req.body.pat);
    if (!['new', 'existing'].includes(projectType)) return res.status(400).json({ error: 'Choose new or existing project.' });
    let links = [];
    try { links = JSON.parse(req.body.links || '[]'); } catch { /* ignore */ }
    if (projectType === 'existing' && !repoUrl?.trim()) return res.status(400).json({ error: 'Azure repo link is required for an existing project.' });
    if (projectType === 'existing' && !pat?.trim()) return res.status(400).json({ error: 'PAT is required for an existing project.' });

    const sources = [];
    const dbSources = [];
    for (const f of req.files || []) {
      const s = await readUpload(f).catch((e) => { warnings.push(`Could not read ${f.originalname}: ${e.message}`); dbSources.push({ kind: 'upload', name: f.originalname, size: f.size, skill: skillForFile(f.originalname), status: 'failed', note: e.message }); return null; });
      if (!s) continue;
      if (s.skipped) warnings.push(`${s.name}: ${s.skipped}`);
      else sources.push(s);
      dbSources.push({ kind: 'upload', name: s.name, size: s.size, skill: s.skill, status: s.skipped ? 'skipped' : 'read', note: s.skipped || '' });
    }
    if (repoUrl?.trim()) {
      const files = await fetchAzureRepo(repoUrl.trim(), pat?.trim(), warnings);
      sources.push(...files);
      dbSources.push({ kind: 'azure-repo', name: repoUrl.trim(), size: files.length, skill: 'web-crawl', status: 'read', note: `ADO repo · ${files.length} files` });
    }
    for (const l of links.filter((x) => x && x.trim())) {
      const url = l.trim();
      if (parseWorkItemUrl(url) || parseHelixUrl(url)) {
        try {
          const t = parseWorkItemUrl(url)
            ? await fetchWorkItem(url, pat?.trim())
            : await fetchHelix(url, { username: req.body.helixUser, password: req.body.helixPass, restUrl: req.body.helixRestUrl, token: req.body.helixToken });
          const text = ticketToText(t);
          sources.push({ name: `${t.system} #${t.key}`, text, size: text.length, origin: 'ticket', ticket: t });
          dbSources.push({ kind: 'ticket', name: `${t.system} #${t.key}: ${t.title}`, size: text.length, skill: 'web-crawl', status: 'read', note: classifyUrl(url).label });
        } catch (e) { warnings.push(`Ticket ${url}: ${e.message}`); dbSources.push({ kind: 'ticket', name: url, size: 0, skill: 'web-crawl', status: 'failed', note: e.message }); }
        continue;
      }
      const s = await fetchLink(url, pat?.trim(), warnings);
      if (s) sources.push(s);
      dbSources.push({ kind: 'link', name: l.trim(), size: s?.size || 0, skill: 'web-crawl', status: s ? 'read' : 'failed', note: classifyUrl(url).label });
    }
    if (!sources.length) return res.status(400).json({ error: 'Nothing to scan — add files, Azure links or a repo.', warnings });

    // No name entered: derive one from the repo, the first ticket, or the first file
    const repoName = (repoUrl || '').split('_git/')[1]?.split(/[?#/]/)[0];
    const firstTicket = sources.find((s) => s.ticket)?.ticket;
    name = name?.trim()
      || (repoName && decodeURIComponent(repoName))
      || (firstTicket && `${firstTicket.system} ${firstTicket.key}`)
      || sources[0].name.split('.').slice(0, -1).join('.') || sources[0].name || 'Untitled';
    const result = analyze({ name: name.trim(), type: projectType, repoUrl: repoUrl?.trim(), sources, warnings });

    const tx = db.transaction(() => {
      const pid = db.prepare('INSERT INTO projects (name,type,repo_url,summary) VALUES (?,?,?,?)')
        .run(name.trim(), projectType, repoUrl?.trim() || null, result.summary).lastInsertRowid;
      const si = db.prepare('INSERT INTO sources (project_id,kind,name,size,skill,status,note) VALUES (?,?,?,?,?,?,?)');
      dbSources.forEach((s) => si.run(pid, s.kind, s.name, s.size, s.skill || null, s.status || 'read', s.note || null));
      const ti = db.prepare('INSERT INTO tasks (project_id,title,details,category,priority,estimate_hrs,source,meta,kind) VALUES (?,?,?,?,?,?,?,?,?)');
      result.tasks.forEach((t) => ti.run(pid, t.title, t.details, t.category, t.priority, t.estimate_hrs, t.source, t.meta ? JSON.stringify(t.meta) : null, t.kind || 'task'));
      return pid;
    });
    const pid = Number(tx());

    const dir = path.join(WORKSPACE, `${pid}-${name.trim().replace(/[^\w-]+/g, '_')}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'PROJECT_ANALYSIS.md'), result.analysisMd);
    fs.writeFileSync(path.join(dir, 'TASKS.md'), result.tasksMd);

    res.json({ projectId: pid, warnings });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message, warnings });
  }
});

// Which skill reads which input (the UI uses this to label files and links)
app.get('/api/skills', (_req, res) => res.json({ skills: SKILLS, urlRules: URL_RULES, extRules: EXT_RULES }));

app.get('/api/projects', (_req, res) =>
  res.json(db.prepare('SELECT id,name,type,summary,created_at FROM projects ORDER BY id DESC').all()));

app.get('/api/projects/:id', (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id=?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Not found' });
  const tasks = db.prepare('SELECT * FROM tasks WHERE project_id=? ORDER BY id').all(req.params.id);
  const sources = db.prepare('SELECT * FROM sources WHERE project_id=?').all(req.params.id);
  res.json({ project, tasks, sources });
});

app.delete('/api/projects/:id', (req, res) => {
  db.prepare('DELETE FROM projects WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

app.patch('/api/tasks/:id', (req, res) => {
  const { done, planned_date } = req.body;
  if (done !== undefined) db.prepare('UPDATE tasks SET done=? WHERE id=?').run(done ? 1 : 0, req.params.id);
  if (planned_date !== undefined) db.prepare('UPDATE tasks SET planned_date=? WHERE id=?').run(planned_date || null, req.params.id);
  res.json(db.prepare('SELECT * FROM tasks WHERE id=?').get(req.params.id));
});

// Plan / unplan many tasks at once
app.post('/api/tasks/bulk', (req, res) => {
  const { ids = [], planned_date = null } = req.body;
  const st = db.prepare('UPDATE tasks SET planned_date=? WHERE id=?');
  db.transaction(() => ids.forEach((id) => st.run(planned_date, id)))();
  res.json({ ok: true });
});

app.get('/api/projects/:id/md/:file', (req, res) => {
  const p = db.prepare('SELECT name FROM projects WHERE id=?').get(req.params.id);
  const file = { analysis: 'PROJECT_ANALYSIS.md', tasks: 'TASKS.md' }[req.params.file];
  if (!p || !file) return res.status(404).end();
  const fp = path.join(WORKSPACE, `${req.params.id}-${p.name.replace(/[^\w-]+/g, '_')}`, file);
  if (!fs.existsSync(fp)) return res.status(404).end();
  res.type('text/markdown').send(fs.readFileSync(fp, 'utf8'));
});

// JSON requests without a PAT use the stored one
app.use('/api', (req, _res, next) => {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body) && ['', '__saved__', undefined].includes(req.body.pat)) {
    const p = getSettings().pat;
    if (p) req.body.pat = p;
  }
  next();
});

app.get('/api/settings', (_req, res) => {
  const s = getSettings();
  res.json({ adoBaseUrl: s.adoBaseUrl || '', hasPat: !!s.pat, patHint: s.pat ? '…' + s.pat.slice(-4) : '', pat: s.pat || '' });
});
app.put('/api/settings', (req, res) => {
  const { adoBaseUrl, pat, clearPat } = req.body;
  const patch = {};
  if (adoBaseUrl !== undefined) patch.adoBaseUrl = String(adoBaseUrl).trim().replace(/[/]+$/, '');
  if (pat) patch.pat = pat.trim();
  if (clearPat) patch.pat = '';
  const s = saveSettings(patch);
  res.json({ adoBaseUrl: s.adoBaseUrl || '', hasPat: !!s.pat, patHint: s.pat ? '…' + s.pat.slice(-4) : '', pat: s.pat || '' });
});
// Projects in the configured ADO organization (for the project picker)
app.get('/api/ado-projects', async (_req, res) => {
  try {
    const s = getSettings();
    if (!s.adoBaseUrl || !s.pat) return res.json({ projects: [] });
    const r = await fetch(`${s.adoBaseUrl}/_apis/projects?api-version=7.1&$top=200`, { headers: basic(s.pat) });
    if (!r.ok) return res.status(400).json({ error: `Azure DevOps returned ${r.status} while listing projects.` });
    res.json({ projects: ((await r.json()).value || []).map((p) => p.name).sort() });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// Repos of an ADO project (with default branch) and the branches of a repo — uses the saved base URL + PAT
const stored = (res) => {
  const s = getSettings();
  if (!s.adoBaseUrl || !s.pat) { res.status(400).json({ error: 'Save the ADO base URL and PAT first.' }); return null; }
  return s;
};
app.get('/api/ado-repos', async (req, res) => {
  try {
    const s = stored(res); if (!s) return;
    const r = await fetch(`${s.adoBaseUrl}/${encodeURIComponent(req.query.project)}/_apis/git/repositories?api-version=7.1`, { headers: basic(s.pat) });
    if (!r.ok) return res.status(400).json({ error: `Azure DevOps returned ${r.status} while listing repos.` });
    res.json({ repos: ((await r.json()).value || []).filter((x) => !x.isDisabled)
      .map((x) => ({ id: x.id, name: x.name, url: x.webUrl, defaultBranch: (x.defaultBranch || '').replace('refs/heads/', '') }))
      .sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/api/ado-branches', async (req, res) => {
  try {
    const s = stored(res); if (!s) return;
    const r = await fetch(`${s.adoBaseUrl}/${encodeURIComponent(req.query.project)}/_apis/git/repositories/${encodeURIComponent(req.query.repoId)}/refs?filter=heads/&api-version=7.1`, { headers: basic(s.pat) });
    if (!r.ok) return res.status(400).json({ error: `Azure DevOps returned ${r.status} while listing branches.` });
    res.json({ branches: ((await r.json()).value || []).map((x) => x.name.replace('refs/heads/', '')).sort() });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.use('/api/ado', adoRoutes(upload));
app.use('/api', taskRoutes());

// Serve the built client in production
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
