import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import type { IconName } from '@/components/Icon'
import { PaymentStatusBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { RecordPaymentDialog } from '@/components/RecordPaymentDialog'
import { SendMessageDialog } from '@/components/SendMessageDialog'
import type { MessageTarget } from '@/components/SendMessageDialog'
import { useQuery } from '@/hooks/useQuery'
import { fetchMerchantSummaries, fetchOrderBalances } from '@/lib/queries'
import {
  feedbackSuggestions,
  isOverdue,
  pendingPayments,
  reorderSuggestions,
  summarise,
} from '@/lib/derive'
import {
  feedbackRequestTemplate,
  paymentReminderTemplate,
  reorderNudgeTemplate,
} from '@/lib/email'
import { currency, currencyShort, daysSince, formatDate, relativeDays } from '@/lib/format'
import type { MerchantSummary, OrderBalance } from '@/lib/types'
import { useSettings } from '@/context/SettingsContext'
import { useAuth } from '@/context/AuthContext'

interface DashboardData {
  orders: OrderBalance[]
  merchants: MerchantSummary[]
}

/**
 * Everything here is computed fresh on load from the tables that already exist
 * — no background jobs, no extra state to keep in sync (Sections 4.6 to 4.8).
 */
export function Dashboard() {
  const { settings } = useSettings()
  const { profile } = useAuth()

  const { data, loading, error, reload } = useQuery<DashboardData>(
    useCallback(async () => {
      const [orders, merchants] = await Promise.all([
        fetchOrderBalances(),
        fetchMerchantSummaries(),
      ])
      return { orders, merchants }
    }, []),
    [],
  )

  const [paying, setPaying] = useState<OrderBalance | null>(null)
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null)

  const view = useMemo(() => {
    const orders = data?.orders ?? []
    const merchants = data?.merchants ?? []
    const pending = pendingPayments(orders)

    return {
      totals: summarise(orders, settings.payment_overdue_days),
      pending,
      // Only delivered-and-unpaid money is chaseable, so this is what the
      // "Outstanding" figure counts — an order not yet delivered is not owed.
      pendingTotal: pending.reduce((sum, order) => sum + Number(order.balance_due), 0),
      feedback: feedbackSuggestions(orders, settings),
      nudges: reorderSuggestions(merchants, settings),
    }
  }, [data, settings])

  if (loading) return <LoadingBlock label="Building your dashboard…" />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const { totals, pending, pendingTotal, feedback, nudges } = view
  const firstName = profile?.full_name?.split(' ')[0]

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

  const openFeedback = (order: OrderBalance) =>
    setMessageTarget({
      merchant_id: order.merchant_id,
      merchant_name: order.merchant_name,
      merchant_email: order.merchant_email,
      order_id: order.id,
      type: 'feedback_request',
      template: feedbackRequestTemplate(
        { name: order.merchant_name },
        order,
        settings.business_name,
      ),
    })

  const openNudge = (merchant: MerchantSummary) =>
    setMessageTarget({
      merchant_id: merchant.id,
      merchant_name: merchant.name,
      merchant_email: merchant.email,
      type: 'reorder_nudge',
      template: reorderNudgeTemplate(
        { name: merchant.name },
        merchant.last_order_date,
        settings.business_name,
      ),
    })

  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Dashboard'}
        subtitle="Everything needing your attention today, checked live against your records."
        actions={
          <button type="button" className="btn-secondary" onClick={reload}>
            <Icon name="refresh" className="size-4" />
            Refresh
          </button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon="payments"
          label="Outstanding"
          value={currencyShort(pendingTotal)}
          hint={`${pending.length} delivered order${pending.length === 1 ? '' : 's'} awaiting payment`}
          tone={pendingTotal > 0 ? 'danger' : 'default'}
          to="/payments"
        />
        <Tile
          icon="orders"
          label="Placed"
          value={String(totals.placed)}
          hint="awaiting delivery"
          to="/orders"
        />
        <Tile
          icon="truck"
          label="Delivered"
          value={String(totals.delivered)}
          hint="all time"
          to="/orders"
        />
        <Tile
          icon="clock"
          label="Overdue"
          value={String(totals.overdue)}
          hint={`unpaid ${settings.payment_overdue_days}+ days after delivery`}
          tone={totals.overdue > 0 ? 'danger' : 'default'}
          to="/payments"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ---- Payment reminders (Section 4.6) --------------------------- */}
        <section className="card overflow-hidden lg:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Payments to chase</h2>
              <p className="text-xs text-slate-500">
                Delivered orders that are not fully paid, oldest first.
              </p>
            </div>
            {pending.length > 0 && (
              <span className="badge bg-rose-50 text-rose-800 ring-rose-200">
                {currency(pendingTotal)} across {pending.length}
              </span>
            )}
          </header>

          {!pending.length ? (
            <EmptyState
              icon="check"
              title="Everything is paid up"
              message="No delivered order is carrying a balance right now."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {pending.slice(0, 8).map((order) => {
                const overdue = isOverdue(order, settings.payment_overdue_days)
                const elapsed = daysSince(order.delivery_date)

                return (
                  <li
                    key={order.id}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/merchants/${order.merchant_id}`}
                          className="text-sm font-medium text-slate-900 hover:text-brand-700"
                        >
                          {order.merchant_name}
                        </Link>
                        <PaymentStatusBadge status={order.payment_status} overdue={overdue} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Delivered {formatDate(order.delivery_date)}
                        {elapsed !== null && ` · ${elapsed} days ago`}
                        {' · order '}
                        <Link to={`/orders/${order.id}`} className="underline underline-offset-2">
                          {currency(order.total_value)}
                        </Link>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Owes</p>
                        <p className="text-sm font-semibold text-rose-700 tabular-nums">
                          {currency(order.balance_due)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => setPaying(order)}
                      >
                        Record payment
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
                  </li>
                )
              })}
            </ul>
          )}

          {pending.length > 8 && (
            <footer className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-center">
              <Link to="/payments" className="text-sm font-medium text-brand-700 hover:underline">
                View all {pending.length} outstanding orders
              </Link>
            </footer>
          )}
        </section>

        {/* ---- Feedback suggestions (Section 4.7) ------------------------ */}
        <section className="card overflow-hidden">
          <header className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Ask for feedback</h2>
            <p className="text-xs text-slate-500">
              Delivered {settings.feedback_after_days}+ days ago, never asked.
            </p>
          </header>

          {!feedback.length ? (
            <EmptyState
              icon="check"
              title="Nothing to ask about"
              message="Every eligible delivery has already had a feedback request."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {feedback.slice(0, 6).map((order) => (
                <li key={order.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/merchants/${order.merchant_id}`}
                      className="text-sm font-medium text-slate-900 hover:text-brand-700"
                    >
                      {order.merchant_name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      Delivered {relativeDays(order.delivery_date)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => openFeedback(order)}
                  >
                    <Icon name="send" className="size-3.5" />
                    Ask
                  </button>
                </li>
              ))}
            </ul>
          )}

          <footer className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-center">
            <Link to="/messages" className="text-sm font-medium text-brand-700 hover:underline">
              Open the messages screen
            </Link>
          </footer>
        </section>

        {/* ---- Re-order nudges (Section 4.7) ----------------------------- */}
        <section className="card overflow-hidden">
          <header className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Quiet merchants</h2>
            <p className="text-xs text-slate-500">
              No order in {settings.reorder_nudge_after_days}+ days.
            </p>
          </header>

          {!nudges.length ? (
            <EmptyState
              icon="check"
              title="Everyone is active"
              message={`No active merchant has gone quiet for ${settings.reorder_nudge_after_days} days.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {nudges.slice(0, 6).map((merchant) => (
                <li key={merchant.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/merchants/${merchant.id}`}
                      className="text-sm font-medium text-slate-900 hover:text-brand-700"
                    >
                      {merchant.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      Last ordered {relativeDays(merchant.last_order_date)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => openNudge(merchant)}
                  >
                    <Icon name="send" className="size-3.5" />
                    Nudge
                  </button>
                </li>
              ))}
            </ul>
          )}

          <footer className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-center">
            <Link to="/messages" className="text-sm font-medium text-brand-700 hover:underline">
              Open the messages screen
            </Link>
          </footer>
        </section>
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

function Tile({
  icon,
  label,
  value,
  hint,
  tone = 'default',
  to,
}: {
  icon: IconName
  label: string
  value: string
  hint: string
  tone?: 'default' | 'danger'
  to: string
}) {
  return (
    <Link to={to} className="card p-4 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
        <Icon
          name={icon}
          className={`size-4 shrink-0 ${tone === 'danger' ? 'text-rose-400' : 'text-slate-300'}`}
        />
      </div>
      <p
        className={`mt-1.5 text-2xl font-semibold tabular-nums ${
          tone === 'danger' ? 'text-rose-700' : 'text-slate-900'
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
    </Link>
  )
}
