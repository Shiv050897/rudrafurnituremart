// send-alert — emails the shop (via Resend) when a customer places an order,
// sends an enquiry, submits a UPI payment, asks for a bill or leaves a review.
//
// How it is called: a database trigger puts the alert in public.alert_queue and
// pings this function with {"id": <queue id>}. The function reads the alert from
// the queue itself (with the service key), so a caller can never make it send
// anything that is not already a real, unsent alert. {"flush": true} sends every
// alert still waiting (e.g. after the Resend key is added).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY  required  (from resend.com → API Keys)
//   ALERT_TO        optional  default sv130140@gmail.com (comma-separate for several)
//   ALERT_FROM      optional  default "Rudra Furniture Mart <onboarding@resend.dev>"
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// Until rudrafurnituremart.com is verified in Resend, Resend only delivers to the
// Resend account owner (sv130140@gmail.com). After verifying, set ALERT_TO and ALERT_FROM.
const TO = (Deno.env.get("ALERT_TO") || "sv130140@gmail.com").split(",").map((s) => s.trim()).filter(Boolean);
const FROM = Deno.env.get("ALERT_FROM") || "Rudra Furniture Mart <onboarding@resend.dev>";
const SITE = "https://rudrafurnituremart.com";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const rupee = (n: unknown) => n == null || n === "" ? "" : "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const phone10 = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-10);
const stars = (n: unknown) => "★".repeat(Math.max(0, Math.min(5, Number(n) || 0))) + "☆".repeat(5 - Math.max(0, Math.min(5, Number(n) || 0)));

