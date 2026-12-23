import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Modal } from '@/components/Modal'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Icon } from '@/components/Icon'
import { ActiveBadge } from '@/components/Badges'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { useQuery } from '@/hooks/useQuery'
import {
  createMerchant,
  deleteMerchant,
  fetchMerchantSummaries,
  updateMerchant,
} from '@/lib/queries'
import type { MerchantInput } from '@/lib/queries'
import type { MerchantSummary } from '@/lib/types'
import { currency, formatDate, relativeDays } from '@/lib/format'
import { exportRows } from '@/lib/export'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/context/AuthContext'

type StatusFilter = 'all' | 'active' | 'inactive'
type SortKey = 'name' | 'outstanding' | 'last_order'

const BLANK: MerchantInput = {
  name: '',
  address: '',
  mobile: '',
  email: '',
  notes: '',
  is_active: true,
}

export function Merchants() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { data, loading, error, reload } = useQuery(fetchMerchantSummaries)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [onlyOutstanding, setOnlyOutstanding] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('name')

  const [editing, setEditing] = useState<MerchantSummary | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<MerchantSummary | null>(null)

  const merchants = useMemo(() => {
    const term = search.trim().toLowerCase()

    const filtered = (data ?? []).filter((merchant) => {
      if (statusFilter === 'active' && !merchant.is_active) return false
      if (statusFilter === 'inactive' && merchant.is_active) return false
      if (onlyOutstanding && Number(merchant.outstanding_balance) <= 0) return false

      if (!term) return true
      return [merchant.name, merchant.address, merchant.email, merchant.mobile]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(term))
    })

    return filtered.sort((a, b) => {
      if (sortKey === 'outstanding') {
        return Number(b.outstanding_balance) - Number(a.outstanding_balance)
      }
      if (sortKey === 'last_order') {
        // Merchants who have never ordered sort to the bottom.
        return (b.last_order_date ?? '').localeCompare(a.last_order_date ?? '')
      }
      return a.name.localeCompare(b.name)
    })
  }, [data, search, statusFilter, onlyOutstanding, sortKey])

  const handleExport = () => {
    exportRows('merchants', merchants, [
      { header: 'Name', value: (row) => row.name },
      { header: 'Email', value: (row) => row.email },
      { header: 'Mobile', value: (row) => row.mobile },
      { header: 'Address', value: (row) => row.address },
      { header: 'Status', value: (row) => (row.is_active ? 'Active' : 'Inactive') },
      { header: 'Orders', value: (row) => row.order_count },
      { header: 'Last order', value: (row) => row.last_order_date },
      { header: 'Lifetime value', value: (row) => Number(row.lifetime_value).toFixed(2) },
      { header: 'Outstanding', value: (row) => Number(row.outstanding_balance).toFixed(2) },
      { header: 'Notes', value: (row) => row.notes },
    ])
    toast.success(`Exported ${merchants.length} merchants.`)
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await deleteMerchant(deleting.id)
      toast.success(`${deleting.name} deleted.`)
      setDeleting(null)
      reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete that merchant.')
    }
  }

  return (
    <>
      <PageHeader
        title="Merchants"
        subtitle={
          data ? `${data.length} on file · ${merchants.length} shown` : 'Loading merchants…'
        }
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExport}
              disabled={!merchants.length}
            >
              <Icon name="download" className="size-4" />
              Export
            </button>
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" className="size-4" />
              New merchant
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
            placeholder="Search name, location, email or mobile"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search merchants"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            className="input w-auto"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            aria-label="Filter by status"
          >
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
            <option value="all">All statuses</option>
          </select>

          <select
            className="input w-auto"
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            aria-label="Sort merchants"
          >
            <option value="name">Sort: name</option>
            <option value="outstanding">Sort: outstanding</option>
            <option value="last_order">Sort: last order</option>
          </select>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              checked={onlyOutstanding}
              onChange={(event) => setOnlyOutstanding(event.target.checked)}
            />
            Owes money
          </label>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingBlock label="Loading merchants…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : !merchants.length ? (
          <EmptyState
            icon="merchants"
            title="No merchants match"
            message={
              data?.length
                ? 'Try clearing the search or filters above.'
                : 'Add your first merchant to get started.'
            }
            action={
              !data?.length && (
                <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
                  <Icon name="plus" className="size-4" />
                  New merchant
                </button>
              )
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="w-full min-w-[46rem] border-collapse">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="th">Merchant</th>
                  <th className="th">Contact</th>
                  <th className="th">Last order</th>
                  <th className="th text-right">Orders</th>
                  <th className="th text-right">Outstanding</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {merchants.map((merchant) => (
                  <tr key={merchant.id} className="hover:bg-slate-50">
                    <td className="td">
                      <Link
                        to={`/merchants/${merchant.id}`}
                        className="font-medium text-slate-900 hover:text-brand-700"
                      >
                        {merchant.name}
                      </Link>
                      {merchant.address && (
                        <p className="mt-0.5 truncate text-xs text-slate-500">{merchant.address}</p>
                      )}
                    </td>
                    <td className="td">
                      <p className="truncate">{merchant.email ?? '—'}</p>
                      <p className="text-xs text-slate-500">{merchant.mobile ?? '—'}</p>
                    </td>
                    <td className="td whitespace-nowrap">
                      {merchant.last_order_date ? (
                        <>
                          {formatDate(merchant.last_order_date)}
                          <p className="text-xs text-slate-500">
                            {relativeDays(merchant.last_order_date)}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">Never</span>
                      )}
                    </td>
                    <td className="td text-right tabular-nums">{merchant.order_count}</td>
                    <td className="td text-right tabular-nums">
                      <span
                        className={
                          Number(merchant.outstanding_balance) > 0
                            ? 'font-medium text-rose-700'
                            : 'text-slate-400'
                        }
                      >
                        {currency(merchant.outstanding_balance)}
                      </span>
                    </td>
                    <td className="td">
                      <ActiveBadge active={merchant.is_active} />
                    </td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="btn-ghost p-2"
                          onClick={() => setEditing(merchant)}
                          aria-label={`Edit ${merchant.name}`}
                          title="Edit"
                        >
                          <Icon name="edit" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-ghost p-2 text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeleting(merchant)}
                            aria-label={`Delete ${merchant.name}`}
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

      <MerchantFormModal
        open={creating || Boolean(editing)}
        merchant={editing}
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
        title={`Delete ${deleting?.name ?? 'merchant'}?`}
        message={
          'This cannot be undone. Merchants with existing orders cannot be deleted — ' +
          'mark them inactive instead to keep their history intact.'
        }
        confirmLabel="Delete merchant"
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </>
  )
}

// -----------------------------------------------------------------------------

interface MerchantFormModalProps {
  open: boolean
  merchant: MerchantSummary | null
  onClose: () => void
  onSaved: () => void
}

export function MerchantFormModal({
  open,
  merchant,
  onClose,
  onSaved,
}: MerchantFormModalProps) {
  const toast = useToast()
  const [form, setForm] = useState<MerchantInput>(BLANK)
  const [busy, setBusy] = useState(false)
  // Re-seed the fields whenever a different merchant is opened.
  const [seededFor, setSeededFor] = useState<string | null>(null)

  const key = merchant?.id ?? (open ? 'new' : null)
  if (open && seededFor !== key) {
    setSeededFor(key)
    setForm(
      merchant
        ? {
            name: merchant.name,
            address: merchant.address ?? '',
            mobile: merchant.mobile ?? '',
            email: merchant.email ?? '',
            notes: merchant.notes ?? '',
            is_active: merchant.is_active,
          }
        : BLANK,
    )
  }

  const set = <K extends keyof MerchantInput>(field: K, value: MerchantInput[K]) =>
    setForm((current) => ({ ...current, [field]: value }))

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.name.trim()) {
      toast.error('A merchant name is required.')
      return
    }

    setBusy(true)
    try {
      const payload: MerchantInput = {
        name: form.name.trim(),
        address: form.address?.trim() || null,
        mobile: form.mobile?.trim() || null,
        email: form.email?.trim().toLowerCase() || null,
        notes: form.notes?.trim() || null,
        is_active: form.is_active,
      }

      if (merchant) {
        await updateMerchant(merchant.id, payload)
        toast.success(`${payload.name} updated.`)
      } else {
        await createMerchant(payload)
        toast.success(`${payload.name} added.`)
      }

      setSeededFor(null)
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save that merchant.')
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
      title={merchant ? `Edit ${merchant.name}` : 'New merchant'}
      onClose={busy ? () => {} : close}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="merchant-form" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : merchant ? 'Save changes' : 'Add merchant'}
          </button>
        </>
      }
    >
      <form id="merchant-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="merchant-name">
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="merchant-name"
            className="input"
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            required
            autoFocus
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="merchant-email">
              Email
            </label>
            <input
              id="merchant-email"
              type="email"
              className="input"
              value={form.email ?? ''}
              onChange={(event) => set('email', event.target.value)}
              placeholder="needed to send them anything"
            />
          </div>
          <div>
            <label className="label" htmlFor="merchant-mobile">
              Mobile
            </label>
            <input
              id="merchant-mobile"
              className="input"
              value={form.mobile ?? ''}
              onChange={(event) => set('mobile', event.target.value)}
              inputMode="tel"
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="merchant-address">
            Address
          </label>
          <textarea
            id="merchant-address"
            className="input min-h-20 resize-y"
            value={form.address ?? ''}
            onChange={(event) => set('address', event.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="merchant-notes">
            Notes
          </label>
          <textarea
            id="merchant-notes"
            className="input min-h-20 resize-y"
            value={form.notes ?? ''}
            onChange={(event) => set('notes', event.target.value)}
            placeholder="Payment terms, preferred contact, anything worth remembering"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            checked={form.is_active}
            onChange={(event) => set('is_active', event.target.checked)}
          />
          <span className="text-sm">
            <span className="font-medium text-slate-800">Active merchant</span>
            <span className="mt-0.5 block text-slate-500">
              Inactive merchants stay in the records and reports but drop out of the default
              lists and follow-up suggestions.
            </span>
          </span>
        </label>
      </form>
    </Modal>
  )
}
