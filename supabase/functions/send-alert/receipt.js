// Builds the customer's payment receipt as an A4 PDF.
// buildReceipt(pdfLib, data) -> Uint8Array. pdfLib is the pdf-lib module
// (passed in so the same file runs in the Supabase function and in local tests).
//
// The standard PDF fonts cannot draw Hindi letters, so any Hindi text that a
// customer typed (name, address, product) is written in English letters
// (e.g. "राम कुमार" -> "Ram Kumar"). The email itself shows the original Hindi.

const C = {
  walnut: [0.231, 0.149, 0.094], walnut2: [0.322, 0.243, 0.180], gold: [0.780, 0.604, 0.322], goldL: [0.922, 0.796, 0.549],
  cream: [1, 0.957, 0.875], paper: [1, 0.984, 0.957], line: [0.886, 0.816, 0.702], ink: [0.169, 0.114, 0.075], muted: [0.43, 0.365, 0.294],
  green: [0.082, 0.502, 0.239], greenBg: [0.863, 0.988, 0.906], amber: [0.706, 0.325, 0.035], amberBg: [0.996, 0.953, 0.78], white: [1, 1, 1],
};

// ---------- Hindi (Devanagari) -> English letters ----------
const CONS = { '\u0915': 'k', '\u0916': 'kh', '\u0917': 'g', '\u0918': 'gh', '\u0919': 'n', '\u091A': 'ch', '\u091B': 'chh', '\u091C': 'j', '\u091D': 'jh', '\u091E': 'n', '\u091F': 't', '\u0920': 'th', '\u0921': 'd', '\u0922': 'dh', '\u0923': 'n', '\u0924': 't', '\u0925': 'th', '\u0926': 'd', '\u0927': 'dh', '\u0928': 'n', '\u092A': 'p', '\u092B': 'ph', '\u092C': 'b', '\u092D': 'bh', '\u092E': 'm', '\u092F': 'y', '\u0930': 'r', '\u0932': 'l', '\u0935': 'v', '\u0936': 'sh', '\u0937': 'sh', '\u0938': 's', '\u0939': 'h', '\u0933': 'l', '\u0915\u093C': 'q', '\u0916\u093C': 'kh', '\u0917\u093C': 'g', '\u091C\u093C': 'z', '\u0921\u093C': 'r', '\u0922\u093C': 'rh', '\u092B\u093C': 'f', '\u092F\u093C': 'y' };
const VOW = { '\u0905': 'a', '\u0906': 'aa', '\u0907': 'i', '\u0908': 'i', '\u0909': 'u', '\u090A': 'u', '\u090B': 'ri', '\u090F': 'e', '\u0910': 'ai', '\u0913': 'o', '\u0914': 'au', '\u0911': 'o' };
const MATRA = { '\u093E': 'a', '\u093F': 'i', '\u0940': 'i', '\u0941': 'u', '\u0942': 'u', '\u0943': 'ri', '\u0947': 'e', '\u0948': 'ai', '\u094B': 'o', '\u094C': 'au', '\u0949': 'o' };
const DIGITS = '\u0966\u0967\u0968\u0969\u096A\u096B\u096C\u096D\u096E\u096F';
function translitWord(w) {
  const ch = [...w.normalize('NFC')]; let out = ''; let pendingA = false;
  for (let i = 0; i < ch.length; i++) {
    let c = ch[i];
    if (ch[i + 1] === '\u093C') { c = c + '\u093C'; i++; }            // nukta
    if (CONS[c] !== undefined) { if (pendingA) out += 'a'; out += CONS[c]; pendingA = true; continue; }
    if (MATRA[c] !== undefined) { out += MATRA[c]; pendingA = false; continue; }
    if (c === '\u094D') { pendingA = false; continue; }                      // virama
    if (VOW[c] !== undefined) { if (pendingA) out += 'a'; out += VOW[c]; pendingA = false; continue; }
    if (c === '\u0902' || c === '\u0901') { if (pendingA) out += 'a'; out += 'n'; pendingA = false; continue; }
    if (c === '\u0903') { if (pendingA) out += 'a'; out += 'h'; pendingA = false; continue; }
    const d = DIGITS.indexOf(c); if (d >= 0) { if (pendingA) out += 'a'; out += String(d); pendingA = false; continue; }
    if (c === '\u0964') { if (pendingA) out += 'a'; out += '.'; pendingA = false; continue; }
    // punctuation / Latin: drop the unspoken final "a" if no more Hindi letters follow in this word
    if (pendingA && /[\u0900-\u097F]/.test(ch.slice(i + 1).join(''))) out += 'a';
    pendingA = false; out += c;
  }
  // inherent "a" at the end of a word is not spoken (राम -> Ram); keep it for 1-letter words
  if (pendingA && out.length <= 1) out += 'a';
  return out;
}
export function toLatin(text) {
  const s = String(text ?? '');
  if (!/[\u0900-\u097F]/.test(s)) return clean(s);
  return clean(s.split(/(\s+)/).map((part) => {
    if (!/[\u0900-\u097F]/.test(part)) return part;
    const t = translitWord(part);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }).join(''));
}
// Keep only characters the standard PDF font can draw.
function clean(s) {
  return String(s).replace(/₹/g, 'Rs.').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[×]/g, 'x')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2022]/g, '').replace(/\s+/g, ' ').trim();
}

