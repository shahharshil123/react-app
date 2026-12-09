# Project Analyzer

A local web app (React + Express + SQLite) that turns **client requirement documents** and **QA/Helix bug tickets** into work in Azure DevOps (ADO), and can draft the code change and push it to a branch.

| Documentation | What it covers |
|---|---|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | How to use each screen and workflow |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Folder layout, data model, how scanning and write-back work |
| [docs/API.md](docs/API.md) | Every HTTP endpoint |
| [CHANGELOG.md](CHANGELOG.md) | What changed, newest first |
| [CLAUDE.md](CLAUDE.md) | Rules for keeping these docs current |
| [.claude/skills/](.claude/skills/) | Claude Code skills: `requirements-to-ado-tasks` plus one reader per category — `crawl-web-links`, `read-images`, `read-office-documents`, `read-pdf-documents` |

## Two workflows
1. **New requirement** — upload documents → scan → tasks → create them in ADO → fetch back → plan the day → *Implement this task* (propose code, push to a branch, update the ADO task).
2. **Bug** — paste an ADO bug (or Helix) link → the bug appears in its own panel (no tasks) → *Implement fix* → *Update ADO bug* (State, assignee, ETA, Management Status, comment).

## Quick start
```bash
npm run install:all
npm run dev        # UI http://localhost:5173, API http://localhost:4000
```
Production: `npm run build && npm start` (UI + API on :4000).

Then, at the top of the page, enter your **ADO base URL** (e.g. `https://dev.azure.com/YourOrg`) and **PAT**, click **Save as default**, and pick an **ADO project**.

## Configuration
| Setting | Where | Notes |
|---|---|---|
| ADO base URL + PAT | Top bar → *Save as default* | Stored in `server/data/settings.json` (git-ignored, plain text) |
| `ANTHROPIC_API_KEY` | Server environment | Needed for *Implement fix / Implement this task* and for reading images |
| `CODEGEN_MODEL` | Server environment (optional) | Defaults to `claude-sonnet-5-5` |
| `HELIX_REST_URL`, `HELIX_TOKEN` | Server environment (optional) | Helix REST host / AR-JWT token |
| `PORT` | Server environment (optional) | Defaults to 4000 |

PAT scopes: Work Items (Read & Write), Code (Read & Write), Build (Read).

## Safety rules built in
- Nothing is written to ADO or a repo without **Preview** and an explicit **confirm** tick.
- The PAT is never committed; the API only answers the local UI (CORS allow-list).
- Bugs never create tasks; existing-project scans never create repo-gap/TODO tasks.
