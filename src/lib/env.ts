/**
 * Environment configuration.
 *
 * Rather than crashing on a blank .env, we surface what is missing so the app
 * can show a setup screen with the exact variable names to fill in.
 */

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const env = {
  supabaseUrl: url,
  supabaseAnonKey: anonKey,
  businessName: import.meta.env.VITE_BUSINESS_NAME?.trim() || 'Sabari.Ink',
  emailFrom: import.meta.env.VITE_EMAIL_FROM?.trim() || 'orders@sabari.ink',
}

/** Names of the required variables that are still blank. */
export const missingEnvVars: string[] = [
  ...(url ? [] : ['VITE_SUPABASE_URL']),
  ...(anonKey ? [] : ['VITE_SUPABASE_ANON_KEY']),
]

export const isConfigured = missingEnvVars.length === 0
