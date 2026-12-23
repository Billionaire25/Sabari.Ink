import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { Icon } from '@/components/Icon'
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/States'
import { BulkSendDialog } from '@/components/BulkSendDialog'
import type { BulkMessageType } from '@/components/BulkSendDialog'
import { useQuery } from '@/hooks/useQuery'
import { fetchMerchantSummaries, fetchMessages } from '@/lib/queries'
import type { MessageLogRow } from '@/lib/queries'
import { currency, formatDate, formatDateTime, relativeDays } from '@/lib/format'
import { exportRows } from '@/lib/export'
import { MESSAGE_TYPE_LABELS } from '@/lib/types'
import type { MerchantSummary, MessageType } from '@/lib/types'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'

interface MessagesData {
  merchants: MerchantSummary[]
  log: MessageLogRow[]
}

type Tab = 'send' | 'history'

export function Messages() {
  const toast = useToast()
  const { settings } = useSettings()

  const { data, loading, error, reload } = useQuery<MessagesData>(
    useCallback(async () => {
      const [merchants, log] = await Promise.all([fetchMerchantSummaries(), fetchMessages()])
      return { merchants, log }
    }, []),
    [],
  )

  const [tab, setTab] = useState<Tab>('send')
  const [search, setSearch] = useState('')
  const [quietOnly, setQuietOnly] = useState(false)
  const [typeFilter, setTypeFilter] = useState<MessageType | 'all'>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkType, setBulkType] = useState<BulkMessageType | null>(null)

  const merchants = useMemo(() => {
    const term = search.trim().toLowerCase()

    return (data?.merchants ?? [])
      .filter((merchant) => {
        if (!merchant.is_active) return false
        if (quietOnly) {
          if (!merchant.last_order_date) return false
          const elapsed = Math.floor(
            (Date.now() - new Date(merchant.last_order_date).getTime()) / 86_400_000,
          )
          if (elapsed < settings.reorder_nudge_after_days) return false
        }
        if (!term) return true
        return merchant.name.toLowerCase().includes(term)
      })
      .sort((a, b) => (a.last_order_date ?? '').localeCompare(b.last_order_date ?? ''))
  }, [data, search, quietOnly, settings.reorder_nudge_after_days])

  const selectable = merchants.filter((merchant) => Boolean(merchant.email))
  const recipients = merchants.filter((merchant) => selected.has(merchant.id))
  const allSelected = selectable.length > 0 && selectable.every((m) => selected.has(m.id))

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(selectable.map((m) => m.id)))

  const log = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (data?.log ?? []).filter((row) => {
      if (typeFilter !== 'all' && row.type !== typeFilter) return false
      if (!term) return true
      return (row.merchants?.name ?? '').toLowerCase().includes(term)
    })
  }, [data, search, typeFilter])

  const handleExportLog = () => {
    exportRows('messages-log', log, [
      { header: 'Sent at', value: (row) => row.sent_at },
      { header: 'Merchant', value: (row) => row.merchants?.name },
      { header: 'Type', value: (row) => MESSAGE_TYPE_LABELS[row.type] },
      { header: 'To', value: (row) => row.to_email },
      { header: 'Subject', value: (row) => row.subject },
      {
        header: 'Amount owed at send',
        value: (row) => (row.amount_at_send === null ? '' : Number(row.amount_at_send).toFixed(2)),
      },
      { header: 'Content', value: (row) => row.content },
    ])
    toast.success(`Exported ${log.length} messages.`)
  }

  return (
    <>
      <PageHeader
        title="Messages"
        subtitle="Pick anyone, any time — or work through the suggestions on the dashboard."
        actions={
          tab === 'history' && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExportLog}
              disabled={!log.length}
            >
              <Icon name="download" className="size-4" />
              Export
            </button>
          )
        }
      />

      <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setTab('send')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'send'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Send messages
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            History
          </button>
        </div>

        <div className="relative flex-1">
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
          />
          <input
            className="input pl-9"
            placeholder="Search by merchant"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search"
          />
        </div>

        {tab === 'send' ? (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              checked={quietOnly}
              onChange={(event) => {
                setQuietOnly(event.target.checked)
                setSelected(new Set())
              }}
            />
            Quiet {settings.reorder_nudge_after_days}+ days
          </label>
        ) : (
          <select
            className="input sm:w-52"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value as MessageType | 'all')}
            aria-label="Filter by message type"
          >
            <option value="all">All types</option>
            {(Object.keys(MESSAGE_TYPE_LABELS) as MessageType[]).map((type) => (
              <option key={type} value={type}>
                {MESSAGE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="card">
          <LoadingBlock />
        </div>
      ) : error ? (
        <div className="card">
          <ErrorBlock message={error} onRetry={reload} />
        </div>
      ) : tab === 'send' ? (
        <>
          {selected.size > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
              <p className="text-sm font-medium text-brand-900">
                {selected.size} merchant{selected.size === 1 ? '' : 's'} selected
              </p>
              <div className="ml-auto flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setSelected(new Set())}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setBulkType('feedback_request')}
                >
                  <Icon name="messages" className="size-3.5" />
                  Feedback request
                </button>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => setBulkType('reorder_nudge')}
                >
                  <Icon name="send" className="size-3.5" />
                  Re-order nudge
                </button>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            {!merchants.length ? (
              <EmptyState
                icon="merchants"
                title="No active merchants match"
                message="Try clearing the search or the quiet-merchants filter."
              />
            ) : (
              <div className="table-scroll">
                <table className="w-full min-w-[40rem] border-collapse">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="th w-10">
                        <input
                          type="checkbox"
                          className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          checked={allSelected}
                          onChange={toggleAll}
                          aria-label="Select all merchants with an email address"
                        />
                      </th>
                      <th className="th">Merchant</th>
                      <th className="th">Email</th>
                      <th className="th">Last order</th>
                      <th className="th text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {merchants.map((merchant) => {
                      const disabled = !merchant.email
                      return (
                        <tr
                          key={merchant.id}
                          className={disabled ? 'opacity-60' : 'hover:bg-slate-50'}
                        >
                          <td className="td">
                            <input
                              type="checkbox"
                              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-40"
                              checked={selected.has(merchant.id)}
                              onChange={() => toggle(merchant.id)}
                              disabled={disabled}
                              aria-label={`Select ${merchant.name}`}
                            />
                          </td>
                          <td className="td">
                            <Link
                              to={`/merchants/${merchant.id}`}
                              className="font-medium text-slate-900 hover:text-brand-700"
                            >
                              {merchant.name}
                            </Link>
                          </td>
                          <td className="td">
                            {merchant.email ?? (
                              <span className="text-xs text-amber-700">no email on file</span>
                            )}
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
                              <span className="text-slate-400">Never ordered</span>
                            )}
                          </td>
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
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card overflow-hidden">
          {!log.length ? (
            <EmptyState
              icon="messages"
              title="No messages yet"
              message="Every email the system sends is recorded here, standard or custom."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {log.map((row) => (
                <li key={row.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge bg-slate-100 text-slate-700 ring-slate-200">
                      {MESSAGE_TYPE_LABELS[row.type]}
                    </span>
                    {row.merchant_id && (
                      <Link
                        to={`/merchants/${row.merchant_id}`}
                        className="text-sm font-medium text-slate-900 hover:text-brand-700"
                      >
                        {row.merchants?.name ?? 'Merchant'}
                      </Link>
                    )}
                    <span className="text-xs text-slate-500">{formatDateTime(row.sent_at)}</span>
                    {row.amount_at_send !== null && (
                      <span className="text-xs text-slate-500">
                        · {currency(row.amount_at_send)} owed at the time
                      </span>
                    )}
                    {row.order_id && (
                      <Link
                        to={`/orders/${row.order_id}`}
                        className="text-xs text-brand-700 underline underline-offset-2"
                      >
                        view order
                      </Link>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-800">{row.subject}</p>
                  <p className="mt-0.5 line-clamp-3 text-xs whitespace-pre-line text-slate-500">
                    {row.content}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <BulkSendDialog
        open={Boolean(bulkType)}
        type={bulkType ?? 'reorder_nudge'}
        recipients={recipients}
        onClose={() => setBulkType(null)}
        onSent={() => {
          setSelected(new Set())
          reload()
        }}
      />
    </>
  )
}
