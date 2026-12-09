// COVENKIN order emails (Supabase Edge Function).
// Called by a database trigger when an order is placed. Sends:
//   1. a "new order" alert to the store owner (works on Resend's free plan right away), and
//   2. an order confirmation to the customer (needs a verified sending domain in Resend).
// Each email is sent at most once per order: the order row records when it went out, and
// Resend idempotency keys stop duplicates if the trigger ever fires twice.
// Settings live in site_settings key "email" and are edited in the Command Center.
import { createClient } from "npm:@supabase/supabase-js@2";

const STORE_URL = "https://chrismc1998.github.io/COVENKIN/";
const DEFAULTS = {
  owner_alerts: true,
  owner_to: "covenkin@gmail.com",
  customer_emails: false,
  from: "COVENKIN <onboarding@resend.dev>",
  reply_to: "covenkin@gmail.com",
};

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const inr = (n: unknown) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

type Item = { title?: string; size?: string; color?: string; qty?: number; unit_price?: number; line_total?: number; image?: string };
type Order = {
  id: string; order_number: string; customer_name: string; email: string; phone: string;
  shipping_address: Record<string, string> | null; items: Item[]; subtotal: number; discount_code: string | null;
  discount_amount: number; shipping_fee: number; total: number; payment_method: string; created_at: string;
  owner_emailed_at: string | null; customer_emailed_at: string | null;
};

function imgUrl(src?: string) {
  if (!src) return "";
  return /^https?:\/\//.test(src) ? src : STORE_URL + src.replace(/^\.?\//, "").split("/").map(encodeURIComponent).join("/");
}

function layout(title: string, intro: string, o: Order, footer: string) {
  const a = o.shipping_address || {};
  const addr = [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(", "), a.pin].filter(Boolean).map(esc).join("<br>");
  const rows = (o.items || []).map((it) => `
    <tr>
      <td style="padding:14px 0;border-bottom:1px solid #1d1e20;width:64px;vertical-align:top;">
        ${it.image ? `<img src="${esc(imgUrl(it.image))}" width="56" height="70" alt="" style="display:block;object-fit:cover;background:#151515;">` : `<div style="width:56px;height:70px;background:#151515;"></div>`}
      </td>
      <td style="padding:14px 12px;border-bottom:1px solid #1d1e20;vertical-align:top;font-size:13px;color:#e9ebee;">
        <div style="letter-spacing:1px;">${esc(it.title)}</div>
        <div style="color:#8a8d92;font-size:12px;margin-top:4px;">${[it.size && "Size " + esc(it.size), it.color && esc(it.color), "Qty " + esc(it.qty)].filter(Boolean).join(" · ")}</div>
      </td>
      <td style="padding:14px 0;border-bottom:1px solid #1d1e20;vertical-align:top;text-align:right;font-size:13px;color:#e9ebee;white-space:nowrap;">${inr(it.line_total)}</td>
    </tr>`).join("");
  const line = (k: string, v: string, strong = false) =>
    `<tr><td style="padding:4px 0;font-size:${strong ? 14 : 13}px;color:${strong ? "#ffffff" : "#8a8d92"};">${k}</td><td style="padding:4px 0;text-align:right;font-size:${strong ? 14 : 13}px;color:#ffffff;">${v}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#050505;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;"><tr><td align="center" style="padding:32px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0b0b0c;border:1px solid #1d1e20;font-family:Helvetica,Arial,sans-serif;">
    <tr><td align="center" style="padding:34px 28px 10px;">
      <img src="${STORE_URL}assets/logo-mark.png" width="36" alt="" style="display:block;margin:0 auto 12px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:9px;color:#e6e8eb;padding-left:9px;">COVENKIN</div>
      <div style="font-size:10px;letter-spacing:4px;color:#6f7378;margin-top:6px;">MODERN WEAR</div>
    </td></tr>
    <tr><td style="padding:22px 28px 6px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#ffffff;">${title}</div>
      <div style="font-size:13px;line-height:1.6;color:#a3a6ab;margin-top:8px;">${intro}</div>
      <div style="font-size:12px;letter-spacing:2px;color:#c8ccd2;margin-top:16px;">ORDER #${esc(o.order_number)}</div>
    </td></tr>
    <tr><td style="padding:6px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
    <tr><td style="padding:10px 28px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      ${line("Subtotal", inr(o.subtotal))}
      ${Number(o.discount_amount) > 0 ? line("Discount" + (o.discount_code ? " (" + esc(o.discount_code) + ")" : ""), "− " + inr(o.discount_amount)) : ""}
      ${line("Shipping", Number(o.shipping_fee) > 0 ? inr(o.shipping_fee) : "Free")}
      ${line("Total", inr(o.total), true)}
      ${line("Payment", esc(o.payment_method === "cod" ? "Cash on Delivery" : o.payment_method || ""))}
    </table></td></tr>
    <tr><td style="padding:18px 28px 6px;">
      <div style="font-size:10px;letter-spacing:3px;color:#6f7378;margin-bottom:6px;">SHIPPING TO</div>
      <div style="font-size:13px;line-height:1.6;color:#e9ebee;">${esc(o.customer_name)}<br>${addr}${o.phone ? "<br>" + esc(o.phone) : ""}</div>
    </td></tr>
    <tr><td style="padding:22px 28px 32px;font-size:12px;line-height:1.6;color:#6f7378;">${footer}</td></tr>
  </table>
  <div style="font-size:10px;letter-spacing:2px;color:#45484c;margin-top:16px;font-family:Helvetica,Arial,sans-serif;">© COVENKIN</div>
  </td></tr></table></body></html>`;
}

