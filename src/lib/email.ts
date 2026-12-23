import { supabase } from './supabase'
import { currency, formatDate } from './format'
import type { MessageType, Merchant, OrderBalance } from './types'

/**
 * All merchant-facing email goes through the `send-email` Edge Function, which
 * holds the provider API key. The browser never sees that key (Section 6).
 */

export interface SendMessageInput {
  merchant_id: string
  order_id?: string | null
  type: MessageType
  subject: string
  content: string
  /** Amount owed at the moment of sending — recorded on the log row. */
  amount_at_send?: number | null
}

export interface SendMessageResult {
  sent: boolean
  logged: boolean
  to: string
}

export async function sendMessage(input: SendMessageInput): Promise<SendMessageResult> {
  const { data, error } = await supabase.functions.invoke<
    SendMessageResult & { error?: string }
  >('send-email', { body: input })

  // A non-2xx response arrives as a FunctionsHttpError whose body holds our
  // own error message — dig it out so the owner sees something useful.
  if (error) {
    let detail = error.message
    const response = (error as { context?: Response }).context
    if (response && typeof response.json === 'function') {
      try {
        const body = await response.clone().json()
        if (body?.error) detail = body.error
      } catch {
        /* body was not JSON — keep the original message */
      }
    }
    throw new Error(detail)
  }

  if (!data?.sent) {
    throw new Error(data?.error ?? 'The email was not sent.')
  }

  return data
}

export interface Template {
  subject: string
  content: string
}

const signOff = (businessName: string) =>
  `Thank you for your business,\n${businessName}`

export function deliveryNoticeTemplate(
  merchant: Pick<Merchant, 'name'>,
  order: Pick<OrderBalance, 'total_value' | 'delivery_date' | 'order_date'>,
  businessName: string,
): Template {
  return {
    subject: `Your order from ${businessName} has been delivered`,
    content:
      `Dear ${merchant.name},\n\n` +
      `Your order placed on ${formatDate(order.order_date)} was delivered on ` +
      `${formatDate(order.delivery_date)}.\n\n` +
      `Order total: ${currency(order.total_value)}\n\n` +
      `Please check the items at your convenience and let us know if anything is not as expected.\n\n` +
      signOff(businessName),
  }
}

export function paymentReminderTemplate(
  merchant: Pick<Merchant, 'name'>,
  order: Pick<OrderBalance, 'total_value' | 'total_paid' | 'balance_due' | 'delivery_date'>,
  businessName: string,
): Template {
  const partPaid = Number(order.total_paid) > 0

  return {
    subject: `Payment reminder — ${currency(order.balance_due)} outstanding`,
    content:
      `Dear ${merchant.name},\n\n` +
      `This is a gentle reminder regarding the order delivered on ${formatDate(order.delivery_date)}.\n\n` +
      `Order total: ${currency(order.total_value)}\n` +
      (partPaid ? `Received so far: ${currency(order.total_paid)}\n` : '') +
      `Amount outstanding: ${currency(order.balance_due)}\n\n` +
      `We would be grateful if you could arrange payment at your earliest convenience. ` +
      `If you have already sent it, please ignore this message.\n\n` +
      signOff(businessName),
  }
}

export function feedbackRequestTemplate(
  merchant: Pick<Merchant, 'name'>,
  order: Pick<OrderBalance, 'delivery_date'>,
  businessName: string,
): Template {
  return {
    subject: `How was your recent order from ${businessName}?`,
    content:
      `Dear ${merchant.name},\n\n` +
      `Your order was delivered on ${formatDate(order.delivery_date)}, and we would love to know how it went.\n\n` +
      `Was the quality what you expected? Did everything arrive on time and in good condition? ` +
      `Simply reply to this email — every bit of feedback helps us serve you better.\n\n` +
      signOff(businessName),
  }
}

/**
 * Templates for the Send Messages screen, where one message goes to several
 * merchants at once. They are written with {{name}} / {{last_order}} tokens
 * that are filled in per recipient at send time.
 */
export function bulkFeedbackTemplate(businessName: string): Template {
  return {
    subject: `How has your experience with ${businessName} been?`,
    content:
      `Dear {{name}},\n\n` +
      `We hope your recent order served you well.\n\n` +
      `Was the quality what you expected? Did everything arrive on time and in good condition? ` +
      `Simply reply to this email — every bit of feedback helps us serve you better.\n\n` +
      signOff(businessName),
  }
}

export function bulkReorderTemplate(businessName: string): Template {
  return {
    subject: `Time for a re-order, {{name}}?`,
    content:
      `Dear {{name}},\n\n` +
      `We noticed your last order with us was on {{last_order}}.\n\n` +
      `If you are running low on stock, just reply to this email with what you need and ` +
      `we will get it prepared for you right away.\n\n` +
      signOff(businessName),
  }
}

export function reorderNudgeTemplate(
  merchant: Pick<Merchant, 'name'>,
  lastOrderDate: string | null,
  businessName: string,
): Template {
  return {
    subject: `Time for a re-order, ${merchant.name}?`,
    content:
      `Dear ${merchant.name},\n\n` +
      (lastOrderDate
        ? `We noticed your last order with us was on ${formatDate(lastOrderDate)}.\n\n`
        : `It has been a while since your last order with us.\n\n`) +
      `If you are running low on stock, just reply to this email with what you need and ` +
      `we will get it prepared for you right away.\n\n` +
      signOff(businessName),
  }
}
