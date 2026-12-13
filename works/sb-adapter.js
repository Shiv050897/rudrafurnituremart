// Direct Supabase Adapter for RUDRA WORKS
// Enables RUDRA WORKS to run seamlessly on static hosts (Cloudflare Pages / rudrafurnituremart.com)
// as well as whenever the local Express /api/rw/* proxy is unavailable.

export const RW_CATEGORIES_FALLBACK = [
  {
    code: 'raw_material',
    icon: '🪵',
    hi: 'कच्चा माल',
    en: 'Raw Material',
    ledger: 'raw_material',
    isHousehold: false,
    subItems: [],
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

const CAT_BY_CODE = new Map(RW_CATEGORIES_FALLBACK.map((c) => [c.code, c]));
const LOCAL_STORE_KEY = 'rw_direct_sb_local_v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

function daysAgoIST(days) {
  return new Date(Date.now() + 330 * 60000 - days * 86400000).toISOString().slice(0, 10);
}

function cleanStr(v, max = 260) {
  return String(v ?? '').trim().slice(0, max);
}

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

function cleanMode(v) {
  const m = String(v || 'cash').toLowerCase();
  return ['cash', 'upi', 'bank', 'mixed'].includes(m) ? m : 'cash';
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function loadLocalExtras() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_STORE_KEY) || '{}');
    return {
      submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
      daily_plans: Array.isArray(raw.daily_plans) ? raw.daily_plans : [],
      work_logs: Array.isArray(raw.work_logs) ? raw.work_logs : [],
      customers: Array.isArray(raw.customers) ? raw.customers : [],
      creditors: Array.isArray(raw.creditors) ? raw.creditors : [],
    };
  } catch {
    return { submissions: [], daily_plans: [], work_logs: [], customers: [], creditors: [] };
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
    }));
  } catch {
    // ignore storage quota errors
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
  } catch {
    // try rpc fallback below
  }
  if (!role) {
    try {
      const { data: rpcRole } = await sb.rpc('my_role');
      if (typeof rpcRole === 'string') role = rpcRole.toLowerCase();
    } catch {
      // ignore
    }
  }

  if (!['admin', 'staff', 'senior_carpenter'].includes(role)) {
    return {
      ok: false,
      _status: 403,
      error: 'यह ऐप सिर्फ़ रुद्र फ़र्नीचर मार्ट की टीम के लिए है · Team access required',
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
      sbPlans,
      sbWorkLogs,
      sbStoreSetting,
    ] = await Promise.all([
      safe(sb.from('shop_workers').select('id,name,phone,work_type,daily_wage,is_active').order('name'), []),
      safe(sb.rpc('workshop_attendance', { p_date: today }), null),
      user.isManager
        ? safe(sb.from('orders').select('id,order_number,customer_name,phone,total,status,created_at').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(250), [])
        : Promise.resolve([]),
      user.isManager
        ? safe(sb.from('customer_payment_submissions').select('order_id,amount,status').eq('status', 'verified').limit(500), [])
        : Promise.resolve([]),
      user.isManager ? safe(sb.rpc('dues_list'), null) : Promise.resolve(null),
      user.isManager
        ? safe(sb.from('shop_dues').select('id,kind,party,phone,amount,paid,note,settled_at').is('settled_at', null).limit(200), [])
        : Promise.resolve([]),
      safe(sb.rpc('workshop_orders'), []),
      safe(sb.from('projects').select('id,project_code,order_id,order_number,customer_name,project_name,status,approved_order_value').order('created_at', { ascending: false }).limit(200), []),
      safe(sb.rpc('erp_projects_list'), []),
      safe(sb.rpc('get_public_payment_settings'), null),
      safe(sb.from('shop_cashbook').select('id,entry_date,direction,category,amount,mode,party,note,created_at').gte('entry_date', since).order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(500), []),
      safe(sb.from('day_plans').select('id,user_id,plan_date,title,note,created_at').gte('plan_date', daysAgoIST(60)).order('created_at', { ascending: false }).limit(150), []),
      safe(sb.from('daily_work_log').select('id,worker_id,work_date,work,qty,created_at').gte('work_date', daysAgoIST(60)).order('created_at', { ascending: false }).limit(300), []),
      safe(sb.from('site_settings').select('value').eq('key', 'rudra_works_store_v1').maybeSingle(), null),
    ]);

    const mirror = sbStoreSetting?.value && typeof sbStoreSetting.value === 'object' ? sbStoreSetting.value : {};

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
    for (const p of Array.isArray(sbPayments) ? sbPayments : []) {
      paidByOrder.set(p.order_id, (paidByOrder.get(p.order_id) || 0) + num(p.amount));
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
        customer_name: cleanStr(p.customer_name, 120),
        project_name: cleanStr(p.project_name, 160),
      });
    }

    // Submissions from shop_cashbook + local extras
    const cbSubs = (Array.isArray(sbCashbook) ? sbCashbook : []).map((row) => cashbookRowToSubmission(row, workerByName));
    const allSubs = [...local.submissions, ...cbSubs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    // Daily Plans from day_plans + local extras
    const sbPlanList = (Array.isArray(sbPlans) ? sbPlans : []).map((p) => ({
      id: `dp_${p.id}`,
      entry_date: String(p.plan_date || today).slice(0, 10),
      plan_text: cleanStr(p.title, 400),
      note_text: cleanStr(p.note, 400),
      created_by: p.user_id,
      created_by_name: user.name,
      created_at: p.created_at || new Date().toISOString(),
    }));
    const daily_plans = [...local.daily_plans, ...sbPlanList].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    // Work Logs from daily_work_log + local extras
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
    const work_logs = [...local.work_logs, ...sbWorkList].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    // Payment QR Settings
    const rawQrUrl = cleanStr(rpcPaySettings?.upi_qr_url, 400);
    const safeQrUrl = /^(\/[a-zA-Z0-9._/-]+|https:\/\/[a-zA-Z0-9.-]+\/[^\s"'<>]+)$/.test(rawQrUrl)
      ? rawQrUrl
      : '/images/upi-qr-phonepe.png';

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
    };
  }

  // 2. POST /api/rw/submissions
  if (method === 'POST' && url === '/api/rw/submissions') {
    const subType = cleanStr(body.sub_type, 40);
    const entryDate = cleanDate(body.entry_date);
    const p = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const rowsToInsert = [];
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
      summaryTitle = sources.length === 1 ? `${srcLabel(sources[0])}${sources[0].customer_name ? ' · ' + cleanStr(sources[0].customer_name, 60) : ''}` : `${sources.length} स्रोत से पैसा आया`;
      noteOut = cleanStr(sources[0].note, 260);
      for (const s of sources) {
        rowsToInsert.push({
          entry_date: entryDate,
          direction: 'in',
          category: srcLabel(s),
          amount: num(s.amount),
          mode: cleanMode(s.payment_mode) === 'mixed' ? 'cash' : cleanMode(s.payment_mode),
          party: cleanStr(s.customer_name || user.name, 120),
          note: cleanStr(s.note, 280) || null,
        });
      }
    } else if (subType === 'customer_recovery') {
      entryGroup = 'money_in';
      const amt = num(p.received_today);
      if (!(amt > 0)) return { ok: false, _status: 400, error: 'मिली हुई रक़म भरें' };
      totalAmount = amt;
      paymentMode = cleanMode(p.payment_mode);
      const cname = cleanStr(p.customer_name, 120) || 'ग्राहक';
      summaryTitle = `पुराना बकाया मिला · ${cname}`;
      rowsToInsert.push({
        entry_date: entryDate,
        direction: 'in',
        category: 'पुराना बकाया मिला',
        amount: amt,
        mode: paymentMode === 'mixed' ? 'cash' : paymentMode,
        party: cname,
        note: noteOut || null,
      });
    } else if (subType === 'daily_expenses') {
      entryGroup = 'money_out';
      const exps = (Array.isArray(p.expenses) ? p.expenses : []).filter((e) => num(e.amount) > 0);
      if (!exps.length) return { ok: false, _status: 400, error: 'कृपया रक़म (₹) लिखें' };
      totalAmount = Math.round(exps.reduce((sum, e) => sum + num(e.amount), 0) * 100) / 100;
      paymentMode = cleanMode(exps[0].payment_mode);
      const cat0 = CAT_BY_CODE.get(exps[0].category_code);
      summaryTitle = cat0 ? cat0.hi : 'अन्य खर्च';
      noteOut = cleanStr(exps[0].description || p.note, 280);
      for (const ex of exps) {
        const c = CAT_BY_CODE.get(ex.category_code);
        rowsToInsert.push({
          entry_date: entryDate,
          direction: 'out',
          category: c ? c.hi : 'अन्य खर्च',
          amount: num(ex.amount),
          mode: cleanMode(ex.payment_mode) === 'mixed' ? 'cash' : cleanMode(ex.payment_mode),
          party: cleanStr(ex.paid_to || user.name, 120),
          note: cleanStr(ex.description || p.note, 280) || null,
        });
      }
    } else if (subType === 'dues_paid') {
      entryGroup = 'money_out';
      const amt = num(p.amount_paid);
      if (!(amt > 0)) return { ok: false, _status: 400, error: 'चुकाई गई रक़म भरें' };
      totalAmount = amt;
      paymentMode = cleanMode(p.payment_mode);
      const credName = cleanStr(p.creditor_name, 120) || 'सप्लायर';
      summaryTitle = `बकाया चुकाया · ${credName}`;
      rowsToInsert.push({
        entry_date: entryDate,
        direction: 'out',
        category: 'बकाया चुकाया',
        amount: amt,
        mode: paymentMode === 'mixed' ? 'cash' : paymentMode,
        party: credName,
        note: noteOut || null,
      });
    } else if (subType === 'attendance_wages') {
      entryGroup = 'money_out';
      const workers = Array.isArray(p.workers) ? p.workers : [];
      if (!workers.length) return { ok: false, _status: 400, error: 'कारीगर चुनें' };
      const attMap = { present: 'present', half_day: 'half', absent: 'absent', leave: 'paid_leave' };
      totalAmount = Math.round(workers.reduce((sum, w) => sum + num(w.paid_today), 0) * 100) / 100;
      paymentMode = cleanMode(workers[0].payment_mode);
      summaryTitle = `हाज़िरी और मज़दूरी · ${cleanStr(workers[0].worker_name, 80)}`;

      for (const w of workers) {
        const sbStatus = attMap[w.attendance_status] || 'present';
        if (UUID_RE.test(String(w.worker_id || ''))) {
          // Mark attendance (works for admin, staff, AND senior_carpenter!)
          try {
            const { error: rpcErr } = await sb.rpc('workshop_mark_attendance', {
              p_worker: w.worker_id,
              p_status: sbStatus,
              p_date: entryDate,
            });
            if (rpcErr) {
              await sb.from('shop_attendance').upsert(
                { worker_id: w.worker_id, work_date: entryDate, status: sbStatus, overtime_hours: num(w.overtime_hours) },
                { onConflict: 'worker_id,work_date' }
              );
            }
          } catch {
            // non-blocking
          }
          if (num(w.paid_today) > 0) {
            try {
              await sb.from('shop_worker_payments').insert({
                worker_id: w.worker_id,
                amount: num(w.paid_today),
                kind: 'wage',
                mode: cleanMode(w.payment_mode) === 'upi' ? 'upi' : 'cash',
                paid_on: entryDate,
                note: cleanStr(w.attendance_status, 80),
              });
            } catch {
              // non-blocking
            }
          }
        }
        if (num(w.paid_today) > 0) {
          rowsToInsert.push({
            entry_date: entryDate,
            direction: 'out',
            category: 'मज़दूरी',
            amount: num(w.paid_today),
            mode: cleanMode(w.payment_mode) === 'mixed' ? 'cash' : cleanMode(w.payment_mode),
            party: cleanStr(w.worker_name, 120),
            note: cleanStr(w.attendance_status, 80),
          });
        }
      }
    } else {
      return { ok: false, _status: 400, error: 'अमान्य एंट्री प्रकार' };
    }

    let persistedToSupabase = false;
    let firstInsertedId = '';
    if (rowsToInsert.length > 0) {
      try {
        const { data: ins, error: insErr } = await sb.from('shop_cashbook').insert(rowsToInsert).select('id');
        if (!insErr && Array.isArray(ins) && ins.length > 0) {
          persistedToSupabase = true;
          firstInsertedId = ins[0].id;
        }
      } catch {
        persistedToSupabase = false;
      }
    } else if (subType === 'attendance_wages') {
      // Zero-paid attendance mark: record locally so card shows status immediately
      persistedToSupabase = false;
    }

    const subObj = {
      id: persistedToSupabase && firstInsertedId ? `cb_${firstInsertedId}` : `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rw_code: `RW-${Date.now().toString().slice(-5)}`,
      sub_type: subType,
      entry_group: entryGroup,
      entry_date: entryDate,
      total_amount: totalAmount,
      payment_mode: paymentMode,
      summary_title: summaryTitle,
      notes: noteOut,
      status: persistedToSupabase ? 'approved' : 'pending',
      created_at: new Date().toISOString(),
      current_payload: p,
      payload: p,
    };

    if (!persistedToSupabase) {
      local.submissions.unshift(subObj);
      saveLocalExtras(local);
    }

    return { ok: true, _status: 201, submission: subObj };
  }

  // 3. DELETE /api/rw/submissions/:id
  if (method === 'DELETE' && url.startsWith('/api/rw/submissions/')) {
    const id = decodeURIComponent(url.slice('/api/rw/submissions/'.length));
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

  // 4. POST /api/rw/daily-plans
  if (method === 'POST' && url === '/api/rw/daily-plans') {
    const entryDate = cleanDate(body.entry_date);
    const planText = cleanStr(body.plan_text, 200);
    const noteText = cleanStr(body.note_text, 300);
    if (!planText && !noteText) return { ok: false, _status: 400, error: 'कृपया आज का प्लान या नोट लिखें' };
    try {
      const { data, error } = await sb
        .from('day_plans')
        .insert({
          plan_date: entryDate,
          title: planText || noteText.slice(0, 200),
          note: planText && noteText ? noteText : null,
        })
        .select('id,plan_date,title,note,created_at')
        .single();
      if (!error && data) {
        return {
          ok: true,
          _status: 201,
          plan: {
            id: `dp_${data.id}`,
            entry_date: data.plan_date,
            plan_text: data.title,
            note_text: data.note || '',
            created_by_name: user.name,
            created_at: data.created_at,
          },
        };
      }
    } catch {
      // fallback to local
    }
    const item = {
      id: `locp_${Date.now()}`,
      entry_date: entryDate,
      plan_text: planText,
      note_text: noteText,
      created_by_name: user.name,
      created_at: new Date().toISOString(),
    };
    local.daily_plans.unshift(item);
    saveLocalExtras(local);
    return { ok: true, _status: 201, plan: item };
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

  // 6. POST /api/rw/work-logs
  if (method === 'POST' && url === '/api/rw/work-logs') {
    const entryDate = cleanDate(body.entry_date);
    const workerIds = Array.isArray(body.worker_ids) ? body.worker_ids.filter((x) => UUID_RE.test(String(x || ''))) : [];
    const workerNames = Array.isArray(body.worker_names) ? body.worker_names.map((n) => cleanStr(n, 80)).filter(Boolean) : [];
    const workDone = cleanStr(body.work_done, 500);
    const projectLabel = cleanStr(body.project_label, 120);
    if (!workerNames.length) return { ok: false, _status: 400, error: 'कृपया कारीगर का नाम चुनें' };
    if (!workDone) return { ok: false, _status: 400, error: 'आज क्या काम किया वह लिखें' };

    let savedInSb = false;
    if (workerIds.length > 0) {
      try {
        const rows = workerIds.map((wid) => ({
          work_date: entryDate,
          worker_id: wid,
          work: workDone,
          qty: projectLabel || null,
        }));
        const { error } = await sb.from('daily_work_log').insert(rows);
        if (!error) savedInSb = true;
      } catch {
        savedInSb = false;
      }
    }
    if (!savedInSb) {
      const item = {
        id: `locw_${Date.now()}`,
        entry_date: entryDate,
        worker_ids: workerIds,
        worker_names: workerNames,
        work_done: workDone,
        project_label: projectLabel,
        created_at: new Date().toISOString(),
      };
      local.work_logs.unshift(item);
      saveLocalExtras(local);
    }
    return { ok: true, _status: 201 };
  }

  // 7. DELETE /api/rw/work-logs/:id
  if (method === 'DELETE' && url.startsWith('/api/rw/work-logs/')) {
    const id = decodeURIComponent(url.slice('/api/rw/work-logs/'.length));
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

  return { ok: false, _status: 404, error: 'सेवा उपलब्ध नहीं है' };
}
