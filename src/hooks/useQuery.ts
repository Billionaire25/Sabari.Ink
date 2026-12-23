import { useCallback, useEffect, useRef, useState } from 'react'
import { readableError } from '@/lib/supabase'

interface QueryState<T> {
  data: T | null
  loading: boolean
  error: string
  /** Re-run the fetcher, e.g. after a create/update/delete. */
  reload: () => void
  /** Patch the local copy without a round trip. */
  setData: (next: T) => void
}

/**
 * Minimal data-fetching hook: runs `fetcher` on mount and whenever `deps`
 * change, and drops results from calls that have been superseded.
 */
export function useQuery<T>(fetcher: () => Promise<T>, deps: unknown[] = []): QueryState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  // Keeping the fetcher in a ref lets callers pass an inline closure without
  // re-triggering the effect on every render.
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const runId = useRef(0)

  useEffect(() => {
    const id = ++runId.current
    setLoading(true)
    setError('')

    fetcherRef
      .current()
      .then((result) => {
        if (runId.current !== id) return
        setData(result)
      })
      .catch((err) => {
        if (runId.current !== id) return
        setError(readableError(err))
      })
      .finally(() => {
        if (runId.current !== id) return
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, ...deps])

  const reload = useCallback(() => setNonce((value) => value + 1), [])

  return { data, loading, error, reload, setData }
}