type Row = [string, unknown];
function page(title: string, intro: string, rows: Row[], phone: string, name: string, button: [string, string]) {
  const tr = rows.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => `<tr><td style="padding:8px 10px;color:#6E5D4B;width:38%;vertical-align:top;border-bottom:1px solid #F0E4CF">${k}</td><td style="padding:8px 10px;font-weight:600;color:#2B1D13;border-bottom:1px solid #F0E4CF">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("");
  const p = phone10(phone);
  const contact = p ? `<p style="margin:16px 0 6px">
      <a href="tel:${p}" style="display:inline-block;background:#3B2618;color:#FFF4DF;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700;margin:4px 6px 4px 0">📞 कॉल करें ${p}</a>
      <a href="https://wa.me/91${p}?text=${encodeURIComponent(`नमस्ते ${name || ""} जी, रुद्र फ़र्नीचर मार्ट से।`)}" style="display:inline-block;background:#25D366;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700;margin:4px 0">💬 WhatsApp</a></p>` : "";
  return `<!doctype html><html lang="hi"><body style="margin:0;background:#F7F0E5;font-family:'Noto Sans Devanagari','Mukta',Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:18px">
    <div style="background:#3B2618;color:#EBCB8C;padding:14px 18px;border-radius:14px 14px 0 0;font-weight:800;font-size:18px">RUDRA FURNITURE MART</div>
    <div style="background:#FFFBF4;border:1px solid #E2D0B3;border-top:0;border-radius:0 0 14px 14px;padding:18px">
      <h1 style="margin:0 0 6px;font-size:22px;color:#2B1D13">${title}</h1>
      <p style="margin:0 0 12px;color:#523E2E">${intro}</p>
      <table style="width:100%;border-collapse:collapse;font-size:15px">${tr}</table>
      ${contact}
      <p style="margin:18px 0 0"><a href="${button[1]}" style="display:inline-block;border:2px solid #C79A52;color:#3B2618;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:700">${button[0]}</a></p>
    </div>
    <p style="color:#6E5D4B;font-size:12px;text-align:center;margin:12px 0 0">यह ईमेल वेबसाइट ने अपने आप भेजा है · Automatic alert from rudrafurnituremart.com</p>
  </div></body></html>`;
}

async function build(kind: string, r: Record<string, any>) {
  const app: [string, string] = ["📲 रुद्र मैनेजर ऐप खोलें / Open app", `${SITE}/app/#orders`];
  switch (kind) {
    case "order": {
      const { data: items } = await db.from("order_items").select("product_name,quantity").eq("order_id", r.id);
      const list = (items || []).map((i) => `${i.product_name} × ${i.quantity}`).join("\n");
      return {
        subject: `🛒 नया ऑर्डर ${r.order_number || ""} · ${rupee(r.total)} — ${r.customer_name || ""}`,
        html: page("🛒 नया ऑर्डर आया · New order", "वेबसाइट पर नया ऑर्डर आया है। ग्राहक को कॉल करके पक्का करें।", [
          ["ऑर्डर नंबर · Order", r.order_number], ["ग्राहक · Customer", r.customer_name], ["मोबाइल · Mobile", r.phone],
          ["सामान · Items", list], ["कुल · Total", rupee(r.total)], ["भुगतान · Payment", r.payment_method],
          ["पता · Address", [r.address_line, r.city, r.state, r.pincode].filter(Boolean).join(", ")], ["नोट · Note", r.notes],
        ], r.phone, r.customer_name, app),
      };
    }
    case "enquiry":
      return {
        subject: `📝 नई पूछताछ — ${r.name || ""} (${r.furniture_type || ""})`,
        html: page("📝 नई पूछताछ · New enquiry", "ग्राहक ने सामान के बारे में पूछा है। जल्दी कॉल करें — जल्दी कॉल = ज़्यादा बिक्री।", [
          ["ग्राहक · Customer", r.name], ["मोबाइल · Mobile", r.phone], ["सामान · Item", r.furniture_type],
          ["नाप · Size", r.dimensions], ["लकड़ी · Material", r.material], ["बजट · Budget", r.budget], ["जानकारी · Details", r.requirements],
        ], r.phone, r.name, ["📲 पूछताछ देखें / Open enquiries", `${SITE}/app/#orders`]),
      };
    case "payment": {
      const o = r.order || {};
      return {
        subject: `💳 UPI भुगतान जाँचें · ${rupee(r.amount ?? o.total)} — ${o.customer_name || r.phone || ""}`,
        html: page("💳 ग्राहक ने UPI भुगतान भेजा · Payment to verify", "PhonePe / बैंक में देखें कि पैसे सच में आए हैं, फिर ऐप में ✅ दबाएँ।", [
          ["रक़म · Amount", rupee(r.amount ?? o.total)], ["UPI नंबर / UTR", r.transaction_reference], ["ऑर्डर · Order", o.order_number],
          ["ग्राहक · Customer", o.customer_name], ["मोबाइल · Mobile", r.phone],
        ], r.phone, o.customer_name, ["✅ भुगतान जाँचें / Verify payment", `${SITE}/app/#orders`]),
      };
    }
    case "bill":
      return {
        subject: `🧾 बिल की माँग — ${r.customer_name || ""}`,
        html: page("🧾 ग्राहक ने बिल माँगा · Bill requested", "एडमिन पैनल में बिल जाँचकर पास करें।", [
          ["ग्राहक · Customer", r.customer_name], ["मोबाइल · Mobile", r.phone], ["ईमेल · Email", r.email],
        ], r.phone, r.customer_name, ["🧾 बिल देखें / Open bills", `${SITE}/admin/`]),
      };
    case "review":
      return {
        subject: `⭐ नई राय ${stars(r.overall_rating)} — ${r.customer_name || ""}`,
        html: page("⭐ ग्राहक की नई राय · New review", "वेबसाइट पर दिखाने से पहले एडमिन पैनल में पास करें।", [
          ["ग्राहक · Customer", r.customer_name], ["रेटिंग · Rating", `${stars(r.overall_rating)} (${r.overall_rating}/5)`], ["राय · Comment", r.comment],
        ], "", r.customer_name, ["⭐ राय देखें / Open reviews", `${SITE}/admin/`]),
      };
    default:
      return {
        subject: "✅ टेस्ट ईमेल — रुद्र फ़र्नीचर मार्ट अलर्ट चालू हैं",
        html: page("✅ अलर्ट चालू हैं · Alerts are working", "अब हर नए ऑर्डर, पूछताछ, भुगतान, बिल और राय पर आपको ईमेल आएगा।", [["समय · Time", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })]], "", "", ["📲 रुद्र मैनेजर ऐप", `${SITE}/app/`]),
      };
  }
}

async function sendOne(row: Record<string, any>) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) {
    await db.from("alert_queue").update({ last_error: "RESEND_API_KEY not set yet" }).eq("id", row.id);
    return { id: row.id, ok: false, error: "RESEND_API_KEY not set" };
  }
  const { subject, html } = await build(row.kind, row.payload || {});
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `rfm-alert-${row.id}` },
    body: JSON.stringify({ from: FROM, to: TO, subject, html }),
  });
  if (!res.ok) {
    const err = (await res.text()).slice(0, 400);
    await db.from("alert_queue").update({ attempts: (row.attempts || 0) + 1, last_error: `Resend ${res.status}: ${err}` }).eq("id", row.id);
    return { id: row.id, ok: false, error: `Resend ${res.status}` };
  }
  await db.from("alert_queue").update({ sent_at: new Date().toISOString(), attempts: (row.attempts || 0) + 1, last_error: null }).eq("id", row.id);
  return { id: row.id, ok: true };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }
  let q = db.from("alert_queue").select("*").is("sent_at", null).lt("attempts", 5).order("created_at").limit(20);
  if (body.flush !== true) {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ ok: false, error: "id required" }, { status: 400 });
    q = q.eq("id", id);
  }
  const { data, error } = await q;
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  const results = [];
  for (const row of data || []) results.push(await sendOne(row));
  return Response.json({ ok: true, results });
});
