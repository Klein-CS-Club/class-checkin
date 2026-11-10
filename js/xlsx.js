// Reads the first sheet of an .xlsx file as rows of text, with no library: an .xlsx is a zip of XML files and
// the browser's DecompressionStream does the unzipping. Only what a roster needs: values, not formulas or styles.
// Nothing leaves the device. Throws an Error with a plain message when the file isn't a readable .xlsx.

const decoder = new TextDecoder();

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// { 'xl/workbook.xml': { method, size, offset }, ... } from the zip's central directory.
function zipEntries(view) {
  let end = view.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('That file isn’t an Excel (.xlsx) file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = {};
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('That Excel file is damaged.');
    const nameLength = view.getUint16(at + 28, true);
    const skip = nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const name = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + at + 46, nameLength));
    entries[name] = { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) };
    at += 46 + skip;
  }
  return entries;
}

async function readEntry(view, entry) {
  const at = entry.offset;
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const data = new Uint8Array(view.buffer, view.byteOffset + start, entry.size);
  if (entry.method === 0) return decoder.decode(data);
  if (entry.method === 8) return decoder.decode(await inflate(data));
  throw new Error('That Excel file uses a compression this app can’t read. Save it as CSV instead.');
}

const unescapeXml = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// The text of every <t> inside a chunk of XML, joined (a cell can hold several styled runs).
const textOf = (xml) => unescapeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

// "C7" → 2
const columnIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export async function rowsFromXlsx(buffer) {
  const view = new DataView(buffer);
  const entries = zipEntries(view);
  const read = async (name) => (entries[name] ? readEntry(view, entries[name]) : null);

  // The first sheet in the workbook, through its relationship id; sheet1.xml when that can't be worked out.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const workbook = await read('xl/workbook.xml');
  const rels = await read('xl/_rels/workbook.xml.rels');
  const rid = workbook && /<sheet\s[^>]*?r:id="([^"]+)"/.exec(workbook)?.[1];
  const target = rid && rels && new RegExp(`<Relationship\\s[^>]*?Id="${rid}"[^>]*?>`).exec(rels)?.[0].match(/Target="([^"]+)"/)?.[1];
  if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const sheet = await read(sheetPath);
  if (sheet === null) throw new Error('That file isn’t an Excel (.xlsx) workbook with a sheet in it.');

  const shared = await read('xl/sharedStrings.xml');
  const strings = shared ? [...shared.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, ''))) : [];

  const rows = [];
  for (const rowMatch of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cell of rowMatch[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1];
      const type = /\bt="([^"]*)"/.exec(attrs)?.[1];
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const inner = cell[2] ?? '';
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value = '';
      if (type === 'inlineStr') value = textOf(inner);
      else if (type === 's') value = strings[Number(raw)] ?? '';
      else if (raw !== undefined) value = unescapeXml(raw);
      const col = ref ? columnIndex(ref) : row.length;
      while (row.length < col) row.push('');
      row[col] = value;
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => String(v).trim()));
}
