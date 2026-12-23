import { createClient } from '@supabase/supabase-js'
import { env, isConfigured } from './env'

/**
 * The single Supabase client for the whole app.
 *
 * When .env has not been filled in yet, we still construct a client against a
 * dummy URL so imports do not throw — App.tsx checks `isConfigured` first and
 * renders the setup screen instead of ever calling this.
 */
export const supabase = createClient(
  isConfigured ? env.supabaseUrl : 'http://localhost:54321',
  isConfigured ? env.supabaseAnonKey : 'public-anon-key-placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
)

/** Turns a Supabase/Postgres error into something an owner can act on. */
export function readableError(error: unknown): string {
  if (!error) return 'Something went wrong.'

  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : ((error as { message?: string }).message ?? String(error))

  if (message.includes('Failed to fetch')) {
    return 'Could not reach the server. Check your connection and that VITE_SUPABASE_URL is correct.'
  }
  if (message.includes('Invalid login credentials')) {
    return 'That email and password combination was not recognised.'
  }
  if (message.includes('duplicate key') && message.includes('sku')) {
    return 'That SKU is already used by another product.'
  }
  if (message.includes('violates row-level security')) {
    return 'You do not have permission to do that. Ask an admin.'
  }
  if (message.includes('violates foreign key') && message.includes('orders')) {
    return 'This merchant still has orders, so it cannot be deleted. Mark it inactive instead.'
  }
  return message
}
