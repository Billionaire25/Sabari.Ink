import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { OrderFormModal } from '@/components/OrderFormModal'
import { MarkDeliveredDialog } from '@/components/MarkDeliveredDialog'
import { RecordPaymentDialog } from '@/components/RecordPaymentDialog'
import { SendMessageDialog } from '@/components/SendMessageDialog'
import type { MessageTarget } from '@/components/SendMessageDialog'
import { useQuery } from '@/hooks/useQuery'
import {
  deleteOrder,
  deletePayment,
  fetchOrderBalance,
  fetchOrderItems,
  fetchPayments,
  updateOrder,
} from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { currency, formatDate, formatDateTime } from '@/lib/format'
import { isOverdue } from '@/lib/derive'
import {
  deliveryNoticeTemplate,
  feedbackRequestTemplate,
  paymentReminderTemplate,
} from '@/lib/email'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { MessageLog, OrderItem, Payment } from '@/lib/types'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/context/AuthContext'

interface OrderPageData {
  items: OrderItem[]
  payments: Payment[]
  messages: MessageLog[]
}

export function OrderDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { settings } = useSettings()

  const order = useQuery(() => fetchOrderBalance(id), [id])

  const related = useQuery<OrderPageData>(
    useCallback(async () => {
      const [items, payments, messages] = await Promise.all([
        fetchOrderItems(id),
        fetchPayments(id),
        supabase
          .from('messages_log')
          .select('*')
          .eq('order_id', id)
          .order('sent_at', { ascending: false })
          .then(({ data }) => (data ?? []) as MessageLog[]),
      ])
      return { items, payments, messages }
    }, [id]),
    [id],
  )

  const [editing, setEditing] = useState(false)
  const [delivering, setDelivering] = useState(false)
  const [paying, setPaying] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [deletingOrder, setDeletingOrder] = useState(false)
  const [deletingPayment, setDeletingPayment] = useState<Payment | null>(null)
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null)

  const reloadAll = () => {
    order.reload()
    related.reload()
  }

  if (order.loading) return <LoadingBlock label="Loading order…" />
  if (order.error) return <ErrorBlock message={order.error} onRetry={order.reload} />
  if (!order.data) {
    return (
      <EmptyState
        icon="orders"
        title="Order not found"
        message="It may have been deleted."
        action={
          <Link to="/orders" className="btn-secondary">
            Back to orders
          </Link>
        }
      />
    )
  }

  const current = order.data
  const locked = current.status !== 'placed'
  const overdue = isOverdue(current, settings.payment_overdue_days)

  const openReminder = () =>
    setMessageTarget({
      merchant_id: current.merchant_id,
      merchant_name: current.merchant_name,
      merchant_email: current.merchant_email,
      order_id: current.id,
      type: 'reminder',
      amount_at_send: Number(current.balance_due),
      template: paymentReminderTemplate(
        { name: current.merchant_name },
        current,
        settings.business_name,
      ),
    })

  const openFeedback = () =>
    setMessageTarget({
      merchant_id: current.merchant_id,
      merchant_name: current.merchant_name,
      merchant_email: current.merchant_email,
      order_id: current.id,
      type: 'feedback_request',
      template: feedbackRequestTemplate(
        { name: current.merchant_name },
        current,
        settings.business_name,
      ),
    })

  const openDeliveryNotice = () =>
    setMessageTarget({
      merchant_id: current.merchant_id,
      merchant_name: current.merchant_name,
      merchant_email: current.merchant_email,
      order_id: current.id,
      type: 'delivery_notice',
      template: deliveryNoticeTemplate(
        { name: current.merchant_name },
        current,
        settings.business_name,
      ),
    })

  const handleCancel = async () => {
    try {
      await updateOrder(current.id, { status: 'cancelled' })
      toast.success('Order cancelled.')
      setCancelling(false)
      reloadAll()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not cancel this order.')
    }
  }

  const handleDeleteOrder = async () => {
    try {
      await deleteOrder(current.id)
      toast.success('Order deleted.')
      navigate('/orders')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete this order.')
    }
  }

  const handleDeletePayment = async () => {
    if (!deletingPayment) return
    try {
      await deletePayment(deletingPayment.id)
      toast.success('Payment removed.')
      setDeletingPayment(null)
      reloadAll()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove that payment.')
    }
  }

  return (
    <>
      <Link
        to="/orders"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"
      >
        <Icon name="back" className="size-4" />
        All orders
      </Link>

      <PageHeader
        title={`Order · ${formatDate(current.order_date)}`}
        subtitle={
          <Link to={`/merchants/${current.merchant_id}`} className="hover:text-brand-700">
            {current.merchant_name}
          </Link>
        }
        actions={
          <>
            {current.status === 'placed' && (
              <>
                <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                  <Icon name="edit" className="size-4" />
                  Edit
                </button>
                <button type="button" className="btn-primary" onClick={() => setDelivering(true)}>
                  <Icon name="truck" className="size-4" />
                  Mark delivered
                </button>
              </>
            )}
            {current.status === 'delivered' && current.payment_status !== 'Fully Paid' && (
              <button type="button" className="btn-primary" onClick={() => setPaying(true)}>
                <Icon name="payments" className="size-4" />
                Record payment
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* ---------------------------------------------------------------- */}
        <div className="space-y-4 lg:col-span-2">
          <section className="card overflow-hidden">
            <header className="border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Line items</h2>
            </header>

            {related.loading ? (
              <LoadingBlock label="Loading line items…" />
            ) : (
              <div className="table-scroll">
                <table className="w-full min-w-[30rem] border-collapse">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="th">Item</th>
                      <th className="th text-right">Qty</th>
                      <th className="th text-right">Unit price</th>
                      <th className="th text-right">Line total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(related.data?.items ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="td font-medium text-slate-900">{item.product_name}</td>
                        <td className="td text-right tabular-nums">{Number(item.quantity)}</td>
                        <td className="td text-right tabular-nums">
                          {currency(item.price_at_order_time)}
                        </td>
                        <td className="td text-right tabular-nums">
                          {currency(Number(item.quantity) * Number(item.price_at_order_time))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50">
                    <tr>
                      <td className="td font-medium text-slate-700" colSpan={3}>
                        Order total
                      </td>
                      <td className="td text-right text-base font-semibold text-slate-900 tabular-nums">
                        {currency(current.total_value)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Payments</h2>
              {current.status !== 'cancelled' && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setPaying(true)}
                >
                  <Icon name="plus" className="size-3.5" />
                  Record payment
                </button>
              )}
            </header>

            {!related.data?.payments.length ? (
              <EmptyState
                icon="payments"
                title="Nothing received yet"
                message="Record part payments as they come in — the status updates itself."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {related.data.payments.map((payment) => (
                  <li key={payment.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                      <Icon name="check" className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 tabular-nums">
                        {currency(payment.amount)}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {formatDate(payment.payment_date)}
                        {payment.method ? ` · ${payment.method}` : ''}
                        {payment.note ? ` · ${payment.note}` : ''}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn-ghost p-2 text-rose-600 hover:bg-rose-50"
                        onClick={() => setDeletingPayment(payment)}
                        aria-label="Remove payment"
                        title="Remove payment"
                      >
                        <Icon name="trash" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card overflow-hidden">
            <header className="border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Messages sent</h2>
            </header>

            {!related.data?.messages.length ? (
              <EmptyState
                icon="messages"
                title="No messages yet"
                message="Delivery notices, reminders and feedback requests for this order appear here."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {related.data.messages.map((message) => (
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

        {/* ---------------------------------------------------------------- */}
        <div className="space-y-4">
          <section className="card p-5">
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={current.status} />
              <PaymentStatusBadge status={current.payment_status} overdue={overdue} />
            </div>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Order date</dt>
                <dd className="text-slate-900">{formatDate(current.order_date)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Delivery date</dt>
                <dd className="text-slate-900">{formatDate(current.delivery_date)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-slate-100 pt-3">
                <dt className="text-slate-500">Order total</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {currency(current.total_value)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Received</dt>
                <dd className="font-medium text-emerald-700 tabular-nums">
                  {currency(current.total_paid)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Outstanding</dt>
                <dd
                  className={`font-semibold tabular-nums ${
                    Number(current.balance_due) > 0 ? 'text-rose-700' : 'text-slate-400'
                  }`}
                >
                  {currency(current.balance_due)}
                </dd>
              </div>
            </dl>

            {current.notes && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-600">
                {current.notes}
              </div>
            )}

            {locked && current.status === 'delivered' && (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                Delivered orders are locked — line items, delivery date and status can no longer
                be changed.
              </p>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Email the merchant</h2>

            {!current.merchant_email ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {current.merchant_name} has no email address on file.
              </p>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  className="btn-secondary w-full justify-start"
                  onClick={openReminder}
                  disabled={current.status !== 'delivered' || current.payment_status === 'Fully Paid'}
                >
                  <Icon name="payments" className="size-4" />
                  Payment reminder
                </button>
                <button
                  type="button"
                  className="btn-secondary w-full justify-start"
                  onClick={openFeedback}
                  disabled={current.status !== 'delivered'}
                >
                  <Icon name="messages" className="size-4" />
                  Feedback request
                </button>
                <button
                  type="button"
                  className="btn-secondary w-full justify-start"
                  onClick={openDeliveryNotice}
                  disabled={current.status !== 'delivered'}
                >
                  <Icon name="truck" className="size-4" />
                  Resend delivery notice
                </button>
              </div>
            )}
          </section>

          {(current.status === 'placed' || isAdmin) && (
            <section className="card p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Danger zone</h2>
              <div className="space-y-2">
                {current.status === 'placed' && (
                  <button
                    type="button"
                    className="btn-secondary w-full justify-start"
                    onClick={() => setCancelling(true)}
                  >
                    <Icon name="close" className="size-4" />
                    Cancel this order
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    className="btn-secondary w-full justify-start text-rose-700 hover:bg-rose-50"
                    onClick={() => setDeletingOrder(true)}
                  >
                    <Icon name="trash" className="size-4" />
                    Delete permanently
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      <OrderFormModal
        open={editing}
        order={current}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          reloadAll()
        }}
      />

      <MarkDeliveredDialog
        order={delivering ? current : null}
        onClose={() => setDelivering(false)}
        onDone={reloadAll}
      />

      <RecordPaymentDialog
        order={paying ? current : null}
        onClose={() => setPaying(false)}
        onSaved={reloadAll}
      />

      <SendMessageDialog
        target={messageTarget}
        onClose={() => setMessageTarget(null)}
        onSent={reloadAll}
      />

      <ConfirmDialog
        open={cancelling}
        title="Cancel this order?"
        message="The order stays in the records marked Cancelled, and drops out of sales totals and payment chasing."
        confirmLabel="Cancel order"
        onConfirm={handleCancel}
        onCancel={() => setCancelling(false)}
      />

      <ConfirmDialog
        open={deletingOrder}
        destructive
        title="Delete this order permanently?"
        message="The order, its line items and its recorded payments are all removed. This cannot be undone — cancelling is usually the better choice."
        confirmLabel="Delete order"
        onConfirm={handleDeleteOrder}
        onCancel={() => setDeletingOrder(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingPayment)}
        destructive
        title="Remove this payment?"
        message={
          deletingPayment
            ? `${currency(deletingPayment.amount)} recorded on ${formatDate(deletingPayment.payment_date)} will be removed and the balance will go back up.`
            : ''
        }
        confirmLabel="Remove payment"
        onConfirm={handleDeletePayment}
        onCancel={() => setDeletingPayment(null)}
      />
    </>
  )
}
