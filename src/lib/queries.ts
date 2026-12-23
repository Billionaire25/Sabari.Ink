import { supabase, readableError } from './supabase'
import type {
  MerchantSummary,
  Merchant,
  MessageLog,
  Order,
  OrderBalance,
  OrderItem,
  Payment,
  Product,
  Profile,
} from './types'

/** Every read/write in the app goes through here, so error shaping is uniform. */

function unwrap<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw new Error(readableError(error))
  return data as T
}

/** The signed-in user's id, used to stamp created_by / recorded_by. */
async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

// -----------------------------------------------------------------------------
// Merchants
// -----------------------------------------------------------------------------

export async function fetchMerchantSummaries(): Promise<MerchantSummary[]> {
  return unwrap(
    await supabase.from('merchant_summaries').select('*').order('name', { ascending: true }),
  )
}

export async function fetchMerchant(id: string): Promise<MerchantSummary | null> {
  return unwrap(await supabase.from('merchant_summaries').select('*').eq('id', id).maybeSingle())
}

/** Name/email/id only — for order forms and pickers. */
export async function fetchMerchantOptions(): Promise<
  Pick<Merchant, 'id' | 'name' | 'email' | 'is_active'>[]
> {
  return unwrap(
    await supabase
      .from('merchants')
      .select('id, name, email, is_active')
      .order('name', { ascending: true }),
  )
}

export type MerchantInput = Omit<Merchant, 'id' | 'created_at'>

export async function createMerchant(input: MerchantInput): Promise<Merchant> {
  return unwrap(await supabase.from('merchants').insert(input).select().single())
}

export async function updateMerchant(id: string, input: Partial<MerchantInput>): Promise<Merchant> {
  return unwrap(await supabase.from('merchants').update(input).eq('id', id).select().single())
}

export async function deleteMerchant(id: string): Promise<void> {
  const { error } = await supabase.from('merchants').delete().eq('id', id)
  if (error) throw new Error(readableError(error))
}

// -----------------------------------------------------------------------------
// Products
// -----------------------------------------------------------------------------

export async function fetchProducts(): Promise<Product[]> {
  return unwrap(await supabase.from('products').select('*').order('name', { ascending: true }))
}

export type ProductInput = Omit<Product, 'id' | 'created_at'>

export async function createProduct(input: ProductInput): Promise<Product> {
  return unwrap(await supabase.from('products').insert(input).select().single())
}

export async function updateProduct(id: string, input: Partial<ProductInput>): Promise<Product> {
  return unwrap(await supabase.from('products').update(input).eq('id', id).select().single())
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id)
  if (error) throw new Error(readableError(error))
}

// -----------------------------------------------------------------------------
// Orders
// -----------------------------------------------------------------------------

export async function fetchOrderBalances(): Promise<OrderBalance[]> {
  return unwrap(
    await supabase
      .from('order_balances')
      .select('*')
      .order('order_date', { ascending: false })
      .order('created_at', { ascending: false }),
  )
}

export async function fetchOrderBalancesForMerchant(merchantId: string): Promise<OrderBalance[]> {
  return unwrap(
    await supabase
      .from('order_balances')
      .select('*')
      .eq('merchant_id', merchantId)
      .order('order_date', { ascending: false }),
  )
}

export async function fetchOrderBalance(id: string): Promise<OrderBalance | null> {
  return unwrap(await supabase.from('order_balances').select('*').eq('id', id).maybeSingle())
}

export async function fetchOrderItems(orderId: string): Promise<OrderItem[]> {
  return unwrap(
    await supabase
      .from('order_items')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
  )
}

export interface NewOrderLine {
  product_id: string | null
  product_name: string
  quantity: number
  price_at_order_time: number
}

export interface NewOrderInput {
  merchant_id: string
  order_date: string
  notes: string | null
  items: NewOrderLine[]
}

/**
 * Creates the order and its line items. total_value is recomputed server-side
 * by a trigger, so the stored total always matches the rows behind it.
 */
