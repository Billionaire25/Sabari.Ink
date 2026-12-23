import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { useQuery } from '@/hooks/useQuery'
import { fetchAllPayments, fetchMerchantSummaries, fetchOrderBalances } from '@/lib/queries'
import type { PaymentWithOrder } from '@/lib/queries'
import { summarise } from '@/lib/derive'
import { currency, currencyShort, formatDate, relativeDays, todayISO } from '@/lib/format'
import { exportRows } from '@/lib/export'
import type { MerchantSummary, OrderBalance } from '@/lib/types'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

interface ReportsData {
  orders: OrderBalance[]
  merchants: MerchantSummary[]
  payments: PaymentWithOrder[]
}

/** Preset windows, so the common questions are one click rather than two dates. */
function presetRange(days: number): { from: string; to: string } {
  const to = todayISO()
  const from = new Date(Date.now() - days * 86_400_000)
  const offsetMs = from.getTimezoneOffset() * 60_000
  return { from: new Date(from.getTime() - offsetMs).toISOString().slice(0, 10), to }
}

export function Reports() {
  const toast = useToast()
  const { settings } = useSettings()

  const { data, loading, error, reload } = useQuery<ReportsData>(
    useCallback(async () => {
      const [orders, merchants, payments] = await Promise.all([
        fetchOrderBalances(),
        fetchMerchantSummaries(),
        fetchAllPayments(),
      ])
      return { orders, merchants, payments }
    }, []),
    [],
  )

  const [range, setRange] = useState(() => presetRange(30))
  const [merchantFilter, setMerchantFilter] = useState('all')

  const orders = useMemo(() => {
    return (data?.orders ?? []).filter((order) => {
      if (range.from && order.order_date < range.from) return false
      if (range.to && order.order_date > range.to) return false
      if (merchantFilter !== 'all' && order.merchant_id !== merchantFilter) return false
      return true
    })
  }, [data, range, merchantFilter])

  const collected = useMemo(() => {
    return (data?.payments ?? [])
      .filter((payment) => {
        if (range.from && payment.payment_date < range.from) return false
        if (range.to && payment.payment_date > range.to) return false
        if (merchantFilter !== 'all' && payment.orders?.merchant_id !== merchantFilter) return false
        return true
      })
      .reduce((sum, payment) => sum + Number(payment.amount), 0)
  }, [data, range, merchantFilter])

  const totals = useMemo(
    () => summarise(orders, settings.payment_overdue_days),
    [orders, settings.payment_overdue_days],
  )

  /** Sales by merchant inside the selected window. */
  const byMerchant = useMemo(() => {
    const rows = new Map<
      string,
      { id: string; name: string; orders: number; value: number; balance: number }
    >()

    for (const order of orders) {
      if (order.status === 'cancelled') continue
      const row = rows.get(order.merchant_id) ?? {
        id: order.merchant_id,
        name: order.merchant_name,
        orders: 0,
        value: 0,
        balance: 0,
      }
      row.orders += 1
      row.value += Number(order.total_value)
      row.balance += Number(order.balance_due)
      rows.set(order.merchant_id, row)
    }

    return [...rows.values()].sort((a, b) => b.value - a.value)
  }, [orders])

  /** Active merchants with nothing ordered in the nudge window (Section 4.8). */
  const quiet = useMemo(
    () =>
      (data?.merchants ?? [])
        .filter((merchant) => {
          if (!merchant.is_active) return false
          if (!merchant.last_order_date) return true
          const elapsed = Math.floor(
            (Date.now() - new Date(merchant.last_order_date).getTime()) / 86_400_000,
          )
          return elapsed >= settings.reorder_nudge_after_days
        })
        .sort((a, b) => (a.last_order_date ?? '').localeCompare(b.last_order_date ?? '')),
    [data, settings.reorder_nudge_after_days],
  )

  const handleExport = () => {
    exportRows('sales-by-merchant', byMerchant, [
      { header: 'Merchant', value: (row) => row.name },
      { header: 'Orders', value: (row) => row.orders },
      { header: 'Sales value', value: (row) => row.value.toFixed(2) },
      { header: 'Outstanding', value: (row) => row.balance.toFixed(2) },
      { header: 'Period from', value: () => range.from },
      { header: 'Period to', value: () => range.to },
    ])
    toast.success(`Exported ${byMerchant.length} merchants.`)
  }

  if (loading) return <LoadingBlock label="Crunching the numbers…" />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const merchantName =
    merchantFilter === 'all'
      ? 'all merchants'
      : (data?.merchants.find((m) => m.id === merchantFilter)?.name ?? 'merchant')

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={`${formatDate(range.from)} to ${formatDate(range.to)} · ${merchantName}`}
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExport}
            disabled={!byMerchant.length}
          >
            <Icon name="download" className="size-4" />
            Export
          </button>
        }
      />

      <div className="card mb-4 space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Last 7 days', days: 7 },
            { label: 'Last 30 days', days: 30 },
            { label: 'Last 90 days', days: 90 },
            { label: 'Last year', days: 365 },
          ].map((preset) => (
            <button
              key={preset.days}
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setRange(presetRange(preset.days))}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setRange({ from: '', to: '' })}
          >
            All time
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">From</span>
          <input
            type="date"
            className="input w-auto"
            value={range.from}
            onChange={(event) => setRange({ ...range, from: event.target.value })}
            aria-label="From date"
          />
          <span className="text-slate-500">to</span>
          <input
            type="date"
            className="input w-auto"
            value={range.to}
            onChange={(event) => setRange({ ...range, to: event.target.value })}
            aria-label="To date"
          />
          <select
            className="input w-auto sm:ml-auto"
            value={merchantFilter}
            onChange={(event) => setMerchantFilter(event.target.value)}
            aria-label="Filter by merchant"
          >
            <option value="all">All merchants</option>
            {(data?.merchants ?? []).map((merchant) => (
              <option key={merchant.id} value={merchant.id}>
                {merchant.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales value" value={currencyShort(totals.salesValue)} hint="excludes cancelled" />
        <Stat label="Collected in period" value={currencyShort(collected)} hint="payments dated in range" tone="good" />
        <Stat
          label="Still outstanding"
          value={currencyShort(totals.outstanding)}
          hint="from orders in range"
          tone={totals.outstanding > 0 ? 'bad' : 'default'}
        />
        <Stat
          label="Orders"
          value={String(totals.placed + totals.delivered + totals.cancelled)}
          hint={`${totals.placed} placed · ${totals.delivered} delivered · ${totals.overdue} overdue`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <header className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Sales by merchant</h2>
            <p className="text-xs text-slate-500">Cancelled orders are left out.</p>
          </header>

          {!byMerchant.length ? (
            <EmptyState
              icon="reports"
              title="No orders in this period"
              message="Widen the date range or clear the merchant filter."
            />
          ) : (
            <div className="table-scroll">
              <table className="w-full min-w-[32rem] border-collapse">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="th">Merchant</th>
                    <th className="th text-right">Orders</th>
                    <th className="th text-right">Sales value</th>
                    <th className="th text-right">Outstanding</th>
                    <th className="th w-32">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byMerchant.map((row) => {
                    const share = totals.salesValue ? (row.value / totals.salesValue) * 100 : 0
                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="td">
                          <Link
                            to={`/merchants/${row.id}`}
                            className="font-medium text-slate-900 hover:text-brand-700"
                          >
                            {row.name}
                          </Link>
                        </td>
                        <td className="td text-right tabular-nums">{row.orders}</td>
                        <td className="td text-right tabular-nums">{currency(row.value)}</td>
                        <td className="td text-right tabular-nums">
                          <span className={row.balance > 0 ? 'text-rose-700' : 'text-slate-400'}>
                            {currency(row.balance)}
                          </span>
                        </td>
                        <td className="td">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-brand-500"
                                style={{ width: `${Math.max(share, 1)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right text-xs text-slate-500 tabular-nums">
                              {share.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">Orders by status</h2>
            <p className="mb-3 text-xs text-slate-500">Within the selected period.</p>
            <ul className="space-y-2.5 text-sm">
              <StatusRow label="Placed" value={totals.placed} tone="amber" />
              <StatusRow label="Delivered" value={totals.delivered} tone="emerald" />
              <StatusRow label="Cancelled" value={totals.cancelled} tone="slate" />
              <StatusRow
                label={`Overdue (${settings.payment_overdue_days}+ days unpaid)`}
                value={totals.overdue}
                tone="rose"
              />
            </ul>
          </section>

          <section className="card overflow-hidden">
            <header className="border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">No recent orders</h2>
              <p className="text-xs text-slate-500">
                Active merchants quiet for {settings.reorder_nudge_after_days}+ days.
              </p>
            </header>

            {!quiet.length ? (
              <EmptyState icon="check" title="Everyone is ordering" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {quiet.slice(0, 10).map((merchant) => (
                  <li key={merchant.id} className="flex items-center gap-3 px-5 py-2.5">
                    <Link
                      to={`/merchants/${merchant.id}`}
                      className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 hover:text-brand-700"
                    >
                      {merchant.name}
                    </Link>
                    <span className="shrink-0 text-xs text-slate-500">
                      {merchant.last_order_date
                        ? relativeDays(merchant.last_order_date)
                        : 'never ordered'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string
  hint: string
  tone?: 'default' | 'good' | 'bad'
}) {
  const valueClass =
    tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : 'text-slate-900'

  return (
    <div className="card p-4">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p className={`mt-1.5 text-xl font-semibold tabular-nums ${valueClass}`}>{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
    </div>
  )
}

function StatusRow({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'amber' | 'emerald' | 'slate' | 'rose'
}) {
  const dot = {
    amber: 'bg-amber-500',
    emerald: 'bg-emerald-500',
    slate: 'bg-slate-400',
    rose: 'bg-rose-500',
  }[tone]

  return (
    <li className="flex items-center gap-2">
      <span className={`size-2 shrink-0 rounded-full ${dot}`} />
      <span className="flex-1 text-slate-600">{label}</span>
      <span className="font-semibold text-slate-900 tabular-nums">{value}</span>
    </li>
  )
}
