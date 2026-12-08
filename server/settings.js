// Locally stored defaults (ADO base URL + PAT). Lives in server/data/ which is git-ignored.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'settings.json');

export function getSettings() {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
export function saveSettings(patch) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = { ...getSettings(), ...patch };
  fs.writeFileSync(file, JSON.stringify(next, null, 2), { mode: 0o600 });
  return next;
}
// A request that sends no PAT (or the "__saved__" marker) uses the stored one.
export const resolvePat = (p) => (!p || p === '__saved__' ? getSettings().pat || '' : p);
