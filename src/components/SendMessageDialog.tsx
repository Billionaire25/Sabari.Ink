import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { sendMessage } from '@/lib/email'
import type { Template } from '@/lib/email'
import { useToast } from '@/context/ToastContext'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { MessageType } from '@/lib/types'

export interface MessageTarget {
  merchant_id: string
  merchant_name: string
  merchant_email: string | null
  order_id?: string | null
  type: MessageType
  template: Template
  amount_at_send?: number | null
}

interface SendMessageDialogProps {
  /** null closes the dialog; setting a target opens it prefilled. */
  target: MessageTarget | null
  onClose: () => void
  onSent?: () => void
}

/**
 * One dialog for every outgoing message. It opens on the standard template for
 * the message type, and "Write custom message" swaps to a blank body — either
 * way the send is logged to messages_log by the Edge Function (Section 4.6).
 */
export function SendMessageDialog({ target, onClose, onSent }: SendMessageDialogProps) {
  const toast = useToast()
  const [subject, setSubject] = useState('')
  const [content, setContent] = useState('')
  const [custom, setCustom] = useState(false)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!target) return
    setSubject(target.template.subject)
    setContent(target.template.content)
    setCustom(false)
  }, [target])

  if (!target) return null

  const missingEmail = !target.merchant_email

  const useStandard = () => {
    setSubject(target.template.subject)
    setContent(target.template.content)
    setCustom(false)
  }

  const useCustom = () => {
    setContent(`Dear ${target.merchant_name},\n\n`)
    setCustom(true)
  }

  const handleSend = async () => {
    if (!subject.trim() || !content.trim()) {
      toast.error('A subject and a message are both required.')
      return
    }

    setSending(true)
    try {
      await sendMessage({
        merchant_id: target.merchant_id,
        order_id: target.order_id ?? null,
        type: target.type,
        subject: subject.trim(),
        content: content.trim(),
        amount_at_send: target.amount_at_send ?? null,
      })
      toast.success(`${MESSAGE_TYPE_LABELS[target.type]} sent to ${target.merchant_name}.`)
      onSent?.()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The email could not be sent.')
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      open
      size="md"
      title={MESSAGE_TYPE_LABELS[target.type]}
      description={
        missingEmail
          ? `${target.merchant_name} has no email address on file.`
          : `To ${target.merchant_name} · ${target.merchant_email}`
      }
      onClose={sending ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSend()}
            disabled={sending || missingEmail}
          >
            <Icon name="send" className="size-3.5" />
            {sending ? 'Sending…' : 'Send email'}
          </button>
        </>
      }
    >
      {missingEmail ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add an email address to this merchant before sending them anything.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={useStandard}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                custom ? 'text-slate-600 hover:text-slate-900' : 'bg-white text-slate-900 shadow-sm'
              }`}
            >
              Standard template
            </button>
            <button
              type="button"
              onClick={useCustom}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                custom ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Write custom message
            </button>
          </div>

          <div>
            <label className="label" htmlFor="message-subject">
              Subject
            </label>
            <input
              id="message-subject"
              className="input"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={200}
            />
          </div>

          <div>
            <label className="label" htmlFor="message-body">
              Message
            </label>
            <textarea
              id="message-body"
              className="input min-h-56 resize-y font-normal"
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Sent as plain text with a simple HTML version. Blank lines become paragraphs.
            </p>
          </div>
        </div>
      )}
    </Modal>
  )
}
