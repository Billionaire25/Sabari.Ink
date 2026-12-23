import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { markDelivered } from '@/lib/queries'
import { deliveryNoticeTemplate, sendMessage } from '@/lib/email'
import { todayISO } from '@/lib/format'
import { useToast } from '@/context/ToastContext'
import { useSettings } from '@/context/SettingsContext'
import type { OrderBalance } from '@/lib/types'

interface MarkDeliveredDialogProps {
  order: OrderBalance | null
  onClose: () => void
  onDone: () => void
}

/**
 * Marking an order delivered and emailing the merchant are one action, not two
 * (Section 4.5) — the notice is sent by the status change itself, so it cannot
 * be skipped. If the email fails the status change still stands; the owner is
 * told so they can resend from the order page.
 */
export function MarkDeliveredDialog({ order, onClose, onDone }: MarkDeliveredDialogProps) {
  const toast = useToast()
  const { settings } = useSettings()
  const [deliveryDate, setDeliveryDate] = useState(todayISO())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (order) setDeliveryDate(todayISO())
  }, [order])

  if (!order) return null

  const handleConfirm = async () => {
    setBusy(true)
    try {
      await markDelivered(order.id, deliveryDate)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not mark this order delivered.')
      setBusy(false)
      return
    }

    if (!order.merchant_email) {
      toast.info(
        `Order marked delivered. ${order.merchant_name} has no email on file, so no notice was sent.`,
      )
      setBusy(false)
      onDone()
      onClose()
      return
    }

    try {
      const template = deliveryNoticeTemplate(
        { name: order.merchant_name },
        { ...order, delivery_date: deliveryDate },
        settings.business_name,
      )

      await sendMessage({
        merchant_id: order.merchant_id,
        order_id: order.id,
        type: 'delivery_notice',
        subject: template.subject,
        content: template.content,
      })

      toast.success(`Order marked delivered and a notice was emailed to ${order.merchant_name}.`)
    } catch (error) {
      toast.error(
        `Order marked delivered, but the email failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }. You can resend it from the order page.`,
      )
    } finally {
      setBusy(false)
      onDone()
      onClose()
    }
  }

  return (
    <Modal
      open
      size="sm"
      title="Mark as delivered"
      description={`${order.merchant_name} · order of ${order.order_date}`}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleConfirm()}
            disabled={busy}
          >
            <Icon name="truck" className="size-4" />
            {busy ? 'Working…' : 'Mark delivered'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="delivery-date">
            Delivery date
          </label>
          <input
            id="delivery-date"
            type="date"
            className="input"
            value={deliveryDate}
            onChange={(event) => setDeliveryDate(event.target.value)}
          />
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <p className="font-medium">This locks the order.</p>
          <p className="mt-0.5">
            Line items, delivery date and status become read-only once delivered.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
          {order.merchant_email ? (
            <>
              A delivery notice will be emailed to{' '}
              <span className="font-medium">{order.merchant_email}</span> automatically.
            </>
          ) : (
            <>
              <span className="font-medium">{order.merchant_name}</span> has no email address on
              file, so no notice can be sent.
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