async function send(key: string, payload: Record<string, unknown>, idem: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idem },
    body: JSON.stringify(payload),
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { order_id } = await req.json().catch(() => ({}));
  if (!order_id || !/^[0-9a-f-]{36}$/i.test(String(order_id))) return Response.json({ error: "order_id required" }, { status: 400 });

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return Response.json({ skipped: "RESEND_API_KEY is not set" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: o, error } = await db.from("orders").select("*").eq("id", order_id).single<Order>();
  if (error || !o) return Response.json({ error: "order not found" }, { status: 404 });
  const { data: row } = await db.from("site_settings").select("value").eq("key", "email").maybeSingle();
  const cfg = { ...DEFAULTS, ...((row?.value as Record<string, unknown>) || {}) } as typeof DEFAULTS;
  const result: Record<string, unknown> = {};

  // 1. Owner alert
  if (cfg.owner_alerts && cfg.owner_to && !o.owner_emailed_at) {
    const html = layout(
      "New order 🎉",
      `${esc(o.customer_name)} just placed an order for <b style="color:#fff;">${inr(o.total)}</b>.<br>Email: ${esc(o.email)}`,
      o,
      `Open the <a href="${STORE_URL}admin.html#orders" style="color:#c8ccd2;">Command Center</a> to confirm, pack and ship it.`,
    );
    const r = await send(key, {
      from: cfg.from, to: [cfg.owner_to], reply_to: o.email || undefined,
      subject: `New order #${o.order_number} · ${inr(o.total)} · ${o.customer_name}`, html,
    }, `order-${o.id}-owner`);
    result.owner = r;
    if (r.ok) await db.from("orders").update({ owner_emailed_at: new Date().toISOString() }).eq("id", o.id);
  }

  // 2. Customer confirmation (Resend only allows this from a verified domain)
  const fromIsTest = /@resend\.dev>?\s*$/i.test(cfg.from);
  if (cfg.customer_emails && !fromIsTest && o.email && !o.customer_emailed_at) {
    const first = String(o.customer_name || "").split(" ")[0];
    const html = layout(
      `Thank you${first ? ", " + esc(first) : ""}.`,
      "Your order is in. We'll let you know as soon as it ships.",
      o,
      `Questions? Just reply to this email, or write to ${esc(cfg.reply_to)}.<br>Track your order any time under <a href="${STORE_URL}" style="color:#c8ccd2;">My Orders</a> on our website.`,
    );
    const r = await send(key, {
      from: cfg.from, to: [o.email], reply_to: cfg.reply_to || undefined,
      subject: `Your COVENKIN order #${o.order_number} is confirmed`, html,
    }, `order-${o.id}-customer`);
    result.customer = r;
    if (r.ok) await db.from("orders").update({ customer_emailed_at: new Date().toISOString() }).eq("id", o.id);
  } else if (cfg.customer_emails && fromIsTest) {
    result.customer = { skipped: "verify a domain in Resend and set the From address first" };
  }

  return Response.json(result);
});
