import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { useQuery } from '@/hooks/useQuery'
import {
  fetchAllPayments,
  fetchMerchantSummaries,
  fetchMessages,
  fetchOrderBalances,
  fetchProducts,
  fetchProfiles,
  updateProfileRole,
} from '@/lib/queries'
import { exportRows } from '@/lib/export'
import { formatDate } from '@/lib/format'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { Role } from '@/lib/types'
import { env } from '@/lib/env'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

export function Settings() {
  const toast = useToast()
  const { profile, isAdmin } = useAuth()
  const { settings, save } = useSettings()

  const [form, setForm] = useState({
    business_name: settings.business_name,
    currency_symbol: settings.currency_symbol,
    feedback_after_days: String(settings.feedback_after_days),
    reorder_nudge_after_days: String(settings.reorder_nudge_after_days),
    payment_overdue_days: String(settings.payment_overdue_days),
  })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setForm({
      business_name: settings.business_name,
      currency_symbol: settings.currency_symbol,
      feedback_after_days: String(settings.feedback_after_days),
      reorder_nudge_after_days: String(settings.reorder_nudge_after_days),
      payment_overdue_days: String(settings.payment_overdue_days),
    })
  }, [settings])

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()

    const days = {
      feedback_after_days: Number.parseInt(form.feedback_after_days, 10),
      reorder_nudge_after_days: Number.parseInt(form.reorder_nudge_after_days, 10),
      payment_overdue_days: Number.parseInt(form.payment_overdue_days, 10),
    }

    if (Object.values(days).some((value) => !Number.isFinite(value) || value < 1)) {
      toast.error('Each day setting must be a whole number of 1 or more.')
      return
    }

    setBusy(true)
    try {
      await save({
        business_name: form.business_name.trim() || 'Sabari.Ink',
        currency_symbol: form.currency_symbol.trim() || '₹',
        ...days,
      })
      toast.success('Settings saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the settings.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Business details, the timings behind the dashboard suggestions, and data export."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <form onSubmit={handleSave} className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">Business</h2>
            <p className="mb-4 text-xs text-slate-500">
              Used across the app and in the emails your merchants receive.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="business-name">
                  Business name
                </label>
                <input
                  id="business-name"
                  className="input"
                  value={form.business_name}
                  onChange={(event) => setForm({ ...form, business_name: event.target.value })}
                  disabled={!isAdmin}
                />
              </div>
              <div>
                <label className="label" htmlFor="currency-symbol">
                  Currency symbol
                </label>
                <input
                  id="currency-symbol"
                  className="input"
                  value={form.currency_symbol}
                  onChange={(event) => setForm({ ...form, currency_symbol: event.target.value })}
                  maxLength={3}
                  disabled={!isAdmin}
                />
              </div>
            </div>

            <h2 className="mt-6 text-sm font-semibold text-slate-900">Follow-up timings</h2>
            <p className="mb-4 text-xs text-slate-500">
              These drive the live suggestions on the dashboard. Nothing is scheduled or sent
              automatically from them — you always review first.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="feedback-days">
                  Ask for feedback after
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="feedback-days"
                    className="input text-right tabular-nums"
                    value={form.feedback_after_days}
                    onChange={(event) =>
                      setForm({ ...form, feedback_after_days: event.target.value })
                    }
                    inputMode="numeric"
                    disabled={!isAdmin}
                  />
                  <span className="shrink-0 text-sm text-slate-500">days</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Counted from the delivery date.</p>
              </div>

              <div>
                <label className="label" htmlFor="nudge-days">
                  Nudge quiet merchants after
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="nudge-days"
                    className="input text-right tabular-nums"
                    value={form.reorder_nudge_after_days}
                    onChange={(event) =>
                      setForm({ ...form, reorder_nudge_after_days: event.target.value })
                    }
                    inputMode="numeric"
                    disabled={!isAdmin}
                  />
                  <span className="shrink-0 text-sm text-slate-500">days</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Since their last order.</p>
              </div>

              <div>
                <label className="label" htmlFor="overdue-days">
                  Payment counts as overdue after
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="overdue-days"
                    className="input text-right tabular-nums"
                    value={form.payment_overdue_days}
                    onChange={(event) =>
                      setForm({ ...form, payment_overdue_days: event.target.value })
                    }
                    inputMode="numeric"
                    disabled={!isAdmin}
                  />
                  <span className="shrink-0 text-sm text-slate-500">days</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Unpaid, counted from delivery.</p>
              </div>
            </div>

            {isAdmin ? (
              <div className="mt-5 flex justify-end">
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save settings'}
                </button>
              </div>
            ) : (
              <p className="mt-5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
                Only an admin can change these.
              </p>
            )}
          </form>

          <ExportCard />

          {isAdmin && <StaffCard currentUserId={profile?.id ?? ''} />}
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Your account</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-slate-500">Name</dt>
                <dd className="mt-0.5 text-slate-900">{profile?.full_name ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Email</dt>
                <dd className="mt-0.5 break-words text-slate-900">{profile?.email ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Role</dt>
                <dd className="mt-0.5 text-slate-900 capitalize">{profile?.role ?? '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Email delivery</h2>
            <p className="text-sm text-slate-600">
              Merchant emails are sent by the{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">send-email</code> Edge
              Function, which holds the provider API key. Nothing sensitive is stored in the
              browser.
            </p>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">From address</dt>
                <dd className="truncate text-slate-900">{env.emailFrom}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-slate-500">
              Change it by updating the Edge Function secrets, then redeploying the function.
            </p>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">Roles</h2>
            <ul className="space-y-2 text-sm text-slate-600">
              <li className="flex gap-2">
                <Icon name="check" className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                <span>
                  <span className="font-medium text-slate-800">Admin</span> — full access,
                  including deleting merchants and editing recorded payments.
                </span>
              </li>
              <li className="flex gap-2">
                <Icon name="check" className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
                <span>
                  <span className="font-medium text-slate-800">Staff</span> — day-to-day work:
                  merchants, orders, recording payments and sending messages.
                </span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </>
  )
}

// -----------------------------------------------------------------------------

function ExportCard() {
  const toast = useToast()
  const [busy, setBusy] = useState('')

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name)
    try {
      await action()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not build that export.')
    } finally {
      setBusy('')
    }
  }

  const exports: { key: string; label: string; hint: string; action: () => Promise<void> }[] = [
    {
      key: 'merchants',
      label: 'Merchants',
      hint: 'contacts, order counts and balances',
      action: async () => {
        const rows = await fetchMerchantSummaries()
        exportRows('merchants', rows, [
          { header: 'Name', value: (row) => row.name },
          { header: 'Email', value: (row) => row.email },
          { header: 'Mobile', value: (row) => row.mobile },
          { header: 'Address', value: (row) => row.address },
          { header: 'Active', value: (row) => (row.is_active ? 'Yes' : 'No') },
          { header: 'Orders', value: (row) => row.order_count },
          { header: 'Last order', value: (row) => row.last_order_date },
          { header: 'Lifetime value', value: (row) => Number(row.lifetime_value).toFixed(2) },
          { header: 'Outstanding', value: (row) => Number(row.outstanding_balance).toFixed(2) },
          { header: 'Notes', value: (row) => row.notes },
        ])
        toast.success(`Exported ${rows.length} merchants.`)
      },
    },
    {
      key: 'products',
      label: 'Products',
      hint: 'catalog with current prices',
      action: async () => {
        const rows = await fetchProducts()
        exportRows('products', rows, [
          { header: 'Name', value: (row) => row.name },
          { header: 'SKU', value: (row) => row.sku },
          { header: 'Current price', value: (row) => Number(row.current_price).toFixed(2) },
          { header: 'Discontinued', value: (row) => (row.is_discontinued ? 'Yes' : 'No') },
        ])
        toast.success(`Exported ${rows.length} products.`)
      },
    },
    {
      key: 'orders',
      label: 'Orders',
      hint: 'with totals, balances and payment status',
      action: async () => {
        const rows = await fetchOrderBalances()
        exportRows('orders', rows, [
          { header: 'Order date', value: (row) => row.order_date },
          { header: 'Merchant', value: (row) => row.merchant_name },
          { header: 'Status', value: (row) => row.status },
          { header: 'Delivery date', value: (row) => row.delivery_date },
          { header: 'Total', value: (row) => Number(row.total_value).toFixed(2) },
          { header: 'Paid', value: (row) => Number(row.total_paid).toFixed(2) },
          { header: 'Balance', value: (row) => Number(row.balance_due).toFixed(2) },
          { header: 'Payment status', value: (row) => row.payment_status },
          { header: 'Notes', value: (row) => row.notes },
        ])
        toast.success(`Exported ${rows.length} orders.`)
      },
    },
    {
      key: 'payments',
      label: 'Payments',
      hint: 'every amount received',
      action: async () => {
        const rows = await fetchAllPayments()
        exportRows('payments', rows, [
          { header: 'Payment date', value: (row) => row.payment_date },
          { header: 'Merchant', value: (row) => row.orders?.merchants?.name },
          { header: 'Amount', value: (row) => Number(row.amount).toFixed(2) },
          { header: 'Method', value: (row) => row.method },
          { header: 'Note', value: (row) => row.note },
        ])
        toast.success(`Exported ${rows.length} payments.`)
      },
    },
    {
      key: 'messages',
      label: 'Messages',
      hint: 'the full send log',
      action: async () => {
        const rows = await fetchMessages(5000)
        exportRows('messages', rows, [
          { header: 'Sent at', value: (row) => row.sent_at },
          { header: 'Merchant', value: (row) => row.merchants?.name },
          { header: 'Type', value: (row) => MESSAGE_TYPE_LABELS[row.type] },
          { header: 'To', value: (row) => row.to_email },
          { header: 'Subject', value: (row) => row.subject },
          {
            header: 'Amount owed at send',
            value: (row) =>
              row.amount_at_send === null ? '' : Number(row.amount_at_send).toFixed(2),
          },
          { header: 'Content', value: (row) => row.content },
        ])
        toast.success(`Exported ${rows.length} messages.`)
      },
    },
  ]

  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold text-slate-900">Export your data</h2>
      <p className="mb-4 text-xs text-slate-500">
        CSV files that open directly in Excel, Google Sheets or your accounting software.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {exports.map((item) => (
          <button
            key={item.key}
            type="button"
            className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
            onClick={() => void run(item.key, item.action)}
            disabled={Boolean(busy)}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
              <Icon name="download" className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900">
                {busy === item.key ? 'Preparing…' : item.label}
              </span>
              <span className="block truncate text-xs text-slate-500">{item.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

// -----------------------------------------------------------------------------

function StaffCard({ currentUserId }: { currentUserId: string }) {
  const toast = useToast()
  const { data, loading, error, reload } = useQuery(fetchProfiles)
  const [saving, setSaving] = useState('')

  const changeRole = async (id: string, role: Role) => {
    setSaving(id)
    try {
      await updateProfileRole(id, role)
      toast.success('Role updated.')
      reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change that role.')
    } finally {
      setSaving('')
    }
  }

  return (
    <section className="card overflow-hidden">
      <header className="border-b border-slate-200 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Accounts</h2>
        <p className="text-xs text-slate-500">
          New sign-ups arrive as staff. Promote someone to admin only if they need to delete
          records or edit past payments.
        </p>
      </header>

      {loading ? (
        <LoadingBlock label="Loading accounts…" />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState icon="user" title="No accounts found" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((account) => (
            <li key={account.id} className="flex items-center gap-3 px-5 py-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500">
                <Icon name="user" className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">
                  {account.full_name ?? account.email}
                  {account.id === currentUserId && (
                    <span className="ml-2 text-xs font-normal text-slate-400">you</span>
                  )}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {account.email} · joined {formatDate(account.created_at)}
                </p>
              </div>
              <select
                className="input w-auto"
                value={account.role}
                onChange={(event) => void changeRole(account.id, event.target.value as Role)}
                disabled={saving === account.id || account.id === currentUserId}
                aria-label={`Role for ${account.email}`}
                title={
                  account.id === currentUserId
                    ? 'You cannot change your own role'
                    : `Role for ${account.email}`
                }
              >
                <option value="admin">Admin</option>
                <option value="staff">Staff</option>
              </select>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
