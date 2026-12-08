// Fetch files from Azure DevOps repos / links using a Personal Access Token.
const TEXT_EXT = new Set([
  'md','txt','rst','json','yml','yaml','xml','csproj','sln','config','ini','toml','env','sql',
  'js','jsx','ts','tsx','mjs','cjs','html','css','scss','py','java','cs','go','rb','php','kt','swift',
  'sh','ps1','bat','gradle','properties','tf','csv','vue','razor','cshtml'
]);
const SKIP_DIR = /(^|\/)(node_modules|\.git|bin|obj|dist|build|packages|\.vs|\.idea|vendor|coverage)(\/|$)/i;
const MAX_FILES = 400;
const MAX_BYTES = 400 * 1024;

const authHeader = (pat) =>
  pat ? { Authorization: 'Basic ' + Buffer.from(':' + pat).toString('base64') } : {};

export function parseAzureRepoUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  let org, project, repo;
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (u.hostname === 'dev.azure.com') {
    const i = parts.indexOf('_git');
    if (parts.length < 4 || i !== 2) return null;
    [org, project, repo] = [parts[0], parts[1], parts[3]];
  } else if (u.hostname.endsWith('.visualstudio.com')) {
    const i = parts.indexOf('_git');
    if (i !== 1) return null;
    org = u.hostname.split('.')[0];
    [project, repo] = [parts[0], parts[2]];
  } else return null;
  const version = u.searchParams.get('version'); // e.g. GBmain
  const branch = version && version.startsWith('GB') ? version.slice(2) : null;
  return { org, project, repo, branch };
}

const ext = (p) => (p.includes('.') ? p.split('.').pop().toLowerCase() : '');

export async function fetchAzureRepo(url, pat, warnings) {
  const info = parseAzureRepoUrl(url);
  if (!info) throw new Error('Not a recognised Azure DevOps repo URL (expected https://dev.azure.com/{org}/{project}/_git/{repo}).');
  if (!pat) throw new Error('A Personal Access Token (PAT) is required to read an Azure DevOps repo.');

  const base = `https://dev.azure.com/${encodeURIComponent(info.org)}/${encodeURIComponent(info.project)}/_apis/git/repositories/${encodeURIComponent(info.repo)}`;
  const ver = info.branch ? `&versionDescriptor.version=${encodeURIComponent(info.branch)}&versionDescriptor.versionType=branch` : '';
  const listRes = await fetch(`${base}/items?recursionLevel=Full&api-version=7.1${ver}`, { headers: authHeader(pat) });
  if (listRes.status === 401 || listRes.status === 203) throw new Error('Azure DevOps rejected the PAT (401). Check it is valid and has Code (Read) scope.');
  if (!listRes.ok) throw new Error(`Azure DevOps returned ${listRes.status} while listing the repo.`);
  const items = (await listRes.json()).value || [];

  const files = items
    .filter((i) => !i.isFolder && i.path && !SKIP_DIR.test(i.path) && TEXT_EXT.has(ext(i.path)))
    .slice(0, MAX_FILES);
  const total = items.filter((i) => !i.isFolder).length;
  if (total > files.length) warnings.push(`Azure repo: read ${files.length} of ${total} files (binary/vendor/excess files skipped).`);

  const out = [];
  let idx = 0;
  const worker = async () => {
    while (idx < files.length) {
      const f = files[idx++];
      try {
        const r = await fetch(`${base}/items?path=${encodeURIComponent(f.path)}&download=true&api-version=7.1${ver}`, { headers: authHeader(pat) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > MAX_BYTES) { warnings.push(`Skipped large file ${f.path}`); continue; }
        out.push({ name: f.path.replace(/^\//, ''), text: buf.toString('utf8'), size: buf.length, origin: 'azure-repo' });
      } catch { /* skip unreadable file */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

export async function fetchLink(url, pat, warnings) {
  try {
    const isAzure = /dev\.azure\.com|\.visualstudio\.com/i.test(url);
    const r = await fetch(url, { headers: isAzure ? authHeader(pat) : {}, redirect: 'follow' });
    if (!r.ok) { warnings.push(`Link ${url} returned ${r.status}`); return null; }
    let text = await r.text();
    if ((r.headers.get('content-type') || '').includes('html')) {
      text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
        .replace(/<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ');
    }
    return { name: url, text: text.slice(0, MAX_BYTES), size: text.length, origin: 'link' };
  } catch (e) {
    warnings.push(`Link ${url} failed: ${e.message}`);
    return null;
  }
}