export async function createOrder(input: NewOrderInput): Promise<Order> {
  const created_by = await currentUserId()

  const order = unwrap<Order>(
    await supabase
      .from('orders')
      .insert({
        merchant_id: input.merchant_id,
        order_date: input.order_date,
        notes: input.notes,
        status: 'placed',
        created_by,
      })
      .select()
      .single(),
  )

  const { error } = await supabase.from('order_items').insert(
    input.items.map((item) => ({
      order_id: order.id,
      product_id: item.product_id,
      product_name: item.product_name,
      quantity: item.quantity,
      price_at_order_time: item.price_at_order_time,
    })),
  )

  if (error) {
    // Do not leave a headless order behind if the line items failed.
    await supabase.from('orders').delete().eq('id', order.id)
    throw new Error(readableError(error))
  }

  return order
}

/** Replaces the line items of an order that is still `placed`. */
export async function replaceOrderItems(orderId: string, items: NewOrderLine[]): Promise<void> {
  const { error: deleteError } = await supabase
    .from('order_items')
    .delete()
    .eq('order_id', orderId)
  if (deleteError) throw new Error(readableError(deleteError))

  const { error } = await supabase.from('order_items').insert(
    items.map((item) => ({
      order_id: orderId,
      product_id: item.product_id,
      product_name: item.product_name,
      quantity: item.quantity,
      price_at_order_time: item.price_at_order_time,
    })),
  )
  if (error) throw new Error(readableError(error))
}

export async function updateOrder(
  id: string,
  patch: Partial<Pick<Order, 'merchant_id' | 'order_date' | 'delivery_date' | 'status' | 'notes'>>,
): Promise<Order> {
  return unwrap(await supabase.from('orders').update(patch).eq('id', id).select().single())
}

export async function deleteOrder(id: string): Promise<void> {
  const { error } = await supabase.from('orders').delete().eq('id', id)
  if (error) throw new Error(readableError(error))
}

/** Marks an order delivered. The database stamps delivery_date if omitted. */
export async function markDelivered(id: string, deliveryDate: string): Promise<Order> {
  return unwrap(
    await supabase
      .from('orders')
      .update({ status: 'delivered', delivery_date: deliveryDate })
      .eq('id', id)
      .select()
      .single(),
  )
}

// -----------------------------------------------------------------------------
// Payments
// -----------------------------------------------------------------------------

export async function fetchPayments(orderId: string): Promise<Payment[]> {
  return unwrap(
    await supabase
      .from('payments')
      .select('*')
      .eq('order_id', orderId)
      .order('payment_date', { ascending: false }),
  )
}

export interface PaymentWithOrder extends Payment {
  orders: { id: string; merchant_id: string; merchants: { name: string } | null } | null
}

export async function fetchAllPayments(): Promise<PaymentWithOrder[]> {
  return unwrap(
    await supabase
      .from('payments')
      .select('*, orders(id, merchant_id, merchants(name))')
      .order('payment_date', { ascending: false }),
  )
}

export async function recordPayment(input: {
  order_id: string
  amount: number
  payment_date: string
  method: string | null
  note: string | null
}): Promise<Payment> {
  const recorded_by = await currentUserId()
  return unwrap(
    await supabase
      .from('payments')
      .insert({ ...input, recorded_by })
      .select()
      .single(),
  )
}

export async function deletePayment(id: string): Promise<void> {
  const { error } = await supabase.from('payments').delete().eq('id', id)
  if (error) throw new Error(readableError(error))
}

// -----------------------------------------------------------------------------
// Messages
// -----------------------------------------------------------------------------

export interface MessageLogRow extends MessageLog {
  merchants: { name: string } | null
}

export async function fetchMessages(limit = 200): Promise<MessageLogRow[]> {
  return unwrap(
    await supabase
      .from('messages_log')
      .select('*, merchants(name)')
      .order('sent_at', { ascending: false })
      .limit(limit),
  )
}

export async function fetchMessagesForMerchant(merchantId: string): Promise<MessageLog[]> {
  return unwrap(
    await supabase
      .from('messages_log')
      .select('*')
      .eq('merchant_id', merchantId)
      .order('sent_at', { ascending: false }),
  )
}

// -----------------------------------------------------------------------------
// Staff (Section 8, Step 7 — the schema is already ready for this)
// -----------------------------------------------------------------------------

export async function fetchProfiles(): Promise<Profile[]> {
  return unwrap(
    await supabase
      .from('profiles')
      .select('id, email, full_name, role, created_at')
      .order('created_at', { ascending: true }),
  )
}

export async function updateProfileRole(id: string, role: Profile['role']): Promise<Profile> {
  return unwrap(
    await supabase.from('profiles').update({ role }).eq('id', id).select().single(),
  )
}
