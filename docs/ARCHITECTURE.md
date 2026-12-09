# Architecture

```
project-analyzer/
├─ client/                    React 18 + Vite (port 5173, proxies /api → 4000)
│  └─ src/
│     ├─ App.jsx              page layout, settings, selected project/bug state
│     ├─ api.js               fetch wrappers for every endpoint
│     └─ components/
│        ├─ SettingsBar       ADO base URL, PAT (locked display), project dropdown
│        ├─ ProjectForm       new/existing radio, repo+branch picker, sources, Helix block
│        ├─ RepoPicker        repository + branch dropdowns, disabled URL field
│        ├─ DropZone          drag & drop / browse (files and folders)
│        ├─ BugList           bugs/incidents list + details
│        ├─ CodePanel         propose → review → push (tasks and bugs)
│        ├─ FinishPanel       "Update ADO bug": promote fix to pipelines, update fields
│        ├─ AdoSync           create tasks in ADO / fetch back
│        └─ TaskGrid          plannable task grid (day selection, done, filters)
├─ server/                    Express + SQLite (better-sqlite3), ESM
│  ├─ index.js                routes: scan, projects, tasks, settings, ADO lookups
│  ├─ analyzer.js             heuristic analysis → tasks + markdown
│  ├─ skills.js               skill registry: extension/URL → skill (served by GET /api/skills)
│  ├─ readers.js              file readers per skill (docx, xlsx, pptx, pdf, images via Claude vision)
│  ├─ azure.js                read ADO repos / generic links
│  ├─ tickets.js              ADO work items + BMC Helix tickets
│  ├─ ado-write.js            update bug, list pipelines, commit to pipeline branches
│  ├─ ado-tasks.js            create/fetch work items, code propose/apply (Claude)
│  ├─ settings.js             saved base URL + PAT (server/data/settings.json)
│  ├─ db.js                   schema + lightweight migrations
│  ├─ data/                   app.db, settings.json   (git-ignored)
│  └─ workspace/              generated PROJECT_ANALYSIS.md / TASKS.md (git-ignored)
├─ .claude/skills/            Claude Code skills: requirements-to-ado-tasks (orchestrator),
│                             crawl-web-links, read-images, read-office-documents, read-pdf-documents
└─ docs/                      this documentation
```

## Data model (SQLite)
- **projects** — id, name, type (`new|existing`), repo_url, summary, created_at
- **sources** — project_id, kind (`upload|azure-repo|link|ticket`), name, size, `skill` (`web-crawl|images|office|pdf|text`), `status` (`read|skipped|failed`), `note`
- **tasks** — project_id, title, details, category, priority, estimate_hrs, source, done, planned_date, `kind` (`task|bug`), `meta` (JSON: ticket/ADO identity), `ado_id`, `ado_state`

Bugs are rows with `kind='bug'`; the UI splits them from tasks.

## Scan pipeline (`POST /api/scan`)
1. Collect sources: uploaded files (text, `.docx` via mammoth, `.pdf` via pdf-parse), the Azure repo (≤400 text files, ≤400 KB each), pasted links, ADO work items / Helix tickets.
2. `analyzer.js`: detect stack; extract requirement sentences (shall/must/should…) **only from non-repo sources**; build tasks.
3. Rules: bugs → `kind='bug'`, no task; existing project → no scaffolding, no repo-gap or TODO tasks; new project → scaffolding + requirement tasks.
4. Persist in one transaction and write the two markdown files.

## Write-back and code generation
- Every outward action has `dryRun` (Preview) and a UI confirm checkbox.
- **Create tasks:** JSON-patch `POST …/_apis/wit/workitems/$Task`.
- **Update bug:** JSON-patch with `System.AssignedTo`, `System.State`, custom fields resolved **by display name** (`Management Status`, `ETA`), comment via `System.History`.
- **Pipelines:** `_apis/build/definitions`; a pipeline is *suggested* when its name/repo matches the last segment of the bug's Area Path.
- **Code change:** `ado-tasks.js` picks relevant files by keyword scoring, asks Claude (`/v1/messages`) for full-file replacements as JSON, and the user reviews them. Apply: Azure → create branch from base then `pushes` API; local path → `git checkout -b`, commit, push.

## Security notes
- PAT stored in plain text in `server/data/settings.json` (git-ignored). Requests that send no PAT (or `__saved__`) use it server-side.
- `GET /api/settings` returns the saved PAT to the UI, so CORS is limited to localhost origins.
- The PAT and Helix credentials are never logged or committed.

## Skill: requirements-to-ado-tasks
A project skill in `.claude/skills/`. Claude reads the uploaded documents in full, crawls links through `POST /api/crawl`, designs tasks, previews with `POST /api/ado/work-items` (`dryRun`), and creates them only after the user confirms. The PAT stays server-side. When a new document type or layout is met, the skill appends a pattern entry to `reference/document-types.md` and logs the change in `SKILL.md`.

## Skills by category
| Skill id (UI) | Claude Code skill | Handles | In-app reader |
|---|---|---|---|
| `web-crawl` Website crawling | `crawl-web-links` | Helix, ADO work items/repos, web pages | `tickets.js`, `azure.js` |
| `images` Image reading | `read-images` | .png .jpg .jpeg .webp | Claude vision (needs `ANTHROPIC_API_KEY`) |
| `office` Word / Excel / PowerPoint | `read-office-documents` | .doc .docx .xlsx .ppt .pptx | mammoth, exceljs, jszip; legacy binary formats skipped |
| `pdf` PDF reading | `read-pdf-documents` | .pdf | pdf-parse (scanned PDFs need the skill's image fallback) |
| `text` Text & code | — | .md .txt .csv, code | UTF-8 read |

`server/skills.js` is the single source of truth for the mapping; the UI fetches it from `GET /api/skills`, so a new extension is added in one place.
