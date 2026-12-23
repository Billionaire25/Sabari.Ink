import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from './Modal'
import { recordPayment } from '@/lib/queries'
import { currency, parseNumber, todayISO } from '@/lib/format'
import { useToast } from '@/context/ToastContext'
import type { OrderBalance } from '@/lib/types'

interface RecordPaymentDialogProps {
  order: OrderBalance | null
  onClose: () => void
  onSaved: () => void
}

/**
 * Records one payment row. Partial payments are simply several rows against the
 * same order — the Unpaid / Partially Paid / Fully Paid status is derived from
 * their sum, never stored (Section 4.4).
 */
export function RecordPaymentDialog({ order, onClose, onSaved }: RecordPaymentDialogProps) {
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayISO())
  const [method, setMethod] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!order) return
    setAmount(Number(order.balance_due) > 0 ? String(Number(order.balance_due).toFixed(2)) : '')
    setPaymentDate(todayISO())
    setMethod('')
    setNote('')
  }, [order])

  if (!order) return null

  const value = parseNumber(amount)
  const overpaying = value > Number(order.balance_due)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()

    if (value <= 0) {
      toast.error('Enter an amount greater than zero.')
      return
    }

    setBusy(true)
    try {
      await recordPayment({
        order_id: order.id,
        amount: value,
        payment_date: paymentDate,
        method: method.trim() || null,
        note: note.trim() || null,
      })
      toast.success(`${currency(value)} recorded against ${order.merchant_name}'s order.`)
      onSaved()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not record that payment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      size="sm"
      title="Record a payment"
      description={`${order.merchant_name} · ${currency(order.balance_due)} outstanding`}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="payment-form" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Record payment'}
          </button>
        </>
      }
    >
      <form id="payment-form" onSubmit={handleSubmit} className="space-y-4">
        <dl className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
          <div>
            <dt className="text-xs text-slate-500">Order total</dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900 tabular-nums">
              {currency(order.total_value)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Received</dt>
            <dd className="mt-0.5 text-sm font-medium text-emerald-700 tabular-nums">
              {currency(order.total_paid)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Outstanding</dt>
            <dd className="mt-0.5 text-sm font-medium text-rose-700 tabular-nums">
              {currency(order.balance_due)}
            </dd>
          </div>
        </dl>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="payment-amount">
              Amount <span className="text-rose-500">*</span>
            </label>
            <input
              id="payment-amount"
              className="input text-right tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              autoFocus
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="payment-date">
              Payment date
            </label>
            <input
              id="payment-date"
              type="date"
              className="input"
              value={paymentDate}
              onChange={(event) => setPaymentDate(event.target.value)}
            />
          </div>
        </div>

        {overpaying && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            That is more than the {currency(order.balance_due)} outstanding. Saving it will leave
            the order overpaid.
          </p>
        )}

        <div>
          <label className="label" htmlFor="payment-method">
            Method
          </label>
          <input
            id="payment-method"
            className="input"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            placeholder="Cash, UPI, bank transfer, cheque…"
            list="payment-methods"
          />
          <datalist id="payment-methods">
            <option value="Cash" />
            <option value="UPI" />
            <option value="Bank transfer" />
            <option value="Cheque" />
          </datalist>
        </div>

        <div>
          <label className="label" htmlFor="payment-note">
            Note
          </label>
          <input
            id="payment-note"
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Reference number, who handed it over…"
          />
        </div>
      </form>
    </Modal>
  )
}
