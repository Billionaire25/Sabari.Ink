import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { Icon } from '@/components/Icon'
import { Spinner } from '@/components/States'

type Mode = 'signin' | 'signup'

export function Login() {
  const { signIn, signUp } = useAuth()
  const { settings } = useSettings()

  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)

    try {
      if (mode === 'signin') {
        await signIn(email, password)
      } else {
        setNotice(await signUp(email, password, fullName))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 grid size-12 place-items-center rounded-xl bg-brand-600 text-base font-bold text-white">
            {settings.business_name.slice(0, 2).toUpperCase()}
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{settings.business_name}</h1>
          <p className="mt-1 text-sm text-slate-500">Merchant management</p>
        </div>

        <form onSubmit={handleSubmit} className="card space-y-4 p-6">
          <h2 className="text-sm font-semibold text-slate-900">
            {mode === 'signin' ? 'Sign in to your account' : 'Create the owner account'}
          </h2>

          {mode === 'signup' && (
            <div>
              <label className="label" htmlFor="full-name">
                Your name
              </label>
              <input
                id="full-name"
                className="input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                required
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength={8}
              required
            />
            {mode === 'signup' && (
              <p className="mt-1.5 text-xs text-slate-500">At least 8 characters.</p>
            )}
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}

          {notice && (
            <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <Icon name="check" className="mt-0.5 size-4 shrink-0" />
              {notice}
            </p>
          )}

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner className="size-4" />}
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>

          <p className="text-center text-xs text-slate-500">
            {mode === 'signin' ? (
              <>
                First time here?{' '}
                <button
                  type="button"
                  className="font-medium text-brand-700 underline underline-offset-2"
                  onClick={() => {
                    setMode('signup')
                    setError('')
                    setNotice('')
                  }}
                >
                  Create the owner account
                </button>
              </>
            ) : (
              <>
                Already set up?{' '}
                <button
                  type="button"
                  className="font-medium text-brand-700 underline underline-offset-2"
                  onClick={() => {
                    setMode('signin')
                    setError('')
                    setNotice('')
                  }}
                >
                  Sign in instead
                </button>
              </>
            )}
          </p>
        </form>

        {mode === 'signup' && (
          <p className="mt-4 text-center text-xs text-slate-500">
            The very first account created becomes the admin. Anyone added afterwards gets
            the restricted staff role. Once your account exists, turn off public sign-ups in
            Supabase under Authentication → Sign In / Providers.
          </p>
        )}
      </div>
    </div>
  )
}
