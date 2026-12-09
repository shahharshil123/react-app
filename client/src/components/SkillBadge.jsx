// Small coloured label showing which skill reads a file or link.
export function skillOf(rules, id) {
  return rules?.skills.find((s) => s.id === id);
}

export const fileSkillId = (rules, name) => rules?.extRules[(name.split('.').pop() || '').toLowerCase()] || 'text';

export const urlRuleOf = (rules, url) => rules?.urlRules.find((r) => new RegExp(r.pattern, 'i').test(url));

export default function SkillBadge({ rules, id, extra }) {
  const s = skillOf(rules, id);
  return (
    <span className={`skillbadge sk-${id}`} title={s ? `${s.name} — ${s.handles}` : id}>
      {s ? s.name : id}{extra ? ` · ${extra}` : ''}
    </span>
  );
}

// "Image reading ×2 · PDF reading ×1" summary chips
export function SkillSummary({ rules, ids }) {
  const counts = ids.reduce((m, id) => ({ ...m, [id]: (m[id] || 0) + 1 }), {});
  const entries = Object.entries(counts);
  if (!entries.length) return null;
  return (
    <div className="row">
      <small>Skills that will be used:</small>
      {entries.map(([id, n]) => <SkillBadge key={id} rules={rules} id={id} extra={`×${n}`} />)}
    </div>
  );
}
