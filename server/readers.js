// File readers, one per skill category. Each returns { text } or { skipped: 'reason' }.
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

const MEDIA = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const ext = (n) => (n.split('.').pop() || '').toLowerCase();

async function readXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const out = [];
  wb.eachSheet((ws) => {
    out.push(`## Sheet: ${ws.name}`);
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const cells = row.values.slice(1).map((v) => (v && typeof v === 'object' ? (v.text ?? v.result ?? v.richText?.map((r) => r.text).join('') ?? '') : v ?? ''));
      if (cells.some((c) => String(c).trim())) out.push(`Row ${n}: ${cells.join(' | ')}`);
    });
  });
  return out.join('\n');
}

async function readPptx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const text = (xml) => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  const out = [];
  for (const f of slides) {
    const n = f.match(/\d+/)[0];
    out.push(`## Slide ${n}\n${text(await zip.file(f).async('string'))}`);
    const notes = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    if (notes) out.push(`Notes: ${text(await notes.async('string'))}`);
  }
  return out.join('\n');
}

async function readImage(buffer, e) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { skipped: 'Images are read with Claude vision — set ANTHROPIC_API_KEY on the server.' };
  if (buffer.length > 5 * 1024 * 1024) return { skipped: 'Image is larger than 5 MB.' };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.CODEGEN_MODEL || 'claude-sonnet-5-5', max_tokens: 4000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: MEDIA[e], data: buffer.toString('base64') } },
        { type: 'text', text: 'Transcribe all text in this image exactly, line by line. Then list requirement-relevant observations: highlighted/red-boxed areas, annotations, field names, error messages, and what change they imply. Plain text only.' },
      ] }],
    }),
  });
  if (!r.ok) return { skipped: `Claude vision returned ${r.status}.` };
  return { text: (await r.json()).content?.map((c) => c.text).join('') || '' };
}

export async function readFileBySkill(skill, name, buffer) {
  const e = ext(name);
  if (skill === 'images') return readImage(buffer, e);
  if (skill === 'pdf') return { text: (await pdfParse(buffer)).text };
  if (skill === 'office') {
    if (e === 'docx') return { text: (await mammoth.extractRawText({ buffer })).value };
    if (e === 'xlsx') return { text: await readXlsx(buffer) };
    if (e === 'pptx') return { text: await readPptx(buffer) };
    return { skipped: `Legacy .${e} is a binary format — save it as ${e === 'doc' ? '.docx' : e === 'xls' ? '.xlsx' : '.pptx'} and upload again.` };
  }
  if (/^(zip|exe|dll|bin|gif|mp4|mov)$/.test(e)) return { skipped: 'Unsupported file type.' };
  return { text: buffer.toString('utf8') };
}
