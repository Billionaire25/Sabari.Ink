// =============================================================================
// send-email — the one piece of server-side code in the system (Section 5).
//
// It is reused for all four message types (delivery notice, payment reminder,
// feedback request, re-order nudge); only the content differs per call.
//
// It does three things, in order:
//   1. Authenticates the caller with their Supabase session JWT.
//   2. Looks the recipient address up from the database (never trusts the
//      client for who gets mailed).
//   3. Sends via the email provider, then writes the messages_log row — so a
//      log entry only ever exists for a mail that actually went out.
//
// Deploy:  supabase functions deploy send-email
// Secrets: supabase secrets set EMAIL_PROVIDER=... SENDGRID_API_KEY=... etc.
// =============================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const EMAIL_PROVIDER = (Deno.env.get("EMAIL_PROVIDER") ?? "sendgrid").toLowerCase();
const SENDGRID_API_KEY = Deno.env.get("SENDGRID_API_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "";
const EMAIL_FROM_NAME = Deno.env.get("EMAIL_FROM_NAME") ?? "Sabari.Ink";
const EMAIL_REPLY_TO = Deno.env.get("EMAIL_REPLY_TO") ?? "";

const MESSAGE_TYPES = [
  "delivery_notice",
  "reminder",
  "feedback_request",
  "reorder_nudge",
] as const;

type MessageType = (typeof MESSAGE_TYPES)[number];

interface SendRequest {
  merchant_id: string;
  order_id?: string | null;
  type: MessageType;
  subject: string;
  content: string;
  amount_at_send?: number | null;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/** Plain-text message body -> a simple, readable HTML email. */
function toHtml(subject: string, content: string): string {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const paragraphs = content
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 16px;">${escape(block).replace(/\n/g, "<br />")}</p>`)
    .join("");

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
      <tr><td style="font-size:15px;line-height:1.6;color:#18181b;">
        <h1 style="margin:0 0 20px;font-size:19px;color:#111827;">${escape(subject)}</h1>
        ${paragraphs}
        <hr style="border:none;border-top:1px solid #e4e4e7;margin:28px 0 16px;" />
        <p style="margin:0;font-size:13px;color:#71717a;">${escape(EMAIL_FROM_NAME)}</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

async function sendWithSendGrid(to: string, subject: string, content: string) {
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${SENDGRID_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: { email: EMAIL_FROM, name: EMAIL_FROM_NAME },
      ...(EMAIL_REPLY_TO ? { reply_to: { email: EMAIL_REPLY_TO } } : {}),
      subject,
      content: [
        { type: "text/plain", value: content },
        { type: "text/html", value: toHtml(subject, content) },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`SendGrid rejected the message (${res.status}): ${await res.text()}`);
  }
}

async function sendWithResend(to: string, subject: string, content: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM_NAME ? `${EMAIL_FROM_NAME} <${EMAIL_FROM}>` : EMAIL_FROM,
      to: [to],
      ...(EMAIL_REPLY_TO ? { reply_to: EMAIL_REPLY_TO } : {}),
      subject,
      text: content,
      html: toHtml(subject, content),
    }),
  });

  if (!res.ok) {
    throw new Error(`Resend rejected the message (${res.status}): ${await res.text()}`);
  }
}

async function sendEmail(to: string, subject: string, content: string) {
  if (!EMAIL_FROM) {
    throw new Error("EMAIL_FROM is not configured on the Edge Function.");
  }

  switch (EMAIL_PROVIDER) {
    case "sendgrid":
      if (!SENDGRID_API_KEY) throw new Error("SENDGRID_API_KEY is not configured.");
      return sendWithSendGrid(to, subject, content);
    case "resend":
      if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured.");
      return sendWithResend(to, subject, content);
    default:
      throw new Error(`Unknown EMAIL_PROVIDER "${EMAIL_PROVIDER}". Use "sendgrid" or "resend".`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return json({ error: "Missing bearer token" }, 401);
  }

  // Service-role client: used for the recipient lookup and the audit write,
  // both of which must succeed regardless of the caller's row-level access.
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await admin.auth.getUser(
    authHeader.replace("Bearer ", ""),
  );

  if (userError || !userData?.user) {
    return json({ error: "Not signed in" }, 401);
  }

  let payload: SendRequest;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Request body must be JSON" }, 400);
  }

  const { merchant_id, order_id, type, subject, content, amount_at_send } = payload ?? {};

  if (!merchant_id || !type || !subject?.trim() || !content?.trim()) {
    return json(
      { error: "merchant_id, type, subject and content are all required" },
      400,
    );
  }

  if (!MESSAGE_TYPES.includes(type)) {
    return json({ error: `type must be one of: ${MESSAGE_TYPES.join(", ")}` }, 400);
  }

  const { data: merchant, error: merchantError } = await admin
    .from("merchants")
    .select("id, name, email")
    .eq("id", merchant_id)
    .maybeSingle();

  if (merchantError) return json({ error: merchantError.message }, 500);
  if (!merchant) return json({ error: "Merchant not found" }, 404);
  if (!merchant.email) {
    return json({ error: `${merchant.name} has no email address on file.` }, 422);
  }

  try {
    await sendEmail(merchant.email, subject.trim(), content.trim());
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }

  // Only logged once the send has actually succeeded.
  const { data: logRow, error: logError } = await admin
    .from("messages_log")
    .insert({
      merchant_id,
      order_id: order_id ?? null,
      type,
      subject: subject.trim(),
      content: content.trim(),
      to_email: merchant.email,
      amount_at_send: amount_at_send ?? null,
      sent_by: userData.user.id,
    })
    .select()
    .single();

  if (logError) {
    // The mail is already gone; surface this without pretending it failed.
    return json(
      { sent: true, logged: false, to: merchant.email, error: logError.message },
      207,
    );
  }

  return json({ sent: true, logged: true, to: merchant.email, message: logRow });
});
