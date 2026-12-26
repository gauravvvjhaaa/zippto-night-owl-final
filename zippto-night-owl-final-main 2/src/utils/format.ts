/**
 * Formatting helpers with Indian numbering system support and exact sign rendering.
 */

export function formatINR(value: number, decimals = 2): string {
  const isNeg = value < 0;
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);
  return `${isNeg ? '−' : ''}₹${formatted}`;
}

export function formatINRCompact(value: number): string {
  const isNeg = value < 0;
  const abs = Math.abs(value);
  const sign = isNeg ? '−' : '';
  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  }
  if (abs >= 1e3) {
    return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  }
  return `${sign}₹${abs.toFixed(0)}`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatPct(value: number, decimals = 2): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatDateRange(start: string, end: string): string {
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function formatSignedDecimal(value: number, decimals = 2, prefix = ''): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${prefix}${Math.abs(value).toFixed(decimals)}`;
}

export function buildCsvString(
  rows: Array<Record<string, string | number | null>>,
  metadataLines: string[] = []
): string {
  const commentBlock = metadataLines.map((line) => `# ${line}`);
  if (!rows.length) return commentBlock.join('\n');
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: string | number | null | undefined) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [
    ...commentBlock,
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(',')),
  ].join('\n');
}

export function downloadCsv(
  filename: string,
  rows: Array<Record<string, string | number | null>>,
  metadataLines: string[] = []
): void {
  if (!rows.length && !metadataLines.length) return;
  const csv = buildCsvString(rows, metadataLines);

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
