/** Shapes mirroring supabase/migrations/0001_init.sql. */

export type Role = 'admin' | 'staff'
export type OrderStatus = 'placed' | 'delivered' | 'cancelled'
export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Fully Paid'
export type MessageType =
  | 'delivery_notice'
  | 'reminder'
  | 'feedback_request'
  | 'reorder_nudge'

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  role: Role
  created_at: string
}

export interface AppSettings {
  id: boolean
  business_name: string
  /** N — days after delivery before a feedback request is suggested. */
  feedback_after_days: number
  /** Y — days of silence before a re-order nudge is suggested. */
  reorder_nudge_after_days: number
  /** Days a delivered-and-unpaid order may sit before it counts as overdue. */
  payment_overdue_days: number
  currency_symbol: string
}

export interface Merchant {
  id: string
  name: string
  address: string | null
  mobile: string | null
  email: string | null
  notes: string | null
  is_active: boolean
  created_at: string
}

/** merchants joined with their order/payment rollups (view: merchant_summaries). */
export interface MerchantSummary extends Omit<Merchant, 'created_at'> {
  created_at: string
  order_count: number
  last_order_date: string | null
  lifetime_value: number
  outstanding_balance: number
}

export interface Product {
  id: string
  name: string
  sku: string | null
  current_price: number
  is_discontinued: boolean
  created_at: string
}

export interface Order {
  id: string
  merchant_id: string
  order_date: string
  delivery_date: string | null
  status: OrderStatus
  total_value: number
  notes: string | null
  created_by: string | null
  created_at: string
}

/** orders with derived payment figures (view: order_balances). */
export interface OrderBalance extends Order {
  merchant_name: string
  merchant_email: string | null
  total_paid: number
  balance_due: number
  payment_status: PaymentStatus
  feedback_requested_at: string | null
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  quantity: number
  price_at_order_time: number
  created_at: string
}

/** A line item being edited in the order form, before it is saved. */
export interface DraftOrderItem {
  key: string
  product_id: string | null
  product_name: string
  quantity: string
  price_at_order_time: string
}

export interface Payment {
  id: string
  order_id: string
  amount: number
  payment_date: string
  method: string | null
  note: string | null
  recorded_by: string | null
  created_at: string
}

export interface MessageLog {
  id: string
  merchant_id: string
  order_id: string | null
  type: MessageType
  subject: string | null
  content: string
  to_email: string | null
  amount_at_send: number | null
  sent_at: string
  sent_by: string | null
}

export const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
  delivery_notice: 'Delivery notice',
  reminder: 'Payment reminder',
  feedback_request: 'Feedback request',
  reorder_nudge: 'Re-order nudge',
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Placed',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}
