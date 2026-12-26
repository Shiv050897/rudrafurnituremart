import express from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';

export const RW_CATEGORIES = [
  {
    code: 'raw_material',
    icon: '🪵',
    hi: 'कच्चा माल',
    en: 'Raw Material',
    ledger: 'raw_material',
    isHousehold: false,
    subItems: [
      { code: 'wood', hi: 'लकड़ी', en: 'Wood' },
      { code: 'plywood', hi: 'प्लाईवुड', en: 'Plywood' },
      { code: 'mdf', hi: 'MDF बोर्ड', en: 'MDF' },
      { code: 'hardware', hi: 'हार्डवेयर', en: 'Hardware' },
      { code: 'nails_screws', hi: 'कील और पेंच', en: 'Nails & Screws' },
      { code: 'fevicol', hi: 'फ़ेविकोल / गोंद', en: 'Fevicol & Adhesives' },
      { code: 'paint_polish', hi: 'पेंट और पॉलिश', en: 'Paint & Polish' },
      { code: 'foam_fabric', hi: 'फ़ोम और कपड़ा', en: 'Foam & Fabric' },
      { code: 'glass_fittings', hi: 'काँच और फ़िटिंग', en: 'Glass & Fittings' },
      { code: 'other_material', hi: 'अन्य कच्चा माल', en: 'Other Materials' },
    ],
  },
  { code: 'diesel_petrol', icon: '⛽', hi: 'डीजल / पेट्रोल', en: 'Diesel / Petrol', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'vehicle_rent', icon: '🚚', hi: 'गाड़ी किराया', en: 'Vehicle Rent', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'loading_unloading', icon: '📦', hi: 'सामान चढ़ाना-उतारना', en: 'Loading / Unloading', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'food_refreshments', icon: '🍛', hi: 'खाना-पानी', en: 'Food / Refreshments', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'home_expenses', icon: '🏠', hi: 'घर का खर्च', en: 'Home Expenses', ledger: 'home_expenses', isHousehold: true, subItems: [] },
  { code: 'electricity', icon: '⚡', hi: 'बिजली खर्च', en: 'Electricity', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'machine_repair', icon: '🔧', hi: 'मशीन मरम्मत', en: 'Machine Repair', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'tools_purchase', icon: '🛠️', hi: 'औजार खरीदना', en: 'Tools Purchase', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'furniture_transport', icon: '🚛', hi: 'फर्नीचर ढुलाई', en: 'Furniture Transportation', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
  { code: 'customer_site', icon: '🏡', hi: 'ग्राहक साइट खर्च', en: 'Customer Site Expenses', ledger: 'project_expenses', isHousehold: false, subItems: [] },
  { code: 'other_expenses', icon: '🧾', hi: 'अन्य खर्च', en: 'Other Expenses', ledger: 'operating_expenses', isHousehold: false, subItems: [] },
];

const CAT_MAP = new Map(RW_CATEGORIES.map((c) => [c.code, c]));

const ALLOWED_RECEIPT_MIME = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/heic', 'heic'],
  ['image/heif', 'heif'],
]);

const EXT_TO_RECEIPT_MIME = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
]);

const SAFE_ATTACHMENT_RE = /^(\/uploads\/receipts\/[a-zA-Z0-9._-]+|https:\/\/[a-zA-Z0-9.-]+\/storage\/v1\/object\/.+)$/;

function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

function cleanStr(v, max = 240) {
  return String(v ?? '').trim().slice(0, max);
}

function cleanPhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : '';
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function cleanDate(v) {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayIST();
}

function cleanMode(v) {
  const m = String(v || 'cash').toLowerCase();
  return ['cash', 'upi', 'bank', 'mixed'].includes(m) ? m : 'cash';
}

function cleanAttachments(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((u) => String(u || '').trim())
    .filter((u) => SAFE_ATTACHMENT_RE.test(u))
    .slice(0, 6);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v) {
  return UUID_RE.test(String(v || '').trim());
}

function cleanWorkRole(wt) {
  return cleanStr(String(wt || '').replace(/\s*\(\s*(?:ठेका|contract)\s*\)\s*/ig, ''), 60) || 'कारीगर';
}

function createEmptyStore() {
  return {
    version: 1,
    seq: 0,
    submissions: [],
    ledgers: [],
    audit_logs: [],
    workers: [],
    customers: [],
    creditors: [],
    notifications: [],
    synced_workers: [],
    synced_customers: [],
    synced_creditors: [],
    synced_projects: [],
    synced_at: null,
    daily_plans: [],
    work_logs: [],
  };
}

export function computeWageEarned(dailyRate, status, overtimePay = 0) {
  const rate = num(dailyRate);
  const ot = num(overtimePay);
  if (status === 'present') return Math.round((rate + ot) * 100) / 100;
  if (status === 'half_day') return Math.round((rate * 0.5 + ot) * 100) / 100;
  if (status === 'absent' || status === 'leave') return ot;
  return 0;
}

export function postApprovedLedgers(store, sub, actor) {
  // Remove any prior ledger entries for this submission (idempotent on admin override)
  store.ledgers = store.ledgers.filter((l) => l.submission_id !== sub.id);

  const payload = sub.current_payload || {};
  const dt = sub.entry_date || todayIST();
  const approvedAt = new Date().toISOString();
  const base = {
    submission_id: sub.id,
    rw_code: sub.rw_code,
    entry_date: dt,
    approved_by: actor.id,
    approved_by_email: actor.email,
    approved_at: approvedAt,
    submitted_by: sub.submitted_by,
    submitted_by_name: sub.submitted_by_name,
  };

  const addLedger = (entry) => {
    store.ledgers.push({
      id: crypto.randomUUID(),
      ...base,
      is_new_revenue: false,
      is_fresh_expense: false,
      is_household: false,
      ...entry,
    });
  };

  if (sub.sub_type === 'money_received') {
    const items = Array.isArray(payload.sources) ? payload.sources : [];
    for (const it of items) {
      const amount = num(it.amount);
      if (amount <= 0) continue;
      const src = it.source || 'customer_payment';
      const isRevenue = src === 'furniture_sale' || src === 'customer_payment';
      addLedger({
        ledger_name: 'cash_inflow',
        direction: 'in',
        amount,
        is_new_revenue: isRevenue,
        payment_mode: cleanMode(it.payment_mode),
        category_code: src,
        party_name: cleanStr(it.customer_name, 120),
        party_phone: cleanPhone(it.customer_phone),
        order_id: it.order_id || null,
        project_id: it.project_id || null,
        description: cleanStr(it.note || src, 240),
        metadata: { source: src },
      });
    }
  } else if (sub.sub_type === 'customer_recovery') {
    const received = num(payload.received_today);
    const prevDue = num(payload.previous_outstanding);
    const remDue = Math.max(0, Math.round((prevDue - received) * 100) / 100);
    if (received > 0) {
      // NEVER treat customer recovery as new sales revenue!
      addLedger({
        ledger_name: 'cash_inflow',
        direction: 'in',
        amount: received,
        is_new_revenue: false,
        payment_mode: cleanMode(payload.payment_mode),
        category_code: 'customer_recovery',
        party_name: cleanStr(payload.customer_name, 120),
        party_phone: cleanPhone(payload.customer_phone),
        order_id: payload.order_id || null,
        project_id: payload.project_id || null,
        description: cleanStr(`Outstanding recovery: ${payload.customer_name || ''}`, 240),
        metadata: { due_before: prevDue, due_after: remDue, customer_id: payload.customer_id || null },
      });
      addLedger({
        ledger_name: 'customer_receivables',
        direction: 'in',
        amount: received,
        is_new_revenue: false,
        payment_mode: cleanMode(payload.payment_mode),
        category_code: 'customer_recovery',
        party_name: cleanStr(payload.customer_name, 120),
        party_phone: cleanPhone(payload.customer_phone),
        order_id: payload.order_id || null,
        project_id: payload.project_id || null,
        description: cleanStr(payload.note || 'Customer outstanding recovery', 240),
        metadata: { due_before: prevDue, due_after: remDue, customer_id: payload.customer_id || null },
      });
      // Update tracked customer balance if in store.customers
      const cust = store.customers.find(
        (c) => (payload.customer_id && c.id === payload.customer_id) ||
          (payload.customer_name && c.name.toLowerCase() === String(payload.customer_name).toLowerCase())
      );
      if (cust) {
        cust.recovered_total = Math.round(((cust.recovered_total || 0) + received) * 100) / 100;
        cust.updated_at = approvedAt;
      }
    }
  } else if (sub.sub_type === 'attendance_wages') {
    const rows = Array.isArray(payload.workers) ? payload.workers : [];
    for (const w of rows) {
      const earned = computeWageEarned(w.daily_wage, w.attendance_status, w.overtime_pay);
      const paid = num(w.paid_today);
      const remaining = Math.round((earned - paid) * 100) / 100;
      addLedger({
        ledger_name: 'carpenter_attendance',
        direction: 'memo',
        amount: 0,
        worker_id: w.worker_id || null,
        party_name: cleanStr(w.worker_name, 120),
        category_code: w.attendance_status || 'present',
        description: cleanStr(`${w.worker_name}: ${w.attendance_status}${num(w.overtime_hours) > 0 ? ` + ${num(w.overtime_hours)}h OT` : ''}`, 240),
        metadata: {
          attendance_status: w.attendance_status || 'present',
          daily_wage: num(w.daily_wage),
          overtime_hours: num(w.overtime_hours),
          overtime_pay: num(w.overtime_pay),
        },
      });
      addLedger({
        ledger_name: 'carpenter_wages',
        direction: 'out',
        amount: earned,
        is_fresh_expense: true,
        payment_mode: cleanMode(w.payment_mode),
        worker_id: w.worker_id || null,
        party_name: cleanStr(w.worker_name, 120),
        category_code: 'daily_wages',
        description: cleanStr(`Earned ₹${earned}, Paid ₹${paid}, Bal ₹${remaining}`, 240),
        metadata: {
          attendance_status: w.attendance_status || 'present',
          daily_wage: num(w.daily_wage),
          overtime_pay: num(w.overtime_pay),
          wage_earned: earned,
          paid_today: paid,
          remaining_payable: remaining,
        },
      });
      if (paid > 0) {
        addLedger({
          ledger_name: 'cash_outflow',
          direction: 'out',
          amount: paid,
          is_fresh_expense: true,
          payment_mode: cleanMode(w.payment_mode),
          worker_id: w.worker_id || null,
          party_name: cleanStr(w.worker_name, 120),
          category_code: 'daily_wages',
          description: cleanStr(`Wage paid to ${w.worker_name}`, 240),
          metadata: { wage_earned: earned, paid_today: paid, remaining_payable: remaining },
        });
      }
    }
  } else if (sub.sub_type === 'daily_expenses') {
    const items = Array.isArray(payload.expenses) ? payload.expenses : [];
    for (const ex of items) {
      const amount = num(ex.amount);
      if (amount <= 0) continue;
      const cat = CAT_MAP.get(ex.category_code) || CAT_MAP.get('other_expenses');
      const isHousehold = cat.isHousehold === true;
      addLedger({
        ledger_name: 'cash_outflow',
        direction: 'out',
        amount,
        is_fresh_expense: !isHousehold,
        is_household: isHousehold,
        payment_mode: cleanMode(ex.payment_mode),
        category_code: cat.code,
        sub_item_code: cleanStr(ex.sub_item_code, 60) || null,
        party_name: cleanStr(ex.paid_to, 120),
        order_id: ex.order_id || null,
        project_id: ex.project_id || null,
        description: cleanStr(ex.description || cat.en, 240),
        metadata: { category_hi: cat.hi, category_en: cat.en, customer_project_label: cleanStr(ex.customer_project_label, 120) },
      });

      // Specific expense ledger routing
      if (isHousehold) {
        addLedger({
          ledger_name: 'home_expenses',
          direction: 'out',
          amount,
          is_fresh_expense: false,
          is_household: true,
          payment_mode: cleanMode(ex.payment_mode),
          category_code: cat.code,
          party_name: cleanStr(ex.paid_to, 120),
          description: cleanStr(ex.description || cat.hi, 240),
          metadata: { category_hi: cat.hi, category_en: cat.en },
        });
      } else if (cat.code === 'raw_material') {
        addLedger({
          ledger_name: 'raw_material',
          direction: 'out',
          amount,
          is_fresh_expense: true,
          payment_mode: cleanMode(ex.payment_mode),
          category_code: cat.code,
          sub_item_code: cleanStr(ex.sub_item_code, 60) || 'other_material',
          party_name: cleanStr(ex.paid_to, 120),
          order_id: ex.order_id || null,
          project_id: ex.project_id || null,
          description: cleanStr(ex.description || ex.sub_item_label || cat.hi, 240),
          metadata: { sub_item_label: cleanStr(ex.sub_item_label, 80), customer_project_label: cleanStr(ex.customer_project_label, 120) },
        });
      } else {
        addLedger({
          ledger_name: 'operating_expenses',
          direction: 'out',
          amount,
          is_fresh_expense: true,
          payment_mode: cleanMode(ex.payment_mode),
          category_code: cat.code,
          party_name: cleanStr(ex.paid_to, 120),
          order_id: ex.order_id || null,
          project_id: ex.project_id || null,
          description: cleanStr(ex.description || cat.hi, 240),
          metadata: { category_hi: cat.hi, category_en: cat.en, customer_project_label: cleanStr(ex.customer_project_label, 120) },
        });
      }

      // Also track in Project-wise Expense Ledger if linked to a customer/project or Customer Site Expense
      if (!isHousehold && (cat.code === 'customer_site' || ex.project_id || ex.order_id || ex.customer_project_label)) {
        addLedger({
          ledger_name: 'project_expenses',
          direction: 'out',
          amount,
          is_fresh_expense: true,
          payment_mode: cleanMode(ex.payment_mode),
          category_code: cat.code,
          sub_item_code: cleanStr(ex.sub_item_code, 60) || null,
          party_name: cleanStr(ex.paid_to, 120),
          order_id: ex.order_id || null,
          project_id: ex.project_id || null,
          description: cleanStr(ex.description || cat.hi, 240),
          metadata: { customer_project_label: cleanStr(ex.customer_project_label || ex.paid_to || 'Site Expense', 120) },
        });
      }
    }
  } else if (sub.sub_type === 'dues_paid') {
    const paid = num(payload.amount_paid);
    const prevDue = num(payload.previous_outstanding);
    const remDue = Math.max(0, Math.round((prevDue - paid) * 100) / 100);
    if (paid > 0) {
      // NEVER double-count settling a prior liability as a fresh expense!
      addLedger({
        ledger_name: 'cash_outflow',
        direction: 'out',
        amount: paid,
        is_fresh_expense: false,
        payment_mode: cleanMode(payload.payment_mode),
        category_code: cleanStr(payload.liability_type || 'supplier', 60),
        party_name: cleanStr(payload.creditor_name, 120),
        creditor_id: payload.creditor_id || null,
        worker_id: payload.worker_id || null,
        description: cleanStr(`Dues paid to ${payload.creditor_name || ''}`, 240),
        metadata: { due_before: prevDue, due_after: remDue, liability_type: payload.liability_type || 'supplier' },
      });
      addLedger({
        ledger_name: 'supplier_payables',
        direction: 'out',
        amount: paid,
        is_fresh_expense: false,
        payment_mode: cleanMode(payload.payment_mode),
        category_code: cleanStr(payload.liability_type || 'supplier', 60),
        party_name: cleanStr(payload.creditor_name, 120),
        creditor_id: payload.creditor_id || null,
        worker_id: payload.worker_id || null,
        description: cleanStr(payload.note || 'Liability settlement', 240),
        metadata: { due_before: prevDue, due_after: remDue, liability_type: payload.liability_type || 'supplier' },
      });

      if (payload.liability_type === 'carpenter_arrears' && payload.worker_id) {
        addLedger({
          ledger_name: 'carpenter_wages',
          direction: 'out',
          amount: 0,
          is_fresh_expense: false,
          payment_mode: cleanMode(payload.payment_mode),
          worker_id: payload.worker_id,
          party_name: cleanStr(payload.creditor_name, 120),
          category_code: 'wage_arrears_paid',
          description: cleanStr(`Wage arrears settled ₹${paid}`, 240),
          metadata: { wage_earned: 0, paid_today: paid, remaining_payable: -paid },
        });
      }

      const cred = store.creditors.find((c) => payload.creditor_id && c.id === payload.creditor_id);
      if (cred) {
        cred.paid_total = Math.round(((cred.paid_total || 0) + paid) * 100) / 100;
        cred.updated_at = approvedAt;
      }
    }
  }
}

