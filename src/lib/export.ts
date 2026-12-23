/**
 * CSV export (Section 4.9) — the bridge to whatever accounting software gets
 * used later. Written as UTF-8 with a BOM so Excel opens ₹ and merchant names
 * correctly instead of mangling them.
 */

export type CsvValue = string | number | boolean | null | undefined

export interface CsvColumn<Row> {
  header: string
  value: (row: Row) => CsvValue
}

function escapeCell(value: CsvValue): string {
  if (value === null || value === undefined) return ''

  const text = String(value)
  // A leading =, +, - or @ makes Excel treat the cell as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text

  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv<Row>(rows: Row[], columns: CsvColumn<Row>[]): string {
  const header = columns.map((column) => escapeCell(column.header)).join(',')
  const body = rows.map((row) =>
    columns.map((column) => escapeCell(column.value(row))).join(','),
  )
  return [header, ...body].join('\r\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()

  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportRows<Row>(
  filenameStem: string,
  rows: Row[],
  columns: CsvColumn<Row>[],
) {
  const stamp = new Date().toISOString().slice(0, 10)
  downloadCsv(`${filenameStem}-${stamp}.csv`, toCsv(rows, columns))
}
