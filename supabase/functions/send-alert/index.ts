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
//   ALERT_FROM      optional  default "Rudra Furniture Mart <noreply@rudrafurnituremart.com>"
//
// Customer emails: "customer_order" (order confirmation) and "customer_receipt"
// (payment confirmation with the PDF receipt attached). If the customer gave no
// email, or Resend refuses (domain not verified yet), the receipt goes to the shop
// instead so it can be forwarded to the customer on WhatsApp.
//
// Shop alerts go to the whole team (owner + managers from admin_users) plus ALERT_TO.
// While the Resend domain is not verified, Resend only accepts ALERT_TO, so the
// sender falls back to ALERT_TO alone.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import * as pdfLib from "npm:pdf-lib@1.17.1";
import { buildReceipt, money as pdfMoney } from "./receipt.js";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// Until rudrafurnituremart.com is verified in Resend, Resend only delivers to the
// Resend account owner (sv130140@gmail.com). After verifying, set ALERT_TO and ALERT_FROM.
const TO = (Deno.env.get("ALERT_TO") || "sv130140@gmail.com").split(",").map((s) => s.trim()).filter(Boolean);
const FROM = Deno.env.get("ALERT_FROM") || "Rudra Furniture Mart <noreply@rudrafurnituremart.com>";
// Until Resend finishes verifying rudrafurnituremart.com it refuses that sender (403);
// then we retry once from Resend's test sender so alerts still reach ALERT_TO.
const FROM_FALLBACK = "Rudra Furniture Mart <onboarding@resend.dev>";
const REPLY_TO = "rudrafurnituremartsupport@gmail.com";
const SITE = "https://rudrafurnituremart.com";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const rupee = (n: unknown) => n == null || n === "" ? "" : "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const phone10 = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-10);
// How the customer chose to pay at checkout (purchase popup): COD, UPI full, or UPI advance.
function payPlanRows(o: Record<string, any>): Row[] {
  const total = Number(o.total) || 0, adv = Number(o.advance_amount) || 0;
  if (o.payment_method === "cod") return [["भुगतान · Payment", "💵 कैश ऑन डिलीवरी · Cash on Delivery"], ["डिलीवरी पर देना · Pay on delivery", rupee(total)]];
  if (o.payment_method === "online") return [["भुगतान · Payment", "💳 ऑनलाइन भुगतान · Pay Now (Razorpay)"], ["रक़म · Amount", rupee(total)]];
  if (o.payment_method === "upi" && o.payment_plan === "advance" && adv > 0) return [["भुगतान · Payment", "📱 UPI — एडवांस · Advance"], ["अभी देना (एडवांस) · Pay now", rupee(adv)], ["डिलीवरी पर बाक़ी · Balance on delivery", rupee(Math.max(total - adv, 0))]];
  if (o.payment_method === "upi") return [["भुगतान · Payment", "📱 UPI — पूरा भुगतान · Full payment"], ["अभी देना · Pay now", rupee(total)]];
  return [["भुगतान · Payment", o.payment_method]];
}
const stars = (n: unknown) => "★".repeat(Math.max(0, Math.min(5, Number(n) || 0))) + "☆".repeat(5 - Math.max(0, Math.min(5, Number(n) || 0)));

