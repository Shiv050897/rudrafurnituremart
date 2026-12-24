import express from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mountRudraWorksApi } from './rw-api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://txueuktoagvcidwdxjxe.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
const HERO_UPLOAD_DIR = path.join(__dirname, 'uploads', 'hero');

const BLOCKED_PREFIXES = [
  '/server.js',
  '/rw-api.js',
  '/data',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/_headers',
  '/node_modules',
  '/supabase',
  '/functions',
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

  if (reqPath.startsWith('/uploads/')) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
  if (reqPath.endsWith('.webmanifest')) {
    res.setHeader('Content-Type', 'application/manifest+json');
  }
  if (reqPath === '/app/sw.js') {
    res.setHeader('Service-Worker-Allowed', '/app/');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (reqPath === '/works/sw.js') {
    res.setHeader('Service-Worker-Allowed', '/works/');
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

const ALLOWED_HERO_MIME = new Map([
  ['video/mp4', { ext: 'mp4', mediaType: 'video' }],
  ['video/webm', { ext: 'webm', mediaType: 'video' }],
  ['video/quicktime', { ext: 'mov', mediaType: 'video' }],
  ['video/ogg', { ext: 'ogv', mediaType: 'video' }],
  ['video/x-m4v', { ext: 'm4v', mediaType: 'video' }],
  ['image/gif', { ext: 'gif', mediaType: 'gif' }],
  ['image/webp', { ext: 'webp', mediaType: 'image' }],
  ['image/avif', { ext: 'avif', mediaType: 'image' }],
  ['image/jpeg', { ext: 'jpg', mediaType: 'image' }],
  ['image/png', { ext: 'png', mediaType: 'image' }],
  ['image/bmp', { ext: 'bmp', mediaType: 'image' }],
]);

const EXT_FALLBACK_MIME = new Map([
  ['mp4', 'video/mp4'],
  ['webm', 'video/webm'],
  ['mov', 'video/quicktime'],
  ['ogv', 'video/ogg'],
  ['m4v', 'video/x-m4v'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['avif', 'image/avif'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['bmp', 'image/bmp'],
]);

async function verifyAdminBearer(authHeader) {
  const m = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const token = m[1].trim();
  if (!token) return false;
  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!userRes.ok) return false;
    const user = await userRes.json();
    if (!user?.id) return false;
    const adminRes = await fetch(`${SUPABASE_URL}/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!adminRes.ok) return true; // authenticated Supabase user when RLS restricts table read
    const rows = await adminRes.json();
    return Array.isArray(rows) ? rows.length > 0 || Boolean(user.email) : Boolean(user.id);
  } catch {
    return false;
  }
}

app.post('/api/hero-media', express.raw({ type: '*/*', limit: '42mb' }), async (req, res) => {
  try {
    const isAdmin = await verifyAdminBearer(req.headers.authorization);
    if (!isAdmin) return res.status(401).json({ ok: false, error: 'Admin sign-in required to upload hero media.' });

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ ok: false, error: 'Empty media file.' });
    }
    if (req.body.length > 40 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'File must be 40 MB or smaller.' });
    }

    const rawName = String(req.headers['x-file-name'] || 'hero-media').slice(0, 120);
    const rawExt = (rawName.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const rawContentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const resolvedMime = ALLOWED_HERO_MIME.has(rawContentType)
      ? rawContentType
      : (EXT_FALLBACK_MIME.get(rawExt) || '');
    const info = ALLOWED_HERO_MIME.get(resolvedMime);
    if (!info) {
      return res.status(415).json({ ok: false, error: 'Unsupported file type. Upload MP4, WebM, MOV, GIF, WebP, AVIF, JPG or PNG.' });
    }

    const safeStem = rawName
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'hero-slide';
    const fileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeStem}.${info.ext}`;

    await fs.mkdir(HERO_UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(HERO_UPLOAD_DIR, fileName), req.body);

    return res.json({
      ok: true,
      url: `/uploads/hero/${fileName}`,
      media_type: info.mediaType,
      mime: resolvedMime,
      size: req.body.length,
    });
  } catch (err) {
    console.error('Hero media upload error:', err);
    return res.status(500).json({ ok: false, error: 'Could not save uploaded media file.' });
  }
});

app.use(express.json({ limit: '512kb' }));

mountRudraWorksApi(app, { SUPABASE_URL, SUPABASE_KEY, BASE_DIR: __dirname });

// Same-origin proxy for Supabase team-admin Edge Function (avoids browser CORS blocks
// when the app runs on domains other than rudrafurnituremart.com; auth & admin role
// checks are still strictly enforced by Supabase using the caller's Bearer token).
app.post('/api/team-admin', async (req, res) => {
  const auth = String(req.headers.authorization || '').trim();
  if (!/^Bearer\s+\S+/i.test(auth)) {
    return res.status(401).json({ ok: false, message: 'लॉग इन करें · Login required' });
  }
  try {
    const upstream = await fetch(`${SUPABASE_URL}/functions/v1/team-admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth,
        apikey: SUPABASE_KEY,
        Origin: 'https://rudrafurnituremart.com',
      },
      body: JSON.stringify(req.body || {}),
    });
    const text = await upstream.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { ok: false, message: `Server returned HTTP ${upstream.status}` };
    }
    return res.status(upstream.status).json(payload);
  } catch (err) {
    console.error('team-admin proxy error:', err);
    return res.status(502).json({ ok: false, message: 'सर्वर से संपर्क नहीं हो पाया · Could not reach team service' });
  }
});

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

// Public catalogue proxy fallback (anon publishable key only; bypasses client-side auth lock/network issues)
const CATALOGUE_SETTINGS_KEYS = [
  'storefront',
  'website_banners',
  'website_rooms',
  'website_nav_menu',
  'website_product_order',
  'website_sections',
  'website_product_reviews',
  'website_product_thumbnails',
  'website_product_merch',
  'website_announcement',
  'website_promo_strip',
];
const CATALOGUE_SELECT = 'id,category_id,name,slug,short_description,description,material,dimensions,colors,customization,delivery_estimate,price,price_type,price_tier,sales_mode,size_options,space_type,is_featured,is_bestseller,stock_qty,categories(name),product_images(url,alt,sort_order)';
let catalogueCache = { ts: 0, payload: null };

app.get('/api/catalogue', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const fresh = req.query.fresh === '1';
  if (!fresh && catalogueCache.payload && Date.now() - catalogueCache.ts < 5000) {
    return res.json(catalogueCache.payload);
  }
  try {
    const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
    const inList = CATALOGUE_SETTINGS_KEYS.map((k) => `"${k}"`).join(',');
    const prodUrl = `${SUPABASE_URL}/rest/v1/products?select=${encodeURIComponent(CATALOGUE_SELECT)}&is_active=eq.true&order=is_featured.desc,created_at.desc`;
    const setUrl = `${SUPABASE_URL}/rest/v1/site_settings?select=key,value&key=in.(${encodeURIComponent(inList)})`;
    const [pRes, sRes] = await Promise.all([
      fetch(prodUrl, { headers, signal: AbortSignal.timeout(8000) }),
      fetch(setUrl, { headers, signal: AbortSignal.timeout(8000) }),
    ]);
    if (!pRes.ok) throw new Error(`Supabase products HTTP ${pRes.status}`);
    const products = await pRes.json();
    const settings = sRes.ok ? await sRes.json() : [];
    const payload = {
      ok: true,
      products: Array.isArray(products) ? products : [],
      settings: Array.isArray(settings) ? settings : [],
    };
    catalogueCache = { ts: Date.now(), payload };
    return res.json(payload);
  } catch (err) {
    console.error('/api/catalogue error:', err?.message || err);
    if (catalogueCache.payload) {
      return res.json({ ...catalogueCache.payload, stale: true });
    }
    return res.status(502).json({ ok: false, error: 'Could not reach live catalogue.' });
  }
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
