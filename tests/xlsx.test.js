import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { rowsFromXlsx } from '../js/xlsx.js';
import { rosterRowsFrom, planRoster } from '../js/roster.js';

// A tiny zip writer, enough to build a workbook shaped like the ones Excel and Sheets save.
function zip(files, { store = false } = {}) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = store ? raw : deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(store ? 0 : 8, 10);
    head.writeUInt32LE(data.length, 20); head.writeUInt32LE(raw.length, 24); head.writeUInt16LE(n.length, 28);
    head.writeUInt32LE(offset, 42);
    parts.push(local, n, data);
    central.push(head, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  const out = Buffer.concat([...parts, cd, end]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

const WORKBOOK = '<workbook><sheets><sheet name="Roster" sheetId="1" r:id="rId7"/></sheets></workbook>';
const RELS = '<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet2.xml"/></Relationships>';
const STRINGS = '<sst><si><t>Period</t></si><si><t>Name</t></si><si><r><t>Zoë </t></r><r><t>Bennett</t></r></si><si><t>Ann &amp; Co</t></si></sst>';
const SHEET = `<worksheet><sheetData>
  <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
  <row r="2"><c r="A2"><v>1</v></c><c r="C2" t="s"><v>2</v></c></row>
  <row r="3"><c r="A3" t="inlineStr"><is><t>5B</t></is></c><c r="C3" t="s"><v>3</v></c></row>
  <row r="4"><c r="A4"/><c r="B4"/></row>
</sheetData></worksheet>`;
const book = { 'xl/workbook.xml': WORKBOOK, 'xl/_rels/workbook.xml.rels': RELS, 'xl/sharedStrings.xml': STRINGS, 'xl/worksheets/sheet2.xml': SHEET };

test('reads shared strings, inline strings, numbers and skipped columns from the first sheet', async () => {
  const rows = await rowsFromXlsx(zip(book));
  assert.deepEqual(rows, [['Period', '', 'Name'], ['1', '', 'Zoë Bennett'], ['5B', '', 'Ann & Co']]);
});

test('stored (uncompressed) entries and a missing workbook.xml still read sheet1', async () => {
  const files = { 'xl/sharedStrings.xml': STRINGS, 'xl/worksheets/sheet1.xml': SHEET };
  const rows = await rowsFromXlsx(zip(files, { store: true }));
  assert.equal(rows[1][2], 'Zoë Bennett');
});

test('a sheet from Excel goes through the roster planner', async () => {
  const { rows } = rosterRowsFrom(await rowsFromXlsx(zip(book)));
  const { groups } = planRoster(rows, []);
  assert.deepEqual(groups.map((g) => [g.name, g.names]), [['Period 1', ['Zoë Bennett']], ['Period 5 - B lunch', ['Ann & Co']]]);
});

test('something that is not an .xlsx gets a plain message', async () => {
  await assert.rejects(rowsFromXlsx(new TextEncoder().encode('Period,Name\n1,Ann\n'.repeat(5)).buffer), /isn’t an Excel/);
  await assert.rejects(rowsFromXlsx(zip({ 'readme.txt': 'hi' })), /workbook with a sheet/);
});
