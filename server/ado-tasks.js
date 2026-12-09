// Requirements -> ADO tasks -> back into the app -> code changes pushed to a branch.
// Every outward action (create work items, push code, update ADO) supports dryRun so the UI can preview first.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import db from './db.js';
import { ado, root } from './ado-write.js';
import { basic, stripHtml, parseWorkItemUrl, parseHelixUrl, fetchWorkItem, fetchHelix, ticketToText } from './tickets.js';
import { fetchAzureRepo, parseAzureRepoUrl, fetchLink } from './azure.js';

const enc = encodeURIComponent;
const ZERO = '0'.repeat(40);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function parseProjectUrl(url) {
  const m = String(url || '').match(/dev\.azure\.com\/([^/]+)\/([^/?#]+)/i);
  if (!m) throw new Error('ADO project URL must look like https://dev.azure.com/{org}/{project}');
  return { org: decodeURIComponent(m[1]), project: decodeURIComponent(m[2]) };
}
const workItemUrl = (p, id) => `https://dev.azure.com/${enc(p.org)}/${enc(p.project)}/_workitems/edit/${id}`;
const PRIORITY = { High: 1, Medium: 2, Low: 3 };

// ---------- code context + LLM ----------
const SKIP = /(^|\/)(node_modules|\.git|dist|build|bin|obj|\.next|coverage|packages|vendor)(\/|$)/i;
const TEXT = /\.(js|jsx|ts|tsx|mjs|cjs|json|html|css|scss|py|java|cs|cshtml|razor|sql|md|yml|yaml|xml|config|vue|go|rb|php)$/i;

function readLocal(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      const rel = path.relative(dir, full).replace(/\\/g, '/');
      if (SKIP.test(rel)) continue;
      if (e.isDirectory()) walk(full);
      else if (TEXT.test(e.name) && fs.statSync(full).size < 200 * 1024 && out.length < 1500) out.push({ name: rel, text: fs.readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return out;
}

function pickContext(files, task) {
  const words = [...new Set(`${task.title} ${task.details}`.toLowerCase().match(/[a-z][a-z0-9_]{3,}/g) || [])];
  const scored = files.map((f) => {
    const p = f.name.toLowerCase(), t = f.text.toLowerCase();
    let sc = 0;
    for (const w of words) { if (p.includes(w)) sc += 5; if (t.includes(w)) sc += 1; }
    if (/(^|\/)(package\.json|readme\.md)$/i.test(f.name)) sc += 3;
    return { f, sc };
  }).sort((a, b) => b.sc - a.sc);
  const chosen = [];
  let bytes = 0;
  for (const { f, sc } of scored) {
    if (sc <= 0 || bytes + f.text.length > 90 * 1024) continue;
    chosen.push(f); bytes += f.text.length;
    if (chosen.length >= 25) break;
  }
  return chosen;
}

async function askClaude(task, tree, ctx, instructions) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set on the server — it is needed to generate code changes.');
  const prompt = `You are implementing one task in an existing code base.

${task.kind === 'bug' ? 'BUG TO FIX' : 'TASK'}: ${task.title}
DETAILS:
${task.details}
${instructions ? `\nEXTRA INSTRUCTIONS: ${instructions}\n` : ''}
FILE TREE (${tree.length} files):
${tree.slice(0, 400).join('\n')}

RELEVANT FILES:
${ctx.map((f) => `=== ${f.name} ===\n${f.text}`).join('\n\n')}

Make the smallest correct change. Reply with ONLY JSON:
{"summary":"what you changed and why","changes":[{"path":"repo/relative/path","content":"FULL new file content"}]}
Include complete file contents for every file you change or add. Do not touch unrelated files.`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.CODEGEN_MODEL || 'claude-sonnet-5-5', max_tokens: 16000, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error(`Claude API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const text = (await r.json()).content?.map((c) => c.text).join('') || '';
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0) throw new Error('Claude did not return JSON.');
  const parsed = JSON.parse(text.slice(a, b + 1));
  if (!Array.isArray(parsed.changes) || !parsed.changes.length) throw new Error('Claude proposed no changes.');
  return parsed;
}

const safeRel = (p) => {
  const n = path.posix.normalize(String(p).replace(/\\/g, '/')).replace(/^\/+/, '');
  if (n.startsWith('..') || n.includes('/../')) throw new Error(`Unsafe path: ${p}`);
  return n;
};

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function loadRepo(repo, pat, warnings) {
  if (repo.type === 'local') {
    if (!repo.path || !fs.existsSync(repo.path) || !fs.statSync(repo.path).isDirectory()) throw new Error('Local path does not exist.');
    return readLocal(repo.path);
  }
  const files = await fetchAzureRepo(repo.url + (repo.branch && !/version=/.test(repo.url) ? `${repo.url.includes('?') ? '&' : '?'}version=GB${repo.branch}` : ''), pat, warnings);
  return files.map((f) => ({ name: f.name, text: f.text }));
}

// JSON-patch operations that create one ADO work item from { title, details, priority, estimate_hrs, source }
function buildWorkItemOps(t, { workItemType, tags, areaPath, iterationPath }) {
  const ops = [
    { op: 'add', path: '/fields/System.Title', value: t.title.slice(0, 250) },
    { op: 'add', path: '/fields/System.Description', value: `<div>${esc(t.details).replace(/\n/g, '<br>')}</div><p><i>Source: ${esc(t.source)}</i></p>` },
    { op: 'add', path: '/fields/Microsoft.VSTS.Common.Priority', value: PRIORITY[t.priority] || 2 },
    { op: 'add', path: '/fields/System.Tags', value: ['ProjectAnalyzer', tags].filter(Boolean).join('; ') },
  ];
  if (/task/i.test(workItemType) && t.estimate_hrs) {
    ops.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.OriginalEstimate', value: t.estimate_hrs });
    ops.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.RemainingWork', value: t.estimate_hrs });
  }
  if (areaPath) ops.push({ op: 'add', path: '/fields/System.AreaPath', value: areaPath });
  if (iterationPath) ops.push({ op: 'add', path: '/fields/System.IterationPath', value: iterationPath });
  return ops;
}

export function taskRoutes() {
  const r = express.Router();
  const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ error: e.message }));
  const getTask = (id) => { const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(id); if (!t) throw new Error('Task not found'); return t; };

  // ----- 1. create ADO work items from generated tasks -----
  r.post('/ado/projects/:pid/create-tasks', wrap(async (req, res) => {
    const { pat, adoProjectUrl, workItemType = 'Task', tags = '', areaPath, iterationPath, taskIds, dryRun } = req.body;
    if (!pat) throw new Error('PAT is required (Work Items: Read & Write).');
    const p = parseProjectUrl(adoProjectUrl);
    const rows = db.prepare('SELECT * FROM tasks WHERE project_id=? AND kind=\'task\' AND ado_id IS NULL').all(req.params.pid)
      .filter((t) => !taskIds || taskIds.includes(t.id));
    if (!rows.length) throw new Error('No tasks left to create (all already exist in ADO).');
    const build = (t) => buildWorkItemOps(t, { workItemType, tags, areaPath, iterationPath });
    if (dryRun) return res.json({ dryRun: true, target: `${p.org}/${p.project}`, workItemType, count: rows.length, items: rows.map((t) => ({ title: t.title, priority: PRIORITY[t.priority] || 2 })) });
    const results = [];
    for (const t of rows) {
      try {
        const wi = await ado(`${root(p.org, p.project)}/_apis/wit/workitems/$${enc(workItemType)}?api-version=7.1`, pat, {
          method: 'POST', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify(build(t)),
        });
        const meta = { system: 'ADO', key: String(wi.id), org: p.org, project: p.project, url: workItemUrl(p, wi.id), title: t.title };
        db.prepare('UPDATE tasks SET ado_id=?, ado_state=?, meta=? WHERE id=?').run(wi.id, wi.fields?.['System.State'] || 'New', JSON.stringify(meta), t.id);
        results.push({ taskId: t.id, adoId: wi.id, ok: true });
      } catch (e) { results.push({ taskId: t.id, ok: false, error: e.message }); }
    }
    res.json({ results });
  }));

  // ----- 0. read one ADO work item / Helix ticket / link with the saved credentials (used by the skill to crawl links) -----
  // Body: { url, helixUser?, helixPass?, helixToken?, helixRestUrl? } -> { kind, text, ticket? }
  r.post('/crawl', wrap(async (req, res) => {
    const { url, pat } = req.body;
    if (!url) throw new Error('url is required.');
    if (parseWorkItemUrl(url)) { const t = await fetchWorkItem(url, pat); return res.json({ kind: 'ado-work-item', text: ticketToText(t), ticket: t }); }
    if (parseHelixUrl(url)) {
      const t = await fetchHelix(url, { username: req.body.helixUser, password: req.body.helixPass, restUrl: req.body.helixRestUrl, token: req.body.helixToken });
      return res.json({ kind: 'helix-ticket', text: ticketToText(t), ticket: t });
    }
    const warnings = [];
    const l = await fetchLink(url, pat, warnings);
    if (!l) throw new Error(warnings[0] || 'Could not read the link.');
    res.json({ kind: 'link', text: l.text, warnings });
  }));

  // ----- 1b. create work items directly from a list (used by the requirements-to-ado-tasks skill) -----
  // Body: { adoProjectUrl, workItemType, tags, areaPath, iterationPath, items: [{ title, description, priority, estimate_hrs, source }], dryRun }
  r.post('/ado/work-items', wrap(async (req, res) => {
    const { pat, adoProjectUrl, workItemType = 'Task', tags = '', areaPath, iterationPath, items, dryRun } = req.body;
    if (!pat) throw new Error('No PAT saved — save one in the app first.');
    const p = parseProjectUrl(adoProjectUrl);
    if (!Array.isArray(items) || !items.length) throw new Error('items[] is required.');
    if (items.length > 100) throw new Error('At most 100 items per call.');
    const norm = items.map((i) => ({
      title: String(i.title || '').trim(), details: String(i.description || ''), priority: i.priority || 'Medium',
      estimate_hrs: Number(i.estimate_hrs) || 0, source: String(i.source || 'uploaded document'),
    }));
    if (norm.some((i) => !i.title)) throw new Error('Every item needs a title.');
    if (dryRun) return res.json({ dryRun: true, target: `${p.org}/${p.project}`, workItemType, count: norm.length, items: norm.map((i) => ({ title: i.title, priority: PRIORITY[i.priority] || 2, estimate_hrs: i.estimate_hrs })) });
    const results = [];
    for (const t of norm) {
      try {
        const wi = await ado(`${root(p.org, p.project)}/_apis/wit/workitems/$${enc(workItemType)}?api-version=7.1`, pat, {
          method: 'POST', headers: { 'Content-Type': 'application/json-patch+json' },
          body: JSON.stringify(buildWorkItemOps(t, { workItemType, tags, areaPath, iterationPath })),
        });
        results.push({ title: t.title, adoId: wi.id, url: workItemUrl(p, wi.id), ok: true });
      } catch (e) { results.push({ title: t.title, ok: false, error: e.message }); }
    }
    res.json({ results });
  }));

  // ----- 2. pull tasks back from ADO into the app -----
  r.post('/ado/projects/:pid/fetch-tasks', wrap(async (req, res) => {
    const { pat, adoProjectUrl, scope = 'tag' } = req.body;
    if (!pat) throw new Error('PAT is required (Work Items: Read).');
    const p = parseProjectUrl(adoProjectUrl);
    const where = scope === 'mine' ? '[System.AssignedTo] = @Me' : "[System.Tags] CONTAINS 'ProjectAnalyzer'";
    const q = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN ('Task','User Story','Product Backlog Item') AND [System.State] NOT IN ('Closed','Done','Removed') AND ${where} ORDER BY [System.Id]`;
    const ids = ((await ado(`${root(p.org, p.project)}/_apis/wit/wiql?api-version=7.1`, pat, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) })).workItems || []).map((w) => w.id).slice(0, 200);
    if (!ids.length) return res.json({ imported: 0, updated: 0 });
    const items = (await ado(`${root(p.org, p.project)}/_apis/wit/workitemsbatch?api-version=7.1`, pat, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, fields: ['System.Title', 'System.State', 'System.Description', 'Microsoft.VSTS.Common.Priority', 'Microsoft.VSTS.Scheduling.RemainingWork', 'Microsoft.VSTS.Scheduling.OriginalEstimate', 'System.WorkItemType'] }) })).value || [];
    let imported = 0, updated = 0;
    for (const w of items) {
      const f = w.fields;
      const pri = { 1: 'High', 2: 'Medium', 3: 'Low' }[f['Microsoft.VSTS.Common.Priority']] || 'Medium';
      const meta = JSON.stringify({ system: 'ADO', key: String(w.id), org: p.org, project: p.project, url: workItemUrl(p, w.id), title: f['System.Title'] });
      const hit = db.prepare('SELECT id FROM tasks WHERE project_id=? AND ado_id=?').get(req.params.pid, w.id);
      if (hit) {
        db.prepare('UPDATE tasks SET title=?, ado_state=?, priority=?, meta=? WHERE id=?').run(f['System.Title'], f['System.State'], pri, meta, hit.id);
        updated++;
      } else {
        db.prepare("INSERT INTO tasks (project_id,title,details,category,priority,estimate_hrs,source,meta,kind,ado_id,ado_state) VALUES (?,?,?,?,?,?,?,?, 'task',?,?)")
          .run(req.params.pid, f['System.Title'], stripHtml(f['System.Description']) || '(no description)', 'General', pri,
            f['Microsoft.VSTS.Scheduling.OriginalEstimate'] || f['Microsoft.VSTS.Scheduling.RemainingWork'] || 3, `ADO #${w.id}`, meta, w.id, f['System.State']);
        imported++;
      }
    }
    res.json({ imported, updated });
  }));

  // ----- 3a. propose a code change for a task (nothing is written) -----
  r.post('/code/:taskId/propose', wrap(async (req, res) => {
    const t = getTask(req.params.taskId);
    const { repo, pat, instructions } = req.body;
    if (!repo?.type) throw new Error('Choose a repo (Azure URL or local path).');
    const warnings = [];
    const files = await loadRepo(repo, pat, warnings);
    if (!files.length) throw new Error('No readable source files found in the repo.');
    const ctx = pickContext(files, t);
    const out = await askClaude(t, files.map((f) => f.name), ctx, instructions);
    const byName = new Map(files.map((f) => [f.name, f.text]));
    res.json({
      summary: out.summary, warnings, contextFiles: ctx.map((f) => f.name),
      changes: out.changes.map((c) => ({ path: safeRel(c.path), content: c.content, before: byName.get(safeRel(c.path)) ?? null })),
    });
  }));

  // ----- 3b. apply: commit to a branch, push, then update the ADO task -----
  r.post('/code/:taskId/apply', wrap(async (req, res) => {
    const t = getTask(req.params.taskId);
    const { repo, pat, branch, baseBranch = 'main', changes, message, adoProjectUrl, newState, comment, dryRun } = req.body;
    if (!branch || !/^[\w./-]+$/.test(branch)) throw new Error('Enter a valid branch name.');
    if (!Array.isArray(changes) || !changes.length) throw new Error('No changes to apply.');
    const bugMeta = t.meta ? JSON.parse(t.meta) : null;
    const wid = t.ado_id || (bugMeta?.system === 'ADO' ? bugMeta.key : null); // work item the commit links to
    const defaultMsg = t.kind === 'bug' ? `Fix ${bugMeta?.key || ''}: ${bugMeta?.title || t.title}` : t.title;
    const msg = `${message || defaultMsg}${wid ? `\n\nRelated work items: #${wid}` : ''}`;
    const plan = { repo: repo.type === 'local' ? repo.path : repo.url, branch, baseBranch, files: changes.map((c) => c.path), message: msg, adoUpdate: t.ado_id ? { id: t.ado_id, state: newState || null } : null };
    if (dryRun) return res.json({ dryRun: true, plan });

    let commit;
    if (repo.type === 'local') {
      const cwd = repo.path;
      if (git(cwd, 'status', '--porcelain')) throw new Error('Local repo has uncommitted changes — commit or stash them first.');
      try { git(cwd, 'checkout', '-b', branch); } catch { git(cwd, 'checkout', branch); }
      for (const c of changes) {
        const full = path.join(cwd, safeRel(c.path));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, c.content);
      }
      git(cwd, 'add', '-A');
      git(cwd, 'commit', '-m', msg);
      commit = git(cwd, 'rev-parse', 'HEAD');
      git(cwd, 'push', '-u', 'origin', branch);
    } else {
      const info = parseAzureRepoUrl(repo.url);
      if (!info || !pat) throw new Error('Azure repo URL and PAT are required.');
      const base = `${root(info.org, info.project)}/_apis/git/repositories/${enc(info.repo)}`;
      const refOf = async (b) => ((await ado(`${base}/refs?filter=heads/${enc(b)}&api-version=7.1`, pat)).value || []).find((x) => x.name === `refs/heads/${b}`);
      let ref = await refOf(branch);
      if (!ref) {
        const from = await refOf(baseBranch);
        if (!from) throw new Error(`Base branch ${baseBranch} not found.`);
        await ado(`${base}/refs?api-version=7.1`, pat, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ name: `refs/heads/${branch}`, oldObjectId: ZERO, newObjectId: from.objectId }]) });
        ref = await refOf(branch);
      }
      const edits = [];
      for (const c of changes) {
        const p = '/' + safeRel(c.path);
        const exists = await fetch(`${base}/items?path=${enc(p)}&versionDescriptor.version=${enc(branch)}&versionDescriptor.versionType=branch&api-version=7.1`, { headers: basic(pat) }).then((x) => x.ok);
        edits.push({ changeType: exists ? 'edit' : 'add', item: { path: p }, newContent: { content: Buffer.from(c.content).toString('base64'), contentType: 'base64encoded' } });
      }
      const push = await ado(`${base}/pushes?api-version=7.1`, pat, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refUpdates: [{ name: ref.name, oldObjectId: ref.objectId }], commits: [{ comment: msg, changes: edits }] }) });
      commit = push.commits?.[0]?.commitId;
    }

    let adoResult = null;
    if (t.ado_id && adoProjectUrl && pat) {
      try {
        const p = parseProjectUrl(adoProjectUrl);
        const html = comment ? esc(comment).split('\n').join('<br>') : `Implemented on branch <b>${esc(branch)}</b> (commit ${String(commit).slice(0, 8)}).`;
        const ops = [{ op: 'add', path: '/fields/System.History', value: html }];
        if (newState) ops.push({ op: 'add', path: '/fields/System.State', value: newState });
        await ado(`${root(p.org, p.project)}/_apis/wit/workitems/${t.ado_id}?api-version=7.1`, pat, { method: 'PATCH', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify(ops) });
        if (newState) db.prepare('UPDATE tasks SET ado_state=? WHERE id=?').run(newState, t.id);
        adoResult = { ok: true };
      } catch (e) { adoResult = { ok: false, error: e.message }; }
    }
    res.json({ ok: true, branch, commit, adoResult });
  }));

  return r;
}
