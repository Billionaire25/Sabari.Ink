import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { ActiveBadge, OrderStatusBadge, PaymentStatusBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { OrderFormModal } from '@/components/OrderFormModal'
import { SendMessageDialog } from '@/components/SendMessageDialog'
import type { MessageTarget } from '@/components/SendMessageDialog'
import { MerchantFormModal } from './Merchants'
import { useQuery } from '@/hooks/useQuery'
import {
  fetchMerchant,
  fetchMessagesForMerchant,
  fetchOrderBalancesForMerchant,
} from '@/lib/queries'
import { currency, formatDate, formatDateTime, relativeDays } from '@/lib/format'
import { isOverdue } from '@/lib/derive'
import { reorderNudgeTemplate } from '@/lib/email'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { MessageLog, OrderBalance } from '@/lib/types'
import { exportRows } from '@/lib/export'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

interface MerchantHistory {
  orders: OrderBalance[]
  messages: MessageLog[]
}

export function MerchantDetail() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { settings } = useSettings()

  const merchant = useQuery(() => fetchMerchant(id), [id])
  const history = useQuery<MerchantHistory>(
    useCallback(async () => {
      const [orders, messages] = await Promise.all([
        fetchOrderBalancesForMerchant(id),
        fetchMessagesForMerchant(id),
      ])
      return { orders, messages }
    }, [id]),
    [id],
  )

  const [editing, setEditing] = useState(false)
  const [creatingOrder, setCreatingOrder] = useState(false)
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null)

  if (merchant.loading) return <LoadingBlock label="Loading merchant…" />
  if (merchant.error) return <ErrorBlock message={merchant.error} onRetry={merchant.reload} />
  if (!merchant.data) {
    return (
      <EmptyState
        icon="merchants"
        title="Merchant not found"
        message="It may have been deleted."
        action={
          <Link to="/merchants" className="btn-secondary">
            Back to merchants
          </Link>
        }
      />
    )
  }

  const current = merchant.data
  const orders = history.data?.orders ?? []

  const handleExport = () => {
    exportRows(`${current.name.toLowerCase().replace(/\s+/g, '-')}-orders`, orders, [
      { header: 'Order date', value: (row) => row.order_date },
      { header: 'Status', value: (row) => row.status },
      { header: 'Delivery date', value: (row) => row.delivery_date },
      { header: 'Total', value: (row) => Number(row.total_value).toFixed(2) },
      { header: 'Paid', value: (row) => Number(row.total_paid).toFixed(2) },
      { header: 'Balance', value: (row) => Number(row.balance_due).toFixed(2) },
      { header: 'Payment status', value: (row) => row.payment_status },
    ])
    toast.success(`Exported ${orders.length} orders.`)
  }

  const openNudge = () =>
    setMessageTarget({
      merchant_id: current.id,
      merchant_name: current.name,
      merchant_email: current.email,
      type: 'reorder_nudge',
      template: reorderNudgeTemplate(
        { name: current.name },
        current.last_order_date,
        settings.business_name,
      ),
    })

  return (
    <>
      <Link
        to="/merchants"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"
      >
        <Icon name="back" className="size-4" />
        All merchants
      </Link>

      <PageHeader
        title={current.name}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <ActiveBadge active={current.is_active} />
            {current.email && <span>{current.email}</span>}
            {current.mobile && <span>· {current.mobile}</span>}
          </span>
        }
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
              <Icon name="edit" className="size-4" />
              Edit
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setCreatingOrder(true)}
            >
              <Icon name="plus" className="size-4" />
              New order
            </button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Orders" value={String(current.order_count)} />
        <StatTile label="Lifetime value" value={currency(current.lifetime_value)} />
        <StatTile
          label="Outstanding"
          value={currency(current.outstanding_balance)}
          tone={Number(current.outstanding_balance) > 0 ? 'danger' : 'muted'}
        />
        <StatTile
          label="Last order"
          value={current.last_order_date ? relativeDays(current.last_order_date) : 'Never'}
          hint={current.last_order_date ? formatDate(current.last_order_date) : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card overflow-hidden">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Purchase history</h2>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={handleExport}
                disabled={!orders.length}
              >
                <Icon name="download" className="size-3.5" />
                Export
              </button>
            </header>

            {history.loading ? (
              <LoadingBlock label="Loading orders…" />
            ) : !orders.length ? (
              <EmptyState
                icon="orders"
                title="No orders yet"
                message={`Nothing has been ordered by ${current.name} so far.`}
                action={
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setCreatingOrder(true)}
                  >
                    <Icon name="plus" className="size-4" />
                    New order
                  </button>
                }
              />
            ) : (
              <div className="table-scroll">
                <table className="w-full min-w-[36rem] border-collapse">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="th">Date</th>
                      <th className="th">Status</th>
                      <th className="th text-right">Total</th>
                      <th className="th text-right">Balance</th>
                      <th className="th">Payment</th>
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
                        </td>
                        <td className="td">
                          <OrderStatusBadge status={order.status} />
                        </td>
                        <td className="td text-right tabular-nums">
                          {currency(order.total_value)}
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <header className="border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Message history</h2>
            </header>

            {!history.data?.messages.length ? (
              <EmptyState
                icon="messages"
                title="Nothing sent yet"
                message="Every email sent to this merchant is logged here."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {history.data.messages.map((message) => (
                  <li key={message.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge bg-slate-100 text-slate-700 ring-slate-200">
                        {MESSAGE_TYPE_LABELS[message.type]}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(message.sent_at)}
                      </span>
                      {message.amount_at_send !== null && (
                        <span className="text-xs text-slate-500">
                          · {currency(message.amount_at_send)} owed at the time
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-800">{message.subject}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{message.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Details</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-slate-500">Email</dt>
                <dd className="mt-0.5 break-words text-slate-900">{current.email ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Mobile</dt>
                <dd className="mt-0.5 text-slate-900">{current.mobile ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Address</dt>
                <dd className="mt-0.5 whitespace-pre-line text-slate-900">
                  {current.address ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Notes</dt>
                <dd className="mt-0.5 whitespace-pre-line text-slate-900">
                  {current.notes ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">On file since</dt>
                <dd className="mt-0.5 text-slate-900">{formatDate(current.created_at)}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Send a message</h2>
            {current.email ? (
              <button
                type="button"
                className="btn-secondary w-full justify-start"
                onClick={openNudge}
              >
                <Icon name="send" className="size-4" />
                Re-order nudge
              </button>
            ) : (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Add an email address before sending anything.
              </p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              Payment reminders and feedback requests are sent from the individual order they
              relate to.
            </p>
          </section>
        </div>
      </div>

      <MerchantFormModal
        open={editing}
        merchant={current}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          merchant.reload()
        }}
      />

      <OrderFormModal
        open={creatingOrder}
        merchantId={current.id}
        onClose={() => setCreatingOrder(false)}
        onSaved={() => {
          setCreatingOrder(false)
          merchant.reload()
          history.reload()
        }}
      />

      <SendMessageDialog
        target={messageTarget}
        onClose={() => setMessageTarget(null)}
        onSent={() => history.reload()}
      />
    </>
  )
}

function StatTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string
  hint?: string
  tone?: 'default' | 'danger' | 'muted'
}) {
  const valueClass =
    tone === 'danger'
      ? 'text-rose-700'
      : tone === 'muted'
        ? 'text-slate-400'
        : 'text-slate-900'

  return (
    <div className="card p-4">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${valueClass}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}
