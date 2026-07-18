import * as XLSX from 'xlsx';

/**
 * Build a real BIFF8 .xls file in memory from an array-of-arrays.
 * Numbers stay raw serials, strings stay strings — exactly what the
 * production export delivers. Keeps parser tests hermetic (the committed
 * 30-row fixture is produced by slice G).
 */
export function buildXlsBuffer(rows: readonly (readonly unknown[])[]): ArrayBuffer {
const ws = XLSX.utils.aoa_to_sheet(rows as unknown[][], { cellDates: false });
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'Raport');
return XLSX.write(wb, { type: 'array', bookType: 'xls' }) as ArrayBuffer;
}

/**
 * Same, but with the workbook flagged as 1904-date-system (Mac-origin files).
 * Serials are written as given; readers must apply the +1462-day rebase.
 */
export function buildXls1904Buffer(rows: readonly (readonly unknown[])[]): ArrayBuffer {
const ws = XLSX.utils.aoa_to_sheet(rows as unknown[][], { cellDates: false });
const wb = XLSX.utils.book_new();
wb.Workbook = { WBProps: { date1904: true } };
XLSX.utils.book_append_sheet(wb, ws, 'Raport');
return XLSX.write(wb, { type: 'array', bookType: 'xls' }) as ArrayBuffer;
}
