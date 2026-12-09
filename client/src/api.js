async function json(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const scanProject = (form) => fetch('/api/scan', { method: 'POST', body: form }).then(json);
export const listProjects = () => fetch('/api/projects').then(json);
export const getProject = (id) => fetch(`/api/projects/${id}`).then(json);
export const deleteProject = (id) => fetch(`/api/projects/${id}`, { method: 'DELETE' }).then(json);
export const patchTask = (id, body) =>
  fetch(`/api/tasks/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json);
export const bulkPlan = (ids, planned_date) =>
  fetch('/api/tasks/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, planned_date }) }).then(json);

const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json);
export const adoUpdate = (id, body) => post(`/api/ado/tasks/${id}/update`, body);
export const adoPipelines = (id, pat) => post(`/api/ado/tasks/${id}/pipelines`, { pat });
export const adoCommit = (id, form) => fetch(`/api/ado/tasks/${id}/commit`, { method: 'POST', body: form }).then(json);

export const adoCreateTasks = (pid, body) => post(`/api/ado/projects/${pid}/create-tasks`, body);
export const adoFetchTasks = (pid, body) => post(`/api/ado/projects/${pid}/fetch-tasks`, body);
export const codePropose = (tid, body) => post(`/api/code/${tid}/propose`, body);
export const codeApply = (tid, body) => post(`/api/code/${tid}/apply`, body);

export const getSettings = () => fetch('/api/settings').then(json);
export const saveSettings = (body) =>
  fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json);
export const adoProjects = () => fetch('/api/ado-projects').then(json);

export const adoRepos = (project) => fetch(`/api/ado-repos?project=${encodeURIComponent(project)}`).then(json);
export const adoBranches = (project, repoId) => fetch(`/api/ado-branches?project=${encodeURIComponent(project)}&repoId=${encodeURIComponent(repoId)}`).then(json);

export const getSkills = () => fetch('/api/skills').then(json);
