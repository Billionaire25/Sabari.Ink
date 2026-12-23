# Sabari.Ink Merchant Management System — Production Build Plan

Hosted web app, single admin login to start with room to add staff logins later. Email only (no SMS). Built against the full task list below.

---

## 1. Recommended Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React (mobile-responsive) | Works on laptop and phone without a separate mobile app |
| Backend + Database | **Supabase** (PostgreSQL + auto-generated API + Auth) | Removes the need to write and host a custom server; free tier covers your scale easily |
| Auth | Supabase Auth | Handles login out of the box; supports adding staff accounts with restricted permissions later without a rebuild |
| Sending email securely | Supabase Edge Function | The one place that needs "server-side" code — calls the email API without exposing the API key in the browser |
| Email | SendGrid or Amazon SES | Free tier covers your volume for a long time |
| Frontend hosting | Vercel or Netlify | Free tier, deploys straight from a React project, no server to manage |

---

## 2. System Architecture

```
[React Frontend] <---> [Supabase: Postgres + Auto API + Auth]
        |
        └──> [Supabase Edge Function] ──> [Email API] (delivery notice, reminders, messages)
```

The frontend reads/writes merchants, products, orders, and payments through Supabase's API, secured by login. Only "send an email" routes through the Edge Function, since that's the step needing a hidden secret.

---

## 3. Database Schema

**merchants**
`id, name, address, mobile, email, notes, created_at, is_active`

**products**
`id, name, sku, current_price, is_discontinued`

**orders**
`id, merchant_id, order_date, delivery_date (nullable), status (placed/delivered/cancelled), total_value, created_by`