// ---------- money ----------
export function money(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const [i, f] = Math.abs(v).toFixed(2).split('.');
  const last3 = i.slice(-3); const rest = i.slice(0, -3);
  const grouped = (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3;
  return (v < 0 ? '-' : '') + 'Rs. ' + grouped + (f === '00' ? '' : '.' + f);
}
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
function three(n) { const h = Math.floor(n / 100), r = n % 100; return [h ? ONES[h] + ' Hundred' : '', r ? two(r) : ''].filter(Boolean).join(' '); }
export function inWords(amount) {
  let n = Math.floor(Math.abs(Number(amount) || 0)); const paise = Math.round(((Number(amount) || 0) % 1) * 100);
  if (n === 0 && !paise) return 'Rupees Zero Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7; const lakh = Math.floor(n / 1e5); n %= 1e5; const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(two(crore) + ' Crore'); if (lakh) parts.push(two(lakh) + ' Lakh'); if (thousand) parts.push(two(thousand) + ' Thousand'); if (n) parts.push(three(n));
  return 'Rupees ' + parts.join(' ') + (paise ? ' and ' + two(paise) + ' Paise' : '') + ' Only';
}

// ---------- drawing helpers ----------
function wrap(text, font, size, width) {
  const words = toLatin(text).split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) <= width) cur = t;
    else { if (cur) lines.push(cur); cur = w; while (font.widthOfTextAtSize(cur, size) > width && cur.length > 1) { let k = cur.length - 1; while (k > 1 && font.widthOfTextAtSize(cur.slice(0, k), size) > width) k--; lines.push(cur.slice(0, k)); cur = cur.slice(k); } }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

