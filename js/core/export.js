/**
 * Enterprise Export Engine
 * Supports XLSX (via SheetJS), CSV, JSON, and Themed Print/PDF Reports.
 */

export const exporter = {
  toJSON(data, filename = 'intel-export.json') {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    this._triggerDownload(blob, filename);
  },

  toCSV(rows, filename = 'intel-export.csv') {
    if (!rows || !rows.length) return;
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(','),
      ...rows.map((row) =>
        headers
          .map((h) => `"${String(row[h] ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    this._triggerDownload(blob, filename);
  },

  toXLSX(rows, sheetName = 'IntelData', filename = 'intel-report.xlsx') {
    if (!rows || !rows.length) return;
    if (typeof window.XLSX === 'undefined') {
      // Automatic fallback to CSV if SheetJS CDN is offline
      return this.toCSV(rows, filename.replace(/\.xlsx$/i, '.csv'));
    }
    const worksheet = window.XLSX.utils.json_to_sheet(rows);
    const workbook = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    window.XLSX.writeFile(workbook, filename);
  },

  printReport() {
    window.print();
  },

  _triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};