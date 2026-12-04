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
//
// Customer emails: "customer_order" (order confirmation) and "customer_receipt"
// (payment confirmation with the PDF receipt attached). If the customer gave no
// email, or Resend refuses (domain not verified yet), the receipt goes to the shop
// instead so it can be forwarded to the customer on WhatsApp.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import * as pdfLib from "npm:pdf-lib@1.17.1";
import { buildReceipt, money as pdfMoney } from "./receipt.js";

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

// ---------- customer emails ----------
const IST = (d: Date | string = new Date()) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const PAY_MODE: Record<string, string> = { upi: "UPI", cod: "Cash on delivery", store: "Paid at shop", online: "Online payment" };
const unq = (v: unknown) => { let t = typeof v === "string" ? v : JSON.stringify(v ?? ""); for (let i = 0; i < 4; i++) t = t.replace(/^\\?"+|\\?"+$/g, "").replace(/\\"/g, '"'); return t.trim(); };

async function settings() {
  const { data } = await db.from("site_settings").select("key,value").in("key", ["business_address", "business_legal_name", "business_gstin", "phone", "email"]);
  const m: Record<string, string> = {}; for (const r of data || []) m[r.key] = unq(r.value);
  return {
    address: m.business_address || "Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, Uttar Pradesh - 222125",
    gstin: /^[0-9A-Z]{15}$/.test(m.business_gstin || "") ? m.business_gstin : "",
    phone: "94517 13626", email: "rudrafurnituremartsupport@gmail.com",
  };
}

async function orderBundle(orderId: string) {
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return null;
  const { data: items } = await db.from("order_items").select("product_name,quantity,unit_price,line_total,selected_size,custom_dimensions").eq("order_id", orderId);
  const { data: pays } = await db.from("customer_payment_submissions").select("amount,transaction_reference,status,submitted_at").eq("order_id", orderId).eq("status", "verified").order("submitted_at", { ascending: false });
  return { order, items: items || [], pays: pays || [] };
}

function receiptData(b: any, shop: any) {
  const o = b.order; const verified = b.pays.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const total = Number(o.total || 0);
  const isPartial = o.payment_status === "partial";
  const paid = isPartial ? verified : Math.max(total, 0);
  return {
    receiptNo: `${o.order_number}-R`, receiptDate: IST(), shopAddress: shop.address, shopPhone: shop.phone, shopEmail: shop.email, gstin: shop.gstin,
    customerName: o.customer_name, customerPhone: phone10(o.phone).replace(/(\d{5})(\d{5})/, "$1 $2"), customerEmail: o.email || "",
    customerAddress: [o.address_line, o.city, o.state].filter(Boolean).join(", ") + (o.pincode ? " - " + o.pincode : ""),
    orderNo: o.order_number, orderDate: IST(o.created_at), payMode: b.pays.length ? "UPI" : (PAY_MODE[o.payment_method] || "Payment"),
    payRef: b.pays[0]?.transaction_reference || "", paidOn: IST(b.pays[0]?.submitted_at || new Date()),
    items: b.items.map((i: any) => ({ name: i.product_name, detail: i.selected_size || i.custom_dimensions || "", qty: i.quantity, rate: Number(i.unit_price || 0), amount: Number(i.line_total ?? Number(i.unit_price || 0) * i.quantity) })),
    subtotal: Number(o.subtotal || 0), delivery: Number(o.delivery_charge || 0), discount: Number(o.discount || 0), total, paid, balance: Math.max(0, total - paid), isPartial,
  };
}

function customerPage(title: string, hello: string, intro: string, rows: Row[], extra: string, button: [string, string]) {
  const tr = rows.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => `<tr><td style="padding:9px 10px;color:#6E5D4B;width:40%;vertical-align:top;border-bottom:1px solid #F0E4CF">${k}</td><td style="padding:9px 10px;font-weight:700;color:#2B1D13;border-bottom:1px solid #F0E4CF">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("");
  return `<!doctype html><html lang="hi"><body style="margin:0;background:#F7F0E5;font-family:'Noto Sans Devanagari','Mukta',Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:18px">
    <div style="background:#3B2618;padding:18px;border-radius:16px 16px 0 0;border-bottom:4px solid #C79A52">
      <div style="color:#EBCB8C;font-weight:800;font-size:20px;letter-spacing:.5px">RUDRA FURNITURE MART</div>
      <div style="color:#FFF4DF;font-size:12px;margin-top:2px">रुद्र फ़र्नीचर मार्ट · जौनपुर · 1999 से</div>
    </div>
    <div style="background:#FFFBF4;border:1px solid #E2D0B3;border-top:0;border-radius:0 0 16px 16px;padding:20px">
      <h1 style="margin:0 0 4px;font-size:22px;color:#2B1D13">${title}</h1>
      <p style="margin:10px 0 4px;color:#2B1D13;font-size:16px">${hello}</p>
      <p style="margin:0 0 14px;color:#523E2E">${intro}</p>
      <table style="width:100%;border-collapse:collapse;font-size:15px;background:#fff;border:1px solid #E2D0B3;border-radius:10px">${tr}</table>
      ${extra}
      <p style="margin:18px 0 6px"><a href="${button[1]}" style="display:inline-block;background:#3B2618;color:#FFF4DF;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">${button[0]}</a></p>
      <p style="margin:16px 0 0;color:#523E2E;font-size:14px">कोई सवाल? कॉल या WhatsApp करें · Questions? Call or WhatsApp:<br>
        <a href="tel:+919451713626" style="color:#3B2618;font-weight:800">📞 94517 13626</a> &nbsp; <a href="https://wa.me/919451713626" style="color:#128C7E;font-weight:800">💬 WhatsApp</a></p>
    </div>
    <p style="color:#6E5D4B;font-size:12px;text-align:center;margin:12px 0 0">विश्वकर्मा नगर, बटाऊबीर, शाहपुर बदलापुर, जौनपुर (उ.प्र.) – 222125 · rudrafurnituremart.com</p>
  </div></body></html>`;
}

async function resend(payload: Record<string, unknown>, idem: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { ok: false, status: 0, err: "RESEND_API_KEY not set yet" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idem },
    body: JSON.stringify({ from: FROM, ...payload }),
  });
  if (res.ok) return { ok: true, status: res.status, err: "" };
  return { ok: false, status: res.status, err: (await res.text()).slice(0, 300) };
}

async function sendCustomer(row: Record<string, any>) {
  const b = await orderBundle(row.payload?.order_id);
  if (!b) return { ok: false, error: "order not found" };
  const o = b.order; const shop = await settings();
  const email = String(o.email || "").trim();
  const itemsText = b.items.map((i: any) => `${i.product_name} × ${i.quantity}`).join("\n");
  let subject: string, html: string, attachments: any[] | undefined;
  if (row.kind === "customer_order") {
    subject = `🛒 ऑर्डर मिल गया · Order received — ${o.order_number}`;
    html = customerPage("🛒 आपका ऑर्डर मिल गया", `नमस्ते ${esc(o.customer_name)} जी 🙏`,
      "रुद्र फ़र्नीचर मार्ट पर ऑर्डर करने के लिए धन्यवाद। हम जल्दी ही आपको कॉल करके ऑर्डर पक्का करेंगे। भुगतान होते ही आपकी रसीद (PDF) इसी ईमेल पर आ जाएगी।<br><span style='color:#6E5D4B;font-size:13px'>Thank you for your order. We will call you soon to confirm it. Your receipt (PDF) will be emailed as soon as payment is received.</span>",
      [["ऑर्डर नंबर · Order no.", o.order_number], ["सामान · Items", itemsText], ["कुल रक़म · Total", rupee(o.total)], ["डिलीवरी पता · Address", [o.address_line, o.city, o.pincode].filter(Boolean).join(", ")]],
      "", ["💳 भुगतान करें / बिल देखें · Pay or view bill", `${SITE}/order-bill.html`]);
  } else {
    const d = receiptData(b, shop);
    if (d.isPartial && d.paid <= 0) return { ok: false, error: "part payment amount not known (no verified UPI payment) — receipt not sent" };
    const pdf = await buildReceipt(pdfLib, d);
    const b64 = btoa(Array.from(pdf, (c: number) => String.fromCharCode(c)).join(""));
    attachments = [{ filename: `Rudra-Furniture-Receipt-${o.order_number}.pdf`, content: b64 }];
    subject = d.isPartial ? `✅ ${rupee(d.paid)} का भुगतान मिला · Part payment received — ${o.order_number}` : `✅ भुगतान मिल गया · Payment received — ${o.order_number}`;
    html = customerPage(d.isPartial ? "✅ आपका आंशिक भुगतान मिल गया" : "✅ आपका भुगतान मिल गया, धन्यवाद!", `नमस्ते ${esc(o.customer_name)} जी 🙏`,
      `हमें आपका <b>${rupee(d.paid)}</b> का भुगतान मिल गया है। आपकी रसीद (PDF) इस ईमेल के साथ लगी है — उसे खोलकर डाउनलोड कर लें।<br><span style='color:#6E5D4B;font-size:13px'>We have received your payment of ${pdfMoney(d.paid)}. Your receipt PDF is attached to this email — open it to download.</span>`,
      [["रसीद नंबर · Receipt no.", d.receiptNo], ["ऑर्डर नंबर · Order no.", o.order_number], ["सामान · Items", itemsText], ["कुल रक़म · Order total", rupee(d.total)], ["भुगतान मिला · Paid", rupee(d.paid)], ["बाक़ी · Balance", d.balance > 0 ? rupee(d.balance) : "—"], ["UPI नंबर / UTR", d.payRef]],
      `<div style="margin:16px 0 0;background:#DCFCE7;border:1px solid #86EFAC;border-radius:12px;padding:12px 14px;color:#14532D">📎 <b>रसीद PDF नीचे लगी है</b> · Receipt PDF attached below<br><span style="font-size:13px">Rudra-Furniture-Receipt-${esc(o.order_number)}.pdf</span></div>`,
      ["🧾 बिल ऑनलाइन देखें · View bill online", `${SITE}/order-bill.html`]);
  }

  let customerNote = "";
  if (email) {
    const r = await resend({ to: [email], bcc: TO, reply_to: "rudrafurnituremartsupport@gmail.com", subject, html, attachments }, `rfm-cust-${row.id}`);
    if (r.ok) return { ok: true, to: "customer" };
    customerNote = r.status === 403 ? "customer email not delivered: verify rudrafurnituremart.com in Resend to email customers" : `customer email failed: ${r.status} ${r.err}`;
  } else {
    customerNote = "customer gave no email";
  }
  // Fallback: send to the shop so it can be forwarded on WhatsApp (receipts only).
  if (row.kind !== "customer_receipt") return { ok: false, error: customerNote, skip: !email };
  const note = `<div style="max-width:560px;margin:18px auto 0;background:#FEF3C7;border:2px solid #F59E0B;border-radius:12px;padding:12px 14px;font-family:Arial,sans-serif;color:#78350F">📎 <b>दुकान के लिए:</b> ${email ? "ग्राहक को ईमेल नहीं जा सका" : "ग्राहक ने ईमेल नहीं दिया"}। यह रसीद PDF डाउनलोड करके ग्राहक (${esc(o.customer_name)}, ${phone10(o.phone)}) को WhatsApp पर भेज दें।<br><a href="https://wa.me/91${phone10(o.phone)}?text=${encodeURIComponent(`नमस्ते ${o.customer_name} जी, रुद्र फ़र्नीचर मार्ट से। आपका भुगतान मिल गया, धन्यवाद! आपकी रसीद भेज रहे हैं।`)}" style="color:#128C7E;font-weight:800">💬 ग्राहक को WhatsApp खोलें</a></div>`;
  const r2 = await resend({ to: TO, subject: `📎 ग्राहक की रसीद — WhatsApp पर भेजें · ${o.customer_name} · ${o.order_number}`, html: note + html, attachments }, `rfm-shop-${row.id}`);
  return r2.ok ? { ok: true, to: "shop", note: customerNote } : { ok: false, error: `${customerNote}; shop copy failed: ${r2.status} ${r2.err}` };
}

async function sendOne(row: Record<string, any>) {
  if (row.kind === "customer_order" || row.kind === "customer_receipt") {
    let r: any;
    try { r = await sendCustomer(row); } catch (e) { r = { ok: false, error: "receipt error: " + String(e?.message || e).slice(0, 200) }; }
    await db.from("alert_queue").update(r.ok || r.skip
      ? { sent_at: new Date().toISOString(), attempts: (row.attempts || 0) + 1, last_error: r.note || r.error || null }
      : { attempts: (row.attempts || 0) + 1, last_error: r.error }).eq("id", row.id);
    return { id: row.id, ...r };
  }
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
  if (body.preview === "sample") {
    const { buildReceipt: br } = await import("./receipt.js");
    const pdf = await br(pdfLib, { receiptNo: "RFM-SAMPLE-R", receiptDate: IST(), shopAddress: "Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, Uttar Pradesh - 222125", shopPhone: "94517 13626", shopEmail: "rudrafurnituremartsupport@gmail.com", gstin: "",
      customerName: "राम कुमार", customerPhone: "90000 00000", customerEmail: "", customerAddress: "Sample address, Jaunpur - 222125", orderNo: "RFM-SAMPLE", orderDate: IST(), payMode: "UPI", payRef: "000000000000", paidOn: IST(),
      items: [{ name: "Sample sheesham bed", detail: "6 x 6.5 ft", qty: 1, rate: 15000, amount: 15000 }], subtotal: 15000, delivery: 0, discount: 0, total: 15000, paid: 15000, balance: 0, isPartial: false });
    return Response.json({ ok: true, bytes: pdf.length, pdf: btoa(Array.from(pdf, (c: number) => String.fromCharCode(c)).join("")) });
  }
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
