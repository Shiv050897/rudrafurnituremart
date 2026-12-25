// Direct Supabase Adapter for RUDRA WORKS
// Runs seamlessly on static hosts (Cloudflare Pages / rudrafurnituremart.com)
// Persists all RUDRA WORKS submissions into the shared Pending Approval queue (visible live in Manager App /app/)
// and supports duplicate-free Auto-Save + Manual Save via idempotent client_key upsert.

import {
  RW_SUB_PREFIX,
  encodeRwSubmissionRow,
  decodeRwSubmissionRow,
  encodeRwWorkRow,
  decodeRwWorkRow,
  isTaggedRwPlan,
  fetchApprovalsState,
  fetchOrdersMirror,
  saveApprovalDecision,
  cleanStr,
  cleanNum,
  cleanMode,
  todayIST,
  daysAgoIST,
} from '../shared/rw-live.js?v=7';
import { fetchCapital } from '../shared/capital.js?v=1';
import { fetchGstStore } from '../shared/gst.js?v=1';

export const RW_CATEGORIES_FALLBACK = [
  { code: 'raw_material', icon: '🪵', hi: 'कच्चा माल', en: 'Raw Material', ledger: 'raw_material', isHousehold: false, subItems: [] },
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

const CAT_BY_CODE = new Map(RW_CATEGORIES_FALLBACK.map((c) => [c.code, c]));
const LOCAL_STORE_KEY = 'rw_direct_sb_local_v2';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanPhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : '';
}

function cleanDate(v) {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayIST();
}

function num(v) {
  return cleanNum(v);
}

const RW_ORD_PREFIX = '⚡RWO|';

function loadLocalExtras() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_STORE_KEY) || '{}');
    return {
      submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
      daily_plans: Array.isArray(raw.daily_plans) ? raw.daily_plans : [],
      work_logs: Array.isArray(raw.work_logs) ? raw.work_logs : [],
      customers: Array.isArray(raw.customers) ? raw.customers : [],
      creditors: Array.isArray(raw.creditors) ? raw.creditors : [],
      orders: Array.isArray(raw.orders) ? raw.orders : [],
    };
  } catch {
    return { submissions: [], daily_plans: [], work_logs: [], customers: [], creditors: [], orders: [] };
  }
}

function saveLocalExtras(data) {
  try {
    localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify({
      submissions: (data.submissions || []).slice(0, 300),
      daily_plans: (data.daily_plans || []).slice(0, 150),
      work_logs: (data.work_logs || []).slice(0, 300),
      customers: (data.customers || []).slice(0, 200),
      creditors: (data.creditors || []).slice(0, 200),
      orders: (data.orders || []).slice(0, 250),
    }));
  } catch {
    // ignore quota errors
  }
}

function decodeRwOrderRow(row) {
  const title = String(row?.title || '');
  if (!title.startsWith(RW_ORD_PREFIX)) return null;
  try {
    const parsed = JSON.parse(row.note || '{}');
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      id: `rwodp_${row.id}`,
      dp_id: row.id,
      order_number: cleanStr(parsed.order_number || title.slice(RW_ORD_PREFIX.length), 60),
      customer_name: cleanStr(parsed.customer_name, 120) || 'ग्राहक',
      phone: cleanPhone(parsed.phone),
      email: cleanStr(parsed.email, 120),
      address_line: cleanStr(parsed.address_line, 240),
      city: cleanStr(parsed.city, 80) || 'Jaunpur',
      status: cleanStr(parsed.status || 'confirmed', 40),
      payment_status: cleanStr(parsed.payment_status || 'pending', 40),
      subtotal: num(parsed.subtotal),
      delivery_charge: num(parsed.delivery_charge),
      discount: num(parsed.discount),
      total: num(parsed.total),
      paid: num(parsed.paid),
      due: Math.max(0, Math.round((num(parsed.total) - num(parsed.paid)) * 100) / 100),
      invoice_number: cleanStr(parsed.invoice_number, 60),
      notes: cleanStr(parsed.notes, 300),
      items: Array.isArray(parsed.items) ? parsed.items : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      created_at: parsed.created_at || row.created_at || new Date().toISOString(),
      order_date: String(row.plan_date || parsed.order_date || todayIST()).slice(0, 10),
    };
  } catch {
    return null;
  }
}

async function resolveTeamUser(sb) {
  const { data: uData, error: uErr } = await sb.auth.getUser();
  const user = uData?.user;
  if (uErr || !user) {
    return { ok: false, _status: 401, error: 'लॉग इन आवश्यक है · Login required' };
  }

  let role = '';
  try {
    const { data: roleRow } = await sb
      .from('admin_users')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    role = String(roleRow?.role || '').toLowerCase();
  } catch { /* fallback */ }
  if (!role) {
    try {
      const { data: rpcRole } = await sb.rpc('my_role');
      if (typeof rpcRole === 'string') role = rpcRole.toLowerCase();
    } catch { /* ignore */ }
  }

  if (role === 'staff') {
    return {
      ok: false,
      _status: 403,
      wrong_app: 'management',
      error: 'यह ऐप केवल Rudra Chief के लिए है। MD अपने अलग Rudra Management ऐप (/app/) से लॉग इन करें। · This app is only for Rudra Chief. Please use the Rudra Management app (/app/).',
    };
  }
  if (!['admin', 'senior_carpenter'].includes(role)) {
    return {
      ok: false,
      _status: 403,
      error: 'यह ऐप सिर्फ़ रुद्र फ़र्नीचर मार्ट के Rudra Chief के लिए है · Rudra Chief access required',
    };
  }

  const name =
    cleanStr(user.user_metadata?.full_name || user.user_metadata?.name, 80) ||
    cleanStr((user.email || '').split('@')[0], 60) ||
    'Team Member';

  return {
    ok: true,
    user: {
      id: user.id,
      email: user.email || '',
      name,
      role,
      isManager: role === 'admin' || role === 'staff',
      canViewAnalytics: role === 'admin' || role === 'staff' || role === 'senior_carpenter',
      isAdmin: role === 'admin',
    },
  };
}

function cashbookRowToSubmission(row, workerByName) {
  const isIn = row.direction === 'in';
  const cat = cleanStr(row.category, 100) || (isIn ? 'पैसा आया' : 'खर्च');
  const party = cleanStr(row.party, 120);
  const note = cleanStr(row.note, 280);
  const isWage = /मज़दूरी|मजदूरी|wage/i.test(cat);
  const isDues = /बकाया चुकाया|dues/i.test(cat);
  const isRec = isIn && /बकाया|recovery/i.test(cat);

  let subType = isIn ? 'money_received' : 'daily_expenses';
  if (isRec) subType = 'customer_recovery';
  else if (isWage) subType = 'attendance_wages';
  else if (isDues) subType = 'dues_paid';

  let current_payload = { note };
  if (subType === 'attendance_wages') {
    const w = workerByName.get(party.toLowerCase());
    let attSt = 'present';
    if (/half|आधा/i.test(note)) attSt = 'half_day';
    else if (/absent|ग़ैरहाज़िर/i.test(note)) attSt = 'absent';
    else if (/leave|छुट्टी/i.test(note)) attSt = 'leave';
    current_payload = {
      workers: [{
        worker_id: w?.id || '',
        worker_name: party || 'कारीगर',
        attendance_status: attSt,
        paid_today: num(row.amount),
        payment_mode: cleanMode(row.mode),
      }],
    };
  } else if (subType === 'daily_expenses') {
    current_payload = {
      expenses: [{ category_hi: cat, amount: num(row.amount), payment_mode: cleanMode(row.mode), description: note }],
      note,
    };
  }

  const summaryTitle = party && !cat.includes(party) ? `${cat} · ${party}` : cat;

  return {
    id: `cb_${row.id}`,
    cashbook_raw_id: row.id,
    rw_code: `CB-${String(row.id).slice(0, 6).toUpperCase()}`,
    sub_type: subType,
    entry_group: isIn ? 'money_in' : 'money_out',
    entry_date: String(row.entry_date || todayIST()).slice(0, 10),
    total_amount: num(row.amount),
    payment_mode: cleanMode(row.mode),
    summary_title: summaryTitle,
    notes: note,
    status: 'approved',
    created_at: row.created_at || `${row.entry_date || todayIST()}T09:00:00Z`,
    current_payload,
    payload: current_payload,
  };
}

