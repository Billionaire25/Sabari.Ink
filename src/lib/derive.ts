import { daysSince } from './format'
import type { AppSettings, MerchantSummary, OrderBalance } from './types'

/**
 * The live checks the dashboard runs on every load (Sections 4.6 and 4.7).
 * All of them are plain date comparisons against "now" — there is no background
 * job and nothing extra stored.
 */

/** Delivered, still owing, and past the overdue threshold. */
export function isOverdue(order: OrderBalance, overdueDays: number): boolean {
  if (order.status !== 'delivered') return false
  if (order.payment_status === 'Fully Paid') return false

  const elapsed = daysSince(order.delivery_date)
  return elapsed !== null && elapsed > overdueDays
}

/** Delivered orders still carrying a balance — the payment reminder queue. */
export function pendingPayments(orders: OrderBalance[]): OrderBalance[] {
  return orders
    .filter((order) => order.status === 'delivered' && order.payment_status !== 'Fully Paid')
    .sort((a, b) => (a.delivery_date ?? '').localeCompare(b.delivery_date ?? ''))
}

/** Delivered N+ days ago with no feedback request logged yet. */
export function feedbackSuggestions(
  orders: OrderBalance[],
  settings: Pick<AppSettings, 'feedback_after_days'>,
): OrderBalance[] {
  return orders
    .filter((order) => {
      if (order.status !== 'delivered') return false
      if (order.feedback_requested_at) return false
      if (!order.merchant_email) return false

      const elapsed = daysSince(order.delivery_date)
      return elapsed !== null && elapsed >= settings.feedback_after_days
    })
    .sort((a, b) => (a.delivery_date ?? '').localeCompare(b.delivery_date ?? ''))
}

/** Active merchants who have not ordered in Y days. */
export function reorderSuggestions(
  merchants: MerchantSummary[],
  settings: Pick<AppSettings, 'reorder_nudge_after_days'>,
): MerchantSummary[] {
  return merchants
    .filter((merchant) => {
      if (!merchant.is_active) return false
      if (!merchant.email) return false
      if (!merchant.last_order_date) return false

      const elapsed = daysSince(merchant.last_order_date)
      return elapsed !== null && elapsed >= settings.reorder_nudge_after_days
    })
    .sort((a, b) => (a.last_order_date ?? '').localeCompare(b.last_order_date ?? ''))
}

export interface OrderTotals {
  placed: number
  delivered: number
  cancelled: number
  overdue: number
  outstanding: number
  salesValue: number
  collected: number
}

export function summarise(orders: OrderBalance[], overdueDays: number): OrderTotals {
  return orders.reduce<OrderTotals>(
    (totals, order) => {
      totals[order.status] += 1

      if (order.status !== 'cancelled') {
        totals.salesValue += Number(order.total_value)
        totals.collected += Number(order.total_paid)
        totals.outstanding += Number(order.balance_due)
      }
      if (isOverdue(order, overdueDays)) totals.overdue += 1

      return totals
    },
    {
      placed: 0,
      delivered: 0,
      cancelled: 0,
      overdue: 0,
      outstanding: 0,
      salesValue: 0,
      collected: 0,
    },
  )
}
