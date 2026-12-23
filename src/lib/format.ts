/** Display helpers: money, dates, and the date maths the dashboard runs on. */

let currencySymbol = '₹'

/** Called once app settings load, so every amount matches the configured symbol. */
export function setCurrencySymbol(symbol: string) {
  currencySymbol = symbol || '₹'
}

export function currency(value: number | null | undefined): string {
  const amount = Number(value ?? 0)
  return `${currencySymbol}${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/** Money without decimals, for dense summary tiles. */
export function currencyShort(value: number | null | undefined): string {
  const amount = Number(value ?? 0)
  return `${currencySymbol}${Math.round(amount).toLocaleString('en-IN')}`
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** `YYYY-MM-DD` for today in the browser's timezone — what <input type="date"> wants. */
export function todayISO(): string {
  const now = new Date()
  const offsetMs = now.getTimezoneOffset() * 60_000
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10)
}

/** Whole days elapsed since `value`, or null when there is no date. */
export function daysSince(value: string | null | undefined): number | null {
  if (!value) return null
  const then = new Date(value)
  if (Number.isNaN(then.getTime())) return null
  const diff = Date.now() - then.getTime()
  return Math.floor(diff / 86_400_000)
}

export function relativeDays(value: string | null | undefined): string {
  const days = daysSince(value)
  if (days === null) return '—'
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`
  const years = Math.floor(days / 365)
  return `${years} year${years === 1 ? '' : 's'} ago`
}

/** Reads a currency/quantity text field, tolerating blanks and stray spaces. */
export function parseNumber(value: string): number {
  const parsed = Number.parseFloat(String(value).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}
