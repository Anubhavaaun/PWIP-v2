import './export-actions.css';

/**
 * ExportActions
 * =============================================================================
 * Consistent [ Export PDF ] [ Export Excel ] [ Print ] action cluster for
 * every page header that exposes data consumers may want to take offline.
 *
 * PDF / Print: delegates to the browser's native print dialog (users choose
 * "Save as PDF" in the dialog — no server-side rendering needed). Pages that
 * want print-friendly output should add `@media print` CSS.
 *
 * Excel / CSV: requires the caller to pass `onExportCsv` with a pre-built
 * filename + data array. Use the `downloadCsv` helper exported below to
 * generate the file. Pages without tabular data omit `onExportCsv`; the
 * button is hidden in that case to avoid a no-op affordance.
 * =============================================================================
 */

export interface ExportActionsProps {
  /** Optional CSV download handler — page passes `() => downloadCsv(...)`. Omit to hide the "Export Excel" button. */
  onExportCsv?: () => void;
  /** Optional label suffix shown to screen readers in the print/pdf buttons, e.g. "Pool Capacity". */
  label?: string;
}

export function ExportActions({ onExportCsv, label }: ExportActionsProps) {
  function handlePrint(): void {
    window.print();
  }

  return (
    <div className="export-actions" role="group" aria-label={`Export${label ? ` ${label}` : ''}`}>
      <button
        type="button"
        className="export-actions__btn"
        onClick={handlePrint}
        aria-label={`Export${label ? ` ${label}` : ''} as PDF`}
        title="Save as PDF via the browser print dialog"
      >
        Export PDF
      </button>

      {onExportCsv && (
        <button
          type="button"
          className="export-actions__btn"
          onClick={onExportCsv}
          aria-label={`Export${label ? ` ${label}` : ''} as Excel / CSV`}
        >
          Export Excel
        </button>
      )}

      <button
        type="button"
        className="export-actions__btn export-actions__btn--secondary"
        onClick={handlePrint}
        aria-label={`Print${label ? ` ${label}` : ''}`}
      >
        Print
      </button>
    </div>
  );
}

/**
 * downloadCsv
 * =============================================================================
 * Client-side CSV export helper. Converts a flat array of records into a
 * comma-separated file and triggers a browser download. Headers are derived
 * from the keys of the first row.
 *
 * Usage:
 *   downloadCsv('pool-capacity.csv', data.map(row => ({
 *     Pool: row.poolName,
 *     Code: row.poolCode,
 *     'Total Employees': row.totalEmployees,
 *     ...
 *   })));
 * =============================================================================
 */
export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);

  function escapeCell(value: unknown): string {
    const str = String(value ?? '');
    // Wrap in quotes if the cell contains a comma, newline, or double-quote
    if (str.includes(',') || str.includes('\n') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default ExportActions;
