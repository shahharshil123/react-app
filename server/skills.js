// Skill registry: which reader handles which kind of input. Mirrors the Claude Code skills in
// .claude/skills/ (crawl-web-links, read-images, read-office-documents, read-pdf-documents).
export const SKILLS = [
  { id: 'web-crawl', name: 'Website crawling', claudeSkill: 'crawl-web-links', handles: 'Helix tickets, ADO work items, ADO repos, web pages' },
  { id: 'images', name: 'Image reading', claudeSkill: 'read-images', handles: '.png .jpg .jpeg .webp' },
  { id: 'office', name: 'Word / Excel / PowerPoint', claudeSkill: 'read-office-documents', handles: '.doc .docx .xlsx .ppt .pptx' },
  { id: 'pdf', name: 'PDF reading', claudeSkill: 'read-pdf-documents', handles: '.pdf' },
  { id: 'text', name: 'Text & code', claudeSkill: null, handles: '.md .txt .csv, source code and other text files' },
];

export const EXT_RULES = {
  png: 'images', jpg: 'images', jpeg: 'images', webp: 'images',
  doc: 'office', docx: 'office', xls: 'office', xlsx: 'office', ppt: 'office', pptx: 'office',
  pdf: 'pdf',
};

// First match wins. Patterns are plain regex sources so the UI can reuse them.
export const URL_RULES = [
  { pattern: '_workitems/edit/[0-9]+', label: 'ADO work item', skill: 'web-crawl' },
  { pattern: '[.]onbmc[.]com', label: 'Helix ticket', skill: 'web-crawl' },
  { pattern: '(dev[.]azure[.]com|[.]visualstudio[.]com)/.*_git/', label: 'ADO repo', skill: 'web-crawl' },
  { pattern: '.', label: 'Web page', skill: 'web-crawl' },
];

export const skillForFile = (name) => EXT_RULES[(name.split('.').pop() || '').toLowerCase()] || 'text';
export const classifyUrl = (url) => URL_RULES.find((r) => new RegExp(r.pattern, 'i').test(url)) || URL_RULES[URL_RULES.length - 1];
