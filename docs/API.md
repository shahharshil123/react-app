# HTTP API

All routes are under `/api`. JSON requests that omit `pat` (or send `"__saved__"`) use the saved PAT.

## Projects and tasks
| Method | Path | Purpose |
|---|---|---|
| POST | `/scan` | multipart: `projectType`, `repoUrl`, `links` (JSON array), `files[]`, Helix fields (`helixUser`, `helixPass`, `helixToken`, `helixRestUrl`). Returns `{ projectId, warnings }` |
| GET | `/skills` | skill registry: `{ skills[{id,name,claudeSkill,handles}], urlRules[{pattern,label,skill}], extRules{ext:skillId} }` — the UI uses it to label files and links |
| GET | `/projects` | list projects |
| GET | `/projects/:id` | project + tasks (incl. bugs) + sources (each with `skill`, `status` read|skipped|failed, `note`) |
| DELETE | `/projects/:id` | delete project and its tasks |
| GET | `/projects/:id/md/:file` | `analysis` or `tasks` markdown |
| PATCH | `/tasks/:id` | `{ done?, planned_date? }` |
| POST | `/tasks/bulk` | `{ ids, planned_date }` plan/unplan many |

## Settings and ADO lookups
| Method | Path | Purpose |
|---|---|---|
| GET/PUT | `/settings` | `adoBaseUrl`, `pat` (PUT: `pat`, `clearPat`) |
| GET | `/ado-projects` | projects in the saved organisation |
| GET | `/ado-repos?project=` | repos (id, name, url, defaultBranch) |
| GET | `/ado-branches?project=&repoId=` | branch names |

## ADO write-back (all support `dryRun: true`)
| Method | Path | Body |
|---|---|---|
| POST | `/ado/tasks/:id/update` | `assignedTo, state, managementStatus, eta, comment` (bug task id) |
| POST | `/ado/tasks/:id/pipelines` | list pipelines + `suggested` flag |
| POST | `/ado/tasks/:id/commit` | multipart: `targets`, `paths`, `files[]`, `message`, `dryRun` |
| POST | `/ado/projects/:pid/create-tasks` | `adoProjectUrl, workItemType, tags, taskIds, dryRun` |
| POST | `/ado/work-items` | `adoProjectUrl, workItemType, tags, areaPath, iterationPath, items[{title, description, priority, estimate_hrs, source}], dryRun` — creates work items from a list (max 100); returns `[{title, adoId, url, ok}]` |
| POST | `/crawl` | `{ url, helixUser?, helixPass?, helixToken?, helixRestUrl? }` → `{ kind: ado-work-item|helix-ticket|link, text, ticket? }` — read-only, uses the saved PAT |
| POST | `/ado/projects/:pid/fetch-tasks` | `adoProjectUrl, scope: tag\|mine` |

## Code generation
| Method | Path | Body |
|---|---|---|
| POST | `/code/:taskId/propose` | `{ repo: {type:'azure',url,branch}\|{type:'local',path}, instructions }` → `{ summary, changes[{path,content,before}] }` |
| POST | `/code/:taskId/apply` | `{ repo, branch, baseBranch, changes, message, adoProjectUrl, newState, dryRun }` |

Errors are returned as `{ "error": "message" }` with HTTP 4xx/5xx.
