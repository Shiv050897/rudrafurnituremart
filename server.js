import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const BLOCKED_PREFIXES = [
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/_headers',
  '/node_modules',
  '/supabase',
  '/README.md',
];

app.use((req, res, next) => {
  const reqPath = req.path || '/';
  if (
    reqPath.split('/').some((seg) => seg.startsWith('.') && seg !== '') ||
    BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`))
  ) {
    return res.status(404).send('Not found');
  }

  if (reqPath.endsWith('.webmanifest')) {
    res.setHeader('Content-Type', 'application/manifest+json');
  }
  if (reqPath === '/app/sw.js') {
    res.setHeader('Service-Worker-Allowed', '/app/');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (reqPath === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (reqPath === '/' || reqPath.endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else if (reqPath.endsWith('.js') || reqPath.endsWith('.css')) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  }

  next();
});

app.use(express.json({ limit: '64kb' }));

// Lightweight mirror for instant cross-device referral tracking on the Express server
// (primary persistence lives in Supabase custom_inquiries / referral_leads + site_settings).
const refLeadCache = new Map();
const cleanPhone = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : '';
};
const maskNameSrv = (n) => {
  const parts = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ग्राहक';
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
};

app.post('/api/referral-leads', (req, res) => {
  const b = req.body || {};
  const code = String(b.referral_code || '').trim().toUpperCase();
  const rPhone = cleanPhone(b.referrer_phone);
  if (!/^[A-Z0-9-]{4,24}$/.test(code) || !rPhone) return res.status(400).json({ ok: false });
  refLeadCache.set(code, {
    referral_code: code,
    referrer_phone: rPhone,
    customer_name: maskNameSrv(b.customer_name),
    furniture_needed: String(b.furniture_needed || 'फ़र्नीचर').slice(0, 120),
    city_area: String(b.city_area || '').slice(0, 120),
    conversion_status: 'pending',
    payout_status: 'unpaid',
    reward_amount: 0,
    payout_mode: '',
    admin_note: '',
    created_at: new Date().toISOString(),
  });
  return res.json({ ok: true, referral_code: code });
});

app.get('/api/referral-leads', (req, res) => {
  const phone = cleanPhone(req.query.phone);
  if (!phone) return res.status(400).json({ ok: false, leads: [] });
  const leads = [...refLeadCache.values()]
    .filter((x) => x.referrer_phone === phone)
    .map(({ referrer_phone: _rp, ...pub }) => pub);
  return res.json({ ok: true, leads });
});

app.patch('/api/referral-leads/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const cur = refLeadCache.get(code);
  if (!cur) return res.json({ ok: true });
  const b = req.body || {};
  const conv = ['pending', 'converted', 'not_converted'].includes(b.conversion_status) ? b.conversion_status : cur.conversion_status;
  const pay = conv === 'converted' && b.payout_status === 'paid' ? 'paid' : 'unpaid';
  refLeadCache.set(code, {
    ...cur,
    conversion_status: conv,
    payout_status: pay,
    reward_amount: conv === 'converted' ? Math.max(0, Math.round(Number(b.reward_amount) || 0)) : 0,
    payout_mode: pay === 'paid' && ['cash', 'upi'].includes(b.payout_mode) ? b.payout_mode : '',
    admin_note: String(b.admin_note || '').slice(0, 300),
  });
  return res.json({ ok: true });
});

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    index: 'index.html',
  })
);

app.listen(PORT, HOST, () => {
  console.log(`Rudra Furniture Mart server listening on http://${HOST}:${PORT}`);
});
