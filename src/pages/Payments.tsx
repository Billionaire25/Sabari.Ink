import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { PaymentStatusBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { RecordPaymentDialog } from '@/components/RecordPaymentDialog'
import { SendMessageDialog } from '@/components/SendMessageDialog'
import type { MessageTarget } from '@/components/SendMessageDialog'
import { useQuery } from '@/hooks/useQuery'
import { fetchAllPayments, fetchOrderBalances } from '@/lib/queries'
import type { PaymentWithOrder } from '@/lib/queries'
import { isOverdue, pendingPayments } from '@/lib/derive'
import { paymentReminderTemplate } from '@/lib/email'
import { currency, daysSince, formatDate } from '@/lib/format'
import { exportRows } from '@/lib/export'
import type { OrderBalance } from '@/lib/types'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

interface PaymentsData {
  orders: OrderBalance[]
  received: PaymentWithOrder[]
}

type Tab = 'outstanding' | 'received'

export function Payments() {
  const toast = useToast()
  const { settings } = useSettings()

  const { data, loading, error, reload } = useQuery<PaymentsData>(
    useCallback(async () => {
      const [orders, received] = await Promise.all([fetchOrderBalances(), fetchAllPayments()])
      return { orders, received }
    }, []),
    [],
  )

  const [tab, setTab] = useState<Tab>('outstanding')
  const [search, setSearch] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [paying, setPaying] = useState<OrderBalance | null>(null)
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null)

  const outstanding = useMemo(() => {
    const term = search.trim().toLowerCase()
    return pendingPayments(data?.orders ?? []).filter((order) => {
      if (overdueOnly && !isOverdue(order, settings.payment_overdue_days)) return false
      if (!term) return true
      return order.merchant_name.toLowerCase().includes(term)
    })
  }, [data, search, overdueOnly, settings.payment_overdue_days])

  const received = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return data?.received ?? []
    return (data?.received ?? []).filter((payment) =>
      (payment.orders?.merchants?.name ?? '').toLowerCase().includes(term),
    )
  }, [data, search])

  const totalOutstanding = outstanding.reduce(
    (sum, order) => sum + Number(order.balance_due),
    0,
  )
  const totalReceived = received.reduce((sum, payment) => sum + Number(payment.amount), 0)

  const handleExport = () => {
    if (tab === 'outstanding') {
      exportRows('outstanding-balances', outstanding, [
        { header: 'Merchant', value: (row) => row.merchant_name },
        { header: 'Order date', value: (row) => row.order_date },
        { header: 'Delivery date', value: (row) => row.delivery_date },
        { header: 'Order total', value: (row) => Number(row.total_value).toFixed(2) },
        { header: 'Paid', value: (row) => Number(row.total_paid).toFixed(2) },
        { header: 'Outstanding', value: (row) => Number(row.balance_due).toFixed(2) },
        { header: 'Payment status', value: (row) => row.payment_status },
        { header: 'Days since delivery', value: (row) => daysSince(row.delivery_date) },
        {
          header: 'Overdue',
          value: (row) => (isOverdue(row, settings.payment_overdue_days) ? 'Yes' : 'No'),
        },
      ])
      toast.success(`Exported ${outstanding.length} outstanding orders.`)
    } else {
      exportRows('payments-received', received, [
        { header: 'Payment date', value: (row) => row.payment_date },
        { header: 'Merchant', value: (row) => row.orders?.merchants?.name },
        { header: 'Amount', value: (row) => Number(row.amount).toFixed(2) },
        { header: 'Method', value: (row) => row.method },
        { header: 'Note', value: (row) => row.note },
      ])
      toast.success(`Exported ${received.length} payments.`)
    }
  }

  const openReminder = (order: OrderBalance) =>
    setMessageTarget({
      merchant_id: order.merchant_id,
      merchant_name: order.merchant_name,
      merchant_email: order.merchant_email,
      order_id: order.id,
      type: 'reminder',
      amount_at_send: Number(order.balance_due),
      template: paymentReminderTemplate(
        { name: order.merchant_name },
        order,
        settings.business_name,
      ),
    })

  return (
    <>
      <PageHeader
        title="Payments"
        subtitle={
          tab === 'outstanding'
            ? `${currency(totalOutstanding)} across ${outstanding.length} order${outstanding.length === 1 ? '' : 's'}`
            : `${currency(totalReceived)} received across ${received.length} payment${received.length === 1 ? '' : 's'}`
        }
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExport}
            disabled={tab === 'outstanding' ? !outstanding.length : !received.length}
          >
            <Icon name="download" className="size-4" />
            Export
          </button>
        }
      />

      <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setTab('outstanding')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'outstanding'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Outstanding
          </button>
          <button
            type="button"
            onClick={() => setTab('received')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'received'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Received
          </button>
        </div>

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
            aria-label="Search payments"
          />
        </div>

        {tab === 'outstanding' && (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              checked={overdueOnly}
              onChange={(event) => setOverdueOnly(event.target.checked)}
            />
            Overdue only
          </label>
        )}
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingBlock label="Loading payments…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : tab === 'outstanding' ? (
          !outstanding.length ? (
            <EmptyState
              icon="check"
              title="Nothing outstanding"
              message="Every delivered order has been paid in full."
            />
          ) : (
            <div className="table-scroll">
              <table className="w-full min-w-[48rem] border-collapse">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="th">Merchant</th>
                    <th className="th">Delivered</th>
                    <th className="th text-right">Order total</th>
                    <th className="th text-right">Paid</th>
                    <th className="th text-right">Outstanding</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outstanding.map((order) => {
                    const elapsed = daysSince(order.delivery_date)
                    return (
                      <tr key={order.id} className="hover:bg-slate-50">
                        <td className="td">
                          <Link
                            to={`/merchants/${order.merchant_id}`}
                            className="font-medium text-slate-900 hover:text-brand-700"
                          >
                            {order.merchant_name}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {order.merchant_email ?? 'no email on file'}
                          </p>
                        </td>
                        <td className="td whitespace-nowrap">
                          {formatDate(order.delivery_date)}
                          {elapsed !== null && (
                            <p className="text-xs text-slate-500">{elapsed} days ago</p>
                          )}
                        </td>
                        <td className="td text-right tabular-nums">
                          <Link to={`/orders/${order.id}`} className="hover:text-brand-700">
                            {currency(order.total_value)}
                          </Link>
                        </td>
                        <td className="td text-right tabular-nums text-emerald-700">
                          {currency(order.total_paid)}
                        </td>
                        <td className="td text-right font-semibold text-rose-700 tabular-nums">
                          {currency(order.balance_due)}
                        </td>
                        <td className="td">
                          <PaymentStatusBadge
                            status={order.payment_status}
                            overdue={isOverdue(order, settings.payment_overdue_days)}
                          />
                        </td>
                        <td className="td">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => setPaying(order)}
                            >
                              Record
                            </button>
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              onClick={() => openReminder(order)}
                              disabled={!order.merchant_email}
                              title={
                                order.merchant_email
                                  ? 'Send a payment reminder'
                                  : 'No email address on file'
                              }
                            >
                              <Icon name="send" className="size-3.5" />
                              Remind
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : !received.length ? (
          <EmptyState
            icon="payments"
            title="No payments recorded"
            message="Payments appear here as you record them against orders."
          />
        ) : (
          <div className="table-scroll">
            <table className="w-full min-w-[36rem] border-collapse">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="th">Date</th>
                  <th className="th">Merchant</th>
                  <th className="th text-right">Amount</th>
                  <th className="th">Method</th>
                  <th className="th">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {received.map((payment) => (
                  <tr key={payment.id} className="hover:bg-slate-50">
                    <td className="td whitespace-nowrap">{formatDate(payment.payment_date)}</td>
                    <td className="td">
                      {payment.orders ? (
                        <Link
                          to={`/orders/${payment.orders.id}`}
                          className="font-medium text-slate-900 hover:text-brand-700"
                        >
                          {payment.orders.merchants?.name ?? 'Unknown merchant'}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="td text-right font-medium text-emerald-700 tabular-nums">
                      {currency(payment.amount)}
                    </td>
                    <td className="td">{payment.method ?? '—'}</td>
                    <td className="td text-slate-500">{payment.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RecordPaymentDialog order={paying} onClose={() => setPaying(null)} onSaved={reload} />

      <SendMessageDialog
        target={messageTarget}
        onClose={() => setMessageTarget(null)}
        onSent={reload}
      />
    </>
  )
}