export function mountRudraWorksApi(app, { SUPABASE_URL, SUPABASE_KEY, BASE_DIR }) {
  const DATA_DIR = path.join(BASE_DIR, 'data');
  const STORE_PATH = path.join(DATA_DIR, 'rudra_works_store.json');
  const RECEIPT_UPLOAD_DIR = path.join(BASE_DIR, 'uploads', 'receipts');

  let storeCache = null;
  let writeChain = Promise.resolve();

  async function loadStore() {
    if (storeCache) return storeCache;
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      storeCache = { ...createEmptyStore(), ...parsed };
    } catch {
      storeCache = createEmptyStore();
    }
    return storeCache;
  }

  async function saveStore(store, tokenForMirror = null) {
    storeCache = store;
    const json = JSON.stringify(store, null, 2);
    writeChain = writeChain.then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(tmp, json, 'utf8');
      await fs.rename(tmp, STORE_PATH);
    });
    await writeChain;

    // Best-effort mirror to Supabase site_settings when manager/admin token present
    if (tokenForMirror) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/site_settings?on_conflict=key`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${tokenForMirror}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({ key: 'rudra_works_store_v1', value: store }),
        });
      } catch {
        // non-blocking mirror
      }
    }
  }

  async function hydrateFromSupabaseIfEmpty(store, token) {
    const hasLocal = store.submissions.length > 0 || store.seq > 0 || (store.synced_workers && store.synced_workers.length > 0);
    if (hasLocal) return store;
    try {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.rudra_works_store_v1&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } }
      );
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows) && rows[0]?.value && typeof rows[0].value === 'object') {
          const remote = { ...createEmptyStore(), ...rows[0].value };
          if (
            remote.submissions.length > 0 ||
            remote.seq > 0 ||
            remote.workers.length > 0 ||
            (remote.synced_workers && remote.synced_workers.length > 0)
          ) {
            await saveStore(remote);
            return remote;
          }
        }
      }
    } catch {
      // ignore
    }
    return store;
  }

  async function verifyTeamUser(authHeader, appHeader = '') {
    const m = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
    if (!m) return { ok: false, status: 401, error: 'लॉग इन आवश्यक है · Login required' };
    const token = m[1].trim();
    if (!token) return { ok: false, status: 401, error: 'लॉग इन आवश्यक है · Login required' };

    try {
      const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      });
      if (!userRes.ok) {
        return { ok: false, status: 401, error: 'सेशन समाप्त हो गया, फिर से लॉग इन करें · Session expired' };
      }
      const user = await userRes.json();
      if (!user?.id) return { ok: false, status: 401, error: 'Invalid session' };

      const roleRes = await fetch(
        `${SUPABASE_URL}/rest/v1/admin_users?select=user_id,role&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } }
      );
      if (!roleRes.ok) {
        return { ok: false, status: 403, error: 'अनुमति नहीं · Team account verification failed' };
      }
      const rows = await roleRes.json();
      if (!Array.isArray(rows) || !rows[0]?.role) {
        return { ok: false, status: 403, error: 'आपका खाता टीम में शामिल नहीं है · Not an authorized team member' };
      }
      const role = rows[0].role;
      const appKey = String(appHeader || '').toLowerCase() === 'works' ? 'works' : 'app';
      if (appKey === 'works' && role === 'staff') {
        return {
          ok: false,
          status: 403,
          wrong_app: 'management',
          error: 'यह ऐप केवल Rudra Chief के लिए है। MD अपने अलग Rudra Management ऐप (/app/) से लॉग इन करें। · This app is only for Rudra Chief. Please use the Rudra Management app (/app/).',
        };
      }

      // Server-side enforcement of Admin Force Logout (rfm_force_logout_v1)
      try {
        const parts = token.split('.');
        const payloadJson = parts.length >= 2 ? Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : '';
        const jwtPayload = payloadJson ? JSON.parse(payloadJson) : null;
        const tokenIatMs = jwtPayload?.iat ? Number(jwtPayload.iat) * 1000 : 0;
        if (tokenIatMs > 0) {
          const flRes = await fetch(
            `${SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.rfm_force_logout_v1&limit=1`,
            { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } }
          );
          if (flRes.ok) {
            const flRows = await flRes.json();
            const pol = Array.isArray(flRows) && flRows[0]?.value && typeof flRows[0].value === 'object' ? flRows[0].value : null;
            if (pol) {
              const em = String(user.email || '').trim().toLowerCase();
              const cands = [
                pol.users?.[user.id],
                em ? pol.emails?.[em] : null,
                pol.apps?.[appKey],
                pol.apps?.[`role_${role}`],
                pol.apps?.all,
              ].filter((c) => c && Number(c.ms) > 0);
              const hit = cands.find((c) => Number(c.ms) > tokenIatMs + 1000);
              if (hit) {
                return {
                  ok: false,
                  status: 401,
                  code: 'FORCE_LOGOUT',
                  reason: String(hit.reason || '').slice(0, 160),
                  error: '🔒 एडमिन द्वारा लॉग आउट किया गया। कृपया फिर से लॉग इन करें। / Logged out by Admin.',
                };
              }
            }
          }
        }
      } catch {
        // Fail open on transient lookup glitch so users are never auto-logged out unexpectedly.
      }

      const nameFromEmail = String(user.user_metadata?.full_name || user.user_metadata?.name || (user.email || '').split('@')[0] || 'Worker').trim();
      return {
        ok: true,
        user: {
          id: user.id,
          email: user.email || '',
          name: nameFromEmail,
          role, // 'admin' | 'staff' | 'senior_carpenter'
          // Rudra Chief receives Manager-equivalent business access only inside RUDRA WORKS.
          // Admin-only controls continue to use isAdmin and remain restricted to the owner.
          isManager: role === 'admin' || role === 'staff' || (role === 'senior_carpenter' && appKey === 'works'),
          canViewAnalytics: role === 'admin' || role === 'staff' || role === 'senior_carpenter',
          isAdmin: role === 'admin',
          token,
        },
      };
    } catch (err) {
      console.error('RW auth error:', err);
      return { ok: false, status: 502, error: 'Auth service unreachable' };
    }
  }

  async function fetchSupabaseLookups(token, store, isManager = false) {
    const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` };
    const safeFetch = async (url) => {
      try {
        const r = await fetch(url, { headers });
        if (!r.ok) return [];
        const d = await r.json();
        return Array.isArray(d) ? d : [];
      } catch {
        return [];
      }
    };
    const safeRpc = async (fnName, body = {}) => {
      try {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!r.ok) return null;
        return await r.json();
      } catch {
        return null;
      }
    };

    const [
      sbWorkers,
      sbOrders,
      sbPayments,
      sbProjects,
      rpcDues,
      sbDuesDirect,
      rpcWorkshopAtt,
      rpcWorkshopOrders,
      rpcProjects,
      rpcPaySettings,
      sbProducts,
      sbBills,
      sbRwOrdersDp,
      sbEnquiries,
      sbOrdersMirrorRows,
      sbCapitalRows,
      sbGstRows,
    ] = await Promise.all([
      safeFetch(`${SUPABASE_URL}/rest/v1/shop_workers?select=id,name,phone,work_type,daily_wage,is_active&order=name.asc`),
      safeFetch(`${SUPABASE_URL}/rest/v1/orders?select=id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,status,payment_status,payment_method,payment_plan,advance_amount,notes,internal_notes,created_at,order_items(product_name,quantity,unit_price,line_total,selected_size)&order=created_at.desc&limit=500`),
      safeFetch(`${SUPABASE_URL}/rest/v1/customer_payment_submissions?select=id,order_id,amount,mode,status,transaction_reference,submitted_at,verified_at&status=neq.rejected&order=submitted_at.asc&limit=1000`),
      safeFetch(`${SUPABASE_URL}/rest/v1/projects?select=id,project_code,order_id,order_number,customer_name,project_name,status,approved_order_value&order=created_at.desc&limit=200`),
      isManager ? safeRpc('dues_list', {}) : Promise.resolve(null),
      isManager ? safeFetch(`${SUPABASE_URL}/rest/v1/shop_dues?select=id,kind,party,phone,amount,paid,note,settled_at&settled_at=is.null&limit=200`) : Promise.resolve([]),
      safeRpc('workshop_attendance', { p_date: todayIST() }),
      safeRpc('workshop_orders', {}),
      safeRpc('erp_projects_list', {}),
      safeRpc('get_public_payment_settings', {}),
      safeFetch(`${SUPABASE_URL}/rest/v1/products?select=id,name,material,categories(name)&is_active=eq.true&order=name.asc&limit=250`),
      safeFetch(`${SUPABASE_URL}/rest/v1/bill_requests?select=order_id,invoice_number,request_status,approved_at&request_status=eq.approved&order=approved_at.desc&limit=500`),
      safeFetch(`${SUPABASE_URL}/rest/v1/day_plans?select=id,plan_date,title,note,created_at&title=like.%E2%9A%A1RWO%7C*&order=created_at.desc&limit=200`),
      safeFetch(`${SUPABASE_URL}/rest/v1/custom_inquiries?select=id,name,phone,furniture_type,dimensions,material,budget,requirements,status,created_at&order=created_at.desc&limit=80`),
      safeFetch(`${SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.rw_orders_mirror_v1&limit=1`),
      safeFetch(`${SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.rfm_capital_v1&limit=1`),
      safeFetch(`${SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.rfm_gst_v1&limit=1`),
    ]);
    const capital = (Array.isArray(sbCapitalRows) && sbCapitalRows[0]?.value && typeof sbCapitalRows[0].value === 'object')
      ? sbCapitalRows[0].value
      : null;
    const gst_store = (Array.isArray(sbGstRows) && sbGstRows[0]?.value && typeof sbGstRows[0].value === 'object')
      ? sbGstRows[0].value
      : null;
    const mirroredOrders = (Array.isArray(sbOrdersMirrorRows) && sbOrdersMirrorRows[0]?.value?.orders && Array.isArray(sbOrdersMirrorRows[0].value.orders))
      ? sbOrdersMirrorRows[0].value.orders
      : [];

    // Merge workers: cached Manager sync + live Supabase shop_workers + carpenter workshop_attendance RPC + store.workers overrides
    const workerMap = new Map();
    for (const cw of Array.isArray(store.synced_workers) ? store.synced_workers : []) {
      if (!cw?.id || !cw?.name) continue;
      workerMap.set(cw.id, {
        id: cw.id,
        name: cleanStr(cw.name, 100),
        phone: cleanPhone(cw.phone),
        role: cleanWorkRole(cw.role || cw.work_type),
        daily_wage: num(cw.daily_wage),
        active: cw.active !== false && cw.is_active !== false,
        source: 'synced',
      });
    }
    for (const w of sbWorkers) {
      if (!w?.id || !w?.name) continue;
      workerMap.set(w.id, {
        id: w.id,
        name: cleanStr(w.name, 100),
        phone: cleanPhone(w.phone),
        role: cleanWorkRole(w.work_type),
        daily_wage: num(w.daily_wage),
        active: w.is_active !== false,
        source: 'supabase',
      });
    }
    const rpcWorkers = Array.isArray(rpcWorkshopAtt?.workers) ? rpcWorkshopAtt.workers : [];
    for (const rw of rpcWorkers) {
      if (!rw?.id || !rw?.name) continue;
      const prev = workerMap.get(rw.id);
      workerMap.set(rw.id, {
        id: rw.id,
        name: cleanStr(rw.name, 100),
        phone: prev?.phone || cleanPhone(rw.phone),
        role: cleanWorkRole(rw.work_type || prev?.role),
        daily_wage: prev ? num(prev.daily_wage) : num(rw.daily_wage),
        active: true,
        source: prev?.source || 'supabase_rpc',
      });
    }
    for (const sw of store.workers) {
      if (!sw?.id || !sw?.name) continue;
      const existing = workerMap.get(sw.id);
      workerMap.set(sw.id, {
        ...(existing || {}),
        ...sw,
        role: cleanWorkRole(sw.role || sw.work_type || existing?.role),
        daily_wage: num(sw.daily_wage),
        active: sw.active !== false,
      });
    }
    const workers = [...workerMap.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));

    // Open dues rows from RPC (preferred) or direct table
    const openDuesRows = Array.isArray(rpcDues?.rows)
      ? rpcDues.rows.filter((d) => !d.settled_at)
      : sbDuesDirect;

    // Compute customer outstanding map from orders + verified payments + dues('they_owe') + cached sync + RW approved recoveries + store.customers
    const paidByOrder = new Map();
    const paymentsByOrder = new Map();
    for (const p of sbPayments) {
      if (!p?.order_id) continue;
      if (!paymentsByOrder.has(p.order_id)) paymentsByOrder.set(p.order_id, []);
      paymentsByOrder.get(p.order_id).push({
        id: p.id,
        amount: num(p.amount),
        mode: cleanMode(p.mode),
        status: cleanStr(p.status, 24),
        ref: cleanStr(p.transaction_reference, 60),
        submitted_at: p.submitted_at || '',
        verified_at: p.verified_at || '',
        date: p.verified_at || p.submitted_at || '',
      });
      if (p.status === 'verified') {
        paidByOrder.set(p.order_id, (paidByOrder.get(p.order_id) || 0) + num(p.amount));
      }
    }
    const invoiceByOrder = new Map();
    for (const b of Array.isArray(sbBills) ? sbBills : []) {
      if (b?.order_id && b.invoice_number && !invoiceByOrder.has(b.order_id)) {
        invoiceByOrder.set(b.order_id, cleanStr(b.invoice_number, 60));
      }
    }
    const rwRecoveredByOrder = new Map();
    const rwRecoveredByCustomer = new Map();
    for (const l of store.ledgers) {
      if (l.ledger_name === 'customer_receivables' && l.direction === 'in') {
        if (l.order_id) rwRecoveredByOrder.set(l.order_id, (rwRecoveredByOrder.get(l.order_id) || 0) + num(l.amount));
        const key = String(l.party_name || '').trim().toLowerCase();
        if (key) rwRecoveredByCustomer.set(key, (rwRecoveredByCustomer.get(key) || 0) + num(l.amount));
      }
    }

    const custMap = new Map();
    const upsertCust = (name, phone, addDue, orderObj = null) => {
      const cleanN = cleanStr(name, 120);
      if (!cleanN) return;
      const key = cleanN.toLowerCase();
      if (!custMap.has(key)) {
        custMap.set(key, {
          id: `cust_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 12)}`,
          name: cleanN,
          phone: cleanPhone(phone),
          outstanding: 0,
          orders: [],
        });
      }
      const c = custMap.get(key);
      if (!c.phone && phone) c.phone = cleanPhone(phone);
      c.outstanding = Math.max(0, Math.round((c.outstanding + addDue) * 100) / 100);
      if (orderObj && !c.orders.some((o) => o.id === orderObj.id)) c.orders.push(orderObj);
    };

    const hasLiveManagerCusts = sbOrders.length > 0 || openDuesRows.some((d) => d.kind === 'they_owe');
    if (hasLiveManagerCusts) {
      for (const o of sbOrders) {
        if (String(o.status || '').toLowerCase() === 'cancelled') continue;
        const paid = (paidByOrder.get(o.id) || 0) + (rwRecoveredByOrder.get(o.id) || 0);
        const due = Math.max(0, Math.round((num(o.total) - paid) * 100) / 100);
        upsertCust(o.customer_name, o.phone, due, {
          id: o.id,
          order_number: o.order_number || String(o.id).slice(0, 8),
          total: num(o.total),
          paid,
          due,
        });
      }
      for (const d of openDuesRows) {
        if (d.kind === 'they_owe') {
          const due = d.left !== undefined ? num(d.left) : Math.max(0, num(d.amount) - num(d.paid));
          upsertCust(d.party, d.phone, due);
        }
      }
    } else {
      // Carpenter fallback: use Manager-synced snapshot + workshop_orders RPC
      for (const cc of Array.isArray(store.synced_customers) ? store.synced_customers : []) {
        upsertCust(cc.name, cc.phone, num(cc.outstanding));
        const target = custMap.get(cleanStr(cc.name, 120).toLowerCase());
        if (target && Array.isArray(cc.orders)) {
          for (const ord of cc.orders) {
            if (ord?.id && !target.orders.some((x) => x.id === ord.id)) target.orders.push(ord);
          }
        }
      }
      if (Array.isArray(rpcWorkshopOrders)) {
        for (const o of rpcWorkshopOrders) {
          if (o?.customer_name) {
            upsertCust(o.customer_name, o.phone, 0, o.id ? {
              id: o.id,
              order_number: o.order_number || String(o.id).slice(0, 8),
              total: num(o.total),
              paid: 0,
              due: 0,
            } : null);
          }
        }
      }
    }

    for (const sc of store.customers) {
      const baseDue = Math.max(0, num(sc.opening_due) - num(sc.recovered_total));
      upsertCust(sc.name, sc.phone, baseDue);
    }

    // Subtract customer-level recoveries not tied to a specific order
    for (const [key, cust] of custMap.entries()) {
      const orderRec = cust.orders.reduce((s, o) => s + (rwRecoveredByOrder.get(o.id) || 0), 0);
      const totalRec = rwRecoveredByCustomer.get(key) || 0;
      const unlinkedRec = Math.max(0, totalRec - orderRec);
      if (unlinkedRec > 0) {
        cust.outstanding = Math.max(0, Math.round((cust.outstanding - unlinkedRec) * 100) / 100);
      }
    }
    const customers = [...custMap.values()].sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));

    // Creditors / Suppliers: openDuesRows('we_owe') (or synced fallback) + store.creditors
    const credMap = new Map();
    const liveWeOwe = openDuesRows.filter((d) => d.kind === 'we_owe');
    if (liveWeOwe.length > 0) {
      for (const d of liveWeOwe) {
        const rem = d.left !== undefined ? num(d.left) : Math.max(0, num(d.amount) - num(d.paid));
        credMap.set(`sb_${d.id}`, {
          id: `sb_${d.id}`,
          name: cleanStr(d.party, 120),
          phone: cleanPhone(d.phone),
          creditor_type: 'supplier',
          opening_due: num(d.amount),
          paid_total: num(d.paid),
          remaining_due: rem,
          note: cleanStr(d.note, 200),
        });
      }
    } else {
      for (const cc of Array.isArray(store.synced_creditors) ? store.synced_creditors : []) {
        if (!cc?.id || !cc?.name) continue;
        credMap.set(cc.id, {
          id: cc.id,
          name: cleanStr(cc.name, 120),
          phone: cleanPhone(cc.phone),
          creditor_type: cc.creditor_type || 'supplier',
          opening_due: num(cc.opening_due),
          paid_total: num(cc.paid_total),
          remaining_due: num(cc.remaining_due),
          note: cleanStr(cc.note, 200),
        });
      }
    }
    for (const c of store.creditors) {
      const rem = Math.max(0, Math.round((num(c.opening_due) - num(c.paid_total)) * 100) / 100);
      credMap.set(c.id, { ...c, remaining_due: rem });
    }
    // Also subtract RW approved supplier_payables for sb_ creditors
    for (const l of store.ledgers) {
      if (l.ledger_name === 'supplier_payables' && l.creditor_id && String(l.creditor_id).startsWith('sb_')) {
        const c = credMap.get(l.creditor_id);
        if (c) {
          c.paid_total = Math.round((c.paid_total + num(l.amount)) * 100) / 100;
          c.remaining_due = Math.max(0, Math.round((c.opening_due - c.paid_total) * 100) / 100);
        }
      }
    }
    const creditors = [...credMap.values()].sort((a, b) => b.remaining_due - a.remaining_due || a.name.localeCompare(b.name));

    // Projects: combine direct table + erp_projects_list RPC + cached synced_projects
    const projMap = new Map();
    const rawProjects = [
      ...(Array.isArray(store.synced_projects) ? store.synced_projects : []),
      ...(Array.isArray(rpcProjects) ? rpcProjects : []),
      ...sbProjects,
    ];
    for (const p of rawProjects) {
      if (!p?.id) continue;
      projMap.set(p.id, {
        id: p.id,
        project_code: cleanStr(p.project_code, 60),
        order_id: p.order_id || null,
        order_number: cleanStr(p.order_number, 60),
        customer_name: cleanStr(p.customer_name, 120),
        project_name: cleanStr(p.project_name, 160),
        status: cleanStr(p.status, 40),
        approved_order_value: num(p.approved_order_value),
      });
    }
    const projects = [...projMap.values()];

    // When a Manager/Admin fetches fresh Supabase records, persist master cache so carpenters always stay synced
    if (isManager) {
      let dirty = false;
      if (sbWorkers.length > 0) {
        store.synced_workers = sbWorkers.map((w) => ({
          id: w.id,
          name: cleanStr(w.name, 100),
          phone: cleanPhone(w.phone),
          role: cleanWorkRole(w.work_type),
          daily_wage: num(w.daily_wage),
          active: w.is_active !== false,
        }));
        dirty = true;
      }
      if (hasLiveManagerCusts) {
        store.synced_customers = customers.slice(0, 300).map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          outstanding: c.outstanding,
          orders: c.orders.slice(0, 20),
        }));
        dirty = true;
      }
      if (liveWeOwe.length > 0) {
        store.synced_creditors = liveWeOwe.map((d) => ({
          id: `sb_${d.id}`,
          name: cleanStr(d.party, 120),
          phone: cleanPhone(d.phone),
          creditor_type: 'supplier',
          opening_due: num(d.amount),
          paid_total: num(d.paid),
          remaining_due: d.left !== undefined ? num(d.left) : Math.max(0, num(d.amount) - num(d.paid)),
          note: cleanStr(d.note, 200),
        }));
        dirty = true;
      }
      if (sbProjects.length > 0 || (Array.isArray(rpcProjects) && rpcProjects.length > 0)) {
        store.synced_projects = projects.slice(0, 200);
        dirty = true;
      }
      if (dirty) {
        store.synced_at = new Date().toISOString();
        saveStore(store, token).catch(() => {});
      }
    }

    const rawQrUrl = cleanStr(rpcPaySettings?.upi_qr_url, 400);
    const safeQrUrl = (/^(\/[a-zA-Z0-9._/-]+|https:\/\/[a-zA-Z0-9.-]+\/[^\s"'<>]+)$/.test(rawQrUrl))
      ? rawQrUrl
      : '/images/upi-qr-phonepe.png';
    const payment_settings = {
      upi_id: cleanStr(rpcPaySettings?.upi_id, 120),
      upi_name: cleanStr(rpcPaySettings?.upi_name, 120) || 'Rudra Furniture Mart',
      upi_qr_url: safeQrUrl,
      upi_mc: cleanStr(rpcPaySettings?.upi_mc, 30),
    };

    // Unified Orders list for RUDRA WORKS Orders, History, P&L & Marketing
    const orderMap = new Map();
    const calcItemSum = (list) => (Array.isArray(list) ? list : []).reduce((acc, it) => {
      const q = Math.max(1, Number(it?.qty ?? it?.quantity) || 1);
      const r = num(it?.rate ?? it?.unit_price);
      const a = num(it?.amount ?? it?.line_total) || Math.round(q * r * 100) / 100;
      return acc + a;
    }, 0);
    const hasItemPrices = (list) => Array.isArray(list) && list.some((it) => num(it?.rate ?? it?.unit_price) > 0 || num(it?.amount ?? it?.line_total) > 0);
    const putOrder = (ord) => {
      if (!ord?.id) return;
      const key = String(ord.id);
      const prev = orderMap.get(key) || {};
      const auth = Boolean(ord._authoritative);
      const incomingItems = Array.isArray(ord.items) ? ord.items : [];
      const prevItems = Array.isArray(prev.items) ? prev.items : [];
      const items = (incomingItems.length && (auth || hasItemPrices(incomingItems) || !hasItemPrices(prevItems)))
        ? incomingItems
        : (prevItems.length ? prevItems : incomingItems);
      const incomingPays = Array.isArray(ord.payments) ? ord.payments : [];
      const prevPays = Array.isArray(prev.payments) ? prev.payments : [];
      const payments = (incomingPays.length && (auth || incomingPays.length >= prevPays.length))
        ? incomingPays
        : (prevPays.length ? prevPays : incomingPays);

      const delivery_charge = ord.delivery_charge != null && (auth || num(ord.delivery_charge) > 0 || !(num(prev.delivery_charge) > 0))
        ? num(ord.delivery_charge)
        : num(prev.delivery_charge);
      const discount = ord.discount != null && (auth || num(ord.discount) > 0 || !(num(prev.discount) > 0))
        ? num(ord.discount)
        : num(prev.discount);

      const rawTotal = ord.total != null ? num(ord.total) : null;
      const prevTotal = num(prev.total);
      let total = prevTotal;
      if (auth && rawTotal != null) {
        total = rawTotal;
      } else if (rawTotal != null && (rawTotal > 0 || !(prevTotal > 0))) {
        total = rawTotal;
      }
      if (!(total > 0)) {
        const itemSum = calcItemSum(items);
        if (itemSum > 0) {
          total = Math.max(0, Math.round((itemSum + delivery_charge - discount) * 100) / 100);
        }
      }

      const rawPaid = ord.paid != null ? num(ord.paid) : null;
      const prevPaid = num(prev.paid);
      let paid = prevPaid;
      if (auth && rawPaid != null) {
        paid = rawPaid;
      } else if (rawPaid != null && (rawPaid > 0 || !(prevPaid > 0))) {
        paid = rawPaid;
      }
      const due = Math.max(0, Math.round((total - paid) * 100) / 100);
      const subtotal = (ord.subtotal != null && (auth || num(ord.subtotal) > 0))
        ? num(ord.subtotal)
        : (num(prev.subtotal) > 0 ? num(prev.subtotal) : (calcItemSum(items) || total));

      orderMap.set(key, {
        id: key,
        order_number: cleanStr(ord.order_number || prev.order_number || key.slice(0, 8), 60),
        customer_name: cleanStr(ord.customer_name || prev.customer_name, 120) || 'ग्राहक',
        phone: cleanPhone(ord.phone || prev.phone),
        email: cleanStr(ord.email || prev.email, 120),
        address_line: cleanStr(ord.address_line || prev.address_line, 240),
        city: cleanStr(ord.city || prev.city, 80),
        state: cleanStr(ord.state || prev.state, 80),
        pincode: cleanStr(ord.pincode || prev.pincode, 20),
        status: cleanStr(ord.status || prev.status || 'received', 40),
        payment_status: cleanStr(ord.payment_status || prev.payment_status, 40),
        payment_method: cleanStr(ord.payment_method || prev.payment_method, 40),
        payment_plan: cleanStr(ord.payment_plan || prev.payment_plan, 40),
        advance_amount: ord.advance_amount != null && (auth || num(ord.advance_amount) > 0) ? num(ord.advance_amount) : num(prev.advance_amount),
        subtotal,
        delivery_charge,
        discount,
        total,
        paid,
        due,
        invoice_number: cleanStr(ord.invoice_number || prev.invoice_number, 60),
        notes: cleanStr(ord.notes || prev.notes, 600),
        internal_notes: cleanStr(ord.internal_notes || prev.internal_notes, 1000),
        items,
        payments,
        created_at: ord.created_at || prev.created_at || '',
        order_date: String(ord.order_date || ord.created_at || prev.order_date || prev.created_at || todayIST()).slice(0, 10),
      });
    };
    for (const cc of Array.isArray(store.synced_customers) ? store.synced_customers : []) {
      for (const ord of Array.isArray(cc.orders) ? cc.orders : []) {
        if (!ord?.id) continue;
        putOrder({
          id: ord.id,
          order_number: ord.order_number,
          customer_name: cc.name,
          phone: cc.phone,
          total: ord.total,
          paid: ord.paid,
          due: ord.due,
          status: ord.status,
          items: ord.items,
          created_at: ord.created_at,
        });
      }
    }
    for (const wo of Array.isArray(rpcWorkshopOrders) ? rpcWorkshopOrders : []) {
      if (!wo?.id) continue;
      const items = (Array.isArray(wo.items) ? wo.items : []).map((it) => ({
        name: cleanStr(it.name || it.product_name, 120),
        qty: Math.max(1, Number(it.qty || it.quantity) || 1),
        rate: num(it.rate || it.unit_price),
        amount: num(it.amount || it.line_total),
        size: cleanStr(it.size || it.dims || it.selected_size, 60),
      })).filter((it) => it.name);
      putOrder({
        id: wo.id,
        order_number: wo.order_number,
        customer_name: wo.customer || wo.customer_name,
        phone: wo.phone,
        city: wo.city,
        status: wo.status,
        total: wo.total != null ? num(wo.total) : undefined,
        notes: wo.notes,
        items,
        created_at: wo.created_at,
      });
    }
    for (const mo of mirroredOrders) {
      if (!mo?.id) continue;
      putOrder({
        ...mo,
        items: (Array.isArray(mo.items) ? mo.items : []).map((it) => ({
          name: cleanStr(it.name || it.product_name, 120),
          qty: Math.max(1, Number(it.qty || it.quantity) || 1),
          rate: num(it.rate || it.unit_price),
          amount: num(it.amount || it.line_total),
          size: cleanStr(it.size || it.selected_size, 60),
        })).filter((it) => it.name),
        payments: Array.isArray(mo.payments) ? mo.payments : [],
        _authoritative: true,
      });
    }
    for (const o of Array.isArray(sbOrders) ? sbOrders : []) {
      const paid = (paidByOrder.get(o.id) || 0) + (rwRecoveredByOrder.get(o.id) || 0);
      const total = num(o.total);
      const due = Math.max(0, Math.round((total - paid) * 100) / 100);
      const items = (Array.isArray(o.order_items) ? o.order_items : []).map((it) => {
        const q = Math.max(1, Number(it.quantity) || 1);
        const rate = num(it.unit_price);
        const amount = it.line_total != null ? num(it.line_total) : Math.round(q * rate * 100) / 100;
        return {
          name: cleanStr(it.product_name, 120),
          qty: q,
          rate,
          amount,
          size: cleanStr(it.selected_size, 60),
        };
      }).filter((it) => it.name);
      putOrder({
        id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        phone: o.phone,
        email: o.email,
        address_line: o.address_line,
        city: o.city,
        state: o.state,
        pincode: o.pincode,
        status: o.status,
        payment_status: o.payment_status,
        payment_method: o.payment_method,
        payment_plan: o.payment_plan,
        advance_amount: o.advance_amount,
        subtotal: o.subtotal != null ? num(o.subtotal) : total,
        delivery_charge: num(o.delivery_charge),
        discount: num(o.discount),
        total,
        paid,
        due,
        invoice_number: invoiceByOrder.get(o.id) || '',
        notes: o.notes,
        internal_notes: o.internal_notes,
        items,
        payments: paymentsByOrder.get(o.id) || [],
        created_at: o.created_at,
        _authoritative: true,
      });
    }
    for (const lo of Array.isArray(store.orders) ? store.orders : []) {
      if (lo?.id) putOrder(lo);
    }
    for (const row of Array.isArray(sbRwOrdersDp) ? sbRwOrdersDp : []) {
      const title = String(row?.title || '');
      if (!title.startsWith('⚡RWO|')) continue;
      try {
        const parsed = JSON.parse(row.note || '{}');
        if (!parsed || typeof parsed !== 'object') continue;
        putOrder({
          ...parsed,
          id: `rwodp_${row.id}`,
          order_number: cleanStr(parsed.order_number || title.slice(5), 60),
          created_at: parsed.created_at || row.created_at || new Date().toISOString(),
          order_date: String(row.plan_date || parsed.order_date || todayIST()).slice(0, 10),
        });
      } catch { /* ignore malformed row */ }
    }
    const orders = [...orderMap.values()].sort((a, b) =>
      String(b.created_at || b.order_date).localeCompare(String(a.created_at || a.order_date))
    );
    const products = (Array.isArray(sbProducts) ? sbProducts : []).map((pr) => ({
      id: pr.id,
      name: cleanStr(pr.name, 140),
      category: cleanStr(pr.categories?.name || pr.category, 80),
      material: cleanStr(pr.material, 80),
    })).filter((pr) => pr.name);

    const enquiries = (Array.isArray(sbEnquiries) ? sbEnquiries : []).map((e) => ({
      id: e.id,
      name: cleanStr(e.name, 120),
      phone: cleanPhone(e.phone),
      furniture_type: cleanStr(e.furniture_type, 120),
      dimensions: cleanStr(e.dimensions, 120),
      material: cleanStr(e.material, 120),
      budget: cleanStr(e.budget, 80),
      requirements: cleanStr(e.requirements, 600),
      status: cleanStr(e.status || 'new', 30),
      created_at: e.created_at || '',
    }));

    return { workers, customers, creditors, projects, products, orders, enquiries, payment_settings, capital, gst_store };
  }

  async function syncApprovedToLegacySupabase(sub, token) {
    // Best-effort sync to existing Manager App tables (shop_cashbook, shop_attendance, shop_worker_payments)
    const headers = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    };
    const dt = sub.entry_date || todayIST();
    const p = sub.current_payload || {};
    const rows = [];
    const attRows = [];
    const wagePayRows = [];
    const ATT_STATUS_MAP = { present: 'present', half_day: 'half', absent: 'absent', leave: 'paid_leave' };

    if (sub.sub_type === 'money_received') {
      for (const s of p.sources || []) {
        if (num(s.amount) > 0) {
          rows.push({
            entry_date: dt,
            direction: 'in',
            category: s.source === 'furniture_sale' ? 'फ़र्नीचर बिक्री' : s.source === 'other_income' ? 'अन्य आमदनी' : 'ग्राहक से पैसा',
            amount: num(s.amount),
            mode: cleanMode(s.payment_mode) === 'mixed' ? 'cash' : cleanMode(s.payment_mode),
            party: cleanStr(s.customer_name || sub.submitted_by_name, 120),
            note: cleanStr(`[${sub.rw_code}] ${s.note || ''}`, 280),
          });
        }
      }
    } else if (sub.sub_type === 'customer_recovery' && num(p.received_today) > 0) {
      rows.push({
        entry_date: dt,
        direction: 'in',
        category: 'पुराना बकाया मिला',
        amount: num(p.received_today),
        mode: cleanMode(p.payment_mode) === 'mixed' ? 'cash' : cleanMode(p.payment_mode),
        party: cleanStr(p.customer_name, 120),
        note: cleanStr(`[${sub.rw_code}] Customer recovery`, 280),
      });
    } else if (sub.sub_type === 'daily_expenses') {
      for (const ex of p.expenses || []) {
        if (num(ex.amount) > 0) {
          const cat = CAT_MAP.get(ex.category_code);
          rows.push({
            entry_date: dt,
            direction: 'out',
            category: cat ? cat.hi : 'अन्य खर्च',
            amount: num(ex.amount),
            mode: cleanMode(ex.payment_mode) === 'mixed' ? 'cash' : cleanMode(ex.payment_mode),
            party: cleanStr(ex.paid_to || sub.submitted_by_name, 120),
            note: cleanStr(`[${sub.rw_code}] ${ex.description || ''}`, 280),
          });
        }
      }
    } else if (sub.sub_type === 'dues_paid' && num(p.amount_paid) > 0) {
      rows.push({
        entry_date: dt,
        direction: 'out',
        category: 'बकाया चुकाया',
        amount: num(p.amount_paid),
        mode: cleanMode(p.payment_mode) === 'mixed' ? 'cash' : cleanMode(p.payment_mode),
        party: cleanStr(p.creditor_name, 120),
        note: cleanStr(`[${sub.rw_code}] ${p.note || ''}`, 280),
      });
    } else if (sub.sub_type === 'attendance_wages') {
      for (const w of p.workers || []) {
        if (isUuid(w.worker_id)) {
          attRows.push({
            worker_id: w.worker_id,
            work_date: dt,
            status: ATT_STATUS_MAP[w.attendance_status] || 'present',
            overtime_hours: num(w.overtime_hours),
          });
        }
        if (num(w.paid_today) > 0) {
          const modeVal = cleanMode(w.payment_mode) === 'mixed' ? 'cash' : cleanMode(w.payment_mode);
          if (isUuid(w.worker_id)) {
            wagePayRows.push({
              worker_id: w.worker_id,
              amount: num(w.paid_today),
              kind: 'wage',
              mode: modeVal === 'bank' ? 'upi' : modeVal,
              paid_on: dt,
              note: cleanStr(`[${sub.rw_code}] ${w.attendance_status}`, 200),
            });
          }
          rows.push({
            entry_date: dt,
            direction: 'out',
            category: 'मज़दूरी',
            amount: num(w.paid_today),
            mode: modeVal,
            party: cleanStr(w.worker_name, 120),
            note: cleanStr(`[${sub.rw_code}] ${w.attendance_status}`, 280),
          });
        }
      }
    }

    const syncCalls = [];
    if (rows.length > 0) {
      syncCalls.push(
        fetch(`${SUPABASE_URL}/rest/v1/shop_cashbook`, {
          method: 'POST',
          headers,
          body: JSON.stringify(rows),
        })
      );
    }
    if (attRows.length > 0) {
      syncCalls.push(
        fetch(`${SUPABASE_URL}/rest/v1/shop_attendance?on_conflict=worker_id,work_date`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(attRows),
        })
      );
    }
    if (wagePayRows.length > 0) {
      syncCalls.push(
        fetch(`${SUPABASE_URL}/rest/v1/shop_worker_payments`, {
          method: 'POST',
          headers,
          body: JSON.stringify(wagePayRows),
        })
      );
    }
    if (syncCalls.length > 0) {
      try {
        await Promise.allSettled(syncCalls);
      } catch {
        // non-blocking legacy sync
      }
    }
  }

  function validateAndNormalizePayload(subType, rawPayload, workersList) {
    const p = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const workerById = new Map(workersList.map((w) => [w.id, w]));

    if (subType === 'money_received') {
      const rawSources = Array.isArray(p.sources) ? p.sources : [];
      const sources = rawSources
        .map((s) => ({
          source: ['customer_payment', 'furniture_sale', 'other_income'].includes(s.source) ? s.source : 'customer_payment',
          customer_name: cleanStr(s.customer_name, 120),
          customer_phone: cleanPhone(s.customer_phone),
          amount: num(s.amount),
          payment_mode: cleanMode(s.payment_mode),
          note: cleanStr(s.note, 260),
          order_id: cleanStr(s.order_id, 64) || null,
          project_id: cleanStr(s.project_id, 64) || null,
        }))
        .filter((s) => s.amount > 0);
      if (!sources.length) return { ok: false, error: 'कम से कम एक रक़म भरें · Enter at least one valid amount' };
      const total = Math.round(sources.reduce((sum, s) => sum + s.amount, 0) * 100) / 100;
      const modes = new Set(sources.map((s) => s.payment_mode));
      const mode = modes.size === 1 ? [...modes][0] : 'mixed';
      return {
        ok: true,
        entryGroup: 'money_in',
        totalAmount: total,
        paymentMode: mode,
        summaryTitle: sources.length === 1
          ? `${sources[0].customer_name || (sources[0].source === 'furniture_sale' ? 'फ़र्नीचर बिक्री' : sources[0].source === 'other_income' ? 'अन्य आमदनी' : 'ग्राहक से पैसा')}`
          : `${sources.length} स्रोतों से पैसा प्राप्त`,
        payload: { sources, note: cleanStr(p.note, 300) },
      };
    }

    if (subType === 'customer_recovery') {
      const custName = cleanStr(p.customer_name, 120);
      const received = num(p.received_today);
      const prev = num(p.previous_outstanding);
      if (!custName) return { ok: false, error: 'ग्राहक का नाम चुनें · Select or add customer name' };
      if (received <= 0) return { ok: false, error: 'आज मिली रक़म भरें · Enter amount received today' };
      const rem = Math.max(0, Math.round((prev - received) * 100) / 100);
      return {
        ok: true,
        entryGroup: 'money_in',
        totalAmount: received,
        paymentMode: cleanMode(p.payment_mode),
        summaryTitle: `बकाया वसूली · ${custName}`,
        payload: {
          customer_id: cleanStr(p.customer_id, 80) || null,
          customer_name: custName,
          customer_phone: cleanPhone(p.customer_phone),
          order_id: cleanStr(p.order_id, 64) || null,
          order_label: cleanStr(p.order_label, 120),
          project_id: cleanStr(p.project_id, 64) || null,
          previous_outstanding: prev,
          received_today: received,
          remaining_outstanding: rem,
          payment_mode: cleanMode(p.payment_mode),
          note: cleanStr(p.note, 300),
        },
      };
    }

    if (subType === 'attendance_wages') {
      const rawWorkers = Array.isArray(p.workers) ? p.workers : [];
      const workers = rawWorkers
        .map((w) => {
          const master = workerById.get(w.worker_id);
          // Workers CANNOT alter approved daily wage rates — always enforce master daily_wage when known!
          const officialRate = master ? num(master.daily_wage) : num(w.daily_wage);
          const st = ['present', 'absent', 'half_day', 'leave'].includes(w.attendance_status) ? w.attendance_status : 'present';
          const otHrs = num(w.overtime_hours);
          const otPay = num(w.overtime_pay);
          const earned = computeWageEarned(officialRate, st, otPay);
          const paid = num(w.paid_today);
          return {
            worker_id: cleanStr(w.worker_id, 80),
            worker_name: master ? master.name : cleanStr(w.worker_name, 120),
            attendance_status: st,
            daily_wage: officialRate,
            overtime_hours: otHrs,
            overtime_pay: otPay,
            wage_earned: earned,
            paid_today: paid,
            remaining_payable: Math.round((earned - paid) * 100) / 100,
            payment_mode: cleanMode(w.payment_mode),
            note: cleanStr(w.note, 200),
          };
        })
        .filter((w) => w.worker_name);
      if (!workers.length) return { ok: false, error: 'कम से कम एक कारीगर की हाजिरी चुनें · Select at least one worker' };
      const totalEarned = Math.round(workers.reduce((s, w) => s + w.wage_earned, 0) * 100) / 100;
      const totalPaid = Math.round(workers.reduce((s, w) => s + w.paid_today, 0) * 100) / 100;
      const totalRem = Math.round((totalEarned - totalPaid) * 100) / 100;
      const modes = new Set(workers.filter((w) => w.paid_today > 0).map((w) => w.payment_mode));
      return {
        ok: true,
        entryGroup: 'money_out',
        totalAmount: totalPaid,
        paymentMode: modes.size === 1 ? [...modes][0] : (modes.size > 1 ? 'mixed' : 'cash'),
        summaryTitle: `हाजिरी व मजदूरी (${workers.length} कारीगर)`,
        payload: {
          workers,
          total_wages_payable: totalEarned,
          total_wages_paid: totalPaid,
          remaining_wages: totalRem,
          note: cleanStr(p.note, 300),
        },
      };
    }

    if (subType === 'daily_expenses') {
      const rawExp = Array.isArray(p.expenses) ? p.expenses : [];
      const expenses = rawExp
        .map((e) => {
          const cat = CAT_MAP.get(e.category_code) || CAT_MAP.get('other_expenses');
          const subObj = cat.subItems.find((si) => si.code === e.sub_item_code);
          return {
            category_code: cat.code,
            category_hi: cat.hi,
            category_en: cat.en,
            is_household: cat.isHousehold,
            sub_item_code: subObj ? subObj.code : cleanStr(e.sub_item_code, 60) || null,
            sub_item_label: subObj ? `${subObj.hi} (${subObj.en})` : cleanStr(e.sub_item_label, 80),
            description: cleanStr(e.description, 240),
            amount: num(e.amount),
            payment_mode: cleanMode(e.payment_mode),
            paid_to: cleanStr(e.paid_to, 120),
            order_id: cleanStr(e.order_id, 64) || null,
            project_id: cleanStr(e.project_id, 64) || null,
            customer_project_label: cleanStr(e.customer_project_label, 120),
          };
        })
        .filter((e) => e.amount > 0);
      if (!expenses.length) return { ok: false, error: 'कम से कम एक खर्च भरें · Add at least one expense' };
      const total = Math.round(expenses.reduce((s, e) => s + e.amount, 0) * 100) / 100;
      const modes = new Set(expenses.map((e) => e.payment_mode));
      return {
        ok: true,
        entryGroup: 'money_out',
        totalAmount: total,
        paymentMode: modes.size === 1 ? [...modes][0] : 'mixed',
        summaryTitle: expenses.length === 1
          ? `${expenses[0].category_hi}${expenses[0].sub_item_label ? ' · ' + expenses[0].sub_item_label : ''}`
          : `${expenses.length} खर्च (${expenses[0].category_hi} आदि)`,
        payload: { expenses, note: cleanStr(p.note, 300) },
      };
    }

    if (subType === 'dues_paid') {
      const credName = cleanStr(p.creditor_name, 120);
      const paid = num(p.amount_paid);
      const prev = num(p.previous_outstanding);
      if (!credName) return { ok: false, error: 'सप्लायर / व्यक्ति का नाम चुनें · Select creditor/supplier' };
      if (paid <= 0) return { ok: false, error: 'चुकाई गई रक़म भरें · Enter amount paid today' };
      const rem = Math.max(0, Math.round((prev - paid) * 100) / 100);
      const lType = ['supplier', 'material_supplier', 'vehicle_rent', 'carpenter_arrears', 'borrowed_money', 'other'].includes(p.liability_type)
        ? p.liability_type
        : 'supplier';
      return {
        ok: true,
        entryGroup: 'money_out',
        totalAmount: paid,
        paymentMode: cleanMode(p.payment_mode),
        summaryTitle: `बकाया भुगतान · ${credName}`,
        payload: {
          liability_type: lType,
          creditor_id: cleanStr(p.creditor_id, 80) || null,
          worker_id: cleanStr(p.worker_id, 80) || null,
          creditor_name: credName,
          previous_outstanding: prev,
          amount_paid: paid,
          remaining_outstanding: rem,
          payment_mode: cleanMode(p.payment_mode),
          note: cleanStr(p.note, 300),
        },
      };
    }

    return { ok: false, error: 'Invalid submission type' };
  }

  function computeManagerKpis(store, lookups) {
    const today = todayIST();
    const monthPrefix = today.slice(0, 7);

    let todayIn = 0;
    let todayOut = 0;
    let monthExpenses = 0;
    let monthHomeExpenses = 0;
    let monthRevenue = 0;

    for (const l of store.ledgers) {
      const amt = num(l.amount);
      if (l.ledger_name === 'cash_inflow' && l.entry_date === today) todayIn += amt;
      if (l.ledger_name === 'cash_outflow' && l.entry_date === today) todayOut += amt;
      if (l.entry_date?.startsWith(monthPrefix)) {
        if (l.ledger_name === 'cash_outflow' && l.is_fresh_expense && !l.is_household) monthExpenses += amt;
        if (l.ledger_name === 'home_expenses') monthHomeExpenses += amt;
        if (l.ledger_name === 'cash_inflow' && l.is_new_revenue) monthRevenue += amt;
      }
    }

    const pendingCount = store.submissions.filter((s) => s.status === 'pending').length;
    const correctionCount = store.submissions.filter((s) => s.status === 'correction_requested').length;
    const totalCustomerDues = lookups.customers.reduce((s, c) => s + num(c.outstanding), 0);
    const totalSupplierDues = lookups.creditors.reduce((s, c) => s + num(c.remaining_due), 0);

    // Carpenter wage payables from approved carpenter_wages ledger
    let wagePayables = 0;
    for (const l of store.ledgers) {
      if (l.ledger_name === 'carpenter_wages') {
        wagePayables += Number(l.metadata?.remaining_payable || 0);
      }
    }
    wagePayables = Math.max(0, Math.round(wagePayables * 100) / 100);

    return {
      today_date: today,
      today_money_in: Math.round(todayIn * 100) / 100,
      today_money_out: Math.round(todayOut * 100) / 100,
      today_net_cash: Math.round((todayIn - todayOut) * 100) / 100,
      pending_approvals: pendingCount,
      correction_requests: correctionCount,
      total_customer_dues: Math.round(totalCustomerDues * 100) / 100,
      total_supplier_dues: Math.round(totalSupplierDues * 100) / 100,
      carpenter_wage_payables: wagePayables,
      monthly_business_expenses: Math.round(monthExpenses * 100) / 100,
      monthly_home_expenses: Math.round(monthHomeExpenses * 100) / 100,
      monthly_revenue: Math.round(monthRevenue * 100) / 100,
    };
  }

  // 1. Receipt Photo Upload (Authenticated team members, strictly confined to /uploads/receipts/)
  app.post('/api/rw/receipt', express.raw({ type: '*/*', limit: '11mb' }), async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    try {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ ok: false, error: 'Empty receipt file' });
      }
      if (req.body.length > 10 * 1024 * 1024) {
        return res.status(413).json({ ok: false, error: 'रसीद फ़ोटो 10 MB से कम होनी चाहिए · Max 10 MB' });
      }
      const rawName = cleanStr(req.headers['x-file-name'] || 'receipt.jpg', 100);
      const rawExt = (rawName.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const rawMime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const mime = ALLOWED_RECEIPT_MIME.has(rawMime) ? rawMime : (EXT_TO_RECEIPT_MIME.get(rawExt) || '');
      const ext = ALLOWED_RECEIPT_MIME.get(mime);
      if (!ext) {
        return res.status(415).json({ ok: false, error: 'केवल JPG, PNG या WebP फ़ोटो अपलोड करें · Image files only' });
      }

      const fileName = `rw-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      await fs.mkdir(RECEIPT_UPLOAD_DIR, { recursive: true });
      const resolved = path.resolve(RECEIPT_UPLOAD_DIR, fileName);
      if (!resolved.startsWith(path.resolve(RECEIPT_UPLOAD_DIR) + path.sep)) {
        return res.status(400).json({ ok: false, error: 'Invalid filename' });
      }
      await fs.writeFile(resolved, req.body);
      return res.json({ ok: true, url: `/uploads/receipts/${fileName}`, size: req.body.length, mime });
    } catch (err) {
      console.error('RW receipt upload error:', err);
      return res.status(500).json({ ok: false, error: 'Receipt upload failed' });
    }
  });

  // 2. Role-Scoped Bootstrap Endpoint
  app.get('/api/rw/bootstrap', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    let store = await loadStore();
    store = await hydrateFromSupabaseIfEmpty(store, auth.user.token);
    const lookups = await fetchSupabaseLookups(auth.user.token, store, auth.user.isManager || auth.user.canViewAnalytics);

    const { user } = auth;
    const myNotifications = store.notifications
      .filter((n) => n.user_id === user.id || (user.isManager && n.for_manager))
      .slice(-30)
      .reverse();

    if (!user.isManager) {
      // Carpenter view: STRICTLY scoped to own submissions; NO access to other workers or business ledgers
      const mySubmissions = store.submissions
        .filter((s) => s.submitted_by === user.id)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

      // Return today's already-submitted worker attendance keys so UI can warn immediately
      const attendanceTaken = [];
      for (const s of store.submissions) {
        if (s.sub_type === 'attendance_wages' && s.status !== 'rejected') {
          for (const w of s.current_payload?.workers || []) {
            attendanceTaken.push({ date: s.entry_date, worker_id: w.worker_id, worker_name: w.worker_name, status: s.status });
          }
        }
      }

      return res.json({
        ok: true,
        user: { id: user.id, email: user.email, name: user.name, role: user.role, isManager: false, canViewAnalytics: true, isAdmin: false },
        today: todayIST(),
        categories: RW_CATEGORIES,
        workers: lookups.workers.filter((w) => w.active),
        customers: lookups.customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone, outstanding: c.outstanding, orders: c.orders })),
        creditors: lookups.creditors.map((c) => ({ id: c.id, name: c.name, creditor_type: c.creditor_type, remaining_due: c.remaining_due })),
        projects: lookups.projects.map((p) => ({
          id: p.id,
          project_code: p.project_code,
          order_id: p.order_id || '',
          order_number: p.order_number || '',
          customer_name: p.customer_name,
          project_name: p.project_name,
          status: p.status || '',
          approved_order_value: num(p.approved_order_value),
        })),
        products: lookups.products || [],
        orders: lookups.orders || [],
        enquiries: lookups.enquiries || [],
        submissions: mySubmissions,
        ledgers: store.ledgers,
        kpis: computeManagerKpis(store, lookups),
        attendance_taken: attendanceTaken,
        notifications: myNotifications,
        payment_settings: lookups.payment_settings,
        capital: lookups.capital || null,
        gst_store: lookups.gst_store || null,
        daily_plans: [...(store.daily_plans || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 150),
        work_logs: [...(store.work_logs || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 300),
      });
    }

    // Manager / Admin view: full control center
    const allSubmissions = [...store.submissions].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const attendanceTaken = [];
    for (const s of store.submissions) {
      if (s.sub_type === 'attendance_wages' && s.status !== 'rejected') {
        for (const w of s.current_payload?.workers || []) {
          attendanceTaken.push({ date: s.entry_date, worker_id: w.worker_id, worker_name: w.worker_name, status: s.status });
        }
      }
    }

    return res.json({
      ok: true,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, isManager: true, isAdmin: user.isAdmin },
      today: todayIST(),
      categories: RW_CATEGORIES,
      workers: lookups.workers,
      customers: lookups.customers,
      creditors: lookups.creditors,
      projects: lookups.projects,
      products: lookups.products || [],
      orders: lookups.orders || [],
      enquiries: lookups.enquiries || [],
      submissions: allSubmissions,
      ledgers: store.ledgers,
      audit_logs: [...store.audit_logs].reverse().slice(0, 300),
      kpis: computeManagerKpis(store, lookups),
      attendance_taken: attendanceTaken,
      notifications: myNotifications,
      payment_settings: lookups.payment_settings,
      capital: lookups.capital || null,
      gst_store: lookups.gst_store || null,
      daily_plans: [...(store.daily_plans || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 150),
      work_logs: [...(store.work_logs || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 300),
    });
  });

  // 3. Create Submission (ALWAYS Pending Approval — Never Direct Ledger Write)
  app.post('/api/rw/submissions', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const store = await loadStore();
    const lookups = await fetchSupabaseLookups(auth.user.token, store, auth.user.isManager);
    const body = req.body || {};
    const subType = cleanStr(body.sub_type, 40);
    const entryDate = cleanDate(body.entry_date);

    const validated = validateAndNormalizePayload(subType, body.payload, lookups.workers);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });

    const clientKey = cleanStr(body.client_key, 64);
    const existingId = cleanStr(body.existing_id, 80);
    const isAutosave = Boolean(body.autosave);

    // Idempotent Auto-Save / Manual Save upsert: update existing pending submission in-place (zero duplicates!)
    const existingPending = (existingId || clientKey)
      ? store.submissions.find(
          (s) =>
            s.status === 'pending' &&
            s.submitted_by === auth.user.id &&
            ((existingId && s.id === existingId) || (clientKey && s.client_key === clientKey))
        )
      : null;

    if (existingPending) {
      const nowIso = new Date().toISOString();
      existingPending.entry_date = entryDate;
      existingPending.total_amount = validated.totalAmount;
      existingPending.payment_mode = validated.paymentMode;
      existingPending.summary_title = validated.summaryTitle;
      existingPending.notes = cleanStr(body.notes || validated.payload.note, 400);
      existingPending.voice_note = cleanStr(body.voice_note ?? existingPending.voice_note, 600);
      if (Array.isArray(body.attachments)) existingPending.attachments = cleanAttachments(body.attachments);
      existingPending.current_payload = structuredClone(validated.payload);
      existingPending.autosaved = isAutosave;
      existingPending.updated_at = nowIso;
      await saveStore(store, auth.user.isManager ? auth.user.token : null);
      return res.status(200).json({ ok: true, submission: existingPending, updated: true });
    }

    // Prevent duplicate attendance for same worker and date UNLESS user explicitly adds an additional payment/entry
    if (subType === 'attendance_wages' && !body.allow_additional) {
      const existingOnDate = new Set();
      for (const s of store.submissions) {
        if (s.sub_type === 'attendance_wages' && s.entry_date === entryDate && s.status !== 'rejected') {
          for (const w of s.current_payload?.workers || []) {
            existingOnDate.add((w.worker_id || w.worker_name || '').toLowerCase());
          }
        }
      }
      const dupWorkers = validated.payload.workers.filter((w) =>
        existingOnDate.has((w.worker_id || w.worker_name || '').toLowerCase())
      );
      if (dupWorkers.length > 0) {
        return res.status(409).json({
          ok: false,
          code: 'DUPLICATE_ATTENDANCE',
          error: `इन कारीगरों की ${entryDate} की हाजिरी पहले ही दर्ज है: ${dupWorkers.map((w) => w.worker_name).join(', ')} · Duplicate attendance blocked`,
        });
      }
    }

    // Soft duplicate warning check (same submitter, date, sub_type, totalAmount within 30 min)
    if (!body.confirm_duplicate && !isAutosave) {
      const thirtyMinAgo = Date.now() - 30 * 60 * 1000;
      const dup = store.submissions.find(
        (s) =>
          s.submitted_by === auth.user.id &&
          s.sub_type === subType &&
          s.entry_date === entryDate &&
          s.status !== 'rejected' &&
          Math.abs(num(s.total_amount) - validated.totalAmount) < 0.01 &&
          new Date(s.created_at).getTime() >= thirtyMinAgo
      );
      if (dup) {
        return res.status(409).json({
          ok: false,
          code: 'POSSIBLE_DUPLICATE',
          existing_code: dup.rw_code,
          error: `ऐसी ही एंट्री (${dup.rw_code}, ₹${dup.total_amount}) अभी कुछ देर पहले भेजी गई थी। क्या फिर भी भेजना है? · Similar entry already submitted`,
        });
      }
    }

    store.seq = (store.seq || 0) + 1;
    const yr = entryDate.slice(0, 4);
    const rwCode = `RW-${yr}-${String(store.seq).padStart(5, '0')}`;
    const nowIso = new Date().toISOString();

    const submission = {
      id: crypto.randomUUID(),
      client_key: clientKey || null,
      autosaved: isAutosave,
      rw_code: rwCode,
      entry_group: validated.entryGroup,
      sub_type: subType,
      status: 'pending', // STRICT: ALWAYS pending — never directly approved!
      entry_date: entryDate,
      total_amount: validated.totalAmount,
      payment_mode: validated.paymentMode,
      summary_title: validated.summaryTitle,
      notes: cleanStr(body.notes || validated.payload.note, 400),
      voice_note: cleanStr(body.voice_note, 600),
      attachments: cleanAttachments(body.attachments),
      original_payload: structuredClone(validated.payload), // IMMUTABLE
      current_payload: structuredClone(validated.payload),
      revision_count: 1,
      submitted_by: auth.user.id,
      submitted_by_email: auth.user.email,
      submitted_by_name: cleanStr(body.submitted_by_name || auth.user.name, 100),
      reviewed_by: null,
      reviewed_by_email: null,
      reviewed_at: null,
      review_reason: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    store.submissions.push(submission);
    store.audit_logs.push({
      id: crypto.randomUUID(),
      submission_id: submission.id,
      rw_code: rwCode,
      action: 'submitted',
      previous_status: null,
      new_status: 'pending',
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      actor_name: submission.submitted_by_name,
      actor_role: auth.user.role,
      reason: null,
      payload_snapshot: structuredClone(validated.payload),
      created_at: nowIso,
    });
    store.notifications.push({
      id: crypto.randomUUID(),
      for_manager: true,
      user_id: null,
      rw_code: rwCode,
      type: 'new_submission',
      message_hi: `${submission.submitted_by_name} ने नई एंट्री (${rwCode} · ₹${submission.total_amount}) मंज़ूरी के लिए भेजी।`,
      message_en: `${submission.submitted_by_name} submitted ${rwCode} (₹${submission.total_amount}) for approval.`,
      created_at: nowIso,
    });

    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.status(201).json({ ok: true, submission });
  });

  // 4. Resubmit After Correction Request (Owner of submission ONLY; preserves original_payload!)
  app.patch('/api/rw/submissions/:id/resubmit', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const store = await loadStore();
    const sub = store.submissions.find((s) => s.id === req.params.id);
    if (!sub) return res.status(404).json({ ok: false, error: 'Entry not found' });

    if (sub.submitted_by !== auth.user.id && !auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'आप केवल अपनी एंट्री सुधार सकते हैं · Not your submission' });
    }
    if (sub.status !== 'correction_requested') {
      return res.status(400).json({ ok: false, error: 'केवल सुधार माँगी गई एंट्री ही दोबारा भेजी जा सकती है · Only correction_requested entries can be resubmitted' });
    }

    const lookups = await fetchSupabaseLookups(auth.user.token, store, auth.user.isManager);
    const body = req.body || {};
    const validated = validateAndNormalizePayload(sub.sub_type, body.payload, lookups.workers);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });

    const nowIso = new Date().toISOString();
    const prevStatus = sub.status;
    sub.entry_date = cleanDate(body.entry_date || sub.entry_date);
    sub.total_amount = validated.totalAmount;
    sub.payment_mode = validated.paymentMode;
    sub.summary_title = validated.summaryTitle;
    sub.notes = cleanStr(body.notes ?? sub.notes, 400);
    sub.voice_note = cleanStr(body.voice_note ?? sub.voice_note, 600);
    if (Array.isArray(body.attachments)) sub.attachments = cleanAttachments(body.attachments);
    // CRITICAL: original_payload is NEVER modified; only current_payload updates
    sub.current_payload = structuredClone(validated.payload);
    sub.revision_count = (sub.revision_count || 1) + 1;
    sub.status = 'pending';
    sub.updated_at = nowIso;

    store.audit_logs.push({
      id: crypto.randomUUID(),
      submission_id: sub.id,
      rw_code: sub.rw_code,
      action: 'resubmitted',
      previous_status: prevStatus,
      new_status: 'pending',
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      actor_name: auth.user.name,
      actor_role: auth.user.role,
      reason: cleanStr(body.resubmit_note || 'Worker submitted corrected entry', 300),
      payload_snapshot: structuredClone(validated.payload),
      created_at: nowIso,
    });
    store.notifications.push({
      id: crypto.randomUUID(),
      for_manager: true,
      user_id: null,
      rw_code: sub.rw_code,
      type: 'resubmitted',
      message_hi: `${sub.submitted_by_name} ने ${sub.rw_code} में सुधार करके फिर से भेजा (Rev #${sub.revision_count})।`,
      message_en: `${sub.submitted_by_name} resubmitted corrected entry ${sub.rw_code} (Rev #${sub.revision_count}).`,
      created_at: nowIso,
    });

    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.json({ ok: true, submission: sub });
  });

  // 5. Manager Approval / Rejection / Correction Request (STRICTLY Manager or Admin — 403 for Carpenters!)
  app.post('/api/rw/submissions/:id/review', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.isManager) {
      return res.status(403).json({
        ok: false,
        error: 'केवल मैनेजर या एडमिन एंट्री मंज़ूर/अस्वीकृत कर सकते हैं · Manager or Admin role required',
      });
    }

    const store = await loadStore();
    const sub = store.submissions.find((s) => s.id === req.params.id);
    if (!sub) return res.status(404).json({ ok: false, error: 'Submission not found' });

    const action = cleanStr(req.body?.action, 30);
    const reason = cleanStr(req.body?.reason, 400);
    if (!['approve', 'reject', 'request_correction'].includes(action)) {
      return res.status(400).json({ ok: false, error: 'Invalid review action' });
    }
    if ((action === 'reject' || action === 'request_correction') && !reason) {
      return res.status(400).json({ ok: false, error: 'कारण लिखना ज़रूरी है · Reason is required' });
    }
    if (sub.status === 'approved') {
      return res.status(400).json({ ok: false, error: 'यह एंट्री पहले से मंज़ूर है · Already approved' });
    }
    if (sub.status === 'rejected') {
      return res.status(400).json({ ok: false, error: 'यह एंट्री अस्वीकृत हो चुकी है · Already rejected' });
    }

    const prevStatus = sub.status;
    const nowIso = new Date().toISOString();

    // Optional manager inline edit of amount/note while approving
    if (action === 'approve') {
      if (req.body?.edited_amount !== undefined && req.body?.edited_amount !== null && req.body?.edited_amount !== '') {
        const nextAmt = num(req.body.edited_amount);
        if (nextAmt >= 0) {
          sub.total_amount = nextAmt;
          const cp = sub.current_payload || {};
          if (sub.sub_type === 'daily_expenses' && Array.isArray(cp.expenses) && cp.expenses.length === 1) {
            cp.expenses[0].amount = nextAmt;
          } else if (sub.sub_type === 'money_received' && Array.isArray(cp.sources) && cp.sources.length === 1) {
            cp.sources[0].amount = nextAmt;
          } else if (sub.sub_type === 'customer_recovery') {
            cp.received_today = nextAmt;
          } else if (sub.sub_type === 'dues_paid') {
            cp.amount_paid = nextAmt;
          } else if (sub.sub_type === 'attendance_wages' && Array.isArray(cp.workers) && cp.workers.length === 1) {
            cp.workers[0].paid_today = nextAmt;
          }
        }
      }
      if (req.body?.edited_note !== undefined && req.body?.edited_note !== null) {
        sub.notes = cleanStr(req.body.edited_note, 400);
        if (sub.current_payload && typeof sub.current_payload === 'object') {
          sub.current_payload.note = sub.notes;
        }
      }
    }

    sub.status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'correction_requested';
    sub.reviewed_by = auth.user.id;
    sub.reviewed_by_email = auth.user.email;
    sub.reviewed_at = nowIso;
    sub.review_reason = reason || null;
    sub.updated_at = nowIso;

    if (action === 'approve') {
      postApprovedLedgers(store, sub, auth.user);
      await syncApprovedToLegacySupabase(sub, auth.user.token);
    }

    store.audit_logs.push({
      id: crypto.randomUUID(),
      submission_id: sub.id,
      rw_code: sub.rw_code,
      action: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'correction_requested',
      previous_status: prevStatus,
      new_status: sub.status,
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      actor_name: auth.user.name,
      actor_role: auth.user.role,
      reason: reason || null,
      payload_snapshot: structuredClone(sub.current_payload),
      created_at: nowIso,
    });

    const msgMap = {
      approve: {
        hi: `आपकी एंट्री ${sub.rw_code} (₹${sub.total_amount}) मैनेजर ने मंज़ूर कर दी है ✅`,
        en: `Your entry ${sub.rw_code} (₹${sub.total_amount}) was approved.`,
      },
      reject: {
        hi: `एंट्री ${sub.rw_code} अस्वीकृत की गई: ${reason}`,
        en: `Entry ${sub.rw_code} was rejected: ${reason}`,
      },
      request_correction: {
        hi: `एंट्री ${sub.rw_code} में सुधार माँगा गया है: ${reason}`,
        en: `Correction requested for ${sub.rw_code}: ${reason}`,
      },
    };
    store.notifications.push({
      id: crypto.randomUUID(),
      for_manager: false,
      user_id: sub.submitted_by,
      rw_code: sub.rw_code,
      type: sub.status,
      message_hi: msgMap[action].hi,
      message_en: msgMap[action].en,
      created_at: nowIso,
    });

    await saveStore(store, auth.user.token);
    return res.json({ ok: true, submission: sub });
  });

  // 6. Admin-Only Exceptional Correction on Approved Record (Full Audit Trail Preserved)
  app.post('/api/rw/admin-correction/:id', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.isAdmin) {
      return res.status(403).json({ ok: false, error: 'केवल एडमिन (Owner) मंज़ूर रिकॉर्ड में सुधार कर सकते हैं · Admin only' });
    }

    const store = await loadStore();
    const sub = store.submissions.find((s) => s.id === req.params.id);
    if (!sub) return res.status(404).json({ ok: false, error: 'Submission not found' });

    const reason = cleanStr(req.body?.reason, 400);
    if (!reason) return res.status(400).json({ ok: false, error: 'सुधार का कारण अनिवार्य है · Mandatory audit reason required' });

    const lookups = await fetchSupabaseLookups(auth.user.token, store, auth.user.isManager);
    const validated = validateAndNormalizePayload(sub.sub_type, req.body?.payload, lookups.workers);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });

    const nowIso = new Date().toISOString();
    sub.entry_date = cleanDate(req.body?.entry_date || sub.entry_date);
    sub.total_amount = validated.totalAmount;
    sub.payment_mode = validated.paymentMode;
    sub.summary_title = validated.summaryTitle;
    sub.current_payload = structuredClone(validated.payload);
    sub.revision_count = (sub.revision_count || 1) + 1;
    sub.review_reason = `Admin adjustment: ${reason}`;
    sub.updated_at = nowIso;

    if (sub.status === 'approved') {
      postApprovedLedgers(store, sub, auth.user);
    }

    store.audit_logs.push({
      id: crypto.randomUUID(),
      submission_id: sub.id,
      rw_code: sub.rw_code,
      action: 'admin_override',
      previous_status: sub.status,
      new_status: sub.status,
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      actor_name: auth.user.name,
      actor_role: 'admin',
      reason,
      payload_snapshot: structuredClone(validated.payload),
      created_at: nowIso,
    });

    await saveStore(store, auth.user.token);
    return res.json({ ok: true, submission: sub });
  });

  // 7. Worker & Daily Wage Management (Manager / Admin ONLY — 403 for Carpenters!)
  app.post('/api/rw/workers', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'केवल मैनेजर कारीगर जोड़ सकते हैं · Manager only' });
    }

    const name = cleanStr(req.body?.name, 100);
    const phone = cleanPhone(req.body?.phone);
    const role = cleanStr(req.body?.role || 'कारीगर', 60);
    const dailyWage = num(req.body?.daily_wage);
    if (!name) return res.status(400).json({ ok: false, error: 'कारीगर का नाम लिखें · Enter worker name' });
    if (dailyWage <= 0) return res.status(400).json({ ok: false, error: 'रोज़ की मज़दूरी भरें · Enter daily wage' });

    const store = await loadStore();
    let workerId = crypto.randomUUID();

    // Try creating in Supabase shop_workers as well
    try {
      const sbRes = await fetch(`${SUPABASE_URL}/rest/v1/shop_workers`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${auth.user.token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ name, phone: phone || null, work_type: role, daily_wage: dailyWage, is_active: true }),
      });
      if (sbRes.ok) {
        const created = await sbRes.json();
        if (Array.isArray(created) && created[0]?.id) workerId = created[0].id;
      }
    } catch {
      // fallback to RW store
    }

    const worker = {
      id: workerId,
      name,
      phone,
      role,
      daily_wage: dailyWage,
      active: true,
      updated_at: new Date().toISOString(),
    };
    store.workers.push(worker);
    if (!Array.isArray(store.synced_workers)) store.synced_workers = [];
    const sIdx = store.synced_workers.findIndex((w) => w.id === workerId);
    if (sIdx >= 0) store.synced_workers[sIdx] = worker;
    else store.synced_workers.push(worker);
    await saveStore(store, auth.user.token);
    return res.status(201).json({ ok: true, worker });
  });

  app.patch('/api/rw/workers/:id', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'कारीगर की मज़दूरी केवल मैनेजर बदल सकते हैं · Manager only' });
    }

    const store = await loadStore();
    const id = req.params.id;
    const lookups = await fetchSupabaseLookups(auth.user.token, store, true);
    const existing = lookups.workers.find((w) => w.id === id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Worker not found' });

    const updated = {
      ...existing,
      name: req.body?.name !== undefined ? cleanStr(req.body.name, 100) || existing.name : existing.name,
      phone: req.body?.phone !== undefined ? cleanPhone(req.body.phone) : existing.phone,
      role: req.body?.role !== undefined ? cleanStr(req.body.role, 60) || existing.role : existing.role,
      daily_wage: req.body?.daily_wage !== undefined ? num(req.body.daily_wage) : existing.daily_wage,
      active: req.body?.active !== undefined ? Boolean(req.body.active) : existing.active,
      updated_at: new Date().toISOString(),
    };

    const idx = store.workers.findIndex((w) => w.id === id);
    if (idx >= 0) store.workers[idx] = updated;
    else store.workers.push(updated);
    if (!Array.isArray(store.synced_workers)) store.synced_workers = [];
    const sIdx = store.synced_workers.findIndex((w) => w.id === id);
    if (sIdx >= 0) store.synced_workers[sIdx] = updated;
    else store.synced_workers.push(updated);

    try {
      await fetch(`${SUPABASE_URL}/rest/v1/shop_workers?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${auth.user.token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          name: updated.name,
          phone: updated.phone || null,
          work_type: updated.role,
          daily_wage: updated.daily_wage,
          is_active: updated.active,
        }),
      });
    } catch {
      // ignore
    }

    await saveStore(store, auth.user.token);
    return res.json({ ok: true, worker: updated });
  });

  // 7b. Manager App -> RUDRA WORKS Master Sync (Manager / Admin ONLY — 403 for Carpenters)
  app.post('/api/rw/sync-master', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'केवल मैनेजर या एडमिन सिंक कर सकते हैं · Manager or Admin only' });
    }

    const store = await loadStore();
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let updatedCounts = { workers: 0, customers: 0, creditors: 0, projects: 0 };

    if (Array.isArray(body.workers)) {
      const cleaned = [];
      for (const w of body.workers.slice(0, 500)) {
        const id = cleanStr(w?.id, 80);
        const name = cleanStr(w?.name, 100);
        if (!id || !name) continue;
        cleaned.push({
          id,
          name,
          phone: cleanPhone(w?.phone),
          role: cleanWorkRole(w?.role || w?.work_type),
          daily_wage: num(w?.daily_wage),
          active: w?.active !== false && w?.is_active !== false,
        });
      }
      store.synced_workers = cleaned;
      // Keep store.workers aligned with authoritative Supabase shop_workers updates
      const syncedById = new Map(cleaned.map((w) => [w.id, w]));
      store.workers = store.workers.map((sw) => (syncedById.has(sw.id) ? { ...sw, ...syncedById.get(sw.id) } : sw));
      updatedCounts.workers = cleaned.length;
    }

    if (Array.isArray(body.customers)) {
      const cleaned = [];
      for (const c of body.customers.slice(0, 500)) {
        const name = cleanStr(c?.name, 120);
        if (!name) continue;
        cleaned.push({
          id: cleanStr(c?.id, 80) || `cust_${crypto.createHash('sha1').update(name.toLowerCase()).digest('hex').slice(0, 12)}`,
          name,
          phone: cleanPhone(c?.phone),
          outstanding: num(c?.outstanding),
          orders: Array.isArray(c?.orders) ? c.orders.slice(0, 20).map((o) => ({
            id: cleanStr(o?.id, 80),
            order_number: cleanStr(o?.order_number, 60),
            total: num(o?.total),
            paid: num(o?.paid),
            due: num(o?.due),
          })).filter((o) => o.id) : [],
        });
      }
      store.synced_customers = cleaned;
      updatedCounts.customers = cleaned.length;
    }

    if (Array.isArray(body.creditors)) {
      const cleaned = [];
      for (const c of body.creditors.slice(0, 500)) {
        const id = cleanStr(c?.id, 80);
        const name = cleanStr(c?.name, 120);
        if (!id || !name) continue;
        cleaned.push({
          id,
          name,
          phone: cleanPhone(c?.phone),
          creditor_type: 'supplier',
          opening_due: num(c?.opening_due),
          paid_total: num(c?.paid_total),
          remaining_due: num(c?.remaining_due),
          note: cleanStr(c?.note, 200),
        });
      }
      store.synced_creditors = cleaned;
      updatedCounts.creditors = cleaned.length;
    }

    if (Array.isArray(body.projects)) {
      const cleaned = [];
      for (const p of body.projects.slice(0, 300)) {
        const id = cleanStr(p?.id, 80);
        if (!id) continue;
        cleaned.push({
          id,
          project_code: cleanStr(p?.project_code, 60),
          order_id: p?.order_id ? cleanStr(p.order_id, 80) : null,
          order_number: cleanStr(p?.order_number, 60),
          customer_name: cleanStr(p?.customer_name, 120),
          project_name: cleanStr(p?.project_name, 160),
          status: cleanStr(p?.status, 40),
          approved_order_value: num(p?.approved_order_value),
        });
      }
      store.synced_projects = cleaned;
      updatedCounts.projects = cleaned.length;
    }

    store.synced_at = new Date().toISOString();
    await saveStore(store, auth.user.token);
    return res.json({ ok: true, synced: updatedCounts, synced_at: store.synced_at });
  });

  // 8. Inline Add Customer (during Money In / Recovery)
  app.post('/api/rw/customers', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const name = cleanStr(req.body?.name, 120);
    const phone = cleanPhone(req.body?.phone);
    const openingDue = num(req.body?.opening_due);
    if (!name) return res.status(400).json({ ok: false, error: 'ग्राहक का नाम लिखें · Enter customer name' });

    const store = await loadStore();
    const customer = {
      id: `rwc_${crypto.randomBytes(6).toString('hex')}`,
      name,
      phone,
      opening_due: openingDue,
      recovered_total: 0,
      outstanding: openingDue,
      orders: [],
      created_by: auth.user.id,
      created_at: new Date().toISOString(),
    };
    store.customers.push(customer);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.status(201).json({ ok: true, customer });
  });

  // 9. Inline Add Supplier / Creditor (during Dues Paid)
  app.post('/api/rw/creditors', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const name = cleanStr(req.body?.name, 120);
    const phone = cleanPhone(req.body?.phone);
    const openingDue = num(req.body?.opening_due);
    const cType = ['supplier', 'material_supplier', 'vehicle_rent', 'carpenter_arrears', 'borrowed_money', 'other'].includes(req.body?.creditor_type)
      ? req.body.creditor_type
      : 'supplier';
    if (!name) return res.status(400).json({ ok: false, error: 'सप्लायर / व्यक्ति का नाम लिखें · Enter name' });

    const store = await loadStore();
    const creditor = {
      id: `rwcr_${crypto.randomBytes(6).toString('hex')}`,
      name,
      phone,
      creditor_type: cType,
      opening_due: openingDue,
      paid_total: 0,
      remaining_due: openingDue,
      note: cleanStr(req.body?.note, 200),
      created_by: auth.user.id,
      created_at: new Date().toISOString(),
    };
    store.creditors.push(creditor);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.status(201).json({ ok: true, creditor });
  });

  // 10. Delete Submission (Owner can delete own pending/correction entry; Manager/Admin can delete any)
  app.delete('/api/rw/submissions/:id', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const store = await loadStore();
    const idx = store.submissions.findIndex((s) => s.id === req.params.id);
    if (idx < 0) return res.status(404).json({ ok: false, error: 'एंट्री नहीं मिली · Entry not found' });
    const sub = store.submissions[idx];

    if (sub.submitted_by !== auth.user.id && !auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'आप केवल अपनी एंट्री हटा सकते हैं · Not your submission' });
    }
    if (sub.status === 'approved' && !auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'मंज़ूर हो चुकी एंट्री केवल मैनेजर हटा सकते हैं · Approved entry requires manager' });
    }

    store.submissions.splice(idx, 1);
    store.ledgers = store.ledgers.filter((l) => l.submission_id !== sub.id);
    store.audit_logs.push({
      id: crypto.randomUUID(),
      submission_id: sub.id,
      rw_code: sub.rw_code,
      action: 'deleted',
      previous_status: sub.status,
      new_status: 'deleted',
      actor_id: auth.user.id,
      actor_email: auth.user.email,
      actor_name: auth.user.name,
      actor_role: auth.user.role,
      reason: cleanStr(req.body?.reason || 'Deleted by user', 200),
      payload_snapshot: structuredClone(sub.current_payload),
      created_at: new Date().toISOString(),
    });

    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.json({ ok: true, deleted_id: sub.id });
  });

  // 11. Today's Plan & Notes (Home Screen)
  app.post('/api/rw/daily-plans', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const entryDate = cleanDate(req.body?.entry_date);
    const planText = cleanStr(req.body?.plan_text, 600);
    const noteText = cleanStr(req.body?.note_text, 600);
    if (!planText && !noteText) {
      return res.status(400).json({ ok: false, error: 'कृपया आज का प्लान या नोट लिखें · Please write a plan or note' });
    }

    const store = await loadStore();
    if (!Array.isArray(store.daily_plans)) store.daily_plans = [];
    const existingId = cleanStr(req.body?.existing_id, 80);
    const clientKey = cleanStr(req.body?.client_key, 64);
    const existing = (existingId || clientKey)
      ? store.daily_plans.find(
          (p) =>
            p.created_by === auth.user.id &&
            ((existingId && p.id === existingId) || (clientKey && p.client_key === clientKey))
        )
      : null;
    if (existing) {
      existing.entry_date = entryDate;
      existing.plan_text = planText;
      existing.note_text = noteText;
      existing.updated_at = new Date().toISOString();
      await saveStore(store, auth.user.isManager ? auth.user.token : null);
      return res.status(200).json({ ok: true, item: existing, plan: existing, updated: true });
    }
    const item = {
      id: `rwp_${crypto.randomBytes(6).toString('hex')}`,
      client_key: clientKey || null,
      entry_date: entryDate,
      plan_text: planText,
      note_text: noteText,
      created_by: auth.user.id,
      created_by_name: auth.user.name,
      created_at: new Date().toISOString(),
    };
    store.daily_plans.push(item);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.status(201).json({ ok: true, item, plan: item });
  });

  app.delete('/api/rw/daily-plans/:id', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const store = await loadStore();
    if (!Array.isArray(store.daily_plans)) store.daily_plans = [];
    const idx = store.daily_plans.findIndex((p) => p.id === req.params.id);
    if (idx < 0) return res.status(404).json({ ok: false, error: 'Not found' });
    if (store.daily_plans[idx].created_by !== auth.user.id && !auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'अनुमति नहीं · Not allowed' });
    }
    store.daily_plans.splice(idx, 1);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.json({ ok: true });
  });

  // 12. Work Done Today (with Employee Names)
  app.post('/api/rw/work-logs', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const entryDate = cleanDate(req.body?.entry_date);
    const workDone = cleanStr(req.body?.work_done, 500);
    const projectLabel = cleanStr(req.body?.project_label, 140);
    const rawIds = Array.isArray(req.body?.worker_ids) ? req.body.worker_ids : [];
    const rawNames = Array.isArray(req.body?.worker_names) ? req.body.worker_names : [];
    const workerIds = rawIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 20);
    const workerNames = rawNames.map((x) => cleanStr(x, 100)).filter(Boolean).slice(0, 20);

    if (!workerNames.length) {
      return res.status(400).json({ ok: false, error: 'कृपया कारीगर का नाम चुनें · Select at least one employee' });
    }
    if (!workDone) {
      return res.status(400).json({ ok: false, error: 'आज क्या काम किया वह लिखें · Enter work done today' });
    }

    const store = await loadStore();
    if (!Array.isArray(store.work_logs)) store.work_logs = [];
    const existingId = cleanStr(req.body?.existing_id, 80);
    const clientKey = cleanStr(req.body?.client_key, 64);
    const existing = (existingId || clientKey)
      ? store.work_logs.find(
          (w) =>
            w.created_by === auth.user.id &&
            ((existingId && w.id === existingId) || (clientKey && w.client_key === clientKey))
        )
      : null;
    if (existing) {
      existing.entry_date = entryDate;
      existing.worker_ids = workerIds;
      existing.worker_names = workerNames;
      existing.work_done = workDone;
      existing.project_label = projectLabel;
      existing.updated_at = new Date().toISOString();
      await saveStore(store, auth.user.isManager ? auth.user.token : null);
      return res.status(200).json({ ok: true, item: existing, updated: true });
    }
    const item = {
      id: `rww_${crypto.randomBytes(6).toString('hex')}`,
      client_key: clientKey || null,
      entry_date: entryDate,
      worker_ids: workerIds,
      worker_names: workerNames,
      work_done: workDone,
      project_label: projectLabel,
      created_by: auth.user.id,
      created_by_name: auth.user.name,
      created_at: new Date().toISOString(),
    };
    store.work_logs.push(item);

    // Best-effort sync to Manager App daily_work_log when valid worker UUIDs exist
    const validUuids = workerIds.filter((id) => isUuid(id));
    if (!req.body?.autosave && validUuids.length > 0 && auth.user.isManager) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/daily_work_log`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${auth.user.token}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(
            validUuids.map((wid) => ({
              worker_id: wid,
              work_date: entryDate,
              work: projectLabel ? `[${projectLabel}] ${workDone}` : workDone,
            }))
          ),
        });
      } catch {
        // non-blocking
      }
    }

    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.status(201).json({ ok: true, item });
  });

  app.delete('/api/rw/work-logs/:id', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const store = await loadStore();
    if (!Array.isArray(store.work_logs)) store.work_logs = [];
    const idx = store.work_logs.findIndex((w) => w.id === req.params.id);
    if (idx < 0) return res.status(404).json({ ok: false, error: 'Not found' });
    if (store.work_logs[idx].created_by !== auth.user.id && !auth.user.isManager) {
      return res.status(403).json({ ok: false, error: 'अनुमति नहीं · Not allowed' });
    }
    store.work_logs.splice(idx, 1);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.json({ ok: true });
  });

  // 13. Create Order from RUDRA WORKS
  app.post('/api/rw/orders', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const body = req.body || {};
    const c = body.customer && typeof body.customer === 'object' ? body.customer : body;
    const custName = cleanStr(c.name || body.customer_name, 120);
    const phone = cleanPhone(c.phone || body.phone);
    const email = cleanStr(c.email || body.email, 120);
    const addressLine = cleanStr(c.address || body.address_line, 240);
    const city = cleanStr(c.city || body.city, 80) || 'Jaunpur';
    const orderDate = cleanDate(body.order_date);
    const notes = cleanStr(body.notes, 300);
    const status = cleanStr(body.status || 'confirmed', 40) || 'confirmed';
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems
      .map((it) => ({
        name: cleanStr(it.name || it.product_name, 160),
        qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        rate: Math.round(num(it.rate) * 100) / 100,
        size: cleanStr(it.size, 80),
      }))
      .filter((it) => it.name && it.rate >= 0);

    if (!custName) return res.status(400).json({ ok: false, error: 'ग्राहक का नाम लिखें' });
    if (!items.length) return res.status(400).json({ ok: false, error: 'कम से कम एक सामान और उसका दाम लिखें' });
    const subtotal = Math.round(items.reduce((s, it) => s + it.qty * it.rate, 0) * 100) / 100;
    const delivery = Math.round(num(body.delivery_charge) * 100) / 100;
    const discount = Math.round(num(body.discount) * 100) / 100;
    const grandTotal = Math.max(0, Math.round((subtotal + delivery - discount) * 100) / 100);
    if (!(grandTotal > 0)) return res.status(400).json({ ok: false, error: 'कुल रक़म 0 से ज़्यादा होनी चाहिए' });

    const pay = body.payment && typeof body.payment === 'object' ? body.payment : {};
    const paidNow = Math.min(grandTotal, Math.round(num(pay.amount) * 100) / 100);
    const payMode = cleanMode(pay.mode) === 'mixed' ? 'cash' : cleanMode(pay.mode);
    const payRef = cleanStr(pay.ref, 60);
    const sbHeaders = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${auth.user.token}`,
      'Content-Type': 'application/json',
    };

    if (auth.user.isManager) {
      try {
        const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/staff_new_order`, {
          method: 'POST',
          headers: sbHeaders,
          body: JSON.stringify({
            p_customer: { name: custName, phone, email, address: addressLine, city },
            p_items: items.map((it) => ({ name: it.name, qty: it.qty, rate: it.rate, size: it.size })),
            p_payment: (paidNow > 0 && delivery === 0 && discount === 0) ? { amount: paidNow, mode: payMode, ref: payRef || null } : null,
            p_date: orderDate,
            p_status: status,
            p_note: notes || null,
            p_offers: null,
          }),
        });
        const data = await rpcRes.json().catch(() => null);
        if (rpcRes.ok && data?.ok && data.order_id) {
          let invoiceNumber = cleanStr(data.invoice_number, 60);
          let finalPaid = num(data.paid);
          if (delivery > 0 || discount > 0) {
            await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${data.order_id}`, {
              method: 'PATCH',
              headers: { ...sbHeaders, Prefer: 'return=minimal' },
              body: JSON.stringify({ subtotal, delivery_charge: delivery, discount, total: grandTotal }),
            });
            if (paidNow > 0) {
              const pr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/record_payment`, {
                method: 'POST',
                headers: sbHeaders,
                body: JSON.stringify({ p_order_id: data.order_id, p_amount: paidNow, p_mode: payMode, p_ref: payRef || null }),
              });
              const pd = await pr.json().catch(() => null);
              if (pr.ok && pd?.ok) {
                finalPaid = num(pd.paid ?? paidNow);
                invoiceNumber = cleanStr(pd.invoice_number || invoiceNumber, 60);
              }
            }
          }
          const due = Math.max(0, Math.round((grandTotal - finalPaid) * 100) / 100);
          return res.status(201).json({
            ok: true,
            invoice_number: invoiceNumber,
            order: {
              id: data.order_id,
              order_number: data.order_number,
              customer_name: custName,
              phone,
              email,
              address_line: addressLine,
              city,
              status,
              payment_status: finalPaid >= grandTotal - 0.01 ? 'paid' : (finalPaid > 0 ? 'partial' : 'pending'),
              subtotal,
              delivery_charge: delivery,
              discount,
              total: grandTotal,
              paid: finalPaid,
              due,
              invoice_number: invoiceNumber,
              notes,
              items: items.map((it) => ({ ...it, amount: Math.round(it.qty * it.rate * 100) / 100 })),
              payments: finalPaid > 0 ? [{ amount: finalPaid, mode: payMode, status: 'verified', ref: payRef, date: orderDate }] : [],
              created_at: new Date().toISOString(),
              order_date: orderDate,
            },
          });
        }
      } catch { /* fallback below */ }
    }

    if (phone && delivery === 0 && discount === 0) {
      try {
        const mainItem = items[0];
        const extraDesc = items.length > 1
          ? items.map((it) => `${it.name} x${it.qty} (${it.rate})`).join(', ') + (notes ? ` · ${notes}` : '')
          : notes;
        const dr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_direct_shop_purchase`, {
          method: 'POST',
          headers: sbHeaders,
          body: JSON.stringify({
            p_customer: { full_name: custName, phone, email, address_line: addressLine || 'Shop counter sale', city, state: 'Uttar Pradesh', pincode: '222125' },
            p_product_name: mainItem.name,
            p_description: extraDesc || mainItem.size || '',
            p_quantity: mainItem.qty,
            p_agreed_amount: grandTotal,
          }),
        });
        const dd = await dr.json().catch(() => null);
        if (dr.ok && dd?.ok && dd.order_id) {
          if (paidNow > 0) {
            await fetch(`${SUPABASE_URL}/rest/v1/rpc/staff_payment_submit`, {
              method: 'POST',
              headers: sbHeaders,
              body: JSON.stringify({ p_order: dd.order_id, p_amount: paidNow, p_mode: payMode, p_ref: payRef || null }),
            }).catch(() => {});
          }
          const due = Math.max(0, Math.round((grandTotal - paidNow) * 100) / 100);
          return res.status(201).json({
            ok: true,
            pending_verify: paidNow > 0,
            order: {
              id: dd.order_id,
              order_number: dd.order_number,
              customer_name: custName,
              phone,
              email,
              address_line: addressLine,
              city,
              status: 'confirmed',
              payment_status: paidNow > 0 ? 'partial' : 'pending',
              subtotal,
              delivery_charge: delivery,
              discount,
              total: grandTotal,
              paid: paidNow,
              due,
              invoice_number: '',
              notes,
              items: items.map((it) => ({ ...it, amount: Math.round(it.qty * it.rate * 100) / 100 })),
              payments: paidNow > 0 ? [{ amount: paidNow, mode: payMode, status: 'pending', ref: payRef, date: orderDate }] : [],
              created_at: new Date().toISOString(),
              order_date: orderDate,
            },
          });
        }
      } catch { /* fallback below */ }
    }

    const store = await loadStore();
    if (!Array.isArray(store.orders)) store.orders = [];
    const ordNo = `RF-${orderDate.replace(/-/g, '').slice(2)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const order = {
      id: `rwo_${crypto.randomBytes(6).toString('hex')}`,
      order_number: ordNo,
      customer_name: custName,
      phone,
      email,
      address_line: addressLine,
      city,
      status,
      payment_status: paidNow >= grandTotal - 0.01 ? 'paid' : (paidNow > 0 ? 'partial' : 'pending'),
      subtotal,
      delivery_charge: delivery,
      discount,
      total: grandTotal,
      paid: paidNow,
      due: Math.max(0, Math.round((grandTotal - paidNow) * 100) / 100),
      invoice_number: '',
      notes,
      items: items.map((it) => ({ ...it, amount: Math.round(it.qty * it.rate * 100) / 100 })),
      payments: paidNow > 0 ? [{ amount: paidNow, mode: payMode, status: 'verified', ref: payRef, date: orderDate }] : [],
      created_at: new Date().toISOString(),
      order_date: orderDate,
    };
    store.orders.unshift(order);
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    // Best-effort mirror to day_plans (⚡RWO|) so Rudra Management and other devices see this order live
    try {
      const { id: _ignoreId, ...orderPayload } = order;
      await fetch(`${SUPABASE_URL}/rest/v1/day_plans`, {
        method: 'POST',
        headers: { ...sbHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          plan_date: orderDate,
          title: `⚡RWO|${ordNo}`,
          note: JSON.stringify(orderPayload),
        }),
      });
    } catch { /* non-blocking mirror */ }
    return res.status(201).json({ ok: true, order, invoice_number: '' });
  });

  // 14. Record Order Installment / Full Due Payment
  app.post('/api/rw/orders/:id/pay', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const orderId = String(req.params.id || '');
    const amount = Math.round(num(req.body?.amount) * 100) / 100;
    const payMode = cleanMode(req.body?.mode) === 'mixed' ? 'cash' : cleanMode(req.body?.mode);
    const payRef = cleanStr(req.body?.ref, 60);
    const entryDate = cleanDate(req.body?.entry_date);
    if (!(amount > 0)) return res.status(400).json({ ok: false, error: 'कृपया सही रक़म (₹) लिखें' });

    const sbHeaders = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${auth.user.token}`,
      'Content-Type': 'application/json',
    };
    if (isUuid(orderId)) {
      const rpcName = auth.user.isManager ? 'record_payment' : 'staff_payment_submit';
      const rpcBody = auth.user.isManager
        ? { p_order_id: orderId, p_amount: amount, p_mode: payMode, p_ref: payRef || null }
        : { p_order: orderId, p_amount: amount, p_mode: payMode, p_ref: payRef || null };
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpcName}`, {
        method: 'POST',
        headers: sbHeaders,
        body: JSON.stringify(rpcBody),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) {
        return res.status(400).json({ ok: false, error: d?.message || 'भुगतान सेव नहीं हुआ' });
      }
      return res.json({
        ok: true,
        status: d.status || (auth.user.isManager ? 'verified' : 'pending'),
        paid: d.paid != null ? num(d.paid) : undefined,
        balance: d.balance != null ? num(d.balance) : undefined,
        invoice_number: cleanStr(d.invoice_number, 60),
        payment: { amount, mode: payMode, status: d.status || (auth.user.isManager ? 'verified' : 'pending'), ref: payRef, date: entryDate },
      });
    }

    const store = await loadStore();
    const loc = (store.orders || []).find((o) => o.id === orderId);
    if (!loc) return res.status(404).json({ ok: false, error: 'ऑर्डर नहीं मिला' });
    loc.payments = Array.isArray(loc.payments) ? loc.payments : [];
    loc.payments.push({ amount, mode: payMode, status: 'verified', ref: payRef, date: entryDate });
    loc.paid = Math.round((num(loc.paid) + amount) * 100) / 100;
    loc.due = Math.max(0, Math.round((num(loc.total) - loc.paid) * 100) / 100);
    loc.payment_status = loc.due <= 0.01 ? 'paid' : 'partial';
    await saveStore(store, auth.user.isManager ? auth.user.token : null);
    return res.json({ ok: true, paid: loc.paid, balance: loc.due, invoice_number: loc.invoice_number || '' });
  });

  // 15. Generate Official Bill / Invoice Number when eligible
  app.post('/api/rw/orders/:id/bill', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });

    const orderId = String(req.params.id || '');
    if (auth.user.isManager && isUuid(orderId)) {
      try {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/generate_bill`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${auth.user.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_order: orderId }),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.ok && d.invoice_number) {
          return res.json({ ok: true, invoice_number: d.invoice_number, official: true });
        }
      } catch { /* fallback */ }
    }
    return res.json({ ok: true, invoice_number: '', official: false });
  });

  // 16. Read-only Rudra Management Analytics (for Rudra Chief, MD & Admin)
  app.get('/api/rw/management-analytics', async (req, res) => {
    const auth = await verifyTeamUser(req.headers.authorization, req.headers['x-rudra-app']);
    if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error, ...(auth.wrong_app ? { wrong_app: auth.wrong_app } : {}) });
    if (!auth.user.canViewAnalytics) return res.status(403).json({ ok: false, error: 'एनालिटिक्स की अनुमति नहीं है' });

    const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${auth.user.token}` };
    const safeFetch = async (u) => {
      try { const r = await fetch(u, { headers }); if (!r.ok) return []; const d = await r.json(); return Array.isArray(d) ? d : []; } catch { return []; }
    };
    const safeRpc = async (fn, body = {}) => {
      try {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) return null;
        return await r.json();
      } catch { return null; }
    };

    const today = todayIST();
    const section = cleanStr(req.query.section || 'orders', 24);
    const fromDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? String(req.query.from) : '';
    const toDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || '')) ? String(req.query.to) : '';
    const ym = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : today.slice(0, 7);
    const monthStart = `${ym}-01`;

    if (section === 'orders') {
      const fPart = fromDate ? `&created_at=gte.${encodeURIComponent(`${fromDate}T00:00:00+05:30`)}` : '';
      const orders = await safeFetch(`${SUPABASE_URL}/rest/v1/orders?select=id,order_number,customer_name,phone,city,total,status,payment_status,created_at,order_items(product_name,quantity,unit_price,line_total),customer_payment_submissions(amount,status,mode)&order=created_at.desc&limit=500${fPart}`);
      return res.json({ ok: true, section, orders });
    }

    if (section === 'wages') {
      const f = fromDate || monthStart;
      const t = toDate || today;
      const [workers, attendance, worker_payments, work_logs] = await Promise.all([
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_workers?select=id,name,work_type,daily_wage,is_active&order=name.asc`),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_attendance?select=worker_id,work_date,status,overtime_hours&work_date=gte.${f}&work_date=lte.${t}&order=work_date.desc&limit=5000`),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_worker_payments?select=id,worker_id,paid_on,amount,kind,mode,note&paid_on=gte.${f}&paid_on=lte.${t}&order=paid_on.desc&limit=5000`),
        safeFetch(`${SUPABASE_URL}/rest/v1/daily_work_log?select=worker_id,work_date,work,qty&work_date=gte.${f}&work_date=lte.${t}&limit=5000`),
      ]);
      return res.json({ ok: true, section, workers, attendance, worker_payments, work_logs });
    }

    if (section === 'month') {
      const f = fromDate || monthStart;
      const t = toDate || today;
      const [msRpc, wsRpc, cbRows, ordRows, attRows, wRows] = await Promise.all([
        safeRpc('shop_month_summary', { p_month: monthStart }),
        safeRpc('shop_wage_summary', { p_month: monthStart }),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_cashbook?select=entry_date,direction,category,amount,mode&entry_date=gte.${f}&entry_date=lte.${t}&limit=2000`),
        safeFetch(`${SUPABASE_URL}/rest/v1/orders?select=total,status,payment_status,created_at,customer_payment_submissions(amount,status)&status=neq.cancelled&created_at=gte.${encodeURIComponent(`${f}T00:00:00+05:30`)}&created_at=lte.${encodeURIComponent(`${t}T23:59:59+05:30`)}&limit=500`),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_attendance?select=worker_id,status,overtime_hours&work_date=gte.${f}&work_date=lte.${t}&limit=5000`),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_workers?select=id,daily_wage,work_type`),
      ]);
      let month_summary = msRpc;
      if (!month_summary) {
        let money_in = 0, money_out = 0, cash_change = 0;
        const catMap = new Map();
        for (const r of cbRows) {
          const amt = num(r.amount);
          const dir = r.direction === 'in' ? 'in' : 'out';
          if (dir === 'in') { money_in += amt; if (r.mode === 'cash') cash_change += amt; }
          else { money_out += amt; if (r.mode === 'cash') cash_change -= amt; }
          const k = `${dir}|${r.category || 'अन्य'}`;
          catMap.set(k, { direction: dir, category: r.category || 'अन्य', total: (catMap.get(k)?.total || 0) + amt });
        }
        const attendance_days = attRows.reduce((s, a) => s + (a.status === 'present' || a.status === 'paid_leave' ? 1 : a.status === 'half' ? 0.5 : 0), 0);
        const orders_value = ordRows.reduce((s, o) => s + num(o.total), 0);
        const unpaid_orders_value = ordRows.reduce((s, o) => {
          const paid = (o.customer_payment_submissions || []).filter((p) => p.status === 'verified').reduce((a, p) => a + num(p.amount), 0);
          return s + Math.max(0, num(o.total) - paid);
        }, 0);
        month_summary = { money_in, money_out, cash_change, attendance_days, by_category: [...catMap.values()].sort((a, b) => b.total - a.total), orders_count: ordRows.length, orders_value, unpaid_orders_value };
      }
      let wage_summary = Array.isArray(wsRpc) ? wsRpc : [];
      if (!wage_summary.length && wRows.length) {
        const payRows = await safeFetch(`${SUPABASE_URL}/rest/v1/shop_worker_payments?select=worker_id,amount,kind&paid_on=gte.${f}&paid_on=lte.${t}&limit=3000`);
        wage_summary = wRows.map((w) => {
          const earned = attRows.filter((a) => a.worker_id === w.id).reduce((s, a) => {
            const dw = num(w.daily_wage);
            if (a.status === 'present' || a.status === 'paid_leave') return s + dw + Math.round((dw / 8) * num(a.overtime_hours));
            if (a.status === 'half') return s + dw * 0.5 + Math.round((dw / 8) * num(a.overtime_hours));
            return s;
          }, 0);
          const wp = payRows.filter((p) => p.worker_id === w.id && p.kind !== 'advance' && p.kind !== 'bonus').reduce((s, p) => s + num(p.amount), 0);
          const adv = payRows.filter((p) => p.worker_id === w.id && p.kind === 'advance').reduce((s, p) => s + num(p.amount), 0);
          return { worker_id: w.id, earned, wage_paid: wp, advance: adv, due: Math.max(0, earned - (wp + adv)) };
        });
      }
      return res.json({ ok: true, section, month_summary, wage_summary });
    }

    if (section === 'kpi') {
      const kpiRpc = await safeRpc('workers_kpi', { p_month: monthStart });
      if (kpiRpc && Array.isArray(kpiRpc.workers)) return res.json({ ok: true, section, kpi: kpiRpc });
      const f = fromDate || monthStart;
      const t = toDate || today;
      const [workers, attRows, logRows] = await Promise.all([
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_workers?select=id,name,work_type,is_active&is_active=eq.true&order=name.asc`),
        safeFetch(`${SUPABASE_URL}/rest/v1/shop_attendance?select=worker_id,work_date,status,check_in,check_out,overtime_hours&work_date=gte.${f}&work_date=lte.${t}&limit=5000`),
        safeFetch(`${SUPABASE_URL}/rest/v1/daily_work_log?select=worker_id,work_date,work,qty&work_date=gte.${f}&work_date=lte.${t}&limit=3000`),
      ]);
      const built = workers.map((w) => {
        const myAtt = attRows.filter((a) => a.worker_id === w.id);
        const worked = myAtt.filter((a) => a.status === 'present' || a.status === 'half').length;
        const absent = myAtt.filter((a) => a.status === 'absent').length;
        const ot = myAtt.reduce((s, a) => s + num(a.overtime_hours), 0);
        const tasks_done = logRows.filter((l) => l.worker_id === w.id).length;
        const attRate = (worked + absent) > 0 ? worked / (worked + absent) : 0;
        const score = Math.min(100, Math.round(attRate * 65 + Math.min(15, ot) + Math.min(20, tasks_done * 2)));
        return { name: w.name, work_type: w.work_type, score, worked, absent, ot, on_time: worked, with_time: 0, late: 0, early_leave: 0, avg_in: '', avg_out: '', tasks_done, tasks_on_time: tasks_done };
      }).sort((a, b) => b.score - a.score);
      return res.json({ ok: true, section, kpi: { settings: {}, workers: built } });
    }

    const f = fromDate || today;
    const t = toDate || f;
    const repRpc = await safeRpc('work_report', { p_from: f, p_to: t });
    if (repRpc && repRpc.ok) return res.json({ ok: true, section, work_report: repRpc });
    const [workers, attRows, logRows] = await Promise.all([
      safeFetch(`${SUPABASE_URL}/rest/v1/shop_workers?select=id,name`),
      safeFetch(`${SUPABASE_URL}/rest/v1/shop_attendance?select=worker_id,work_date,status&work_date=gte.${f}&work_date=lte.${t}&limit=5000`),
      safeFetch(`${SUPABASE_URL}/rest/v1/daily_work_log?select=worker_id,work_date,work,qty,created_at&work_date=gte.${f}&work_date=lte.${t}&order=created_at.desc&limit=2000`),
    ]);
    const wName = new Map(workers.map((w) => [w.id, w.name]));
    const byDate = new Map();
    for (const a of attRows) {
      const cur = byDate.get(a.work_date) || { date: a.work_date, present: 0, half: 0, absent: 0 };
      if (a.status === 'present') cur.present++;
      else if (a.status === 'half') cur.half++;
      else if (a.status === 'absent') cur.absent++;
      byDate.set(a.work_date, cur);
    }
    return res.json({
      ok: true,
      section,
      work_report: {
        ok: true,
        workers,
        attendance: [...byDate.values()],
        tasks: logRows.map((l) => ({ date: l.work_date, time: String(l.created_at || '').slice(11, 16), worker: wName.get(l.worker_id) || '—', title: l.work, late: false })),
        steps: [],
      },
    });
  });
}