**order_items**
`id, order_id, product_id, quantity, price_at_order_time`
*(price copied at order time — future price changes don't rewrite history)*

**payments**
`id, order_id, amount, payment_date, recorded_by`
*(multiple payment rows per order — supports partial payments; status is calculated by summing these against total_value)*

**messages_log**
`id, merchant_id, order_id (nullable), type (delivery_notice/reminder/feedback_request/reorder_nudge), content, sent_at, sent_by`

**Auth/staff readiness:** Supabase Auth manages accounts. Add a `role` field (`admin`/`staff`) to each user's profile now, even though only one admin account exists at launch — this means adding a staff login later is a permissions change, not a schema change. `created_by`/`recorded_by`/`sent_by` above are ready to reference whichever user did the action, for accountability once staff exist.

---

## 4. Feature-by-Feature Build Notes

**1. Merchant Management**
Standard CRUD screens. Search/filter by name, location, outstanding balance, and last order date are all straightforward queries against `merchants` joined with `orders`/`payments`. Purchase history per merchant is one screen pulling all orders for that `merchant_id`, newest first.

**2. Product Catalog**
CRUD on `products`. "Discontinue" is a flag, not a delete — so past `order_items` (which store their own snapshotted price) are unaffected either way.

**3. Order Management**
Order creation: pick merchant, add line items from the product catalog, total is calculated client-side and saved. Editing is only allowed while `status = placed`; once `delivered`, the order is locked (delivery date and status become read-only) to keep the delivered-order data trustworthy for reminders and reporting.

**4. Payment Tracking**
Payments are their own table so partial payments just mean multiple rows. Payment status (Unpaid/Partially Paid/Fully Paid) is *derived*, not stored:
```
total_paid = SUM(payments.amount WHERE order_id = X)
if total_paid == 0: "Unpaid"
elif total_paid < total_value: "Partially Paid"
else: "Fully Paid"
```
The outstanding-balance view is a query filtering to orders where this derived status isn't "Fully Paid," showing the exact remaining amount per order.

**5. Delivery Notification (automatic, email only)**
When an order's status is set to `delivered`, the app immediately calls the Edge Function to email the merchant a delivery confirmation. Triggered by the status change itself, so it can't be skipped or forgotten.

**6. Payment Reminders**
On login, the dashboard runs a live query for `status = delivered AND payment_status != Fully Paid` and surfaces each as a prompt: merchant, order, exact amount owed. One click sends a standard template with that amount filled in; a "write custom message" option is available instead. Every send — standard or custom — writes to `messages_log` with the amount owed at that time.

**7. Feedback & Follow-up Messaging**
Two live checks, computed fresh each time the dashboard loads (no background job needed — just date comparisons against "now"):
- Delivered orders with no feedback request yet, N days after delivery (you set N)
- Merchants with no new order in Y days since their last order (you set Y)
These surface as *suggestions* the owner reviews — a dedicated "Send Messages" screen also lists all active merchants with checkboxes (showing last order date) so the owner can select anyone, anytime, and send a feedback request or re-order nudge, standard or custom. All sends log to `messages_log`.

**8. Dashboard / Reporting**
Single screen combining: pending payments (with amounts), order counts by status (placed/delivered/overdue — "overdue" defined as delivered + unpaid past some threshold you choose), merchants with no recent orders, and a basic sales summary filterable by date range and by merchant. All of these are read-only queries against existing tables — no new data to store.

**9. Data & Access**
CSV/Excel export: a button that dumps merchants, orders, or payments (your choice of table, or a combined view) to a downloadable file — this is the bridge to whatever accounting software you use later. Login starts as a single admin account; the `role` field from Section 3 means adding a restricted staff account later is a small, contained change rather than new architecture.

---

## 5. Email Integration — What It Actually Takes

Sign up for SendGrid or Amazon SES, verify your domain (SPF/DKIM DNS records — one-time setup), and write one small Edge Function that takes a merchant + message content and sends it. That single function is reused for all four message types (delivery notice, reminder, feedback request, nudge) — just different content passed in each time.

Worth deciding upfront: a recognizable "from" address (e.g. `orders@sabari.ink`) rather than a generic free email, for trust and deliverability.

---

## 6. Security Basics

- Supabase Auth handles password hashing and session management — nothing to build here
- HTTPS by default on both Supabase and Vercel/Netlify
- Email API key stored only in the Edge Function's environment — never in frontend code
- When staff accounts are added later: restrict them (via the `role` field) from deleting merchants or editing past payments — admin-only actions
- Supabase's built-in daily backups (check current retention window on your plan)

---

## 7. Hosting Plan & Rough Costs

| Item | Option | Approx. monthly cost |
|---|---|---|
| Database + API + Auth + Edge Function | Supabase free tier | ₹0 to start; small paid tier as data grows |
| Frontend hosting | Vercel/Netlify free tier | ₹0 |
| Domain name | Any registrar | ~₹800/year |
| Email sending | SendGrid/SES free tier | ₹0 up to a few thousand emails/month |

Realistic total to get running: close to ₹0/month until you're well past small-business scale.

---

## 8. Build Order

**Step 1 — Core data:** Merchant CRUD, product catalog, order creation with line items, payment recording, derived payment status, single admin login. Usable daily on its own.

**Step 2 — Delivery email:** Edge Function + SendGrid/SES, triggered automatically on delivery status change.

**Step 3 — Payment reminders:** On-login check, standard + custom reminder sending, logging.

**Step 4 — Dashboard/reporting:** Pending payments, order status breakdown, no-recent-order merchants, sales summary.

**Step 5 — Feedback & follow-up:** Live suggestion checks + the Send Messages checkbox screen.

**Step 6 — Data export:** CSV/Excel export button.

**Step 7 — Staff accounts:** Only when you actually need a second person — enable the `role`-based restrictions already designed into the schema.

Each step is independently useful — you get value from the tool starting at Step 1, long before Step 7 is ever needed.

---

## 9. Explicitly Out of Scope

GST invoicing, bank/payment-gateway integration, courier/shipment tracking, and SMS — all either handled manually by the owner (payment/delivery marked by hand) or left to separate software.

---

## 10. Next Steps

This plan is ready to hand to a freelance developer, or to build yourself step by step with Claude Code, scaffolding the Supabase schema, React screens, and Edge Function directly from this document in the Step 1 → 7 order above.
