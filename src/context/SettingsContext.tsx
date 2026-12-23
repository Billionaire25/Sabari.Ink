import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase, readableError } from '@/lib/supabase'
import { setCurrencySymbol } from '@/lib/format'
import { env } from '@/lib/env'
import { useAuth } from './AuthContext'
import type { AppSettings } from '@/lib/types'

/** Used until the single app_settings row comes back (or if it is missing). */
const FALLBACK: AppSettings = {
  id: true,
  business_name: env.businessName,
  feedback_after_days: 7,
  reorder_nudge_after_days: 45,
  payment_overdue_days: 15,
  currency_symbol: '₹',
}

interface SettingsValue {
  settings: AppSettings
  loading: boolean
  save: (patch: Partial<AppSettings>) => Promise<void>
  reload: () => Promise<void>
}

const SettingsContext = createContext<SettingsValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [settings, setSettings] = useState<AppSettings>(FALLBACK)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_settings')
      .select('*')
      .maybeSingle()

    if (!error && data) {
      setSettings(data as AppSettings)
      setCurrencySymbol((data as AppSettings).currency_symbol)
    }
    setLoading(false)
  }, [])

  // app_settings is only readable once signed in, so (re)load on sign-in.
  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }
    void reload()
  }, [session, reload])

  const save = useCallback(
    async (patch: Partial<AppSettings>) => {
      const { data, error } = await supabase
        .from('app_settings')
        .update(patch)
        .eq('id', true)
        .select()
        .single()

      if (error) throw new Error(readableError(error))

      setSettings(data as AppSettings)
      setCurrencySymbol((data as AppSettings).currency_symbol)
    },
    [],
  )

  const value = useMemo<SettingsValue>(
    () => ({ settings, loading, save, reload }),
    [settings, loading, save, reload],
  )

  return <SettingsContext value={value}>{children}</SettingsContext>
}

export function useSettings(): SettingsValue {
  const context = use(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside <SettingsProvider>')
  return context
}
