# Document types — how to read them

Living reference for the `requirements-to-ado-tasks` skill. Detailed per-category procedures live in the category skills (`crawl-web-links`, `read-images`, `read-office-documents`, `read-pdf-documents`); this file is the quick index. **Extend it whenever a new type or layout shows up** (step 8 of SKILL.md). Patterns only — no client content, names or credentials.

Format of an entry: **Recognise it by** · **How to read** · **What to extract** · **Pitfalls**.

---

## Markdown / plain text (`.md`, `.txt`, `.rst`)
- **Recognise:** headings (`#`), bullets, numbered lists; sometimes `REQ-123` ids.
- **Read:** `Read` the whole file; chunk with `offset/limit` beyond ~2000 lines.
- **Extract:** each bullet/sentence with shall/must/should/will/can; acceptance criteria under headings like *Acceptance*, *Done when*.
- **Pitfalls:** nested bullets belong to their parent requirement; checkboxes `[x]` may mean already done.

## Word (`.docx`)
- **Recognise:** `.docx` (zip with `word/document.xml`).
- **Read:** extract text with the project's `mammoth` (`node -e "require('mammoth').extractRawText({path:'file.docx'}).then(r=>console.log(r.value))"` run from `server/`), or unzip and strip tags from `word/document.xml`. Also check `word/comments.xml` for reviewer comments.
- **Extract:** numbered clauses, tables (one requirement per row), comments, tracked changes (treat insertions as current, deletions as removed).
- **Pitfalls:** tables flatten into lines — re-associate columns; headers/footers carry version/status ("DRAFT").

## PDF (`.pdf`)
- **Recognise:** `.pdf`.
- **Read:** `Read` with `pages` ≤ 20 at a time through the final page. If a page returns no text it is scanned: view it as an image and transcribe.
- **Extract:** as for Word; page numbers go in the source reference.
- **Pitfalls:** two-column layouts interleave; footnotes and appendices often hold constraints.

## Spreadsheet (`.xlsx`, `.csv`)
- **Recognise:** rows with columns such as ID / Requirement / Priority / Owner / Status.
- **Read:** CSV via `Read`; XLSX convert each sheet to CSV first (the user can export, or use a library available in the environment). Read **every sheet and every row**, including hidden ones if exposed.
- **Extract:** one requirement per row; map Priority/Status columns; carry the row number as the source.
- **Pitfalls:** merged cells hide values (inherit from the row above); rows with Status = Done/Cancelled are not new work — list them separately.

## User stories
- **Recognise:** "As a <role>, I want <goal> so that <benefit>", often with Given/When/Then.
- **Extract:** story → one task (or split by acceptance criterion); Given/When/Then → acceptance checklist.
- **Pitfalls:** epics vs stories — an epic becomes several tasks.

## BRD / SRS / functional spec
- **Recognise:** numbered sections (3.2.1), IDs (FR-, NFR-, REQ-), glossary, appendices.
- **Extract:** functional vs non-functional requirements (performance, security, audit, availability); glossary terms to resolve ambiguity.
- **Pitfalls:** requirements are scattered into appendices/tables; "see section X" cross-references must be followed.

## Meeting notes / emails
- **Recognise:** dates, attendee lists, "Action:", "Decision:", quoted reply chains.
- **Extract:** decisions and action items only; ignore chatter. Latest message in a thread wins over earlier ones.
- **Pitfalls:** quoted history repeats old requirements — de-duplicate.

## Presentations (`.pptx`)
- **Read:** extract slide text and speaker notes; view diagram slides as images.
- **Pitfalls:** requirements often live only in diagrams or notes.

## Images / screenshots (`.png`, `.jpg`)
- **Read:** view the image; transcribe labels, annotations, red boxes, field names.
- **Extract:** UI changes implied by annotations (e.g. a highlighted field = field to change/add).

## ADO work item (link `…/_workitems/edit/<id>`)
- **Read:** `POST /api/crawl` → title, type, state, severity/priority, area path, description, repro steps, acceptance criteria, comments.
- **Extract:** Feature/User Story/Task → task candidates. **Bug → never a task** (bug workflow).
- **Pitfalls:** related/child links are not included — follow only same-organisation URLs found in the text, one level.

## Helix ticket (link `…onbmc.com/smartit/app/#/incidentPV/<id>`)
- **Read:** `POST /api/crawl` (needs Remedy/API login or AR-JWT token; SSO-only logins are rejected).
- **Extract:** summary, notes, impact/urgency, resolution. Incidents are bugs; work orders/changes may become tasks.

## Generic web link
- **Read:** `POST /api/crawl` (HTML is stripped to text). Pages behind a login return nothing useful — say so.

---

## Priority wording
| Wording | Priority |
|---|---|
| must, shall, required, critical, mandatory | High |
| should, expected, recommended | Medium |
| may, could, nice to have, optional | Low |

## Log of additions
- 2026-12-09 — Initial set of document types.
