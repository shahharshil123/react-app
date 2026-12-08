// Fetch ticket details from Azure DevOps work items and BMC Helix (Remedy) incidents.

export const stripHtml = (h = '') =>
  String(h).replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();

export const basic = (pat) => ({ Authorization: 'Basic ' + Buffer.from(':' + pat).toString('base64') });

// ---------- Azure DevOps ----------
export function parseWorkItemUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const i = parts.indexOf('_workitems');
    if (u.hostname === 'dev.azure.com' && i === 2 && parts[3] === 'edit' && /^\d+$/.test(parts[4]))
      return { org: parts[0], project: parts[1], id: parts[4] };
    if (u.hostname.endsWith('.visualstudio.com') && i === 1 && parts[2] === 'edit' && /^\d+$/.test(parts[3]))
      return { org: u.hostname.split('.')[0], project: parts[0], id: parts[3] };
  } catch { /* not a URL */ }
  return null;
}

export async function fetchWorkItem(url, pat) {
  const info = parseWorkItemUrl(url);
  if (!pat) throw new Error(`A PAT is required to read Azure work item ${info.id}.`);
  const root = `https://dev.azure.com/${encodeURIComponent(info.org)}/${encodeURIComponent(info.project)}/_apis/wit`;
  const r = await fetch(`${root}/workitems/${info.id}?$expand=all&api-version=7.1`, { headers: basic(pat) });
  if (r.status === 401 || r.status === 203) throw new Error('Azure DevOps rejected the PAT (needs Work Items: Read scope).');
  if (!r.ok) throw new Error(`Azure DevOps returned ${r.status} for work item ${info.id}.`);
  const f = (await r.json()).fields || {};
  let comments = [];
  try {
    const c = await fetch(`${root}/workItems/${info.id}/comments?api-version=7.1-preview.4`, { headers: basic(pat) });
    if (c.ok) comments = ((await c.json()).comments || []).map((x) => `${x.createdBy?.displayName || '?'}: ${stripHtml(x.text)}`);
  } catch { /* comments are optional */ }
  const who = (v) => (v && typeof v === 'object' ? v.displayName : v) || '';
  return {
    system: 'ADO', key: String(info.id), url, org: info.org, project: info.project,
    createdBy: who(f['System.CreatedBy']), createdByEmail: (f['System.CreatedBy'] && f['System.CreatedBy'].uniqueName) || '',
    type: f['System.WorkItemType'] || 'Work item',
    title: f['System.Title'] || `Work item ${info.id}`,
    state: f['System.State'] || '',
    severity: f['Microsoft.VSTS.Common.Severity'] || '',
    priority: String(f['Microsoft.VSTS.Common.Priority'] || ''),
    assignedTo: who(f['System.AssignedTo']),
    area: f['System.AreaPath'] || '',
    tags: f['System.Tags'] || '',
    description: stripHtml(f['System.Description']),
    repro: stripHtml(f['Microsoft.VSTS.TCM.ReproSteps']),
    acceptance: stripHtml(f['Microsoft.VSTS.Common.AcceptanceCriteria']),
    systemInfo: stripHtml(f['Microsoft.VSTS.TCM.SystemInfo']),
    comments: comments.slice(-10),
  };
}

// ---------- BMC Helix ----------
export function parseHelixUrl(url) {
  try {
    const u = new URL(url);
    if (!/\.onbmc\.com$/i.test(u.hostname)) return null;
    const m = u.hash.match(/#\/(incidentPV|workorderPV|changePV|problemPV)\/([A-Za-z0-9]+)/);
    if (!m) return null;
    return { host: u.hostname, kind: m[1], id: m[2], origin: u.origin };
  } catch { return null; }
}

// SmartIT is served from "<tenant>-smartit.onbmc.com"; the REST API from "<tenant>-restapi.onbmc.com".
const restBase = (info, override) =>
  (override || process.env.HELIX_REST_URL || info.origin.replace('-smartit.', '-restapi.')).replace(/\/$/, '');

export async function fetchHelix(url, creds = {}) {
  const info = parseHelixUrl(url);
  const { username, password, restUrl } = creds;
  const token = (creds.token || process.env.HELIX_TOKEN || '').replace(/^AR-JWTs+/i, '').trim();
  if (!token && (!username || !password)) throw new Error('Helix needs either a login (username + password) or an AR-JWT token.');
  const base = restBase(info, restUrl);

  let jwt = token;
  if (!jwt) {
    // Direct REST login only works for Remedy (AR System) accounts, not accounts that sign in through SSO.
    const login = await fetch(`${base}/api/jwt/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username, password }),
    });
    if (!login.ok) {
      const body = (await login.text()).slice(0, 200);
      throw new Error(login.status === 401 || /Authentication failed/i.test(body)
        ? `Helix rejected the login at ${base} (Authentication failed). This tenant signs users in through SSO (RSSO), so the REST API needs a Remedy/API service account instead of your SSO login, or paste an AR-JWT token.`
        : `Helix login failed (${login.status}) at ${base}: ${body}`);
    }
    jwt = (await login.text()).trim();
  }
  const auth = { Authorization: `AR-JWT ${jwt}` };

  const form = { incidentPV: 'HPD:Help Desk', workorderPV: 'WOI:WorkOrder', changePV: 'CHG:Infrastructure Change', problemPV: 'PBM:Problem Investigation' }[info.kind];
  let entry = null;
  for (const field of ['InstanceId', 'Request ID', 'Entry ID']) {
    const q = encodeURIComponent(`'${field}' = "${info.id}"`);
    const r = await fetch(`${base}/api/arsys/v1/entry/${encodeURIComponent(form)}?q=${q}`, { headers: auth });
    if (r.status === 401) throw new Error('Helix token is invalid or expired.');
    if (!r.ok) continue;
    entry = ((await r.json()).entries || [])[0];
    if (entry) break;
  }
  if (!entry) throw new Error(`Helix ticket ${info.id} not found (or no access).`);
  const v = entry.values || {};
  const pick = (...k) => k.map((x) => v[x]).find((x) => x != null && x !== '') ?? '';
  return {
    system: 'Helix', key: String(pick('Incident Number', 'Work Order ID', 'Infrastructure Change ID', 'Problem Investigation ID') || info.id), url,
    type: { incidentPV: 'Incident', workorderPV: 'Work order', changePV: 'Change', problemPV: 'Problem' }[info.kind],
    title: pick('Description', 'Summary') || 'Helix ticket',
    state: String(pick('Status')),
    severity: String(pick('Impact')),
    priority: String(pick('Priority', 'Urgency')),
    assignedTo: String(pick('Assignee', 'Assigned Group')),
    area: String(pick('Service', 'Product Name+')),
    tags: '',
    description: String(pick('Detailed Decription', 'Detailed Description', 'Notes')),
    repro: '', acceptance: String(pick('Resolution')), systemInfo: '', comments: [],
  };
}

export const ticketToText = (t) =>
  [`${t.system} ${t.type} ${t.key}: ${t.title}`, `State: ${t.state}`, t.severity && `Severity/Impact: ${t.severity}`, t.priority && `Priority: ${t.priority}`,
    t.description && `Description:\n${t.description}`, t.repro && `Repro steps:\n${t.repro}`, t.acceptance && `Acceptance / resolution:\n${t.acceptance}`,
    t.comments.length && `Recent comments:\n${t.comments.join('\n')}`].filter(Boolean).join('\n');
