import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { Modal } from '@/components/Modal'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Icon } from '@/components/Icon'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { useQuery } from '@/hooks/useQuery'
import { createProduct, deleteProduct, fetchProducts, updateProduct } from '@/lib/queries'
import type { ProductInput } from '@/lib/queries'
import type { Product } from '@/lib/types'
import { currency, parseNumber } from '@/lib/format'
import { exportRows } from '@/lib/export'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/context/AuthContext'

interface FormState {
  name: string
  sku: string
  current_price: string
  is_discontinued: boolean
}

const BLANK: FormState = { name: '', sku: '', current_price: '', is_discontinued: false }

export function Products() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { data, loading, error, reload } = useQuery(fetchProducts)

  const [search, setSearch] = useState('')
  const [showDiscontinued, setShowDiscontinued] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<Product | null>(null)

  const products = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (data ?? []).filter((product) => {
      if (!showDiscontinued && product.is_discontinued) return false
      if (!term) return true
      return [product.name, product.sku]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(term))
    })
  }, [data, search, showDiscontinued])

  const handleExport = () => {
    exportRows('products', products, [
      { header: 'Name', value: (row) => row.name },
      { header: 'SKU', value: (row) => row.sku },
      { header: 'Current price', value: (row) => Number(row.current_price).toFixed(2) },
      { header: 'Status', value: (row) => (row.is_discontinued ? 'Discontinued' : 'Available') },
    ])
    toast.success(`Exported ${products.length} products.`)
  }

  const toggleDiscontinued = async (product: Product) => {
    try {
      await updateProduct(product.id, { is_discontinued: !product.is_discontinued })
      toast.success(
        product.is_discontinued
          ? `${product.name} is available again.`
          : `${product.name} marked discontinued.`,
      )
      reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update that product.')
    }
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await deleteProduct(deleting.id)
      toast.success(`${deleting.name} deleted.`)
      setDeleting(null)
      reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete that product.')
    }
  }

  return (
    <>
      <PageHeader
        title="Product catalog"
        subtitle="Prices here apply to new orders only — past orders keep the price they were placed at."
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExport}
              disabled={!products.length}
            >
              <Icon name="download" className="size-4" />
              Export
            </button>
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" className="size-4" />
              New product
            </button>
          </>
        }
      />

      <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
          />
          <input
            className="input pl-9"
            placeholder="Search by name or SKU"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search products"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            checked={showDiscontinued}
            onChange={(event) => setShowDiscontinued(event.target.checked)}
          />
          Show discontinued
        </label>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingBlock label="Loading products…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : !products.length ? (
          <EmptyState
            icon="products"
            title="No products match"
            message={
              data?.length
                ? 'Try clearing the search, or tick "Show discontinued".'
                : 'Add the items you sell so they can be picked when creating orders.'
            }
            action={
              !data?.length && (
                <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
                  <Icon name="plus" className="size-4" />
                  New product
                </button>
              )
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="w-full min-w-[36rem] border-collapse">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="th">Product</th>
                  <th className="th">SKU</th>
                  <th className="th text-right">Current price</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.id} className="hover:bg-slate-50">
                    <td className="td font-medium text-slate-900">{product.name}</td>
                    <td className="td font-mono text-xs text-slate-500">{product.sku ?? '—'}</td>
                    <td className="td text-right tabular-nums">
                      {currency(product.current_price)}
                    </td>
                    <td className="td">
                      <span
                        className={`badge ${
                          product.is_discontinued
                            ? 'bg-slate-100 text-slate-600 ring-slate-200'
                            : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                        }`}
                      >
                        {product.is_discontinued ? 'Discontinued' : 'Available'}
                      </span>
                    </td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => void toggleDiscontinued(product)}
                        >
                          {product.is_discontinued ? 'Restore' : 'Discontinue'}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost p-2"
                          onClick={() => setEditing(product)}
                          aria-label={`Edit ${product.name}`}
                          title="Edit"
                        >
                          <Icon name="edit" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-ghost p-2 text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeleting(product)}
                            aria-label={`Delete ${product.name}`}
                            title="Delete"
                          >
                            <Icon name="trash" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProductFormModal
        open={creating || Boolean(editing)}
        product={editing}
        onClose={() => {
          setCreating(false)
          setEditing(null)
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          reload()
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        destructive
        title={`Delete ${deleting?.name ?? 'product'}?`}
        message={
          'Discontinuing is almost always the better choice — it keeps the product out of ' +
          'new orders while leaving your records readable. Past order lines keep their own ' +
          'copy of the name and price either way.'
        }
        confirmLabel="Delete product"
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </>
  )
}

// -----------------------------------------------------------------------------

function ProductFormModal({
  open,
  product,
  onClose,
  onSaved,
}: {
  open: boolean
  product: Product | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<FormState>(BLANK)
  const [busy, setBusy] = useState(false)
  const [seededFor, setSeededFor] = useState<string | null>(null)

  const key = product?.id ?? (open ? 'new' : null)
  if (open && seededFor !== key) {
    setSeededFor(key)
    setForm(
      product
        ? {
            name: product.name,
            sku: product.sku ?? '',
            current_price: String(product.current_price),
            is_discontinued: product.is_discontinued,
          }
        : BLANK,
    )
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.name.trim()) {
      toast.error('A product name is required.')
      return
    }

    setBusy(true)
    try {
      const payload: ProductInput = {
        name: form.name.trim(),
        sku: form.sku.trim() || null,
        current_price: parseNumber(form.current_price),
        is_discontinued: form.is_discontinued,
      }

      if (product) {
        await updateProduct(product.id, payload)
        toast.success(`${payload.name} updated.`)
      } else {
        await createProduct(payload)
        toast.success(`${payload.name} added.`)
      }

      setSeededFor(null)
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save that product.')
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    setSeededFor(null)
    onClose()
  }

  return (
    <Modal
      open={open}
      title={product ? `Edit ${product.name}` : 'New product'}
      onClose={busy ? () => {} : close}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="product-form" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : product ? 'Save changes' : 'Add product'}
          </button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="product-name">
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="product-name"
            className="input"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            required
            autoFocus
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="product-sku">
              SKU
            </label>
            <input
              id="product-sku"
              className="input font-mono"
              value={form.sku}
              onChange={(event) => setForm({ ...form, sku: event.target.value })}
              placeholder="optional"
            />
          </div>
          <div>
            <label className="label" htmlFor="product-price">
              Current price
            </label>
            <input
              id="product-price"
              className="input text-right tabular-nums"
              value={form.current_price}
              onChange={(event) => setForm({ ...form, current_price: event.target.value })}
              inputMode="decimal"
              placeholder="0.00"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            checked={form.is_discontinued}
            onChange={(event) => setForm({ ...form, is_discontinued: event.target.checked })}
          />
          <span className="text-sm">
            <span className="font-medium text-slate-800">Discontinued</span>
            <span className="mt-0.5 block text-slate-500">
              Hidden when adding line items to new orders. Existing orders are untouched.
            </span>
          </span>
        </label>
      </form>
    </Modal>
  )
}
