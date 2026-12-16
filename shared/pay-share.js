// Shared Quick Payment Link (Razorpay) share helpers across all Rudra Furniture Mart apps

export const RAZORPAY_QUICK_PAY_URL = 'https://razorpay.me/@mysmath';

export function getQuickPayUrl() {
  return RAZORPAY_QUICK_PAY_URL;
}

export function buildQuickPayMessage({
  customerName = '',
  amount = '',
  note = '',
  upiId = '',
  merchantName = 'Rudra Furniture Mart',
} = {}) {
  const url = getQuickPayUrl();
  const a = Number(amount);
  const amtLine = Number.isFinite(a) && a > 0
    ? `रक़म: ₹${Math.round(a).toLocaleString('en-IN')}`
    : '';
  const cleanName = String(customerName || '').trim().slice(0, 60);
  const cleanNote = String(note || '').trim().slice(0, 80);
  const cleanUpi = String(upiId || '').trim().slice(0, 80);

  return [
    `नमस्ते${cleanName ? ` ${cleanName} जी` : ''} 🙏`,
    `${merchantName} की तरफ़ से भुगतान अनुरोध:`,
    cleanNote ? `विवरण: ${cleanNote}` : '',
    amtLine,
    'रक़म भरकर सुरक्षित Razorpay भुगतान करने के लिए इस लिंक का उपयोग करें:',
    url,
    cleanUpi ? `सीधा UPI ID: ${cleanUpi}` : '',
    'UPI (PhonePe, GPay, Paytm), Card या NetBanking से भुगतान करें। धन्यवाद!',
  ].filter(Boolean).join('\n');
}

export function buildWhatsAppPayShareUrl(opts = {}) {
  const cleanPh = String(opts.phone || '').replace(/\D/g, '').slice(-10);
  const msg = buildQuickPayMessage(opts);
  return `https://wa.me/${cleanPh.length === 10 ? '91' + cleanPh : ''}?text=${encodeURIComponent(msg)}`;
}

export function openWhatsAppPayShare(opts = {}) {
  const a = document.createElement('a');
  a.href = buildWhatsAppPayShareUrl(opts);
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

export async function copyQuickPayLink() {
  const url = getQuickPayUrl();
  try {
    await navigator.clipboard.writeText(url);
    return { ok: true, url };
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return { ok: true, url };
    } catch {
      return { ok: false, url };
    }
  }
}

export async function shareQuickPayNative(opts = {}) {
  const url = getQuickPayUrl();
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'जल्दी भुगतान · रुद्र फ़र्नीचर मार्ट',
        text: buildQuickPayMessage(opts),
        url,
      });
      return { ok: true, shared: true, url };
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, aborted: true, url };
    }
  }
  const copied = await copyQuickPayLink();
  return { ...copied, shared: false };
}
