// Heuristic scan of project sources -> analysis markdown + task list.
// (Deterministic and offline. Swap `buildTasks` for an LLM call if you want deeper analysis.)

const DOC_EXT = new Set(['md', 'txt', 'rst', 'docx', 'pdf', 'csv']);
const CODE_EXT = new Set(['js','jsx','ts','tsx','mjs','cjs','py','java','cs','go','rb','php','kt','swift','sql','html','css','scss','vue','sh','ps1','cshtml','razor']);
const ext = (n) => (n.includes('.') ? n.split('.').pop().toLowerCase() : '');
const base = (n) => n.split('/').pop();

const CATEGORY_RULES = [
  ['Security',    /\b(secur|encrypt|permission|role|rbac|owasp|gdpr|compliance|audit)/i],
  ['Auth',        /\b(login|log in|sign ?in|sign ?up|password|auth|sso|oauth|token|2fa|mfa)/i],
  ['Database',    /\b(database|schema|table|sql|query|migration|store|persist|record)/i],
  ['API',         /\b(api|endpoint|rest|service|webhook|backend|integration)/i],
  ['Reporting',   /\b(report|dashboard|chart|export|analytics|kpi)/i],
  ['UI',          /\b(ui|screen|page|form|button|display|view|layout|responsive|navigation|user interface)/i],
  ['Testing',     /\b(test|qa|quality|coverage)/i],
  ['DevOps',      /\b(deploy|pipeline|ci\/cd|docker|release|environment|hosting|azure)/i],
  ['Performance', /\b(performance|latency|scal|cache|load|throughput)/i],
];
const categorize = (t) => (CATEGORY_RULES.find(([, re]) => re.test(t)) || ['General'])[0];

const SUBTASKS = {
  Auth:        ['Define user/role model', 'Implement sign-in flow and session/token handling', 'Add validation + error states', 'Write tests for happy and failure paths'],
  Database:    ['Design tables / columns and relations', 'Write migration script', 'Add data-access layer', 'Seed sample data and verify queries'],
  API:         ['Define request/response contract', 'Implement endpoint + validation', 'Handle errors and status codes', 'Add integration test'],
  UI:          ['Sketch layout / states (empty, loading, error)', 'Build component(s)', 'Wire to API / state', 'Check responsiveness and accessibility'],
  Reporting:   ['Define metrics and data source', 'Build query / aggregation', 'Render table or chart', 'Add export if required'],
  Security:    ['Identify the threat / rule being addressed', 'Implement control', 'Verify with a negative test', 'Document the decision'],
  Testing:     ['Pick scope and tooling', 'Write test cases', 'Run in CI'],
  DevOps:      ['Define environments and config', 'Script the build/deploy step', 'Run a dry-run deployment', 'Document the runbook'],
  Performance: ['Measure a baseline', 'Apply the optimisation', 'Re-measure and record the result'],
  General:     ['Clarify acceptance criteria', 'Implement', 'Review and verify'],
};
const EST = { Auth: 6, Database: 5, API: 4, UI: 4, Reporting: 5, Security: 4, Testing: 3, DevOps: 4, Performance: 4, General: 3 };

const REQ_RE = /\b(shall|must|should|need(?:s)? to|required?|requirements?|will be able to|ability to|allow(?:s)? (?:the )?users?|users? (?:can|should|must|will)|as an? [\w\s-]+,? i (?:want|need|can))\b/i;
const HEAD_REQ_RE = /requirement|feature|scope|user stor|functional|deliverable|acceptance/i;