type Row = [string, unknown];
function page(title: string, intro: string, rows: Row[], phone: string, name: string, button: [string, string], button2?: [string, string]) {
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
      <p style="margin:18px 0 0"><a href="${button[1]}" style="display:inline-block;${button2 ? "background:#15803D;color:#fff;border:2px solid #15803D;font-size:17px;padding:13px 20px" : "border:2px solid #C79A52;color:#3B2618;padding:10px 16px"};border-radius:999px;text-decoration:none;font-weight:800">${button[0]}</a>
      ${button2 ? `<a href="${button2[1]}" style="display:inline-block;border:2px solid #C79A52;color:#3B2618;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:700;margin:8px 0 0 6px">${button2[0]}</a>` : ""}</p>
    </div>
    <p style="color:#6E5D4B;font-size:12px;text-align:center;margin:12px 0 0">यह ईमेल वेबसाइट ने अपने आप भेजा है · Automatic alert from rudrafurnituremart.com</p>
  </div></body></html>`;
}

async function build(kind: string, r: Record<string, any>) {
  const app: [string, string] = ["📲 रुद्र मैनेजमेंट ऐप खोलें / Open Rudra Management", `${SITE}/app/#orders`];
  switch (kind) {
    case "order": {
      const { data: items } = await db.from("order_items").select("product_name,quantity").eq("order_id", r.id);
      const list = (items || []).map((i) => `${i.product_name} × ${i.quantity}`).join("\n");
      return {
        subject: `🛒 नया ऑर्डर ${r.order_number || ""} · ${rupee(r.total)} — ${r.customer_name || ""}`,
        html: page("🛒 नया ऑर्डर आया · New order", "वेबसाइट पर नया ऑर्डर आया है। ग्राहक को कॉल करके पक्का करें।", [
          ["ऑर्डर नंबर · Order", r.order_number], ["ग्राहक · Customer", r.customer_name], ["मोबाइल · Mobile", r.phone],
          ["सामान · Items", list], ["कुल · Total", rupee(r.total)], ["ईमेल · Email", r.email], ...payPlanRows(r),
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
      const isOnlinePaid = r.status === "verified" || r.source === "razorpay" || /^pay_/i.test(String(r.transaction_reference || ""));
      if (isOnlinePaid) {
        return {
          subject: `💳 भुगतान पूरा हुआ — जाँचकर बिल बनाएँ · ${rupee(r.amount ?? o.total)} — ${o.customer_name || r.phone || ""}`,
          html: page("💳 ऑनलाइन भुगतान पूरा हुआ · Payment done — generate bill", "ग्राहक ने ऑनलाइन भुगतान पूरा कर दिया है। एडमिन और मैनेजर भुगतान जाँचकर अब पक्का बिल जारी करें।<br><span style='color:#6E5D4B;font-size:13px'>Online payment completed. Admin &amp; Manager: please verify the payment details and generate the official bill.</span>", [
            ["रक़म · Amount paid", rupee(r.amount ?? o.total)], ["भुगतान आईडी · Payment / Ref ID", r.transaction_reference], ["ऑर्डर · Order", o.order_number],
            ["ग्राहक · Customer", o.customer_name], ["मोबाइल · Mobile", r.phone], ["स्थिति · Status", r.payment_status === "paid" ? "✅ पूरा भुगतान हो गया (Paid)" : "✅ भुगतान मिला"],
          ], r.phone, o.customer_name, ["🧾 एडमिन में बिल बनाएँ · Verify & Bill", `${SITE}/admin/#sec-bills`], ["📲 ऐप में ऑर्डर देखें · Open App", `${SITE}/app/#orders`]),
        };
      }
      return {
        subject: `💳 UPI भुगतान जाँचें · ${rupee(r.amount ?? o.total)} — ${o.customer_name || r.phone || ""}`,
        html: page("💳 ग्राहक ने UPI भुगतान भेजा · Payment to verify", "PhonePe / बैंक में देखें कि पैसे सच में आए हैं, फिर नीचे बटन दबाकर ऐप या एडमिन में ✅ वेरिफ़ाई करें। पूरा भुगतान होने के बाद एडमिन बिल जारी करेंगे।<br><span style='color:#6E5D4B;font-size:13px'>Check your PhonePe / bank, then verify in the app or Admin portal before generating the bill.</span>", [
          ["रक़म · Amount", rupee(r.amount ?? o.total)], ["UPI नंबर / UTR", r.transaction_reference], ["ऑर्डर · Order", o.order_number],
          ["ग्राहक · Customer", o.customer_name], ["मोबाइल · Mobile", r.phone],
        ], r.phone, o.customer_name, ["✅ भुगतान जाँचें · Verify payment", `${SITE}/app/#pay-${r.id}`], ["🧾 एडमिन पैनल · Admin", `${SITE}/admin/#sec-payments`]),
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
        html: page("✅ अलर्ट चालू हैं · Alerts are working", "अब हर नए ऑर्डर, पूछताछ, भुगतान, बिल और राय पर आपको ईमेल आएगा।", [["समय · Time", new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })]], "", "", ["📲 रुद्र मैनेजमेंट ऐप · Rudra Management", `${SITE}/app/`]),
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
  const { data: pays } = await db.from("customer_payment_submissions").select("id,amount,transaction_reference,status,mode,submitted_at,verified_at,verified_by").eq("order_id", orderId).eq("status", "verified").order("verified_at", { ascending: true, nullsFirst: true }).order("submitted_at", { ascending: true });
  const { data: bill } = await db.from("bill_requests").select("invoice_number,bill_data").eq("order_id", orderId).eq("request_status", "approved").order("approved_at", { ascending: false }).limit(1).maybeSingle();
  return { order, items: items || [], pays: pays || [], invoice: bill?.invoice_number || "", billData: bill?.bill_data || null };
}

// Coupon / referral / reward lines on an order: [English label for the PDF, Hindi+English label for email, amount]
function discountLines(o: any): [string, string, number][] {
  const out: [string, string, number][] = [];
  if (Number(o.coupon_discount) > 0 && o.coupon_code) out.push([`Coupon ${o.coupon_code}`, `🎟️ कूपन ${o.coupon_code} · Coupon`, Number(o.coupon_discount)]);
  if (Number(o.referral_discount) > 0 && o.referral_code) out.push([`Referral discount (${o.referral_code})`, `🤝 रेफ़रल छूट ${o.referral_code} · Referral`, Number(o.referral_discount)]);
  if (Number(o.reward_used) > 0) out.push(["Referral reward used", "🎁 रेफ़रल इनाम · Referral reward", Number(o.reward_used)]);
  const rest = Number(o.discount || 0) - out.reduce((t, x) => t + x[2], 0);
  if (rest > 0.009) out.push([o.coupon_code && !out.length ? `Coupon ${o.coupon_code}` : "Discount", o.coupon_code && !out.length ? `🎟️ कूपन ${o.coupon_code} · Coupon` : "छूट · Discount", rest]);
  return out;
}
// Email rows for the discount: items total, each discount, so the customer sees exactly what was taken off
function discountRows(o: any): Row[] {
  const l = discountLines(o);
  if (!l.length) return [];
  return [["सामान का कुल · Items total", rupee(o.subtotal)] as Row, ...l.map(([, hi, v]) => [hi, "− " + rupee(v)] as Row)];
}

// One receipt per verified payment: "paid" = all verified payments up to and including this one.
const MODE_NAME: Record<string, string> = { upi: "UPI", cash: "Cash", bank: "Bank transfer" };
function receiptData(b: any, shop: any, paymentId?: string) {
  const o = b.order; const pays = b.pays as any[];
  let idx = paymentId ? pays.findIndex((p) => p.id === paymentId) : pays.length - 1;
  if (idx < 0) idx = pays.length - 1;
  const total = Number(o.total || 0);
  const paidToDate = pays.length ? pays.slice(0, idx + 1).reduce((s, p) => s + Number(p.amount || 0), 0) : (o.payment_status === "paid" ? total : 0);
  const thisPay = pays[idx];
  const isPartial = paidToDate < total - 0.009;
  return {
    receiptNo: isPartial ? `${o.order_number}-P${idx + 1}` : (b.invoice || `${o.order_number}-R`), receiptDate: IST(thisPay?.verified_at || new Date()),
    shopAddress: shop.address, shopPhone: shop.phone, shopEmail: shop.email, gstin: shop.gstin,
    customerName: o.customer_name, customerPhone: phone10(o.phone).replace(/(\d{5})(\d{5})/, "$1 $2"), customerEmail: o.email || "",
    customerAddress: [o.address_line, o.city, o.state].filter(Boolean).join(", ") + (o.pincode ? " - " + o.pincode : ""),
    orderNo: o.order_number, orderDate: IST(o.created_at),
    payMode: thisPay ? (MODE_NAME[thisPay.mode] || "UPI") : (PAY_MODE[o.payment_method] || "Payment"),
    payRef: thisPay?.transaction_reference || "", paidOn: IST(thisPay?.verified_at || thisPay?.submitted_at || new Date()),
    items: b.items.map((i: any) => ({ name: i.product_name, detail: i.selected_size || i.custom_dimensions || "", qty: i.quantity, rate: Number(i.unit_price || 0), amount: Number(i.line_total ?? Number(i.unit_price || 0) * i.quantity) })),
    subtotal: Number(o.subtotal || 0), delivery: Number(o.delivery_charge || 0), discount: Number(o.discount || 0), total,
    discounts: discountLines(o).map(([label, , amount]) => ({ label, amount })),
    paid: paidToDate, thisPayment: Number(thisPay?.amount || paidToDate), balance: Math.max(0, total - paidToDate), isPartial,
    verifiedBy: thisPay?.verified_by || null,
  };
}
// The bill (tax invoice when GST is on): full order, all payments, GST split per rate.
function billData(b: any, shop: any) {
  const d: any = receiptData(b, shop);
  const bd = b.billData || {};
  d.docTitle = bd.gst_applied ? "TAX INVOICE" : "BILL / INVOICE";
  d.receiptNo = b.invoice || d.receiptNo; d.receiptDate = IST(new Date());
  d.paid = b.pays.reduce((s: number, p: any) => s + Number(p.amount || 0), 0); d.thisPayment = 0;
  d.balance = Math.max(0, d.total - d.paid); d.isPartial = d.balance > 0.009;
  d.payMode = [...new Set(b.pays.map((p: any) => MODE_NAME[p.mode] || "UPI"))].join(" + ") || d.payMode;
  if (bd.gst_applied) {
    const by: Record<string, { taxable: number; tax: number }> = {};
    // a discount lowers the taxable value of every item in the same proportion
    const gross = Number(d.subtotal || 0); const factor = gross > 0 && d.discount > 0 ? Math.max(0, (gross - d.discount) / gross) : 1;
    for (const it of (bd.items || [])) {
      const r = Number(it.gst_rate || 0); const q = Number(it.quantity || 1); const base = Number(it.unit_price || 0) * q * factor;
      by[r] = by[r] || { taxable: 0, tax: 0 }; by[r].taxable += base; by[r].tax += base * r / 100;
    }
    d.gst = Object.entries(by).filter(([r]) => Number(r) > 0).map(([r, v]) => ({ rate: Number(r), taxable: v.taxable, cgst: v.tax / 2, sgst: v.tax / 2 }));
    d.items = (bd.items || []).map((it: any) => ({ name: it.name, detail: [it.selected_size || it.custom_dimensions, it.hsn_code ? "HSN " + it.hsn_code : "", it.gst_rate ? `GST ${Number(it.gst_rate)}% incl.` : ""].filter(Boolean).join(" · "), qty: it.quantity, rate: Number(it.mrp_incl_gst ?? it.unit_price), amount: Number(it.line_total ?? Number(it.mrp_incl_gst ?? it.unit_price) * it.quantity) }));
    d.gstin = bd.gstin || d.gstin;
  }
  return d;
}
async function billPdf(b: any, shop: any) {
  const d = billData(b, shop);
  const pdf = await buildReceipt(pdfLib, d);
  return { d, b64: btoa(Array.from(pdf, (c: number) => String.fromCharCode(c)).join("")), filename: `Rudra-Furniture-Bill-${d.receiptNo}.pdf` };
}
async function receiptPdf(b: any, shop: any, paymentId?: string) {
  const d = receiptData(b, shop, paymentId);
  const pdf = await buildReceipt(pdfLib, d);
  return { d, b64: btoa(Array.from(pdf, (c: number) => String.fromCharCode(c)).join("")), filename: `Rudra-Furniture-Receipt-${d.receiptNo}.pdf` };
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
  const post = (from: string, id: string) => fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": id },
    body: JSON.stringify({ from, reply_to: REPLY_TO, ...payload }),
  });
  let res = await post(FROM, idem);
  if (res.status === 403 && FROM !== FROM_FALLBACK) {
    const why = await res.text();
    if (/domain|verif/i.test(why)) res = await post(FROM_FALLBACK, idem + "-fb");
    else return { ok: false, status: 403, err: why.slice(0, 300) };
  }
  if (res.ok) return { ok: true, status: res.status, err: "" };
  return { ok: false, status: res.status, err: (await res.text()).slice(0, 300) };
}

async function team() {
  const { data } = await db.rpc("team_alert_emails");
  const list = (data || []) as { user_id: string; email: string; role: string }[];
  return { list, emails: [...new Set([...list.map((m) => m.email), ...TO.map((e) => e.toLowerCase())])] };
}
// Send a shop alert to owner + managers; while the domain is unverified Resend only allows ALERT_TO.
async function sendTeam(payload: Record<string, unknown>, idem: string) {
  const { emails } = await team();
  const r = await resend({ to: emails, ...payload }, idem);
  if (r.ok || r.status !== 403 || emails.join() === TO.join()) return { ...r, note: "" };
  const r2 = await resend({ to: TO, ...payload }, idem + "-owner");
  return { ...r2, note: "team emails need the Resend domain verified; sent to ALERT_TO only" };
}

// UPI details in the customer's order email, so they can pay the advance / full amount.
async function upiBox(o: Record<string, any>) {
  const { data } = await db.from("site_settings").select("key,value").in("key", ["upi_id", "upi_name"]);
  const v = (k: string) => unq((data || []).find((r: any) => r.key === k)?.value ?? "");
  const id = v("upi_id"); if (!id) return "";
  const amt = o.payment_plan === "advance" && Number(o.advance_amount) > 0 ? Number(o.advance_amount) : Number(o.total);
  return `<div style="margin:16px 0 0;background:#EEF6FF;border:1px solid #93C5FD;border-radius:12px;padding:12px 14px;color:#1E3A5F">📱 <b>${rupee(amt)}</b> इस UPI पर भेजें · Send to this UPI:<br><b style="font-size:17px">${esc(id)}</b> (${esc(v("upi_name") || "Rudra Furniture Mart")})<br><span style="font-size:13px">भुगतान के बाद <a href="${SITE}/order-bill.html">order-bill पेज</a> पर UPI नंबर (UTR) डालें या WhatsApp पर स्क्रीनशॉट भेजें। · After paying, enter the UTR on the order page or WhatsApp us the screenshot.</span></div>`;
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
      "रुद्र फ़र्नीचर मार्ट पर ऑर्डर करने के लिए धन्यवाद। आपका ऑर्डर पक्का हो गया है — हम जल्दी ही आपको कॉल करके डिलीवरी का समय बताएँगे। भुगतान होते ही आपकी रसीद (PDF) इसी ईमेल पर आ जाएगी।<br><span style='color:#6E5D4B;font-size:13px'>Thank you — your order is confirmed. We will call you soon about delivery. Your receipt (PDF) will be emailed as soon as payment is received.</span>",
      [["ऑर्डर नंबर · Order no.", o.order_number], ["सामान · Items", itemsText], ...discountRows(o), ["कुल रक़म · Total", rupee(o.total)], ...payPlanRows(o), ["डिलीवरी पता · Address", [o.address_line, o.city, o.pincode].filter(Boolean).join(", ")]],
      o.payment_method === "upi" ? await upiBox(o) : "", ["💳 भुगतान करें / बिल देखें · Pay or view bill", `${SITE}/order-bill.html`]);
  } else if (row.kind === "customer_bill") {
    if (!b.invoice) return { ok: false, error: "no approved bill for this order" };
    const { d, b64, filename } = await billPdf(b, shop);
    attachments = [{ filename, content: b64 }];
    subject = `🧾 आपका बिल · Your bill ${d.receiptNo} — ${o.order_number}`;
    html = customerPage("🧾 आपका बिल तैयार है", `नमस्ते ${esc(o.customer_name)} जी 🙏`,
      `रुद्र फ़र्नीचर मार्ट से ख़रीदारी के लिए धन्यवाद। आपका बिल (PDF) इस ईमेल के साथ लगा है।<br><span style='color:#6E5D4B;font-size:13px'>Thank you for shopping with us. Your bill (PDF) is attached to this email.</span>`,
      [["बिल नंबर · Bill no.", d.receiptNo], ["ऑर्डर नंबर · Order no.", o.order_number], ["सामान · Items", itemsText], ...discountRows(o), ["कुल रक़म · Total", rupee(d.total)], ["मिला · Paid", rupee(d.paid)], ["बाक़ी · Balance", d.balance > 0 ? rupee(d.balance) : "कुछ बाक़ी नहीं ✓ · Nil"], ["GSTIN", d.gstin || ""]],
      `<div style="margin:16px 0 0;background:#DCFCE7;border:1px solid #86EFAC;border-radius:12px;padding:12px 14px;color:#14532D">📎 <b>बिल PDF नीचे लगा है</b> · Bill PDF attached below<br><span style="font-size:13px">${esc(filename)}</span></div>`,
      ["🧾 बिल ऑनलाइन देखें · View bill online", `${SITE}/order-bill.html`]);
  } else {
    if (!b.pays.length) return { ok: false, error: "no verified payment found for this order" };
    const { d, b64, filename } = await receiptPdf(b, shop, row.payload?.payment_id);
    attachments = [{ filename, content: b64 }];
    subject = d.isPartial ? `✅ ${rupee(d.thisPayment)} का भुगतान मिला · Part payment received — ${o.order_number}` : `✅ भुगतान मिल गया · Payment received — ${o.order_number}`;
    html = customerPage(d.isPartial ? "✅ आपका आंशिक भुगतान मिल गया" : "✅ आपका भुगतान मिल गया, धन्यवाद!", `नमस्ते ${esc(o.customer_name)} जी 🙏`,
      `हमें आपका <b>${rupee(d.thisPayment)}</b> का भुगतान मिल गया है। आपकी रसीद (PDF) इस ईमेल के साथ लगी है — उसे खोलकर डाउनलोड कर लें।<br><span style='color:#6E5D4B;font-size:13px'>We have received your payment of ${pdfMoney(d.thisPayment)}. Your receipt PDF is attached to this email — open it to download.</span>`,
      [["रसीद नंबर · Receipt no.", d.receiptNo], ["ऑर्डर नंबर · Order no.", o.order_number], ["सामान · Items", itemsText], ...discountRows(o), ["कुल रक़म · Order total", rupee(d.total)], ["अब तक मिला · Paid so far", rupee(d.paid)], ["बाक़ी · Balance", d.balance > 0 ? rupee(d.balance) : "कुछ बाक़ी नहीं ✓ · Nil"], ["भुगतान का तरीका · Paid by", d.payMode], ["UPI नंबर / UTR", d.payMode === "UPI" ? d.payRef : ""]],
      `<div style="margin:16px 0 0;background:#DCFCE7;border:1px solid #86EFAC;border-radius:12px;padding:12px 14px;color:#14532D">📎 <b>रसीद PDF नीचे लगी है</b> · Receipt PDF attached below<br><span style="font-size:13px">${esc(filename)}</span></div>`,
      ["🧾 बिल ऑनलाइन देखें · View bill online", `${SITE}/order-bill.html`]);
  }

  let customerNote = "", customerOk = false;
  if (email) {
    const r = await resend({ to: [email], reply_to: "rudrafurnituremartsupport@gmail.com", subject, html, attachments }, `rfm-cust-${row.id}`);
    customerOk = r.ok;
    if (!r.ok) customerNote = r.status === 403 ? "customer email not delivered: verify rudrafurnituremart.com in Resend to email customers" : `customer email failed: ${r.status} ${r.err}`;
  } else {
    customerNote = "customer gave no email";
  }
  if (row.kind !== "customer_receipt" && row.kind !== "customer_bill") return customerOk ? { ok: true, to: "customer" } : { ok: false, error: customerNote, skip: !email };

  // Team email (owner + managers) on every payment confirmation and every bill, with the PDF attached.
  const t = await team();
  const isBill = row.kind === "customer_bill";
  const d2: any = isBill ? billData(b, shop) : receiptData(b, shop, row.payload?.payment_id);
  const byId = isBill ? row.payload?.by : (d2.verifiedBy || row.payload?.by);
  const by = t.list.find((m) => m.user_id === byId);
  const ROLE_HI: Record<string, string> = { admin: "एडमिन", staff: "MD", senior_carpenter: "सीनियर कारीगर" };
  const byText = by ? `${ROLE_HI[by.role] || by.role} (${by.email})` : "वेबसाइट / सिस्टम";
  const forward = customerOk
    ? `✅ ग्राहक को रसीद ईमेल पर भेज दी गई (${esc(email)})।`
    : `📎 ${email ? "ग्राहक को ईमेल नहीं जा सका" : "ग्राहक ने ईमेल नहीं दिया"} — रसीद PDF डाउनलोड करके ग्राहक को WhatsApp पर भेज दें।<br><a href="https://wa.me/91${phone10(o.phone)}?text=${encodeURIComponent(`नमस्ते ${o.customer_name} जी, रुद्र फ़र्नीचर मार्ट से। आपका भुगतान मिल गया, धन्यवाद! आपकी रसीद भेज रहे हैं।`)}" style="color:#128C7E;font-weight:800">💬 ग्राहक को WhatsApp खोलें</a>`;
  // Team copy carries the bill PDF too whenever a bill exists for this order.
  let teamAttach = attachments || [];
  if (!isBill && b.invoice) { try { const bp = await billPdf(b, shop); teamAttach = [...teamAttach, { filename: bp.filename, content: bp.b64 }]; } catch { /* receipt alone */ } }
  const hasBill = isBill || !!b.invoice;
  const payList = b.pays.map((p: any) => `${IST(p.verified_at || p.submitted_at)} · ${rupee(p.amount)} · ${MODE_NAME[p.mode] || "UPI"}${p.transaction_reference ? " · " + p.transaction_reference : ""}`).join("\n");
  const teamHtml = page(isBill ? `🧾 भुगतान वेरिफ़ाई · बिल बना — ${esc(d2.receiptNo)}` : d2.isPartial ? "✅ भुगतान वेरिफ़ाई हुआ (आंशिक) · Part payment verified" : "✅ भुगतान वेरिफ़ाई हुआ · Payment verified",
    `<b>${esc(o.customer_name)}</b> का भुगतान वेरिफ़ाई हो गया। ${isBill ? "बिल PDF साथ में लगा है।" : hasBill ? "बिल और रसीद दोनों PDF साथ में लगे हैं।" : "रसीद PDF साथ में लगी है — बिल बनते ही वह भी ईमेल होगा।"}<br><span style="color:#6E5D4B;font-size:13px">Payment verified. ${isBill ? "Bill PDF attached." : hasBill ? "Bill and receipt PDFs attached." : "Receipt PDF attached; the bill will be emailed when it is made."}</span>`,
    [["बिल · Bill", isBill ? d2.receiptNo : ""], ["ऑर्डर · Order", o.order_number], ["ग्राहक · Customer", o.customer_name], ["मोबाइल · Mobile", o.phone], ["यह भुगतान · This payment", isBill ? "" : `${rupee(d2.thisPayment)} (${d2.payMode})`], ["अब तक मिला · Paid so far", rupee(d2.paid)], ...discountRows(o), ["कुल · Total", rupee(d2.total)], ["बाक़ी · Balance", d2.balance > 0 ? rupee(d2.balance) : "—"], ["UPI नंबर / UTR", d2.payRef], [isBill ? "किसने बनाया · Made by" : "किसने वेरिफ़ाई किया · Verified by", byText], ["बिल · Bill no.", !isBill && b.invoice ? b.invoice : ""], ["सारे भुगतान · All payments", payList]],
    o.phone, o.customer_name, ["🛒 ऐप में ऑर्डर देखें · Open orders", `${SITE}/app/#orders`]).replace("</table>", `</table><div style="margin:14px 0 0;background:${customerOk ? "#DCFCE7" : "#FEF3C7"};border:1px solid ${customerOk ? "#86EFAC" : "#F59E0B"};border-radius:12px;padding:12px 14px;color:${customerOk ? "#14532D" : "#78350F"}">${forward}</div>`);
  const r2 = await sendTeam({ subject: isBill ? `🧾 वेरिफ़ाई + बिल · ${d2.receiptNo} — ${o.customer_name} · ${rupee(d2.total)}` : `✅ भुगतान वेरिफ़ाई · ${rupee(d2.thisPayment)} — ${o.customer_name} · ${o.order_number}${b.invoice ? " · बिल " + b.invoice : ""}`, html: teamHtml, attachments: teamAttach }, `rfm-team-${row.id}`);
  const note = [customerOk ? "" : customerNote, r2.note].filter(Boolean).join("; ");
  if (r2.ok || customerOk) return { ok: true, to: customerOk ? "customer+team" : "team", note };
  return { ok: false, error: `${note}; team email failed: ${r2.status} ${r2.err}` };
}

