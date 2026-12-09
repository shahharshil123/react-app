# Changelog

Newest first. Update this file with every change (see [CLAUDE.md](CLAUDE.md)).

## 2026-12-09
- **Skills by category:** `crawl-web-links`, `read-images`, `read-office-documents`, `read-pdf-documents` (Claude Code skills, each self-updating); `requirements-to-ado-tasks` now delegates to them.
- **UI shows the skill used:** every uploaded file and pasted link gets a skill badge, a "Skills that will be used" summary appears before scanning, and the project card lists each source with its skill, status (read/skipped/failed) and note.
- Scan now reads `.xlsx` (every sheet/row), `.pptx` (slides + notes) and `.docx`; images are transcribed with Claude vision when `ANTHROPIC_API_KEY` is set; legacy `.doc/.xls/.ppt` are skipped with a re-save hint.
- New `GET /api/skills`; `sources` table gained `skill`, `status`, `note`.
- **Skill `requirements-to-ado-tasks`** (`.claude/skills/`): reads uploaded documents line by line, crawls ADO/Helix links, designs tasks, previews and creates them in ADO after confirmation; extends its own `reference/document-types.md` when a new document type appears.
- New endpoints `POST /api/crawl` (read an ADO work item / Helix ticket / link with saved credentials) and `POST /api/ado/work-items` (create work items from a list, with dry run).
- Added project documentation: README, USER_GUIDE, ARCHITECTURE, API, CHANGELOG, CLAUDE.md.

## 2026-12-08
- **Update ADO bug card:** promotes the files from *Implement fix* to pipeline branches; removed the PAT box and manual upload.
- Vite polls for file changes (fixes stale-module "no default export" error on Windows).
- Bug click only folds details; *Implement fix* and *Update ADO bug* are separate cards for the selected bug.
- ADO sync and Tasks cards hidden for bug-only scans.
- Existing project: tasks only from new requirements / feature tickets (no repo-gap or TODO tasks).
- Repo dropdown shows names only; repo URL in a disabled field.
- **Implement fix** for bugs (propose → review → push to `bugfix/ado-<id>`).
- Project name field removed (derived automatically).
- Per-form PAT fields removed; saved PAT used everywhere.
- Repository and branch dropdowns for the selected ADO project.
- Saved PAT shown in a disabled input with Hide/Change; CORS restricted to the local UI.
- UI redesign (top bar, design tokens, tables, panels).
- ADO base URL and PAT stored as local defaults; ADO project picker.
- Requirements → ADO tasks (create/fetch), per-task *Implement this task* (propose/push).
- Close-out defaults: State=Fixed, ETA=date fixed, assignee=bug creator; pipelines pre-selected by area.
- Bugs shown separately (no tasks); Helix AR-JWT token support and clearer SSO error.
- ADO work item and Helix ticket ingestion.
- Initial version: scan files/Azure repo, generate `.md` and tasks, plannable grid.
