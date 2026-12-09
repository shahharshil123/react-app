# User guide

## 1. One-time setup (top bar)
1. **ADO base URL** — `https://dev.azure.com/<Org>`.
2. **Azure PAT** — paste it, then **Save as default**. It then shows locked; **Show/Hide** toggles visibility, **Change** edits, **forget saved PAT** removes it.
3. **ADO project** — choose from the dropdown (loaded from your organisation). The choice is remembered in the browser.

The green badge in the header shows *ADO connected* once the URL and PAT are saved.

## 2. Scan form
**New project** — upload requirement files (drag & drop files/folders, or browse; `.md .txt .docx .pdf` and code files). You can also paste links.
**Existing project** — pick a **Repository** and **Branch** from the dropdowns (names only; the repository URL appears in a disabled field). *Enter a repo URL manually* is available as a fallback.

Paste ADO bug links (`…/_workitems/edit/<id>`) or Helix links in the links box, one per line. Press **Scan & Generate Tasks**. The project name is derived automatically (repo name → ticket → first file).

### Which skill reads what
Every file and link shows a coloured **skill badge** as soon as you add it, with a *Skills that will be used* summary above the Scan button. After the scan, the project card lists each source with its skill, status (read / skipped / failed) and a note.

| Badge | Reads |
|---|---|
| Website crawling | Helix tickets, ADO work items, ADO repos, web pages |
| Image reading | .png .jpg .jpeg .webp (needs `ANTHROPIC_API_KEY`; otherwise *skipped*) |
| Word / Excel / PowerPoint | .docx, .xlsx (all sheets/rows), .pptx (slides + notes); legacy .doc/.xls/.ppt are skipped — re-save in the modern format |
| PDF reading | .pdf (scanned PDFs have no text) |
| Text & code | .md .txt .csv and source files |

### What a scan produces
| You provide | Result |
|---|---|
| New project + documents | Scaffolding + requirement tasks (task grid + ADO sync) |
| Existing project + repo + bug link | **No tasks**, just the bug in *Bugs / incidents* |
| Existing project + repo + new requirement document | Tasks from the document only |
| Feature/work-order ticket link | A task |
| Bug/incident/defect link | A bug (never a task) |

Reference files `PROJECT_ANALYSIS.md` and `TASKS.md` are generated per scan (links on the project card, copies in `server/workspace/`).

## 3. New requirement workflow
1. **ADO sync** card → *Preview creation* → tick confirm → **Create tasks in ADO** (work items tagged `ProjectAnalyzer`).
2. **Fetch tasks from ADO** pulls them back (this app's tasks, or everything assigned to you).
3. **Tasks** grid → choose a *Plan for day* date and tick tasks for that day; tick *Done* when finished. Search and filter by category/priority; expand a row for sub-steps.
4. Expand a task → **Implement this task**: pick repo/branch, optional instructions, **Propose code changes**, review the before/after, tick confirm, **Apply & push** (new branch, ADO task commented and its state updated).

The ADO sync and Tasks cards only appear when the scan produced tasks.

## 4. Bug workflow
1. The bug appears under **Bugs / incidents**. Click it to fold/unfold the details; the cards below stay in place.
2. **Implement fix** card — choose repo/branch (a branch like `bugfix/ado-<id>` is pre-filled), **Propose code changes**, review, confirm, **Apply & push**. The commit message links the work item.
3. **Update ADO bug** card:
   - *1. Promote the fix to pipeline branches (optional)* — load pipelines (only those matching the bug's area are pre-selected), preview, confirm, **Commit**.
   - *2. Update the bug* — defaults: assignee = bug creator, State = **Fixed**, ETA = today, Management Status = Green, plus a Discussion comment. **Preview**, tick confirm, **Update bug**.

## 4b. Claude skill: requirements-to-ado-tasks
In Claude Code, open this project and say e.g. *"Create ADO tasks from these documents"* with the files (or ADO/Helix links). The skill reads every file line by line, crawls the links, shows a task preview (plus bugs found, open questions, contradictions) and asks for confirmation before creating the tasks in ADO. The Project Analyzer server must be running (`npm run dev`). When it meets a new kind of document it adds that pattern to `.claude/skills/requirements-to-ado-tasks/reference/document-types.md`.

## 5. Helix tickets
Helix REST needs either a Remedy/API account (username + password) or an AR-JWT token; SSO-only logins are rejected. Enter these in the Helix block that appears when a Helix link is pasted.

## 6. Troubleshooting
| Symptom | Fix |
|---|---|
| *does not provide an export named 'default'* in the console | Restart `npm run dev`, hard-refresh (Ctrl+Shift+R) |
| *Field "Management Status" was not found* | The project lacks that field; check its display name in ADO |
| ADO rejects State "Fixed" | Use a state your process defines (the bug's allowed states) |
| Push rejected | The branch is protected — use a new branch and a pull request |
| *ANTHROPIC_API_KEY is not set* | Set it in the server environment and restart |