function extractRequirements(sources) {
  const found = [];
  const seen = new Set();
  for (const s of sources.filter((s) => DOC_EXT.has(ext(s.name)) || s.origin === 'link')) {
    let heading = '';
    for (const raw of s.text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const h = line.match(/^#{1,6}\s+(.*)/);
      if (h) { heading = h[1]; continue; }
      const bullet = /^([-*•]|\d+[.)])\s+/.test(line);
      const clean = line.replace(/^([-*•]|\d+[.)])\s+/, '').replace(/[*_`]/g, '').trim();
      if (clean.length < 12 || clean.length > 300) continue;
      const isReq = REQ_RE.test(clean) || (bullet && HEAD_REQ_RE.test(heading));
      if (!isReq) continue;
      const key = clean.toLowerCase().replace(/\W+/g, ' ');
      if (seen.has(key)) continue;
      seen.add(key);
      const priority = /\b(must|shall|required|critical)\b/i.test(clean) ? 'High' : /\bshould\b/i.test(clean) ? 'Medium' : 'Low';
      found.push({ text: clean, heading, file: s.name, priority });
    }
  }
  return found.slice(0, 80);
}

function detectStack(sources) {
  const stack = new Set();
  const names = sources.map((s) => s.name.toLowerCase());
  const has = (re) => names.some((n) => re.test(n));
  for (const s of sources) {
    if (base(s.name) === 'package.json') {
      try {
        const p = JSON.parse(s.text);
        const deps = { ...p.dependencies, ...p.devDependencies };
        stack.add('Node.js');
        for (const [k, label] of [['react','React'],['next','Next.js'],['vue','Vue'],['@angular/core','Angular'],['express','Express'],['typescript','TypeScript'],['vite','Vite'],['jest','Jest'],['vitest','Vitest'],['mocha','Mocha'],['prisma','Prisma'],['mongoose','MongoDB/Mongoose'],['pg','PostgreSQL'],['mysql2','MySQL'],['mssql','SQL Server'],['sequelize','Sequelize']])
          if (deps[k]) stack.add(label);
      } catch { /* ignore */ }
    }
  }
  if (has(/\.csproj$|\.sln$/)) stack.add('.NET / C#');
  if (has(/requirements\.txt$|pyproject\.toml$|\.py$/)) stack.add('Python');
  if (has(/pom\.xml$|build\.gradle/)) stack.add('Java');
  if (has(/\.sql$/)) stack.add('SQL');
  if (has(/dockerfile$/)) stack.add('Docker');
  if (has(/azure-pipelines\.ya?ml$/)) stack.add('Azure Pipelines');
  if (has(/\.tf$/)) stack.add('Terraform');
  return [...stack];
}

function scanTodos(sources) {
  const out = [];
  for (const s of sources.filter((s) => CODE_EXT.has(ext(s.name)))) {
    const lines = s.text.split(/\r?\n/);
    lines.forEach((l, i) => {
      const m = l.match(/(?:\/\/|#|--|\/\*|<!--)\s*(TODO|FIXME|HACK|XXX)[:\s-]*(.*)/i);
      if (m && m[2].trim().length > 3) out.push({ kind: m[1].toUpperCase(), text: m[2].replace(/\*\/|-->/g, '').trim(), file: s.name, line: i + 1 });
    });
  }
  return out.slice(0, 40);
}

function mkTask(title, category, priority, source, extra = '') {
  const steps = (SUBTASKS[category] || SUBTASKS.General).map((s, i) => `${i + 1}. ${s}`).join('\n');
  return { title: title.length > 140 ? title.slice(0, 137) + '…' : title, category, priority, estimate_hrs: EST[category] ?? 3, source, details: (extra ? extra + '\n\n' : '') + steps };
}

function buildTasks({ type, sources, reqs, todos, stack }) {
  const tasks = [];
  const names = sources.map((s) => s.name.toLowerCase());
  const has = (re) => names.some((n) => re.test(n));

  const ticketOnly = sources.length > 0 && sources.every((s) => s.ticket);
  if (ticketOnly) { /* no scaffolding tasks for pure ticket intake */ }
  else if (type === 'new') {
    tasks.push(mkTask('Set up repository, folder structure and tooling', 'DevOps', 'High', 'Standard', 'Create the repo, branching strategy, linting/formatting and a README.'));
    tasks.push(mkTask('Design database schema from requirements', 'Database', 'High', 'Standard', 'Derive entities and relations from the extracted requirements.'));
  } else {
    tasks.push(mkTask('Clone the repo, run it locally and document the setup steps', 'DevOps', 'High', 'Standard', 'Confirm the build and run steps work on a clean machine.'));
    if (!has(/(^|\/)readme(\.md)?$/)) tasks.push(mkTask('Add a README (none found)', 'General', 'Medium', 'Gap analysis'));
    if (!has(/(test|spec)\.|__tests__|\/tests?\//)) tasks.push(mkTask('Add automated tests (no tests detected)', 'Testing', 'High', 'Gap analysis'));
    if (!has(/azure-pipelines\.ya?ml$|\.github\/workflows/)) tasks.push(mkTask('Add a CI pipeline (none detected)', 'DevOps', 'Medium', 'Gap analysis'));
    if (!has(/(^|\/)\.gitignore$/)) tasks.push(mkTask('Add a .gitignore', 'General', 'Low', 'Gap analysis'));
  }

  for (const s of sources.filter((s) => s.ticket)) {
    const t = s.ticket;
    const isBug = /bug|incident|defect|problem/i.test(t.type);
    const body = [t.description, t.repro && `Repro steps:\n${t.repro}`, t.acceptance && `Acceptance / resolution:\n${t.acceptance}`, t.comments.length && `Latest comments:\n${t.comments.join('\n')}`].filter(Boolean).join('\n\n');
    const sev = `${t.severity} ${t.priority}`;
    const priority = /1 - critical|critical|1 - high|\b1\b|urgent/i.test(sev) ? 'High' : /\b2\b|high|medium/i.test(sev) ? 'Medium' : 'Low';
    const cat = categorize(`${t.title} ${t.description}`);
    const steps = isBug
      ? ['Reproduce the issue using the steps above', 'Find the root cause', 'Implement the fix', 'Add/adjust a regression test', 'Verify in test environment and update the ticket']
      : ['Clarify scope and acceptance criteria with the requester', 'Implement the change', 'Test against acceptance criteria', 'Update the ticket'];
    tasks.push({
      kind: isBug ? 'bug' : 'task',
      title: `[${t.system} ${t.key}] ${t.title}`.slice(0, 140), category: cat, priority, estimate_hrs: isBug ? 3 : 5,
      source: `${t.system} ${t.type} ${t.key}${t.url ? ' — ' + t.url : ''}`,
      meta: { system: t.system, key: t.key, org: t.org, project: t.project, url: t.url, title: t.title, area: t.area, createdBy: t.createdBy, createdByEmail: t.createdByEmail },
      details: `${t.type} · ${t.state}${t.assignedTo ? ' · ' + t.assignedTo : ''}\n\n${body || '(no description)'}\n\nSteps:\n${steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}`,
    });
  }

  for (const r of reqs) {
    const cat = categorize(r.text);
    tasks.push(mkTask(r.text, cat, r.priority, `${r.file}${r.heading ? ' › ' + r.heading : ''}`, `Requirement from ${base(r.file)}${r.heading ? ` (section "${r.heading}")` : ''}.`));
  }
  for (const t of todos) {
    tasks.push({ title: `${t.kind}: ${t.text}`.slice(0, 140), category: categorize(t.text), priority: t.kind === 'FIXME' ? 'High' : 'Low', estimate_hrs: 1, source: `${t.file}:${t.line}`, details: `Found in code at ${t.file}, line ${t.line}.\n1. Review the surrounding code\n2. Fix or remove the comment` });
  }

  if (!ticketOnly) tasks.push(mkTask('Write / update project documentation', 'General', 'Low', 'Standard'));
  if (type === 'new' && !ticketOnly) tasks.push(mkTask('Set up CI/CD and a first deployment', 'DevOps', 'Medium', 'Standard'));
  const order = { High: 0, Medium: 1, Low: 2 };
  return tasks.sort((a, b) => order[a.priority] - order[b.priority]);
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function analyze({ name, type, repoUrl, sources, warnings }) {
  const stack = detectStack(sources);
  const reqs = extractRequirements(sources);
  const todos = type === 'existing' ? scanTodos(sources) : [];
  const all = buildTasks({ type, sources, reqs, todos, stack });
  const bugCount = all.filter((t) => t.kind === 'bug').length;
  const tasks = all.filter((t) => t.kind !== 'bug'); // bugs are tracked separately, not as tasks
  const allForDb = all;

  const byExt = {};
  for (const s of sources) byExt[ext(s.name) || '(none)'] = (byExt[ext(s.name) || '(none)'] || 0) + 1;
  const inventory = Object.entries(byExt).sort((a, b) => b[1] - a[1]).map(([e, n]) => `- \`.${e}\`: ${n}`).join('\n');
  const cats = {};
  for (const t of tasks) cats[t.category] = (cats[t.category] || 0) + 1;

  const analysisMd = `# Project Analysis: ${name}

> Generated ${new Date().toISOString().slice(0, 10)} — reference file for planning and implementation.

## Overview
- **Type:** ${type === 'new' ? 'New project' : 'Existing project'}
${repoUrl ? `- **Repository:** ${repoUrl}\n` : ''}- **Files scanned:** ${sources.length}
- **Detected stack:** ${stack.length ? stack.join(', ') : 'not detected'}
- **Requirements extracted:** ${reqs.length}
${type === 'existing' ? `- **TODO/FIXME markers:** ${todos.length}\n` : ''}- **Tasks generated:** ${tasks.length}
- **Bugs/incidents (no tasks created):** ${bugCount}

## File inventory
${inventory || '_none_'}

## Sources
${sources.slice(0, 200).map((s) => `- ${s.name} _(${s.origin})_`).join('\n') || '_none_'}

${sources.some((s) => s.ticket) ? `## Tickets\n${sources.filter((s) => s.ticket).map((s) => { const t = s.ticket; return `### ${t.system} ${t.type} ${t.key}: ${t.title}\n- State: ${t.state} · Severity/Impact: ${t.severity || '-'} · Priority: ${t.priority || '-'}\n- Link: ${t.url}\n\n${t.description || '_no description_'}\n${t.repro ? `\n**Repro steps**\n${t.repro}\n` : ''}${t.acceptance ? `\n**Acceptance / resolution**\n${t.acceptance}\n` : ''}`; }).join('\n')}\n` : ''}
## Requirements
${reqs.length ? reqs.map((r, i) => `${i + 1}. **[${r.priority}]** ${r.text}  \n   _Source: ${r.file}${r.heading ? ' › ' + r.heading : ''}_`).join('\n') : '_No explicit requirement statements found. Add documents that use "shall / must / should" wording or a "Requirements" heading._'}

${todos.length ? `## Code TODOs\n${todos.map((t) => `- **${t.kind}** ${t.text} — \`${t.file}:${t.line}\``).join('\n')}\n` : ''}
## Task breakdown by category
${Object.entries(cats).map(([c, n]) => `- ${c}: ${n}`).join('\n')}

## Warnings
${warnings.length ? warnings.map((w) => `- ${w}`).join('\n') : '_none_'}
`;

  const tasksMd = `# Task List: ${name}

| # | Priority | Category | Task | Est. (h) | Source |
|---|----------|----------|------|----------|--------|
${tasks.map((t, i) => `| ${i + 1} | ${t.priority} | ${t.category} | ${esc(t.title)} | ${t.estimate_hrs} | ${esc(t.source)} |`).join('\n')}

## Details
${tasks.map((t, i) => `### ${i + 1}. ${esc(t.title)}\n${t.details}\n`).join('\n')}`;

  const summary = `${sources.length} files · ${stack.join(', ') || 'stack unknown'} · ${reqs.length} requirements · ${tasks.length} tasks${bugCount ? ` · ${bugCount} bug(s)` : ''}`;
  return { tasks: allForDb, analysisMd, tasksMd, summary };
}