export async function directSupabaseApi(sb, url, opts = {}) {
  const method = String(opts.method || 'GET').toUpperCase();
  let body = {};
  if (typeof opts.body === 'string') {
    try { body = JSON.parse(opts.body); } catch { body = {}; }
  } else if (opts.body && typeof opts.body === 'object') {
    body = opts.body;
  }

  const auth = await resolveTeamUser(sb);
  if (!auth.ok) return auth;
  const { user } = auth;
  const today = todayIST();
  const local = loadLocalExtras();

  // 1. GET /api/rw/bootstrap
  if (method === 'GET' && url.startsWith('/api/rw/bootstrap')) {
    const since = daysAgoIST(120);
    const safe = async (promise, fallback) => {
      try {
        const res = await promise;
        if (res?.error) return fallback;
        return res?.data ?? fallback;
      } catch {
        return fallback;
      }
    };

    const [
      sbWorkers,
      rpcWorkshopAtt,
      sbOrders,
      sbPayments,
      rpcDues,
      sbDuesDirect,
      rpcWorkshopOrders,
      sbProjects,
      rpcProjects,
      rpcPaySettings,
      sbCashbook,
      sbDayPlansAll,
      sbWorkLogs,
      sbStoreSetting,
      approvalsState,
      ordersMirrorState,
      sbProducts,
      sbBills,
      sbEnquiries,
      capitalState,
      gstState,
    ] = await Promise.all([
      safe(sb.from('shop_workers').select('id,name,phone,work_type,daily_wage,is_active').order('name'), []),
      safe(sb.rpc('workshop_attendance', { p_date: today }), null),
      user.canViewAnalytics
        ? safe(sb.from('orders').select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,status,payment_status,payment_method,payment_plan,advance_amount,notes,internal_notes,created_at,order_items(product_name,quantity,unit_price,line_total,selected_size)').order('created_at', { ascending: false }).limit(500), [])
        : Promise.resolve([]),
      user.canViewAnalytics
        ? safe(sb.from('customer_payment_submissions').select('id,order_id,amount,mode,status,transaction_reference,submitted_at,verified_at').neq('status', 'rejected').order('submitted_at', { ascending: true }).limit(1000), [])
        : Promise.resolve([]),
      user.canViewAnalytics ? safe(sb.rpc('dues_list'), null) : Promise.resolve(null),
      user.canViewAnalytics
        ? safe(sb.from('shop_dues').select('id,kind,party,phone,amount,paid,note,settled_at').is('settled_at', null).limit(200), [])
        : Promise.resolve([]),
      safe(sb.rpc('workshop_orders'), []),
      safe(sb.from('projects').select('id,project_code,order_id,order_number,customer_name,project_name,status,approved_order_value').order('created_at', { ascending: false }).limit(200), []),
      safe(sb.rpc('erp_projects_list'), []),
      safe(sb.rpc('get_public_payment_settings'), null),
      safe(sb.from('shop_cashbook').select('id,entry_date,direction,category,amount,mode,party,note,created_at').gte('entry_date', since).order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(500), []),
      safe(sb.from('day_plans').select('id,user_id,plan_date,title,note,created_at').gte('plan_date', daysAgoIST(120)).order('created_at', { ascending: false }).limit(450), []),
      safe(sb.from('daily_work_log').select('id,worker_id,work_date,work,qty,created_at').gte('work_date', daysAgoIST(60)).order('created_at', { ascending: false }).limit(300), []),
      safe(sb.from('site_settings').select('value').eq('key', 'rudra_works_store_v1').maybeSingle(), null),
      fetchApprovalsState(sb),
      fetchOrdersMirror(sb),
      safe(sb.from('products').select('id,name,material,categories(name)').eq('is_active', true).order('name').limit(250), []),
      user.canViewAnalytics
        ? safe(sb.from('bill_requests').select('order_id,invoice_number,request_status,approved_at').eq('request_status', 'approved').order('approved_at', { ascending: false }).limit(500), [])
        : Promise.resolve([]),
      safe(sb.from('custom_inquiries').select('id,name,phone,furniture_type,dimensions,material,budget,requirements,status,created_at').order('created_at', { ascending: false }).limit(80), []),
      fetchCapital(sb),
      fetchGstStore(sb),
    ]);

    const mirror = sbStoreSetting?.value && typeof sbStoreSetting.value === 'object' ? sbStoreSetting.value : {};
    const mirroredOrders = Array.isArray(ordersMirrorState?.orders) ? ordersMirrorState.orders : [];
    const decisionMap = approvalsState?.decisions || {};

    // Workers merge
    const workerMap = new Map();
    for (const cw of Array.isArray(mirror.synced_workers) ? mirror.synced_workers : []) {
      if (!cw?.id || !cw?.name) continue;
      workerMap.set(cw.id, {
        id: cw.id,
        name: cleanStr(cw.name, 100),
        phone: cleanPhone(cw.phone),
        role: cleanStr(cw.role || cw.work_type || 'carpenter', 40),
        daily_wage: num(cw.daily_wage),
        active: cw.active !== false && cw.is_active !== false,
      });
    }
    for (const w of Array.isArray(sbWorkers) ? sbWorkers : []) {
      if (!w?.id || !w?.name) continue;
      workerMap.set(w.id, {
        id: w.id,
        name: cleanStr(w.name, 100),
        phone: cleanPhone(w.phone),
        role: cleanStr(w.work_type || 'carpenter', 40),
        daily_wage: num(w.daily_wage),
        active: w.is_active !== false,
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
        role: cleanStr(rw.work_type || prev?.role || 'carpenter', 40),
        daily_wage: prev ? num(prev.daily_wage) : num(rw.daily_wage),
        active: true,
      });
    }
    const workers = [...workerMap.values()].sort((a, b) => a.name.localeCompare(b.name));
    const workerById = new Map(workers.map((w) => [w.id, w]));
    const workerByName = new Map(workers.map((w) => [w.name.toLowerCase(), w]));

    // Customers & Creditors
    const openDuesRows = Array.isArray(rpcDues?.rows)
      ? rpcDues.rows.filter((d) => !d.settled_at)
      : (Array.isArray(sbDuesDirect) ? sbDuesDirect : []);

    const paidByOrder = new Map();
    const paymentsByOrder = new Map();
    for (const p of Array.isArray(sbPayments) ? sbPayments : []) {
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

    const custMap = new Map();
    const upsertCust = (name, phone, addDue, orderObj = null) => {
      const cleanN = cleanStr(name, 120);
      if (!cleanN) return;
      const key = cleanN.toLowerCase();
      if (!custMap.has(key)) {
        custMap.set(key, {
          id: `cust_${key.replace(/[^a-z0-9]/g, '').slice(0, 12) || Math.random().toString(36).slice(2, 8)}`,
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

    if (sbOrders.length > 0 || openDuesRows.some((d) => d.kind === 'they_owe')) {
      for (const o of sbOrders) {
        if (String(o.status || '').toLowerCase() === 'cancelled') continue;
        const paid = paidByOrder.get(o.id) || 0;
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
    } else if (mirroredOrders.length > 0) {
      for (const o of mirroredOrders) {
        if (String(o.status || '').toLowerCase() === 'cancelled') continue;
        const total = num(o.total);
        const paid = num(o.paid);
        const due = o.due != null ? num(o.due) : Math.max(0, Math.round((total - paid) * 100) / 100);
        upsertCust(o.customer_name, o.phone, due, {
          id: o.id,
          order_number: o.order_number || String(o.id).slice(0, 8),
          total,
          paid,
          due,
        });
      }
      for (const cc of Array.isArray(mirror.synced_customers) ? mirror.synced_customers : []) {
        if (!custMap.has(cleanStr(cc.name, 120).toLowerCase())) {
          upsertCust(cc.name, cc.phone, num(cc.outstanding));
        }
      }
    } else {
      for (const cc of Array.isArray(mirror.synced_customers) ? mirror.synced_customers : []) {
        upsertCust(cc.name, cc.phone, num(cc.outstanding));
      }
      for (const o of Array.isArray(rpcWorkshopOrders) ? rpcWorkshopOrders : []) {
        if (o?.customer_name) upsertCust(o.customer_name, o.phone, 0);
      }
    }
    for (const lc of local.customers) {
      upsertCust(lc.name, lc.phone, num(lc.opening_due));
    }
    const customers = [...custMap.values()].sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));

    const credMap = new Map();
    for (const d of openDuesRows.filter((x) => x.kind === 'we_owe')) {
      const rem = d.left !== undefined ? num(d.left) : Math.max(0, num(d.amount) - num(d.paid));
      credMap.set(`sb_${d.id}`, {
        id: `sb_${d.id}`,
        name: cleanStr(d.party, 120),
        phone: cleanPhone(d.phone),
        creditor_type: 'supplier',
        remaining_due: rem,
      });
    }
    for (const cc of Array.isArray(mirror.synced_creditors) ? mirror.synced_creditors : []) {
      if (cc?.id && cc?.name && !credMap.has(cc.id)) {
        credMap.set(cc.id, {
          id: cc.id,
          name: cleanStr(cc.name, 120),
          phone: cleanPhone(cc.phone),
          creditor_type: cc.creditor_type || 'supplier',
          remaining_due: num(cc.remaining_due),
        });
      }
    }
    for (const lc of local.creditors) {
      credMap.set(lc.id, { ...lc, remaining_due: num(lc.remaining_due ?? lc.opening_due) });
    }
    const creditors = [...credMap.values()].sort((a, b) => b.remaining_due - a.remaining_due || a.name.localeCompare(b.name));

    // Projects
    const projMap = new Map();
    for (const p of [...(Array.isArray(rpcProjects) ? rpcProjects : []), ...(Array.isArray(sbProjects) ? sbProjects : [])]) {
      if (!p?.id) continue;
      projMap.set(p.id, {
        id: p.id,
        project_code: cleanStr(p.project_code, 60),
        order_id: p.order_id || '',
        order_number: cleanStr(p.order_number, 60),
        customer_name: cleanStr(p.customer_name, 120),
        project_name: cleanStr(p.project_name, 160),
        status: cleanStr(p.status, 40),
        approved_order_value: num(p.approved_order_value),
      });
    }

    // Unified Orders list for History, Orders, P&L & Marketing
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
        order_date: String(ord.order_date || ord.created_at || prev.order_date || prev.created_at || today).slice(0, 10),
      });
    };

    // Priority (lowest -> highest):
    // 1. Legacy Express mirror (synced_customers)
    // 2. Live workshop_orders RPC (never clobbers positive amounts/item prices)
    // 3. Live Rudra Management orders mirror (rw_orders_mirror_v1 — full amounts for Rudra Chief)
    // 4. Direct live Supabase orders table (authoritative when RLS permits)
    // 5. Offline local extras (only adds new orders / fills missing details)
    for (const cc of Array.isArray(mirror.synced_customers) ? mirror.synced_customers : []) {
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
      const paid = paidByOrder.get(o.id) || 0;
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
    for (const lo of Array.isArray(local.orders) ? local.orders : []) {
      if (lo?.id) putOrder(lo);
    }

    // Separate day_plans into:
    //  (a) Pending/decided RUDRA WORKS submissions (⚡RW|...)
    //  (b) RUDRA WORKS work logs fallback (⚡RWW|...)
    //  (c) Genuine daily plans
    const dpRows = Array.isArray(sbDayPlansAll) ? sbDayPlansAll : [];
    const rwQueuedSubs = [];
    const rwQueuedWork = [];
    const realPlans = [];
    const linkedCashbookIds = new Set();

    for (const row of dpRows) {
      const decSub = decodeRwSubmissionRow(row, decisionMap);
      if (decSub) {
        if (decSub.cashbook_id) linkedCashbookIds.add(String(decSub.cashbook_id));
        rwQueuedSubs.push(decSub);
        continue;
      }
      const decWork = decodeRwWorkRow(row);
      if (decWork) {
        rwQueuedWork.push(decWork);
        continue;
      }
      const decOrd = decodeRwOrderRow(row);
      if (decOrd) {
        putOrder(decOrd);
        continue;
      }
      if (!isTaggedRwPlan(row.title) && !String(row.title || '').startsWith(RW_ORD_PREFIX)) {
        realPlans.push({
          id: `dp_${row.id}`,
          entry_date: String(row.plan_date || today).slice(0, 10),
          plan_text: cleanStr(row.title, 400),
          note_text: cleanStr(row.note, 400),
          created_by: row.user_id,
          created_by_name: row.user_id === user.id ? user.name : 'टीम',
          created_at: row.created_at || new Date().toISOString(),
        });
      }
    }
    const orders = [...orderMap.values()].sort((a, b) =>
      String(b.created_at || b.order_date).localeCompare(String(a.created_at || a.order_date))
    );

    // Submissions: RUDRA WORKS pending/approved queue + shop_cashbook (excluding rows already linked to a queue item) + local
    const cbSubs = (Array.isArray(sbCashbook) ? sbCashbook : [])
      .filter((row) => !linkedCashbookIds.has(String(row.id)))
      .map((row) => cashbookRowToSubmission(row, workerByName));

    const seenSubIds = new Set();
    const allSubs = [];
    for (const s of [...rwQueuedSubs, ...local.submissions, ...cbSubs]) {
      if (!s?.id || seenSubIds.has(s.id)) continue;
      seenSubIds.add(s.id);
      allSubs.push(s);
    }
    allSubs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    const daily_plans = [...local.daily_plans, ...realPlans].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    // Work Logs from daily_work_log + day_plans ⚡RWW| + local extras
    const sbWorkList = (Array.isArray(sbWorkLogs) ? sbWorkLogs : []).map((wl) => {
      const w = workerById.get(wl.worker_id);
      return {
        id: `dwl_${wl.id}`,
        entry_date: String(wl.work_date || today).slice(0, 10),
        worker_ids: wl.worker_id ? [wl.worker_id] : [],
        worker_names: [w?.name || 'कारीगर'],
        work_done: cleanStr(wl.work, 500),
        project_label: cleanStr(wl.qty, 120),
        created_at: wl.created_at || new Date().toISOString(),
      };
    });
    const work_logs = [...rwQueuedWork, ...local.work_logs, ...sbWorkList]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    // Payment QR Settings
    const rawQrUrl = cleanStr(rpcPaySettings?.upi_qr_url, 400);
    const safeQrUrl = /^(\/[a-zA-Z0-9._/-]+|https:\/\/[a-zA-Z0-9.-]+\/[^\s"'<>]+)$/.test(rawQrUrl)
      ? rawQrUrl
      : '/images/upi-qr-phonepe.png';

    const products = (Array.isArray(sbProducts) ? sbProducts : []).map((pr) => ({
      id: pr.id,
      name: cleanStr(pr.name, 140),
      category: cleanStr(pr.categories?.name || pr.category, 80),
      material: cleanStr(pr.material, 80),
    })).filter((pr) => pr.name);

    return {
      ok: true,
      _status: 200,
      user,
      today,
      categories: RW_CATEGORIES_FALLBACK,
      workers: workers.filter((w) => w.active),
      customers,
      creditors,
      projects: [...projMap.values()],
      products,
      orders,
      enquiries: (Array.isArray(sbEnquiries) ? sbEnquiries : []).map((e) => ({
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
      })),
      submissions: allSubs,
      attendance_taken: [],
      notifications: [],
      daily_plans,
      work_logs,
      payment_settings: {
        upi_id: cleanStr(rpcPaySettings?.upi_id, 120),
        upi_name: cleanStr(rpcPaySettings?.upi_name, 120) || 'Rudra Furniture Mart',
        upi_qr_url: safeQrUrl,
        upi_mc: cleanStr(rpcPaySettings?.upi_mc, 30),
      },
      capital: capitalState || null,
      gst_store: gstState || null,
    };
  }

  // 2. POST /api/rw/submissions (ALWAYS enters Pending Approval Queue + supports idempotent client_key/existing_id Auto-Save upsert!)
  if (method === 'POST' && url === '/api/rw/submissions') {
    const subType = cleanStr(body.sub_type, 40);
    const entryDate = cleanDate(body.entry_date);
    const p = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const clientKey = cleanStr(body.client_key, 40);
    let existingId = cleanStr(body.existing_id, 80);
    const autosaved = Boolean(body.autosave);

    let summaryTitle = '';
    let totalAmount = 0;
    let paymentMode = 'cash';
    let entryGroup = 'money_out';
    let noteOut = cleanStr(p.note, 280);

    if (subType === 'money_received') {
      entryGroup = 'money_in';
      const sources = (Array.isArray(p.sources) ? p.sources : []).filter((s) => num(s.amount) > 0);
      if (!sources.length) return { ok: false, _status: 400, error: 'कम से कम एक रक़म भरें' };
      totalAmount = Math.round(sources.reduce((sum, s) => sum + num(s.amount), 0) * 100) / 100;
      paymentMode = cleanMode(sources[0].payment_mode);
      const srcLabel = (s) => (s.source === 'furniture_sale' ? 'फ़र्नीचर बिक्री' : s.source === 'other_income' ? 'अन्य आमदनी' : 'ग्राहक से पैसा');
      summaryTitle = sources.length === 1
        ? `${srcLabel(sources[0])}${sources[0].customer_name ? ' · ' + cleanStr(sources[0].customer_name, 60) : ''}`
        : `${sources.length} स्रोत से पैसा आया`;
      noteOut = cleanStr(sources[0].note || p.note, 260);
    } else if (subType === 'customer_recovery') {
      entryGroup = 'money_in';
      const amt = num(p.received_today);
      if (!(amt > 0)) return { ok: false, _status: 400, error: 'मिली हुई रक़म भरें' };
      totalAmount = amt;
      paymentMode = cleanMode(p.payment_mode);
      const cname = cleanStr(p.customer_name, 120) || 'ग्राहक';
      summaryTitle = `पुराना बकाया मिला · ${cname}`;
    } else if (subType === 'daily_expenses') {
      entryGroup = 'money_out';
      const exps = (Array.isArray(p.expenses) ? p.expenses : []).filter((e) => num(e.amount) > 0);
      if (!exps.length) return { ok: false, _status: 400, error: 'कृपया रक़म (₹) लिखें' };
      totalAmount = Math.round(exps.reduce((sum, e) => sum + num(e.amount), 0) * 100) / 100;
      paymentMode = cleanMode(exps[0].payment_mode);
      const cat0 = CAT_BY_CODE.get(exps[0].category_code);
      summaryTitle = cat0 ? cat0.hi : 'अन्य खर्च';
      noteOut = cleanStr(exps[0].description || p.note, 280);
    } else if (subType === 'dues_paid') {
      entryGroup = 'money_out';
      const amt = num(p.amount_paid);
      if (!(amt > 0)) return { ok: false, _status: 400, error: 'चुकाई गई रक़म भरें' };
      totalAmount = amt;
      paymentMode = cleanMode(p.payment_mode);
      const credName = cleanStr(p.creditor_name, 120) || 'सप्लायर';
      summaryTitle = `बकाया चुकाया · ${credName}`;
    } else if (subType === 'attendance_wages') {
      entryGroup = 'money_out';
      const workers = Array.isArray(p.workers) ? p.workers : [];
      if (!workers.length) return { ok: false, _status: 400, error: 'कारीगर चुनें' };
      totalAmount = Math.round(workers.reduce((sum, w) => sum + num(w.paid_today), 0) * 100) / 100;
      paymentMode = cleanMode(workers[0].payment_mode);
      summaryTitle = `हाज़िरी और मज़दूरी · ${cleanStr(workers[0].worker_name, 80)}`;
    } else {
      return { ok: false, _status: 400, error: 'अमान्य एंट्री प्रकार' };
    }

    const encoded = encodeRwSubmissionRow({
      sub_type: subType,
      entry_date: entryDate,
      total_amount: totalAmount,
      payment_mode: paymentMode,
      summary_title: summaryTitle,
      payload: p,
      client_key: clientKey,
      user_name: user.name,
      autosaved,
    });

    let savedRow = null;
    try {
      // Recover an earlier successful upload when the phone lost its response.
      // A stable client_key makes offline retries idempotent instead of creating duplicate rows.
      if (!existingId && clientKey) {
        try {
          const { data: priorRows } = await sb
            .from('day_plans')
            .select('id,user_id,plan_date,title,note,created_at')
            .eq('plan_date', entryDate)
            .like('title', `${RW_SUB_PREFIX}${subType}|%`)
            .order('created_at', { ascending: false })
            .limit(100);
          const prior = (priorRows || []).find((row) => {
            try { return JSON.parse(row.note || '{}').k === clientKey; } catch { return false; }
          });
          if (prior?.id) existingId = `rwdp_${prior.id}`;
        } catch { /* continue with normal insert if lookup is unavailable */ }
      }

      // Idempotent UPDATE when an auto-saved row or prior offline sync already exists
      if (existingId.startsWith('rwdp_')) {
        const dpId = existingId.slice(5);
        if (UUID_RE.test(dpId)) {
          const { data, error } = await sb
            .from('day_plans')
            .update({ plan_date: encoded.plan_date, title: encoded.title, note: encoded.note })
            .eq('id', dpId)
            .select('id,user_id,plan_date,title,note,created_at')
            .maybeSingle();
          if (!error && data) savedRow = data;
        }
      }
      if (!savedRow) {
        const { data, error } = await sb
          .from('day_plans')
          .insert({
            plan_date: encoded.plan_date,
            title: encoded.title,
            note: encoded.note,
          })
          .select('id,user_id,plan_date,title,note,created_at')
          .single();
        if (!error && data) savedRow = data;
      }
    } catch {
      savedRow = null;
    }

    if (savedRow) {
      const subObj = decodeRwSubmissionRow(savedRow, {});
      // Preserve full payload fields for immediate UI rendering
      subObj.current_payload = p;
      subObj.payload = p;
      return { ok: true, _status: existingId ? 200 : 201, submission: subObj };
    }

    // Offline/RLS fallback to local storage (idempotent by clientKey / existingId)
    const existingIdx = local.submissions.findIndex(
      (s) => (existingId && s.id === existingId) || (clientKey && s.client_key === clientKey)
    );
    const subObj = {
      id: existingIdx >= 0 ? local.submissions[existingIdx].id : `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      client_key: clientKey,
      rw_code: existingIdx >= 0 ? local.submissions[existingIdx].rw_code : `RW-${Date.now().toString().slice(-5)}`,
      sub_type: subType,
      entry_group: entryGroup,
      entry_date: entryDate,
      total_amount: totalAmount,
      payment_mode: paymentMode,
      summary_title: summaryTitle,
      notes: noteOut,
      status: 'pending',
      autosaved,
      submitted_by: user.id,
      submitted_by_name: user.name,
      created_at: existingIdx >= 0 ? local.submissions[existingIdx].created_at : new Date().toISOString(),
      current_payload: p,
      payload: p,
    };
    if (existingIdx >= 0) local.submissions[existingIdx] = subObj;
    else local.submissions.unshift(subObj);
    saveLocalExtras(local);
    return { ok: true, _status: 201, submission: subObj };
  }

  // 3. DELETE /api/rw/submissions/:id
  if (method === 'DELETE' && url.startsWith('/api/rw/submissions/')) {
    const id = decodeURIComponent(url.slice('/api/rw/submissions/'.length));
    if (id.startsWith('rwdp_')) {
      const uuid = id.slice(5);
      const { error } = await sb.from('day_plans').delete().eq('id', uuid);
      if (error && user.isManager) {
        await saveApprovalDecision(sb, id, {
          status: 'deleted',
          reviewed_by: user.name,
          reviewed_at: new Date().toISOString(),
        });
        return { ok: true, _status: 200 };
      }
      if (error) return { ok: false, _status: 403, error: 'यह एंट्री हटाने की अनुमति नहीं है' };
      return { ok: true, _status: 200 };
    }
    if (id.startsWith('cb_')) {
      const uuid = id.slice(3);
      const { error } = await sb.from('shop_cashbook').delete().eq('id', uuid);
      if (error) return { ok: false, _status: 403, error: 'यह एंट्री हटाने की अनुमति नहीं है' };
      return { ok: true, _status: 200 };
    }
    const before = local.submissions.length;
    local.submissions = local.submissions.filter((s) => s.id !== id);
    if (local.submissions.length !== before) {
      saveLocalExtras(local);
      return { ok: true, _status: 200 };
    }
    return { ok: false, _status: 404, error: 'एंट्री नहीं मिली' };
  }

  // 4. POST /api/rw/daily-plans (Supports idempotent Auto-Save upsert by existing_id!)
  if (method === 'POST' && url === '/api/rw/daily-plans') {
    const entryDate = cleanDate(body.entry_date);
    const planText = cleanStr(body.plan_text, 200);
    const noteText = cleanStr(body.note_text, 300);
    const existingId = cleanStr(body.existing_id, 80);
    if (!planText && !noteText) return { ok: false, _status: 400, error: 'कृपया आज का प्लान या नोट लिखें' };

    const titleVal = planText || noteText.slice(0, 200);
    const noteVal = planText && noteText ? noteText : null;

    try {
      let data = null;
      if (existingId.startsWith('dp_') && UUID_RE.test(existingId.slice(3))) {
        const res = await sb
          .from('day_plans')
          .update({ plan_date: entryDate, title: titleVal, note: noteVal })
          .eq('id', existingId.slice(3))
          .select('id,plan_date,title,note,created_at')
          .maybeSingle();
        if (!res.error && res.data) data = res.data;
      }
      if (!data) {
        const res = await sb
          .from('day_plans')
          .insert({ plan_date: entryDate, title: titleVal, note: noteVal })
          .select('id,plan_date,title,note,created_at')
          .single();
        if (!res.error && res.data) data = res.data;
      }
      if (data) {
        const planObj = {
          id: `dp_${data.id}`,
          entry_date: data.plan_date,
          plan_text: data.title,
          note_text: data.note || '',
          created_by_name: user.name,
          created_at: data.created_at,
        };
        return { ok: true, _status: existingId ? 200 : 201, item: planObj, plan: planObj };
      }
    } catch { /* fallback */ }

    const idx = existingId ? local.daily_plans.findIndex((p) => p.id === existingId) : -1;
    const item = {
      id: idx >= 0 ? local.daily_plans[idx].id : `locp_${Date.now()}`,
      entry_date: entryDate,
      plan_text: planText,
      note_text: noteText,
      created_by_name: user.name,
      created_at: idx >= 0 ? local.daily_plans[idx].created_at : new Date().toISOString(),
    };
    if (idx >= 0) local.daily_plans[idx] = item;
    else local.daily_plans.unshift(item);
    saveLocalExtras(local);
    return { ok: true, _status: 201, item, plan: item };
  }

  // 5. DELETE /api/rw/daily-plans/:id
  if (method === 'DELETE' && url.startsWith('/api/rw/daily-plans/')) {
    const id = decodeURIComponent(url.slice('/api/rw/daily-plans/'.length));
    if (id.startsWith('dp_')) {
      const { error } = await sb.from('day_plans').delete().eq('id', id.slice(3));
      if (error) return { ok: false, _status: 403, error: 'प्लान हटाया नहीं जा सका' };
      return { ok: true, _status: 200 };
    }
    local.daily_plans = local.daily_plans.filter((p) => p.id !== id);
    saveLocalExtras(local);
    return { ok: true, _status: 200 };
  }

  // 6. POST /api/rw/work-logs (Supports idempotent Auto-Save upsert + shared day_plans sync for carpenters!)
  if (method === 'POST' && url === '/api/rw/work-logs') {
    const entryDate = cleanDate(body.entry_date);
    const workerIds = Array.isArray(body.worker_ids) ? body.worker_ids.filter((x) => UUID_RE.test(String(x || ''))) : [];
    const workerNames = Array.isArray(body.worker_names) ? body.worker_names.map((n) => cleanStr(n, 80)).filter(Boolean) : [];
    const workDone = cleanStr(body.work_done, 500);
    const projectLabel = cleanStr(body.project_label, 120);
    const existingId = cleanStr(body.existing_id, 80);
    const clientKey = cleanStr(body.client_key, 40);
    if (!workerNames.length) return { ok: false, _status: 400, error: 'कृपया कारीगर का नाम चुनें' };
    if (!workDone) return { ok: false, _status: 400, error: 'आज क्या काम किया वह लिखें' };

    // Always store/update via day_plans ⚡RWW| for carpenters OR when daily_work_log update isn't supported,
    // so both Auto-Save upsert and cross-device live visibility in Manager App ALWAYS succeed!
    const encodedWork = encodeRwWorkRow({
      entry_date: entryDate,
      worker_names: workerNames,
      work_done: workDone,
      client_key: clientKey,
      user_name: user.name,
    });

    let savedDp = null;
    try {
      if (existingId.startsWith('rwwdp_') && UUID_RE.test(existingId.slice(6))) {
        const res = await sb
          .from('day_plans')
          .update({ plan_date: encodedWork.plan_date, title: encodedWork.title, note: encodedWork.note })
          .eq('id', existingId.slice(6))
          .select('id,plan_date,title,note,created_at')
          .maybeSingle();
        if (!res.error && res.data) savedDp = res.data;
      }
      if (!savedDp) {
        const res = await sb
          .from('day_plans')
          .insert({ plan_date: encodedWork.plan_date, title: encodedWork.title, note: encodedWork.note })
          .select('id,plan_date,title,note,created_at')
          .single();
        if (!res.error && res.data) savedDp = res.data;
      }
    } catch { /* fallback */ }

    // Also mirror final (non-autosave) entries to daily_work_log when Manager/Admin submits with worker UUIDs
    if (!body.autosave && user.isManager && workerIds.length > 0 && !existingId.startsWith('rwwdp_')) {
      try {
        await sb.from('daily_work_log').insert(
          workerIds.map((wid) => ({
            work_date: entryDate,
            worker_id: wid,
            work: workDone,
            qty: projectLabel || null,
          }))
        );
      } catch { /* non-blocking */ }
    }

    if (savedDp) {
      const item = decodeRwWorkRow(savedDp);
      item.worker_ids = workerIds;
      return { ok: true, _status: existingId ? 200 : 201, item };
    }

    const idx = existingId ? local.work_logs.findIndex((w) => w.id === existingId) : -1;
    const item = {
      id: idx >= 0 ? local.work_logs[idx].id : `locw_${Date.now()}`,
      entry_date: entryDate,
      worker_ids: workerIds,
      worker_names: workerNames,
      work_done: workDone,
      project_label: projectLabel,
      created_at: idx >= 0 ? local.work_logs[idx].created_at : new Date().toISOString(),
    };
    if (idx >= 0) local.work_logs[idx] = item;
    else local.work_logs.unshift(item);
    saveLocalExtras(local);
    return { ok: true, _status: 201, item };
  }

  // 7. DELETE /api/rw/work-logs/:id
  if (method === 'DELETE' && url.startsWith('/api/rw/work-logs/')) {
    const id = decodeURIComponent(url.slice('/api/rw/work-logs/'.length));
    if (id.startsWith('rwwdp_')) {
      const { error } = await sb.from('day_plans').delete().eq('id', id.slice(6));
      if (error) return { ok: false, _status: 403, error: 'हटाया नहीं जा सका' };
      return { ok: true, _status: 200 };
    }
    if (id.startsWith('dwl_')) {
      const { error } = await sb.from('daily_work_log').delete().eq('id', id.slice(4));
      if (error) return { ok: false, _status: 403, error: 'हटाया नहीं जा सका' };
      return { ok: true, _status: 200 };
    }
    local.work_logs = local.work_logs.filter((w) => w.id !== id);
    saveLocalExtras(local);
    return { ok: true, _status: 200 };
  }

  // 8. POST /api/rw/customers
  if (method === 'POST' && url === '/api/rw/customers') {
    const name = cleanStr(body.name, 120);
    if (!name) return { ok: false, _status: 400, error: 'ग्राहक का नाम लिखें' };
    const cust = {
      id: `cust_${Date.now()}`,
      name,
      phone: cleanPhone(body.phone),
      opening_due: num(body.opening_due),
      outstanding: num(body.opening_due),
      orders: [],
    };
    local.customers.unshift(cust);
    saveLocalExtras(local);
    return { ok: true, _status: 201, customer: cust };
  }

  // 9. POST /api/rw/creditors
  if (method === 'POST' && url === '/api/rw/creditors') {
    const name = cleanStr(body.name, 120);
    if (!name) return { ok: false, _status: 400, error: 'नाम लिखें' };
    const cred = {
      id: `cred_${Date.now()}`,
      name,
      phone: cleanPhone(body.phone),
      creditor_type: cleanStr(body.creditor_type || 'supplier', 40),
      opening_due: num(body.opening_due),
      remaining_due: num(body.opening_due),
    };
    local.creditors.unshift(cred);
    saveLocalExtras(local);
    return { ok: true, _status: 201, creditor: cred };
  }

  // 10. POST /api/rw/orders (Create New Order + optional initial payment)
  if (method === 'POST' && url === '/api/rw/orders') {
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

    if (!custName) return { ok: false, _status: 400, error: 'ग्राहक का नाम लिखें' };
    if (!items.length) return { ok: false, _status: 400, error: 'कम से कम एक सामान और उसका दाम लिखें' };
    const subtotal = Math.round(items.reduce((s, it) => s + it.qty * it.rate, 0) * 100) / 100;
    const delivery = Math.round(num(body.delivery_charge) * 100) / 100;
    const discount = Math.round(num(body.discount) * 100) / 100;
    const grandTotal = Math.max(0, Math.round((subtotal + delivery - discount) * 100) / 100);
    if (!(grandTotal > 0)) return { ok: false, _status: 400, error: 'कुल रक़म 0 से ज़्यादा होनी चाहिए' };

    const pay = body.payment && typeof body.payment === 'object' ? body.payment : {};
    const paidNow = Math.min(grandTotal, Math.round(num(pay.amount) * 100) / 100);
    const payMode = cleanMode(pay.mode) === 'mixed' ? 'cash' : cleanMode(pay.mode);
    const payRef = cleanStr(pay.ref, 60);

    // Path A: Manager/Admin via staff_new_order RPC
    if (user.isManager) {
      const rpcItems = items.map((it) => ({ name: it.name, qty: it.qty, rate: it.rate, size: it.size }));
      const rpcPay = paidNow > 0 && delivery === 0 && discount === 0
        ? { amount: paidNow, mode: payMode, ref: payRef || null }
        : null;
      const { data, error } = await sb.rpc('staff_new_order', {
        p_customer: { name: custName, phone, email, address: addressLine, city },
        p_items: rpcItems,
        p_payment: rpcPay,
        p_date: orderDate,
        p_status: status,
        p_note: notes || null,
        p_offers: null,
      });
      if (!error && data?.ok && data.order_id) {
        let invoiceNumber = cleanStr(data.invoice_number, 60);
        let finalPaid = num(data.paid);
        if (delivery > 0 || discount > 0) {
          await sb.from('orders').update({
            subtotal,
            delivery_charge: delivery,
            discount,
            total: grandTotal,
          }).eq('id', data.order_id);
          if (paidNow > 0) {
            const payRes = await sb.rpc('record_payment', {
              p_order_id: data.order_id,
              p_amount: paidNow,
              p_mode: payMode,
              p_ref: payRef || null,
            });
            if (payRes?.data?.ok) {
              finalPaid = num(payRes.data.paid ?? paidNow);
              invoiceNumber = cleanStr(payRes.data.invoice_number || invoiceNumber, 60);
            }
          }
        }
        const due = Math.max(0, Math.round((grandTotal - finalPaid) * 100) / 100);
        const orderObj = {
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
        };
        return { ok: true, _status: 201, order: orderObj, invoice_number: invoiceNumber };
      }
    }

    // Path B: Senior carpenter with valid 10-digit phone -> create_direct_shop_purchase RPC
    if (phone && delivery === 0 && discount === 0) {
      const mainItem = items[0];
      const extraDesc = items.length > 1
        ? items.map((it) => `${it.name} x${it.qty} (${it.rate})`).join(', ') + (notes ? ` · ${notes}` : '')
        : notes;
      const { data: dData, error: dErr } = await sb.rpc('create_direct_shop_purchase', {
        p_customer: { full_name: custName, phone, email, address_line: addressLine || 'Shop counter sale', city, state: 'Uttar Pradesh', pincode: '222125' },
        p_product_name: mainItem.name,
        p_description: extraDesc || mainItem.size || '',
        p_quantity: mainItem.qty,
        p_agreed_amount: grandTotal,
      });
      if (!dErr && dData?.ok && dData.order_id) {
        if (paidNow > 0) {
          await sb.rpc('staff_payment_submit', {
            p_order: dData.order_id,
            p_amount: paidNow,
            p_mode: payMode,
            p_ref: payRef || null,
          }).catch(() => {});
        }
        const due = Math.max(0, Math.round((grandTotal - paidNow) * 100) / 100);
        return {
          ok: true,
          _status: 201,
          pending_verify: paidNow > 0,
          order: {
            id: dData.order_id,
            order_number: dData.order_number,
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
        };
      }
    }

    // Path C: Cross-device RUDRA WORKS order sync (day_plans ⚡RWO| + local fallback)
    const ordNo = `RF-${orderDate.replace(/-/g, '').slice(2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const orderPayload = {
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
      payments: paidNow > 0 ? [{ amount: paidNow, mode: payMode, status: user.isManager ? 'verified' : 'pending', ref: payRef, date: orderDate }] : [],
      created_at: new Date().toISOString(),
      order_date: orderDate,
    };

    try {
      const { data: dpRow, error: dpErr } = await sb
        .from('day_plans')
        .insert({
          plan_date: orderDate,
          title: `${RW_ORD_PREFIX}${ordNo}`,
          note: JSON.stringify(orderPayload),
        })
        .select('id,plan_date,title,note,created_at')
        .single();
      if (!dpErr && dpRow) {
        const orderObj = decodeRwOrderRow(dpRow);
        return { ok: true, _status: 201, order: orderObj, invoice_number: '' };
      }
    } catch { /* fallback to local */ }

    const localOrder = { id: `rwoloc_${Date.now()}`, ...orderPayload };
    local.orders.unshift(localOrder);
    saveLocalExtras(local);
    return { ok: true, _status: 201, order: localOrder, invoice_number: '' };
  }

  // 11. POST /api/rw/orders/:id/pay (Record installment / full due on an order)
  if (method === 'POST' && /^\/api\/rw\/orders\/[^/]+\/pay$/.test(url)) {
    const orderId = decodeURIComponent(url.split('/')[4] || '');
    const amount = Math.round(num(body.amount) * 100) / 100;
    const payMode = cleanMode(body.mode) === 'mixed' ? 'cash' : cleanMode(body.mode);
    const payRef = cleanStr(body.ref, 60);
    const entryDate = cleanDate(body.entry_date);
    if (!(amount > 0)) return { ok: false, _status: 400, error: 'कृपया सही रक़म (₹) लिखें' };

    if (UUID_RE.test(orderId)) {
      let rpcRes;
      if (user.isManager) {
        rpcRes = await sb.rpc('record_payment', {
          p_order_id: orderId,
          p_amount: amount,
          p_mode: payMode,
          p_ref: payRef || null,
        });
      } else {
        rpcRes = await sb.rpc('staff_payment_submit', {
          p_order: orderId,
          p_amount: amount,
          p_mode: payMode,
          p_ref: payRef || null,
        });
      }
      if (rpcRes.error || !rpcRes.data?.ok) {
        return { ok: false, _status: 400, error: rpcRes.error?.message || rpcRes.data?.message || 'भुगतान सेव नहीं हुआ' };
      }
      const d = rpcRes.data;
      if (user.isManager && entryDate && entryDate !== today) {
        try {
          const isoTs = `${entryDate}T12:00:00+05:30`;
          const { data: latest } = await sb
            .from('customer_payment_submissions')
            .select('id')
            .eq('order_id', orderId)
            .eq('status', 'verified')
            .eq('amount', amount)
            .order('submitted_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (latest?.id) {
            await sb.from('customer_payment_submissions').update({ verified_at: isoTs, submitted_at: isoTs }).eq('id', latest.id);
          }
        } catch { /* ignore backdate error */ }
      }
      return {
        ok: true,
        _status: 200,
        status: d.status || (user.isManager ? 'verified' : 'pending'),
        paid: d.paid != null ? num(d.paid) : undefined,
        balance: d.balance != null ? num(d.balance) : undefined,
        invoice_number: cleanStr(d.invoice_number, 60),
        payment: { amount, mode: payMode, status: d.status || (user.isManager ? 'verified' : 'pending'), ref: payRef, date: entryDate },
      };
    }

    if (orderId.startsWith('rwodp_')) {
      const dpUuid = orderId.slice(6);
      const { data: row } = await sb.from('day_plans').select('id,plan_date,title,note,created_at').eq('id', dpUuid).maybeSingle();
      if (!row) return { ok: false, _status: 404, error: 'ऑर्डर नहीं मिला' };
      const parsed = JSON.parse(row.note || '{}');
      const pays = Array.isArray(parsed.payments) ? parsed.payments : [];
      pays.push({ amount, mode: payMode, status: user.isManager ? 'verified' : 'pending', ref: payRef, date: entryDate });
      const paidTotal = Math.round((num(parsed.paid) + amount) * 100) / 100;
      const total = num(parsed.total);
      parsed.paid = paidTotal;
      parsed.due = Math.max(0, Math.round((total - paidTotal) * 100) / 100);
      parsed.payment_status = paidTotal >= total - 0.01 ? 'paid' : 'partial';
      parsed.payments = pays;
      await sb.from('day_plans').update({ note: JSON.stringify(parsed) }).eq('id', dpUuid);
      return {
        ok: true,
        _status: 200,
        paid: paidTotal,
        balance: parsed.due,
        invoice_number: cleanStr(parsed.invoice_number, 60),
        payment: { amount, mode: payMode, status: 'verified', ref: payRef, date: entryDate },
      };
    }

    const loc = local.orders.find((o) => o.id === orderId);
    if (loc) {
      loc.payments = Array.isArray(loc.payments) ? loc.payments : [];
      loc.payments.push({ amount, mode: payMode, status: 'verified', ref: payRef, date: entryDate });
      loc.paid = Math.round((num(loc.paid) + amount) * 100) / 100;
      loc.due = Math.max(0, Math.round((num(loc.total) - loc.paid) * 100) / 100);
      loc.payment_status = loc.due <= 0.01 ? 'paid' : 'partial';
      saveLocalExtras(local);
      return { ok: true, _status: 200, paid: loc.paid, balance: loc.due, invoice_number: loc.invoice_number || '' };
    }
    return { ok: false, _status: 404, error: 'ऑर्डर नहीं मिला' };
  }

  // 12. POST /api/rw/orders/:id/bill (Generate official invoice when eligible)
  if (method === 'POST' && /^\/api\/rw\/orders\/[^/]+\/bill$/.test(url)) {
    const orderId = decodeURIComponent(url.split('/')[4] || '');
    if (user.isManager && UUID_RE.test(orderId)) {
      try {
        const { data, error } = await sb.rpc('generate_bill', { p_order: orderId });
        if (!error && data?.ok && data.invoice_number) {
          return { ok: true, _status: 200, invoice_number: data.invoice_number, official: true };
        }
      } catch { /* fallback to receipt number */ }
    }
    return { ok: true, _status: 200, invoice_number: '', official: false };
  }

  // 13. GET /api/rw/management-analytics (Read-only analytics from Rudra Management for Rudra Chief, MD & Admin)
  if (method === 'GET' && url.startsWith('/api/rw/management-analytics')) {
    if (!user.canViewAnalytics) {
      return { ok: false, _status: 403, error: 'एनालिटिक्स की अनुमति नहीं है' };
    }
    const qs = new URLSearchParams(url.includes('?') ? url.split('?')[1] : '');
    const section = cleanStr(qs.get('section') || 'orders', 24);
    const fromDate = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('from') || '') ? qs.get('from') : '';
    const toDate = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('to') || '') ? qs.get('to') : '';
    const ym = /^\d{4}-\d{2}$/.test(qs.get('month') || '') ? qs.get('month') : today.slice(0, 7);
    const monthStart = `${ym}-01`;
    const safe = async (promise, fallback) => {
      try {
        const r = await promise;
        if (r?.error) return fallback;
        return r?.data ?? fallback;
      } catch {
        return fallback;
      }
    };

    if (section === 'orders') {
      let q = sb
        .from('orders')
        .select('id,order_number,customer_name,phone,city,total,status,payment_status,created_at,order_items(product_name,quantity,unit_price,line_total),customer_payment_submissions(amount,status,mode)')
        .order('created_at', { ascending: false })
        .limit(500);
      if (fromDate) q = q.gte('created_at', `${fromDate}T00:00:00+05:30`);
      const orders = await safe(q, []);
      return { ok: true, _status: 200, section, orders };
    }

    if (section === 'wages') {
      const f = fromDate || monthStart;
      const t = toDate || today;
      const [workers, attendance, worker_payments, work_logs] = await Promise.all([
        safe(sb.from('shop_workers').select('id,name,work_type,daily_wage,is_active').order('name'), []),
        safe(sb.from('shop_attendance').select('worker_id,work_date,status,overtime_hours').gte('work_date', f).lte('work_date', t).order('work_date', { ascending: false }).limit(5000), []),
        safe(sb.from('shop_worker_payments').select('id,worker_id,paid_on,amount,kind,mode,note').gte('paid_on', f).lte('paid_on', t).order('paid_on', { ascending: false }).limit(5000), []),
        safe(sb.from('daily_work_log').select('worker_id,work_date,work,qty').gte('work_date', f).lte('work_date', t).limit(5000), []),
      ]);
      return { ok: true, _status: 200, section, workers, attendance, worker_payments, work_logs };
    }

    if (section === 'month') {
      const [msRpc, wsRpc, cbRows, ordRows, attRows, wRows] = await Promise.all([
        safe(sb.rpc('shop_month_summary', { p_month: monthStart }), null),
        safe(sb.rpc('shop_wage_summary', { p_month: monthStart }), null),
        safe(sb.from('shop_cashbook').select('entry_date,direction,category,amount,mode').gte('entry_date', fromDate || monthStart).lte('entry_date', toDate || today).limit(2000), []),
        safe(sb.from('orders').select('total,status,payment_status,created_at,customer_payment_submissions(amount,status)').neq('status', 'cancelled').gte('created_at', `${fromDate || monthStart}T00:00:00+05:30`).lte('created_at', `${toDate || today}T23:59:59+05:30`).limit(500), []),
        safe(sb.from('shop_attendance').select('worker_id,status,overtime_hours').gte('work_date', fromDate || monthStart).lte('work_date', toDate || today).limit(5000), []),
        safe(sb.from('shop_workers').select('id,daily_wage,work_type'), []),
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
        month_summary = {
          money_in, money_out, cash_change, attendance_days,
          by_category: [...catMap.values()].sort((a, b) => b.total - a.total),
          orders_count: ordRows.length, orders_value, unpaid_orders_value,
        };
      }
      let wage_summary = Array.isArray(wsRpc) ? wsRpc : [];
      if (!wage_summary.length && wRows.length) {
        const payRows = await safe(sb.from('shop_worker_payments').select('worker_id,amount,kind').gte('paid_on', fromDate || monthStart).lte('paid_on', toDate || today).limit(3000), []);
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
      return { ok: true, _status: 200, section, month_summary, wage_summary };
    }

    if (section === 'kpi') {
      const kpiRpc = await safe(sb.rpc('workers_kpi', { p_month: monthStart }), null);
      if (kpiRpc && Array.isArray(kpiRpc.workers)) {
        return { ok: true, _status: 200, section, kpi: kpiRpc };
      }
      const [workers, attRows, logRows] = await Promise.all([
        safe(sb.from('shop_workers').select('id,name,work_type,is_active').eq('is_active', true).order('name'), []),
        safe(sb.from('shop_attendance').select('worker_id,work_date,status,check_in,check_out,overtime_hours').gte('work_date', fromDate || monthStart).lte('work_date', toDate || today).limit(5000), []),
        safe(sb.from('daily_work_log').select('worker_id,work_date,work,qty').gte('work_date', fromDate || monthStart).lte('work_date', toDate || today).limit(3000), []),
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
      return { ok: true, _status: 200, section, kpi: { settings: {}, workers: built } };
    }

    // section === 'work'
    const f = fromDate || today;
    const t = toDate || f;
    const repRpc = await safe(sb.rpc('work_report', { p_from: f, p_to: t }), null);
    if (repRpc && repRpc.ok) {
      return { ok: true, _status: 200, section, work_report: repRpc };
    }
    const [workers, attRows, logRows] = await Promise.all([
      safe(sb.from('shop_workers').select('id,name'), []),
      safe(sb.from('shop_attendance').select('worker_id,work_date,status').gte('work_date', f).lte('work_date', t).limit(5000), []),
      safe(sb.from('daily_work_log').select('worker_id,work_date,work,qty,created_at').gte('work_date', f).lte('work_date', t).order('created_at', { ascending: false }).limit(2000), []),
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
    return {
      ok: true,
      _status: 200,
      section,
      work_report: {
        ok: true,
        workers,
        attendance: [...byDate.values()],
        tasks: logRows.map((l) => ({ date: l.work_date, time: String(l.created_at || '').slice(11, 16), worker: wName.get(l.worker_id) || '—', title: l.work, late: false })),
        steps: [],
      },
    };
  }

  return { ok: false, _status: 404, error: 'सेवा उपलब्ध नहीं है' };
}
