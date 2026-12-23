import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { bulkFeedbackTemplate, bulkReorderTemplate, sendMessage } from '@/lib/email'
import { formatDate } from '@/lib/format'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { MerchantSummary, MessageType } from '@/lib/types'

export type BulkMessageType = Extract<MessageType, 'feedback_request' | 'reorder_nudge'>

interface BulkSendDialogProps {
  open: boolean
  type: BulkMessageType
  recipients: MerchantSummary[]
  onClose: () => void
  onSent: () => void
}

/** Placeholders the owner can drop into a custom message. */
const PLACEHOLDERS = [
  { token: '{{name}}', label: "the merchant's name" },
  { token: '{{last_order}}', label: 'their last order date' },
]

function fill(text: string, merchant: MerchantSummary): string {
  return text
    .replaceAll('{{name}}', merchant.name)
    .replaceAll(
      '{{last_order}}',
      merchant.last_order_date ? formatDate(merchant.last_order_date) : 'a while ago',
    )
}

/**
 * Sends the same message to several merchants at once from the Send Messages
 * screen. Each send is a separate email and its own messages_log row, so the
 * per-merchant history stays accurate.
 */
export function BulkSendDialog({
  open,
  type,
  recipients,
  onClose,
  onSent,
}: BulkSendDialogProps) {
  const toast = useToast()
  const { settings } = useSettings()

  const [subject, setSubject] = useState('')
  const [content, setContent] = useState('')
  const [custom, setCustom] = useState(false)
  const [sending, setSending] = useState(false)
  const [progress, setProgress] = useState(0)

  // The template keeps its placeholders here; they are filled in per merchant
  // at send time so every recipient gets their own details.
  const template =
    type === 'feedback_request'
      ? bulkFeedbackTemplate(settings.business_name)
      : bulkReorderTemplate(settings.business_name)

  useEffect(() => {
    if (!open) return

    const seed =
      type === 'feedback_request'
        ? bulkFeedbackTemplate(settings.business_name)
        : bulkReorderTemplate(settings.business_name)

    setSubject(seed.subject)
    setContent(seed.content)
    setCustom(false)
    setProgress(0)
  }, [open, type, settings.business_name])

  if (!open) return null

  const useCustom = () => {
    setContent('Dear {{name}},\n\n')
    setCustom(true)
  }

  const handleSend = async () => {
    if (!subject.trim() || !content.trim()) {
      toast.error('A subject and a message are both required.')
      return
    }

    setSending(true)
    setProgress(0)

    let sent = 0
    const failures: string[] = []

    for (const merchant of recipients) {
      try {
        await sendMessage({
          merchant_id: merchant.id,
          type,
          subject: fill(subject.trim(), merchant),
          content: fill(content.trim(), merchant),
        })
        sent += 1
      } catch (error) {
        failures.push(
          `${merchant.name}: ${error instanceof Error ? error.message : 'failed'}`,
        )
      }
      setProgress((current) => current + 1)
    }

    setSending(false)

    if (sent) toast.success(`Sent to ${sent} merchant${sent === 1 ? '' : 's'}.`)
    if (failures.length) {
      toast.error(
        `${failures.length} did not send. ${failures.slice(0, 2).join(' · ')}${
          failures.length > 2 ? ' …' : ''
        }`,
      )
    }

    onSent()
    if (!failures.length) onClose()
  }

  return (
    <Modal
      open
      size="md"
      title={`${MESSAGE_TYPE_LABELS[type]} · ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}`}
      description="Each merchant gets their own email, personalised and logged separately."
      onClose={sending ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={sending}>
            Close
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSend()}
            disabled={sending || !recipients.length}
          >
            <Icon name="send" className="size-3.5" />
            {sending
              ? `Sending ${progress} of ${recipients.length}…`
              : `Send to ${recipients.length}`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="mb-1.5 text-xs font-medium text-slate-500 uppercase">Recipients</p>
          <p className="text-sm text-slate-700">
            {recipients
              .slice(0, 6)
              .map((merchant) => merchant.name)
              .join(', ')}
            {recipients.length > 6 && ` and ${recipients.length - 6} more`}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => {
              setSubject(template.subject)
              setContent(template.content)
              setCustom(false)
            }}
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
          <label className="label" htmlFor="bulk-subject">
            Subject
          </label>
          <input
            id="bulk-subject"
            className="input"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            maxLength={200}
          />
        </div>

        <div>
          <label className="label" htmlFor="bulk-body">
            Message
          </label>
          <textarea
            id="bulk-body"
            className="input min-h-56 resize-y"
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            Placeholders:{' '}
            {PLACEHOLDERS.map((placeholder, index) => (
              <span key={placeholder.token}>
                {index > 0 && ', '}
                <code className="rounded bg-slate-100 px-1 py-0.5">{placeholder.token}</code>{' '}
                {placeholder.label}
              </span>
            ))}
          </p>
        </div>
      </div>
    </Modal>
  )
}
