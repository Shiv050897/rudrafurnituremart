// razorpay — online payment for website orders.
//   {action:"create", order_id, phone}  -> makes a Razorpay order for the amount still due
//   {action:"verify", order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature}
//   POST with header x-razorpay-signature  -> Razorpay webhook (payment.captured), a safety net
// A verified payment is saved like any shop payment (status verified), so the bill is made,
// and the customer + admin + MD get the emails with the receipt and bill PDFs.
// Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET (optional).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KEY_ID = Deno.env.get("RAZORPAY_KEY_ID") || "";
const SECRET = Deno.env.get("RAZORPAY_KEY_SECRET") || "";
const WH_SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET") || "";
const ORIGINS = ["https://rudrafurnituremart.com", "https://www.rudrafurnituremart.com"];
const FN = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-alert`;

const isAllowedOrigin = (o: string) => ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o) || /^https:\/\/[a-z0-9-]+\.run\.app$/i.test(o);
const cors = (req: Request) => { const o = req.headers.get("Origin") || ""; return { "Access-Control-Allow-Origin": isAllowedOrigin(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" }; };
const phone10 = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-10);
async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const rzp = (path: string, init: RequestInit = {}) => fetch(`https://api.razorpay.com/v1/${path}`, { ...init, headers: { Authorization: "Basic " + btoa(`${KEY_ID}:${SECRET}`), "Content-Type": "application/json", ...(init.headers || {}) } });

async function due(orderId: string) {
  const { data: o } = await db.from("orders").select("id,order_number,customer_name,phone,email,total,status,razorpay_order_id").eq("id", orderId).maybeSingle();
  if (!o) return null;
  const { data: pays } = await db.from("customer_payment_submissions").select("amount").eq("order_id", o.id).eq("status", "verified");
  const paid = (pays || []).reduce((s, p) => s + Number(p.amount || 0), 0);
  return { o, paid, due: Math.max(0, Math.round((Number(o.total) - paid) * 100) / 100) };
}

// Save one captured Razorpay payment (once), notify Admin & Manager to verify and generate the bill.
async function record(orderId: string, pay: any) {
  const { data: exists } = await db.from("customer_payment_submissions").select("id").eq("transaction_reference", pay.id).maybeSingle();
  if (exists) return { ok: true, already: true };
  const d = await due(orderId); if (!d) return { ok: false, message: "order not found" };
  const amount = Math.min(Number(pay.amount) / 100, d.due || Number(pay.amount) / 100);
  const { data: row, error } = await db.from("customer_payment_submissions").insert({
    order_id: d.o.id, phone: d.o.phone, transaction_reference: pay.id, amount, status: "verified",
    mode: pay.method === "upi" ? "upi" : "bank", verified_at: new Date().toISOString(),
    admin_note: `Razorpay online payment (${pay.method || "online"})`,
  }).select("id").single();
  if (error) return { ok: false, message: error.message };
  await db.from("orders").update({ payment_method: "online" }).eq("id", d.o.id);
  const { data: res, error: e2 } = await db.rpc("apply_verified_payment", { p_order_id: d.o.id, p_payment_id: row.id });
  if (e2) return { ok: false, message: e2.message };
  // Do NOT auto-release customer_bill here; Admin/Manager verify and generate the bill after full payment.
  const { data: pq } = await db.from("alert_queue").insert({
    kind: "payment",
    payload: {
      id: row.id,
      order_id: d.o.id,
      amount,
      phone: d.o.phone,
      transaction_reference: pay.id,
      status: "verified",
      source: "razorpay",
      payment_status: res?.payment_status || "paid",
      order: { order_number: d.o.order_number, customer_name: d.o.customer_name, total: d.o.total },
    },
  }).select("id").single();
  fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pq ? { flush: true } : { flush: true }) }).catch(() => {});
  return { ok: true, payment_status: res?.payment_status, paid: res?.paid, balance: res?.balance };
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  const out = (b: unknown, s = 200) => Response.json(b, { status: s, headers: H });
  if (req.method !== "POST") return out({ ok: false, message: "POST only" }, 405);
  if (!KEY_ID || !SECRET) return out({ ok: false, message: "Online payment is not set up yet. Please choose Cash on Delivery." }, 503);
  const raw = await req.text();

  // Webhook from Razorpay (safety net when the customer closes the page after paying)
  const whSig = req.headers.get("x-razorpay-signature");
  if (whSig) {
    if (!WH_SECRET || !same(await hmacHex(WH_SECRET, raw), whSig)) return out({ ok: false }, 401);
    const ev = JSON.parse(raw);
    const pay = ev?.payload?.payment?.entity;
    if (ev.event === "payment.captured" && pay?.order_id) {
      const { data: o } = await db.from("orders").select("id").eq("razorpay_order_id", pay.order_id).maybeSingle();
      if (o) await record(o.id, pay);
    }
    return out({ ok: true });
  }

  let b: any = {}; try { b = JSON.parse(raw || "{}"); } catch { /* empty */ }
  if (b.action === "create") {
    const d = await due(String(b.order_id || ""));
    if (!d || phone10(d.o.phone) !== phone10(b.phone)) return out({ ok: false, message: "Order not found" }, 404);
    if (d.o.status === "cancelled") return out({ ok: false, message: "This order is cancelled" });
    if (d.due <= 0) return out({ ok: false, paid: true, message: "This order is already paid" });
    const r = await rzp("orders", { method: "POST", body: JSON.stringify({ amount: Math.round(d.due * 100), currency: "INR", receipt: d.o.order_number.slice(0, 40), notes: { order_id: d.o.id, order_number: d.o.order_number } }) });
    const j = await r.json();
    if (!r.ok) return out({ ok: false, message: j?.error?.description || "Could not start payment" }, 502);
    await db.from("orders").update({ razorpay_order_id: j.id }).eq("id", d.o.id);
    return out({ ok: true, key_id: KEY_ID, razorpay_order_id: j.id, amount: j.amount, currency: "INR", order_number: d.o.order_number, prefill: { name: d.o.customer_name, contact: d.o.phone, email: d.o.email || "" } });
  }
  if (b.action === "verify") {
    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = b;
    if (!order_id || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) return out({ ok: false, message: "Missing payment details" }, 400);
    const { data: o } = await db.from("orders").select("id,razorpay_order_id").eq("id", order_id).maybeSingle();
    if (!o || o.razorpay_order_id !== razorpay_order_id) return out({ ok: false, message: "Payment does not match this order" }, 400);
    if (!same(await hmacHex(SECRET, `${razorpay_order_id}|${razorpay_payment_id}`), String(razorpay_signature))) return out({ ok: false, message: "Payment could not be verified" }, 400);
    const pr = await rzp(`payments/${encodeURIComponent(razorpay_payment_id)}`); const pay = await pr.json();
    if (!pr.ok || pay.order_id !== razorpay_order_id) return out({ ok: false, message: "Payment not found" }, 400);
    if (pay.status === "authorized") await rzp(`payments/${pay.id}/capture`, { method: "POST", body: JSON.stringify({ amount: pay.amount, currency: "INR" }) });
    else if (pay.status !== "captured") return out({ ok: false, message: "Payment not completed" }, 400);
    return out(await record(o.id, pay));
  }
  return out({ ok: false, message: "Unknown action" }, 400);
});
