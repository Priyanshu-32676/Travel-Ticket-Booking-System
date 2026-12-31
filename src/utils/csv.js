// A text that begins like a formula is not run by Excel or Google Sheets, because names in it come from customers.
export const csvCell = (v) => {
  const text = String(v ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

export function downloadCsv(name, rows) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
