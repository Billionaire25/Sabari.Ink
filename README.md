# Sabari.Ink
# Sabari.Ink — Merchant Management System

Merchants, products, orders, payments and merchant emails in one hosted web app.
Built from `sabari-ink-build-plan (1).md`; works on a laptop and a phone.

- **Frontend** React 19 + TypeScript + Vite + Tailwind CSS
- **Backend** Supabase (PostgreSQL + auto-generated API + Auth + Row Level Security)
- **Email** one Supabase Edge Function calling SendGrid (or Resend)
- **Hosting** Vercel or Netlify for the frontend, Supabase for everything else

---

## What you need to fill in

Two files hold every credential. Both are git-ignored.

| File | What goes in it | Where it is used |
|---|---|---|
| `.env` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | the browser app |
| `supabase/functions/.env` | `SENDGRID_API_KEY`, `EMAIL_FROM`, … | the Edge Function only |

`.env` already exists with the required names and blank values, and comments
saying exactly where each one comes from. Until it is filled in, the app shows a
setup screen instead of the login page.

The email API key **never** goes in `.env` — anything with a `VITE_` prefix is
compiled into the public JavaScript bundle.

---

## Setup, start to finish

### 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a project (free tier is plenty).
2. Open **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL` in `.env`
   - **anon / public** key → `VITE_SUPABASE_ANON_KEY` in `.env`

### 2. Create the database

Open **SQL Editor** in the Supabase dashboard, paste the whole of
`supabase/migrations/0001_init.sql`, and run it. It creates every table, view,
trigger and Row Level Security policy the app needs, and is safe to re-run.

Requires PostgreSQL 15 or newer (every current Supabase project qualifies) for
the `security_invoker` views.

### 3. Run it

```bash
npm install
npm run dev
```

Open the URL it prints, click **Create the owner account**, and sign up.

> The **first** account ever created becomes the `admin`. Every account after it
> is created as `staff` and has to be promoted from **Settings → Accounts**.

If Supabase's email confirmation is on (**Authentication → Providers → Email**),
confirm the address from your inbox before signing in. For a single-owner setup
it is reasonable to turn confirmation off and sign in immediately.

> **Do this straight after creating your account:** go to **Authentication →
> Sign In / Providers → Email** in the Supabase dashboard and turn **"Allow new
> users to sign up"** off. The app is on the public internet, and until you do,
> anyone who finds the URL can create a staff account and read your merchant
> and payment records. Turn it back on for the few minutes it takes to add a
> real staff member later.

### 4. Set up email sending

Merchant emails go out through the `send-email` Edge Function, which is the one
place that holds a secret.

1. **Pick a provider** — SendGrid or Resend. Both have a free tier that covers
   several thousand emails a month.
2. **Verify your sending domain** with that provider (they give you SPF and DKIM
   DNS records to add once). Use a real address like `orders@sabari.ink` rather
   than a free mailbox — it is the difference between the inbox and the spam
   folder.
3. **Deploy the function:**

   ```bash
   npm install -g supabase          # once
   supabase login
   supabase link --project-ref <your-project-ref>

   cp supabase/functions/.env.example supabase/functions/.env
   # fill in SENDGRID_API_KEY and EMAIL_FROM, then:
   supabase secrets set --env-file supabase/functions/.env

   supabase functions deploy send-email
   ```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected into the deployed
function automatically — never set them by hand, and never put the service role
key anywhere near the frontend.

Everything except email works without this step; sending simply reports an error
until the function is deployed.

### 5. Deploy the frontend

**Vercel** — import the repo, framework preset Vite, then add `VITE_SUPABASE_URL`
and `VITE_SUPABASE_ANON_KEY` under Environment Variables. `vercel.json` already
routes deep links to the app.

**Netlify** — `netlify.toml` sets the build command, publish directory and SPA
redirect. Add the same two environment variables in the site settings.

---

## How the app is organised

```
src/
  components/     shared UI — modals, dialogs, tables, badges, layout
  context/        auth session, app settings, toasts
  hooks/          useQuery — the small data-fetching hook everything reads through
  lib/
    supabase.ts   the single client + error shaping
    queries.ts    every read and write, in one place
    derive.ts     the live dashboard checks (overdue, feedback, quiet merchants)
    email.ts      message templates + the Edge Function call
    export.ts     CSV export
    format.ts     money, dates, "12 days ago"
  pages/          one file per screen
supabase/
  migrations/     the schema, RLS and triggers
  functions/      the send-email Edge Function
```

### Rules the database enforces itself

These are not just UI conventions — the database rejects violations, so the
records stay trustworthy no matter how they are edited:

- **Order totals** are recomputed from the line items by a trigger, so
  `orders.total_value` can never drift from the rows behind it.
- **Delivered orders are locked** — status, delivery date and line items all
  become read-only once delivered.
- **A delivered order must have a delivery date** (check constraint).
- **Prices are snapshotted** onto `order_items` at order time, so changing a
  catalog price never rewrites history.
- **Payment status is derived**, never stored — `Unpaid` / `Partially Paid` /
  `Fully Paid` is computed from the sum of that order's payments.
- **Only an admin can change a role**, and the last admin cannot be demoted.

### Who can do what

| | Admin | Staff |
|---|---|---|
| Merchants, products, orders | full | create and edit |
| Record a payment | ✓ | ✓ |
| Edit or delete a recorded payment | ✓ | — |
| Delete a merchant, product or order | ✓ | — |
| Change app settings and roles | ✓ | — |

Staff logins are Step 7 of the build plan — the schema and policies are already
in place, so adding one is just a sign-up plus a role change.

### The dashboard checks

All computed fresh on load from data that already exists. There is no background
job and nothing extra stored. The thresholds live in **Settings**:

| Check | Setting | Default |
|---|---|---|
| Delivered and unpaid → *overdue* | `payment_overdue_days` | 15 days |
| Delivered, no feedback asked yet → *ask for feedback* | `feedback_after_days` | 7 days |
| No order since → *quiet merchant* | `reorder_nudge_after_days` | 45 days |

Suggestions are never sent automatically. The one automatic email is the
**delivery notice**, which is triggered by the status change itself so it cannot
be forgotten. Every send — standard or custom — is written to `messages_log`
along with the amount owed at that moment.

---

## Commands

```bash
npm run dev       # local dev server
npm run build     # typecheck + production build into dist/
npm run preview   # serve the production build locally
npm run lint      # oxlint
```

---

## Deliberately out of scope

GST invoicing, payment-gateway integration, courier tracking and SMS, per
Section 9 of the build plan. Delivery and payment are marked by hand; the CSV
export is the bridge to accounting software.
