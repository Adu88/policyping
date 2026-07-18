import * as XLSX from 'xlsx';

export function buildXlsBuffer(
rows: Record<string, unknown>[],
opts: { renameHeader?: [string, string] } = {},
): ArrayBuffer {
const data = rows.map(r => {
  if (!opts.renameHeader) return r;
  const [from, to] = opts.renameHeader;
  const { [from]: v, ...rest } = r;
  return { ...rest, [to]: v };
});
const ws = XLSX.utils.json_to_sheet(data);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'polite');
const out = XLSX.write(wb, { type: 'array', bookType: 'xls' });
return out as ArrayBuffer;
}