async function sendOne(row: Record<string, any>) {
  if (row.kind === "customer_order" || row.kind === "customer_receipt" || row.kind === "customer_bill") {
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
  const res = await sendTeam({ subject, html }, `rfm-alert-${row.id}`);
  if (!res.ok) {
    await db.from("alert_queue").update({ attempts: (row.attempts || 0) + 1, last_error: `Resend ${res.status}: ${res.err}` }).eq("id", row.id);
    return { id: row.id, ok: false, error: `Resend ${res.status}` };
  }
  await db.from("alert_queue").update({ sent_at: new Date().toISOString(), attempts: (row.attempts || 0) + 1, last_error: res.note || null }).eq("id", row.id);
  return { id: row.id, ok: true };
}

const ALLOWED_ORIGINS = ["https://rudrafurnituremart.com", "https://www.rudrafurnituremart.com"];
const isAllowedOrigin = (o: string) => ALLOWED_ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o) || /^https:\/\/[a-z0-9-]+\.run\.app$/i.test(o);
const corsHeaders = (req: Request) => {
  const o = req.headers.get("Origin") || "";
  return { "Access-Control-Allow-Origin": isAllowedOrigin(o) ? o : ALLOWED_ORIGINS[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
};

// Signed-in owner / manager downloads the latest receipt PDF of an order (for WhatsApp sharing).
async function staffReceipt(req: Request, orderId: string, H: Record<string, string>) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = token ? await db.auth.getUser(token) : { data: null as any };
  if (!u?.user) return Response.json({ ok: false, error: "login required" }, { status: 401, headers: H });
  const { data: role } = await db.from("admin_users").select("role").eq("user_id", u.user.id).maybeSingle();
  if (!role || !["admin", "staff"].includes(role.role)) return Response.json({ ok: false, error: "not allowed" }, { status: 403, headers: H });
  const b = await orderBundle(orderId);
  if (!b) return Response.json({ ok: false, error: "order not found" }, { status: 404, headers: H });
  if (!b.pays.length) return Response.json({ ok: false, error: "no verified payment yet" }, { status: 409, headers: H });
  const { d, b64, filename } = await receiptPdf(b, await settings());
  return Response.json({ ok: true, filename, receipt_no: d.receiptNo, pdf: b64 }, { headers: H });
}

// Signed-in admin / MD downloads the bill PDF of an order (to share on WhatsApp from the app).
async function staffBill(req: Request, orderId: string, H: Record<string, string>) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = token ? await db.auth.getUser(token) : { data: null as any };
  if (!u?.user) return Response.json({ ok: false, error: "login required" }, { status: 401, headers: H });
  const { data: role } = await db.from("admin_users").select("role").eq("user_id", u.user.id).maybeSingle();
  if (!role || !["admin", "staff"].includes(role.role)) return Response.json({ ok: false, error: "not allowed" }, { status: 403, headers: H });
  const b = await orderBundle(orderId);
  if (!b) return Response.json({ ok: false, error: "order not found" }, { status: 404, headers: H });
  if (!b.invoice) return Response.json({ ok: false, error: "bill not made yet" }, { status: 409, headers: H });
  const { d, b64, filename } = await billPdf(b, await settings());
  return Response.json({ ok: true, filename, bill_no: d.receiptNo, pdf: b64 }, { headers: H });
}

