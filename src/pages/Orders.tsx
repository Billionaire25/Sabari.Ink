import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { OrderFormModal } from '@/components/OrderFormModal'
import { MarkDeliveredDialog } from '@/components/MarkDeliveredDialog'
import { RecordPaymentDialog } from '@/components/RecordPaymentDialog'
import { useQuery } from '@/hooks/useQuery'
import { fetchOrderBalances } from '@/lib/queries'
import type { OrderBalance, OrderStatus, PaymentStatus } from '@/lib/types'
import { currency, formatDate } from '@/lib/format'
import { isOverdue } from '@/lib/derive'
import { exportRows } from '@/lib/export'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

type StatusFilter = OrderStatus | 'all'
type PayFilter = PaymentStatus | 'all' | 'outstanding'

export function Orders() {
  const toast = useToast()
  const { settings } = useSettings()
  const { data, loading, error, reload } = useQuery(fetchOrderBalances)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [payFilter, setPayFilter] = useState<PayFilter>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [creating, setCreating] = useState(false)
  const [delivering, setDelivering] = useState<OrderBalance | null>(null)
  const [paying, setPaying] = useState<OrderBalance | null>(null)

  const orders = useMemo(() => {
    const term = search.trim().toLowerCase()

    return (data ?? []).filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false

      if (payFilter === 'outstanding') {
        if (order.payment_status === 'Fully Paid' || order.status === 'cancelled') return false
      } else if (payFilter !== 'all' && order.payment_status !== payFilter) {
        return false
      }

      if (from && order.order_date < from) return false
      if (to && order.order_date > to) return false

      if (!term) return true
      return order.merchant_name.toLowerCase().includes(term)
    })
  }, [data, search, statusFilter, payFilter, from, to])

  const handleExport = () => {
    exportRows('orders', orders, [
      { header: 'Order date', value: (row) => row.order_date },
      { header: 'Merchant', value: (row) => row.merchant_name },
      { header: 'Status', value: (row) => row.status },
      { header: 'Delivery date', value: (row) => row.delivery_date },
      { header: 'Total', value: (row) => Number(row.total_value).toFixed(2) },
      { header: 'Paid', value: (row) => Number(row.total_paid).toFixed(2) },
      { header: 'Balance', value: (row) => Number(row.balance_due).toFixed(2) },
      { header: 'Payment status', value: (row) => row.payment_status },
      {
        header: 'Overdue',
        value: (row) => (isOverdue(row, settings.payment_overdue_days) ? 'Yes' : 'No'),
      },
      { header: 'Notes', value: (row) => row.notes },
    ])
    toast.success(`Exported ${orders.length} orders.`)
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setPayFilter('all')
    setFrom('')
    setTo('')
  }

  const filtered =
    Boolean(search) || statusFilter !== 'all' || payFilter !== 'all' || Boolean(from) || Boolean(to)

  const totals = useMemo(
    () =>
      orders.reduce(
        (sum, order) => ({
          value: sum.value + Number(order.total_value),
          balance: sum.balance + (order.status === 'cancelled' ? 0 : Number(order.balance_due)),
        }),
        { value: 0, balance: 0 },
      ),
    [orders],
  )

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle={
          data
            ? `${orders.length} shown · ${currency(totals.value)} total · ${currency(totals.balance)} outstanding`
            : 'Loading orders…'
        }
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExport}
              disabled={!orders.length}
            >
              <Icon name="download" className="size-4" />
              Export
            </button>
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" className="size-4" />
              New order
            </button>
          </>
        }
      />

      <div className="card mb-4 space-y-3 p-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              className="input pl-9"
              placeholder="Search by merchant"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search orders"
            />
          </div>

          <select
            className="input sm:w-40"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            aria-label="Filter by order status"
          >
            <option value="all">All statuses</option>
            <option value="placed">Placed</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            className="input sm:w-44"
            value={payFilter}
            onChange={(event) => setPayFilter(event.target.value as PayFilter)}
            aria-label="Filter by payment status"
          >
            <option value="all">All payments</option>
            <option value="outstanding">Outstanding only</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partially Paid">Partially paid</option>
            <option value="Fully Paid">Fully paid</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Ordered between</span>
          <input
            type="date"
            className="input w-auto"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            aria-label="From date"
          />
          <span className="text-slate-400">and</span>
          <input
            type="date"
            className="input w-auto"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            aria-label="To date"
          />
          {filtered && (
            <button type="button" className="btn-ghost btn-sm ml-auto" onClick={clearFilters}>
              <Icon name="close" className="size-3.5" />
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingBlock label="Loading orders…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : !orders.length ? (
          <EmptyState
            icon="orders"
            title="No orders match"
            message={
              data?.length
                ? 'Try widening the filters above.'
                : 'Create your first order to start tracking deliveries and payments.'
            }
            action={
              !data?.length && (
                <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
                  <Icon name="plus" className="size-4" />
                  New order
                </button>
              )
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="w-full min-w-[52rem] border-collapse">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="th">Date</th>
                  <th className="th">Merchant</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Total</th>
                  <th className="th text-right">Paid</th>
                  <th className="th text-right">Balance</th>
                  <th className="th">Payment</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="td whitespace-nowrap">
                      <Link
                        to={`/orders/${order.id}`}
                        className="font-medium text-slate-900 hover:text-brand-700"
                      >
                        {formatDate(order.order_date)}
                      </Link>
                      {order.delivery_date && (
                        <p className="text-xs text-slate-500">
                          Delivered {formatDate(order.delivery_date)}
                        </p>
                      )}
                    </td>
                    <td className="td">
                      <Link
                        to={`/merchants/${order.merchant_id}`}
                        className="hover:text-brand-700"
                      >
                        {order.merchant_name}
                      </Link>
                    </td>
                    <td className="td">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="td text-right tabular-nums">{currency(order.total_value)}</td>
                    <td className="td text-right tabular-nums text-emerald-700">
                      {currency(order.total_paid)}
                    </td>
                    <td className="td text-right tabular-nums">
                      <span
                        className={
                          Number(order.balance_due) > 0 && order.status !== 'cancelled'
                            ? 'font-medium text-rose-700'
                            : 'text-slate-400'
                        }
                      >
                        {currency(order.balance_due)}
                      </span>
                    </td>
                    <td className="td">
                      <PaymentStatusBadge
                        status={order.payment_status}
                        overdue={isOverdue(order, settings.payment_overdue_days)}
                      />
                    </td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        {order.status === 'placed' && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => setDelivering(order)}
                          >
                            <Icon name="truck" className="size-3.5" />
                            Deliver
                          </button>
                        )}
                        {order.status === 'delivered' &&
                          order.payment_status !== 'Fully Paid' && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => setPaying(order)}
                            >
                              <Icon name="payments" className="size-3.5" />
                              Pay
                            </button>
                          )}
                        <Link
                          to={`/orders/${order.id}`}
                          className="btn-ghost p-2"
                          aria-label="Open order"
                          title="Open order"
                        >
                          <Icon name="chevron" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <OrderFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false)
          reload()
        }}
      />

      <MarkDeliveredDialog
        order={delivering}
        onClose={() => setDelivering(null)}
        onDone={reload}
      />

      <RecordPaymentDialog order={paying} onClose={() => setPaying(null)} onSaved={reload} />
    </>
  )
}
