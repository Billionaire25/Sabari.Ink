import { missingEnvVars } from '@/lib/env'
import { Icon } from '@/components/Icon'

/**
 * Shown instead of the app when .env has not been filled in. Nothing can talk
 * to Supabase yet, so this page explains exactly which values are missing and
 * where in the dashboard to find them.
 */
export function SetupRequired() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-10">
      <div className="card w-full max-w-xl p-6 sm:p-8">
        <div className="mb-4 inline-flex rounded-lg bg-amber-50 p-2.5 text-amber-600">
          <Icon name="settings" className="size-5" />
        </div>

        <h1 className="text-lg font-semibold text-slate-900">Finish the setup</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          The app needs your Supabase project details before it can sign anyone in.
          Open <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">.env</code> in
          the project root and fill in:
        </p>

        <ul className="mt-4 space-y-2">
          {missingEnvVars.map((name) => (
            <li
              key={name}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-800"
            >
              <Icon name="alert" className="size-4 shrink-0 text-amber-500" />
              {name}
            </li>
          ))}
        </ul>

        <div className="mt-6 space-y-3 text-sm text-slate-600">
          <p className="font-medium text-slate-800">Where to find them</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              Open your project at{' '}
              <a
                className="font-medium text-brand-700 underline underline-offset-2"
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noreferrer"
              >
                supabase.com/dashboard
              </a>
            </li>
            <li>
              Go to <span className="font-medium">Project Settings → API</span>
            </li>
            <li>
              Copy <span className="font-medium">Project URL</span> into{' '}
              <code className="text-xs">VITE_SUPABASE_URL</code>
            </li>
            <li>
              Copy the <span className="font-medium">anon / public</span> key into{' '}
              <code className="text-xs">VITE_SUPABASE_ANON_KEY</code>
            </li>
            <li>
              Run <code className="text-xs">supabase/migrations/0001_init.sql</code> in the
              SQL Editor, then restart <code className="text-xs">npm run dev</code>
            </li>
          </ol>
        </div>
      </div>
    </div>
  )
}
