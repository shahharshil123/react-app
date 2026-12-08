
## Requirements → ADO tasks → code
1. Upload client documents → **Scan** → tasks are generated.
2. **ADO sync** panel: preview, then create the tasks as work items (tagged `ProjectAnalyzer`); **Fetch tasks from ADO** pulls them back.
3. Select tasks for the day in the grid; expand a task → **Implement this task**: give an Azure repo URL or local path, review the proposed diff, then push to a branch and update the ADO task.

Code generation calls the Claude API: set `ANTHROPIC_API_KEY` (optional `CODEGEN_MODEL`) in the server environment.
Azure PAT scopes: Work Items (Read & Write), Code (Read & Write), Build (Read). The PAT is entered in the UI and never stored.
