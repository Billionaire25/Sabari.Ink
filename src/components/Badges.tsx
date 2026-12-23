import type { OrderStatus, PaymentStatus } from '@/lib/types'
import { ORDER_STATUS_LABELS } from '@/lib/types'

const ORDER_STYLES: Record<OrderStatus, string> = {
  placed: 'bg-amber-50 text-amber-800 ring-amber-200',
  delivered: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-200',
}

const PAYMENT_STYLES: Record<PaymentStatus, string> = {
  Unpaid: 'bg-rose-50 text-rose-800 ring-rose-200',
  'Partially Paid': 'bg-amber-50 text-amber-800 ring-amber-200',
  'Fully Paid': 'bg-emerald-50 text-emerald-800 ring-emerald-200',
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`badge ${ORDER_STYLES[status]}`}>{ORDER_STATUS_LABELS[status]}</span>
}

export function PaymentStatusBadge({
  status,
  overdue = false,
}: {
  status: PaymentStatus
  overdue?: boolean
}) {
  return (
    <span className={`badge ${PAYMENT_STYLES[status]}`}>
      {status}
      {overdue && status !== 'Fully Paid' && (
        <span className="font-semibold">· overdue</span>
      )}
    </span>
  )
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`badge ${
        active
          ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
          : 'bg-slate-100 text-slate-500 ring-slate-200'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  )
}