Deno.serve(async (req) => {
  const H = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return new Response("POST only", { status: 405, headers: H });
  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (raw) body = JSON.parse(raw);
  } catch { /* empty or invalid body */ }
  if (typeof body.receipt_for === "string") return staffReceipt(req, body.receipt_for, H);
  if (typeof body.bill_for === "string") return staffBill(req, body.bill_for, H);
  if (body.preview === "sample") {
    const { buildReceipt: br } = await import("./receipt.js");
    const pdf = await br(pdfLib, { receiptNo: "RFM-SAMPLE-R", receiptDate: IST(), shopAddress: "Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, Uttar Pradesh - 222125", shopPhone: "94517 13626", shopEmail: "rudrafurnituremartsupport@gmail.com", gstin: "",
      customerName: "राम कुमार", customerPhone: "90000 00000", customerEmail: "", customerAddress: "Sample address, Jaunpur - 222125", orderNo: "RFM-SAMPLE", orderDate: IST(), payMode: "UPI", payRef: "000000000000", paidOn: IST(),
      items: [{ name: "Sample sheesham bed", detail: "6 x 6.5 ft", qty: 1, rate: 15000, amount: 15000 }], subtotal: 15000, delivery: 0, discount: 0, total: 15000, paid: 15000, balance: 0, isPartial: false });
    return Response.json({ ok: true, bytes: pdf.length, pdf: btoa(Array.from(pdf, (c: number) => String.fromCharCode(c)).join("")) }, { headers: H });
  }
  let q = db.from("alert_queue").select("*").is("sent_at", null).lt("attempts", 5).order("created_at").limit(20);
  if (body.flush !== true) {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ ok: false, error: "id required" }, { status: 400, headers: H });
    q = q.eq("id", id);
  }
  const { data, error } = await q;
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500, headers: H });
  const results = [];
  for (const row of data || []) results.push(await sendOne(row));
  return Response.json({ ok: true, results }, { headers: H });
});
