import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { Spinner } from './States'
import {
  createOrder,
  fetchMerchantOptions,
  fetchOrderItems,
  fetchProducts,
  replaceOrderItems,
  updateOrder,
} from '@/lib/queries'
import type { NewOrderLine } from '@/lib/queries'
import type { DraftOrderItem, Merchant, OrderBalance, Product } from '@/lib/types'
import { currency, parseNumber, todayISO } from '@/lib/format'
import { useToast } from '@/context/ToastContext'

type MerchantOption = Pick<Merchant, 'id' | 'name' | 'email' | 'is_active'>

let lineKey = 0
const blankLine = (): DraftOrderItem => ({
  key: `line-${++lineKey}`,
  product_id: null,
  product_name: '',
  quantity: '1',
  price_at_order_time: '',
})

interface OrderFormModalProps {
  open: boolean
  /** Pass an order to edit it; omit to create a new one. Editing is only ever
   *  offered while the order is still `placed` (Section 4.3). */
  order?: OrderBalance | null
  /** Preselect a merchant, e.g. when starting from their detail page. */
  merchantId?: string
  onClose: () => void
  onSaved: (orderId: string) => void
}

export function OrderFormModal({
  open,
  order = null,
  merchantId,
  onClose,
  onSaved,
}: OrderFormModalProps) {
  const toast = useToast()

  const [merchants, setMerchants] = useState<MerchantOption[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)

  const [selectedMerchant, setSelectedMerchant] = useState('')
  const [orderDate, setOrderDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DraftOrderItem[]>([blankLine()])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)

    Promise.all([
      fetchMerchantOptions(),
      fetchProducts(),
      order ? fetchOrderItems(order.id) : Promise.resolve([]),
    ])
      .then(([merchantList, productList, items]) => {
        if (!active) return
        setMerchants(merchantList)
        setProducts(productList)

        setSelectedMerchant(order?.merchant_id ?? merchantId ?? '')
        setOrderDate(order?.order_date ?? todayISO())
        setNotes(order?.notes ?? '')
        setLines(
          items.length
            ? items.map((item) => ({
                key: `line-${++lineKey}`,
                product_id: item.product_id,
                product_name: item.product_name,
                quantity: String(item.quantity),
                price_at_order_time: String(item.price_at_order_time),
              }))
            : [blankLine()],
        )
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Could not load the order form.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [open, order, merchantId, toast])

  const sellableProducts = useMemo(
    () =>
      products.filter(
        (product) =>
          !product.is_discontinued ||
          lines.some((line) => line.product_id === product.id),
      ),
    [products, lines],
  )

  const total = useMemo(
    () =>
      lines.reduce(
        (sum, line) =>
          sum + parseNumber(line.quantity) * parseNumber(line.price_at_order_time),
        0,
      ),
    [lines],
  )

  const updateLine = (key: string, patch: Partial<DraftOrderItem>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )

  const pickProduct = (key: string, productId: string) => {
    const product = products.find((candidate) => candidate.id === productId)
    updateLine(key, {
      product_id: product?.id ?? null,
      product_name: product?.name ?? '',
      // Snapshot today's catalog price; the owner can still override it.
      price_at_order_time: product ? String(product.current_price) : '',
    })
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()

    if (!selectedMerchant) {
      toast.error('Pick a merchant for this order.')
      return
    }

    const items: NewOrderLine[] = lines
      .filter((line) => line.product_name.trim() && parseNumber(line.quantity) > 0)
      .map((line) => ({
        product_id: line.product_id,
        product_name: line.product_name.trim(),
        quantity: parseNumber(line.quantity),
        price_at_order_time: parseNumber(line.price_at_order_time),
      }))

    if (!items.length) {
      toast.error('Add at least one line item with a quantity.')
      return
    }

    setBusy(true)
    try {
      if (order) {
        await updateOrder(order.id, {
          merchant_id: selectedMerchant,
          order_date: orderDate,
          notes: notes.trim() || null,
        })
        await replaceOrderItems(order.id, items)
        toast.success('Order updated.')
        onSaved(order.id)
      } else {
        const created = await createOrder({
          merchant_id: selectedMerchant,
          order_date: orderDate,
          notes: notes.trim() || null,
          items,
        })
        toast.success('Order created.')
        onSaved(created.id)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the order.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      size="lg"
      title={order ? 'Edit order' : 'New order'}
      description={
        order
          ? 'Only orders that are still Placed can be edited.'
          : 'Line items keep the price they are saved at, whatever happens to the catalog later.'
      }
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <div className="mr-auto text-sm text-slate-600">
            Order total{' '}
            <span className="ml-1 text-base font-semibold text-slate-900 tabular-nums">
              {currency(total)}
            </span>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="order-form" className="btn-primary" disabled={busy || loading}>
            {busy ? 'Saving…' : order ? 'Save changes' : 'Create order'}
          </button>
        </>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
          <Spinner className="size-5 text-brand-600" />
          Loading merchants and products…
        </div>
      ) : (
        <form id="order-form" onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="order-merchant">
                Merchant <span className="text-rose-500">*</span>
              </label>
              <select
                id="order-merchant"
                className="input"
                value={selectedMerchant}
                onChange={(event) => setSelectedMerchant(event.target.value)}
                required
              >
                <option value="">Select a merchant…</option>
                {merchants.map((merchant) => (
                  <option key={merchant.id} value={merchant.id}>
                    {merchant.name}
                    {merchant.is_active ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label" htmlFor="order-date">
                Order date
              </label>
              <input
                id="order-date"
                type="date"
                className="input"
                value={orderDate}
                onChange={(event) => setOrderDate(event.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Line items</span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setLines((current) => [...current, blankLine()])}
              >
                <Icon name="plus" className="size-3.5" />
                Add line
              </button>
            </div>

            <div className="space-y-2">
              {lines.map((line, index) => {
                const lineTotal =
                  parseNumber(line.quantity) * parseNumber(line.price_at_order_time)

                return (
                  <div
                    key={line.key}
                    className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_5rem_7rem_auto] sm:items-end"
                  >
                    <div className="col-span-2 sm:col-span-1">
                      <label className="label text-xs" htmlFor={`line-product-${line.key}`}>
                        Product
                      </label>
                      <select
                        id={`line-product-${line.key}`}
                        className="input"
                        value={line.product_id ?? ''}
                        onChange={(event) => pickProduct(line.key, event.target.value)}
                      >
                        <option value="">Custom / one-off item…</option>
                        {sellableProducts.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name}
                            {product.is_discontinued ? ' (discontinued)' : ''}
                          </option>
                        ))}
                      </select>
                      {!line.product_id && (
                        <input
                          className="input mt-2"
                          placeholder="Describe the item"
                          value={line.product_name}
                          onChange={(event) =>
                            updateLine(line.key, { product_name: event.target.value })
                          }
                          aria-label={`Line ${index + 1} description`}
                        />
                      )}
                    </div>

                    <div>
                      <label className="label text-xs" htmlFor={`line-qty-${line.key}`}>
                        Qty
                      </label>
                      <input
                        id={`line-qty-${line.key}`}
                        className="input text-right tabular-nums"
                        value={line.quantity}
                        onChange={(event) =>
                          updateLine(line.key, { quantity: event.target.value })
                        }
                        inputMode="decimal"
                      />
                    </div>

                    <div>
                      <label className="label text-xs" htmlFor={`line-price-${line.key}`}>
                        Unit price
                      </label>
                      <input
                        id={`line-price-${line.key}`}
                        className="input text-right tabular-nums"
                        value={line.price_at_order_time}
                        onChange={(event) =>
                          updateLine(line.key, { price_at_order_time: event.target.value })
                        }
                        inputMode="decimal"
                        placeholder="0.00"
                      />
                    </div>

                    <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end sm:pb-2">
                      <span className="text-sm font-medium text-slate-700 tabular-nums">
                        {currency(lineTotal)}
                      </span>
                      <button
                        type="button"
                        className="btn-ghost p-2 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                        onClick={() =>
                          setLines((current) => current.filter((item) => item.key !== line.key))
                        }
                        disabled={lines.length === 1}
                        aria-label={`Remove line ${index + 1}`}
                        title="Remove line"
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="order-notes">
              Notes
            </label>
            <textarea
              id="order-notes"
              className="input min-h-20 resize-y"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Delivery instructions, agreed terms, anything the team should see"
            />
          </div>
        </form>
      )}
    </Modal>
  )
}
