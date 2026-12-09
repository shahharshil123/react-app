import { useRef, useState } from 'react';
import SkillBadge, { fileSkillId } from './SkillBadge.jsx';

// Recursively read a dropped folder (webkitGetAsEntry) into File objects.
async function readEntry(entry) {
  if (entry.isFile) return [await new Promise((res, rej) => entry.file(res, rej))];
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    all.push(...batch);
  }
  return (await Promise.all(all.filter((e) => !/^(node_modules|\.git)$/.test(e.name)).map(readEntry))).flat();
}

export default function DropZone({ files, onChange, rules }) {
  const [over, setOver] = useState(false);
  const input = useRef();

  const add = (incoming) => {
    const key = (f) => `${f.name}:${f.size}`;
    const seen = new Set(files.map(key));
    onChange([...files, ...incoming.filter((f) => !seen.has(key(f)))]);
  };

  const onDrop = async (e) => {
    e.preventDefault();
    setOver(false);
    const items = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    if (items.length) add((await Promise.all(items.map(readEntry))).flat());
    else add([...e.dataTransfer.files]);
  };

  return (
    <div>
      <div
        className={`dropzone ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        onClick={() => input.current.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && input.current.click()}
      >
        <strong>Drag &amp; drop files or folders here</strong>
        <span>or click to browse — .md, .txt, .docx, .pdf, code, any text file</span>
        <input ref={input} type="file" multiple hidden onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
      </div>
      {files.length > 0 && (
        <ul className="filelist">
          {files.map((f, i) => (
            <li key={i}>
              <span title={f.name}>{f.name}</span>
              {rules && <SkillBadge rules={rules} id={fileSkillId(rules, f.name)} />}
              <small>{(f.size / 1024).toFixed(1)} KB</small>
              <button type="button" className="link" onClick={() => onChange(files.filter((_, j) => j !== i))}>remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