export async function buildReceipt(lib, d) {
  const { PDFDocument, StandardFonts, rgb, degrees } = lib;
  const col = (a) => rgb(a[0], a[1], a[2]);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Receipt ${toLatin(d.receiptNo)} - Rudra Furniture Mart`);
  pdf.setAuthor('Rudra Furniture Mart'); pdf.setCreator('rudrafurnituremart.com'); pdf.setSubject(d.docTitle ? 'Bill' : 'Payment receipt');
  const page = pdf.addPage([595.28, 841.89]);
  const W = 595.28, H = 841.89, M = 40;
  const R = await pdf.embedFont(StandardFonts.Helvetica);
  const B = await pdf.embedFont(StandardFonts.HelveticaBold);
  const I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const text = (s, x, y, o = {}) => page.drawText(toLatin(s), { x, y, size: o.size || 10, font: o.font || R, color: col(o.color || C.ink), opacity: o.opacity });
  const right = (s, xr, y, o = {}) => { const t = toLatin(s); const f = o.font || R; const sz = o.size || 10; page.drawText(t, { x: xr - f.widthOfTextAtSize(t, sz), y, size: sz, font: f, color: col(o.color || C.ink) }); };
  const center = (s, xc, y, o = {}) => { const t = toLatin(s); const f = o.font || R; const sz = o.size || 10; page.drawText(t, { x: xc - f.widthOfTextAtSize(t, sz) / 2, y, size: sz, font: f, color: col(o.color || C.ink) }); };
  const box = (x, y, w, h, o = {}) => page.drawRectangle({ x, y, width: w, height: h, color: o.fill ? col(o.fill) : undefined, borderColor: o.border ? col(o.border) : undefined, borderWidth: o.bw || (o.border ? 1 : 0), opacity: o.opacity, borderOpacity: o.borderOpacity });
  const hline = (x1, x2, y, c = C.line, t = 0.8) => page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color: col(c) });

  // page background + frame
  box(0, 0, W, H, { fill: C.paper });

  // ---------- header band ----------
  box(0, H - 118, W, 118, { fill: C.walnut });
  box(0, H - 122, W, 4, { fill: C.gold });
  page.drawCircle({ x: M + 30, y: H - 59, size: 30, color: col(C.gold) });
  page.drawCircle({ x: M + 30, y: H - 59, size: 26, borderColor: col(C.walnut), borderWidth: 1.2, color: col(C.goldL) });
  center('R', M + 30, H - 70, { font: B, size: 30, color: C.walnut });
  text('RUDRA FURNITURE MART', M + 72, H - 52, { font: B, size: 21, color: C.goldL });
  text('Quality Furniture  •  Trusted Craftsmanship  •  Since 1999', M + 72, H - 69, { size: 9.5, color: C.cream });
  text(d.shopAddress, M + 72, H - 84, { size: 8.5, color: C.cream, opacity: 0.9 });
  text(`Phone / WhatsApp: ${d.shopPhone}${d.shopEmail ? '   •   ' + d.shopEmail : ''}`, M + 72, H - 97, { size: 8.5, color: C.cream, opacity: 0.9 });
  if (d.gstin) text(`GSTIN: ${d.gstin}`, M + 72, H - 110, { size: 8.5, font: B, color: C.goldL });

  // ---------- title row ----------
  let y = H - 160;
  text(d.docTitle || (d.isPartial ? 'PAYMENT RECEIPT (PART PAYMENT)' : 'PAYMENT RECEIPT'), M, y, { font: B, size: 17, color: C.walnut });
  right(`${d.docTitle ? 'Bill' : 'Receipt'} No. ${d.receiptNo}`, W - M, y + 2, { font: B, size: 11, color: C.walnut });
  right(`Date: ${d.receiptDate}`, W - M, y - 13, { size: 9.5, color: C.muted });
  hline(M, W - M, y - 22, C.gold, 1.2);

  // ---------- two info cards ----------
  y -= 34;
  const cardH = 104, half = (W - 2 * M - 14) / 2;
  box(M, y - cardH, half, cardH, { fill: C.white, border: C.line });
  box(M + half + 14, y - cardH, half, cardH, { fill: C.white, border: C.line });
  box(M, y - 20, half, 20, { fill: C.cream });
  box(M + half + 14, y - 20, half, 20, { fill: C.cream });
  text('BILLED TO', M + 10, y - 14, { font: B, size: 9, color: C.walnut2 });
  text('ORDER & PAYMENT', M + half + 24, y - 14, { font: B, size: 9, color: C.walnut2 });
  let cy = y - 36;
  text(d.customerName, M + 10, cy, { font: B, size: 12 }); cy -= 15;
  text(`Mobile: ${d.customerPhone}`, M + 10, cy, { size: 9.5, color: C.muted }); cy -= 13;
  if (d.customerEmail) { text(d.customerEmail, M + 10, cy, { size: 9.5, color: C.muted }); cy -= 13; }
  for (const l of wrap(d.customerAddress, R, 9.5, half - 20).slice(0, d.customerEmail ? 2 : 3)) { text(l, M + 10, cy, { size: 9.5, color: C.muted }); cy -= 12; }
  const rows = [['Order No.', d.orderNo], ['Order date', d.orderDate], ['Paid by', d.payMode], ['UPI ref / UTR', d.payRef || '—'], ['Paid on', d.paidOn]];
  let ry = y - 36; const lx = M + half + 24, vx = M + half + 110;
  for (const [k, v] of rows) { text(k, lx, ry, { size: 9.5, color: C.muted }); text(v, vx, ry, { size: 9.5, font: B }); ry -= 14.5; }

  // ---------- items table ----------
  y = y - cardH - 22;
  const cols = { n: M + 10, item: M + 34, qty: M + 300, rate: M + 400, amt: W - M - 10 };
  box(M, y - 22, W - 2 * M, 22, { fill: C.walnut });
  text('#', cols.n, y - 15, { font: B, size: 9.5, color: C.goldL });
  text('ITEM / DESCRIPTION', cols.item, y - 15, { font: B, size: 9.5, color: C.goldL });
  right('QTY', cols.qty + 18, y - 15, { font: B, size: 9.5, color: C.goldL });
  right('RATE', cols.rate, y - 15, { font: B, size: 9.5, color: C.goldL });
  right('AMOUNT', cols.amt, y - 15, { font: B, size: 9.5, color: C.goldL });
  y -= 22;
  const items = d.items.length ? d.items : [{ name: 'Furniture order', qty: 1, rate: d.subtotal, amount: d.subtotal }];
  items.slice(0, 14).forEach((it, i) => {
    const nameLines = wrap(it.name, B, 10, cols.qty - cols.item - 30).slice(0, 2);
    const detail = it.detail ? wrap(it.detail, R, 8.5, cols.qty - cols.item - 30).slice(0, 1) : [];
    const rh = 12 + nameLines.length * 12 + detail.length * 11;
    box(M, y - rh, W - 2 * M, rh, { fill: i % 2 ? C.cream : C.white, opacity: i % 2 ? 0.55 : 1 });
    let ty = y - 16;
    text(String(i + 1), cols.n, ty, { size: 10, color: C.muted });
    nameLines.forEach((l) => { text(l, cols.item, ty, { font: B, size: 10 }); ty -= 12; });
    detail.forEach((l) => { text(l, cols.item, ty + 1, { size: 8.5, font: I, color: C.muted }); ty -= 11; });
    right(String(it.qty), cols.qty + 18, y - 16, { size: 10 });
    right(money(it.rate), cols.rate, y - 16, { size: 10 });
    right(money(it.amount), cols.amt, y - 16, { size: 10, font: B });
    y -= rh;
  });
  if (items.length > 14) { text(`+ ${items.length - 14} more item(s)`, cols.item, y - 14, { size: 9, font: I, color: C.muted }); y -= 18; }
  hline(M, W - M, y, C.gold, 1);

  // ---------- totals + amount in words ----------
  const tw = 220, tx = W - M - tw; let ty = y - 18;
  const trow = (k, v, o = {}) => { text(k, tx + 10, ty, { size: o.size || 10, font: o.bold ? B : R, color: o.color || C.muted }); right(v, W - M - 10, ty, { size: o.size || 10, font: o.bold ? B : R, color: o.color || C.ink }); ty -= o.gap || 16; };
  trow('Subtotal', money(d.subtotal));
  if (Number(d.delivery)) trow('Delivery', money(d.delivery));
  if (d.discounts && d.discounts.length) { for (const x of d.discounts) trow(toLatin(x.label), '- ' + money(x.amount)); }
  else if (Number(d.discount)) trow('Discount', '- ' + money(d.discount));
  hline(tx + 10, W - M - 10, ty + 8, C.line);
  if (d.gst && d.gst.length) {
    for (const g of d.gst) {
      trow(`Taxable value @${g.rate}%`, money(g.taxable), { size: 9 , gap: 13 });
      trow(`CGST ${g.rate / 2}% + SGST ${g.rate / 2}%`, money(g.cgst + g.sgst), { size: 9, gap: 15 });
    }
    hline(tx + 10, W - M - 10, ty + 8, C.line);
  }
  trow(d.gst && d.gst.length ? 'Order total (incl. GST)' : 'Order total', money(d.total), { bold: true, size: 11, color: C.ink, gap: 22 });
  box(tx, ty - 8, tw, 28, { fill: C.greenBg, border: C.green, bw: 1 });
  text('AMOUNT PAID', tx + 10, ty + 2, { font: B, size: 10.5, color: C.green });
  right(money(d.paid), W - M - 10, ty + 1, { font: B, size: 14, color: C.green });
  ty -= 36;
  if (d.thisPayment && Math.abs(d.thisPayment - d.paid) > 0.009) {
    text('Includes this payment', tx + 10, ty + 6, { size: 9, color: C.muted });
    right(money(d.thisPayment), W - M - 10, ty + 6, { size: 9.5, font: B, color: C.green });
    ty -= 16;
  }
  if (d.balance > 0.009) {
    box(tx, ty - 8, tw, 24, { fill: C.amberBg, border: C.amber, bw: 0.8 });
    text('BALANCE DUE', tx + 10, ty, { font: B, size: 10, color: C.amber });
    right(money(d.balance), W - M - 10, ty, { font: B, size: 12, color: C.amber });
    ty -= 32;
  }
  // amount in words (left of totals)
  const ww = tx - M - 20; let wy = y - 18;
  text('Amount paid in words', M, wy, { size: 8.5, color: C.muted }); wy -= 13;
  for (const l of wrap(inWords(d.paid), B, 10, ww).slice(0, 3)) { text(l, M, wy, { font: B, size: 10, color: C.walnut }); wy -= 13; }

  // ---------- PAID stamp ----------
  const sx = M + 70, sy = Math.min(wy, ty) + 2 - 40;
  const stamp = d.isPartial ? 'PART PAID' : 'PAID';
  page.drawRectangle({ x: sx, y: sy, width: d.isPartial ? 150 : 112, height: 44, borderColor: col(d.isPartial ? C.amber : C.green), borderWidth: 3, rotate: degrees(-8), opacity: 0, borderOpacity: 0.85 });
  page.drawText(stamp, { x: sx + 14, y: sy + 13, size: 24, font: B, color: col(d.isPartial ? C.amber : C.green), rotate: degrees(-8), opacity: 0.85 });
  page.drawText('RUDRA FURNITURE MART', { x: sx + 14, y: sy + 4, size: 6.5, font: B, color: col(d.isPartial ? C.amber : C.green), rotate: degrees(-8), opacity: 0.85 });

  // ---------- thank-you + notes ----------
  let ny = Math.min(sy, ty) - 34;
  box(M, ny - 62, W - 2 * M, 62, { fill: C.cream, border: C.line });
  text('Thank you for choosing Rudra Furniture Mart!', M + 14, ny - 20, { font: B, size: 12, color: C.walnut });
  text('Keep this receipt for delivery, warranty and service. For any help, call or WhatsApp us on ' + d.shopPhone + '.', M + 14, ny - 36, { size: 9, color: C.walnut2 });
  text('You can also download your bill any time at rudrafurnituremart.com/order-bill using your mobile number.', M + 14, ny - 50, { size: 9, color: C.walnut2 });

  // ---------- footer ----------
  box(0, 0, W, 34, { fill: C.walnut });
  center('This is a computer-generated receipt and does not require a signature.', W / 2, 20, { size: 8, color: C.cream });
  center('rudrafurnituremart.com   •   Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, UP 222125', W / 2, 9, { size: 7.5, color: C.goldL });

  return await pdf.save();
}
