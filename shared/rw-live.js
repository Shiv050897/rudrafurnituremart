// Shared Live Sync & Approval Engine for RUDRA WORKS <-> Rudra Management App
// Works seamlessly in BOTH Direct Supabase mode (Cloudflare Pages / rudrafurnituremart.com)
// AND Express /api/rw/* mode (AI Studio / Node server) using Supabase Realtime WebSockets.

export const RW_CHANNEL_NAME = 'rudra-works-live';
export const RW_APPROVALS_KEY = 'rw_approvals_v1';
export const RW_ORDERS_MIRROR_KEY = 'rw_orders_mirror_v1';
export const RW_CAPITAL_KEY = 'rfm_capital_v1';
export const RW_GST_KEY = 'rfm_gst_v1';
export const RW_ACCT_KEY = 'rfm_accounting_v1';
export const RW_SUB_PREFIX = '⚡RW|';
export const RW_WORK_PREFIX = '⚡RWW|';
export const RW_ORD_PREFIX = '⚡RWO|';
export const RW_BC_NAME = 'rudra-live-sync';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function cleanStr(v, max = 260) {
  return String(v ?? '').trim().slice(0, max);
}

export function cleanNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

export function cleanMode(v) {
  const m = String(v || 'cash').toLowerCase();
  return ['cash', 'upi', 'bank', 'mixed'].includes(m) ? m : 'cash';
}

export function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

export function daysAgoIST(days) {
  return new Date(Date.now() + 330 * 60000 - days * 86400000).toISOString().slice(0, 10);
}

export function isTaggedRwPlan(title) {
  const t = String(title || '');
  return t.startsWith(RW_SUB_PREFIX) || t.startsWith(RW_WORK_PREFIX) || t.startsWith(RW_ORD_PREFIX);
}

// ---------- Compact Codec for Pending RUDRA WORKS Submissions in day_plans ----------
// day_plans constraints: title <= 200 chars, note <= 300 chars.
// Senior carpenters, staff, and admin can ALL insert/update/delete their own rows,
// and admin (owner) can select ALL rows across all team users.

export function encodeRwSubmissionRow({ sub_type, entry_date, total_amount, payment_mode, summary_title, payload, client_key, user_name, autosaved = false }) {
  const safeSub = cleanStr(sub_type, 30);
  const amt = cleanNum(total_amount);
  const mode = cleanMode(payment_mode);
  const titleBase = `${RW_SUB_PREFIX}${safeSub}|${amt}|${mode}|`;
  const titleSummary = cleanStr(summary_title, Math.max(20, 198 - titleBase.length)).replace(/\|/g, '/');
  const title = (titleBase + titleSummary).slice(0, 200);

  const p = payload && typeof payload === 'object' ? payload : {};
  const meta = {
    k: cleanStr(client_key, 36),
    u: cleanStr(user_name, 36),
  };
  if (autosaved) meta.a = 1;

  if (safeSub === 'money_received') {
    const s0 = Array.isArray(p.sources) && p.sources[0] ? p.sources[0] : {};
    if (s0.source) meta.sr = cleanStr(s0.source, 24);
    if (s0.customer_name) meta.p = cleanStr(s0.customer_name, 48);
    if (s0.note || p.note) meta.n = cleanStr(s0.note || p.note, 90);
    if (Array.isArray(p.sources) && p.sources.length > 1) meta.sc = p.sources.length;
  } else if (safeSub === 'customer_recovery') {
    if (p.customer_name) meta.p = cleanStr(p.customer_name, 48);
    if (p.note) meta.n = cleanStr(p.note, 90);
    if (p.order_label) meta.o = cleanStr(p.order_label, 24);
  } else if (safeSub === 'daily_expenses') {
    const e0 = Array.isArray(p.expenses) && p.expenses[0] ? p.expenses[0] : {};
    if (e0.category_code) meta.c = cleanStr(e0.category_code, 28);
    if (e0.paid_to) meta.p = cleanStr(e0.paid_to, 48);
    if (e0.description || p.note) meta.n = cleanStr(e0.description || p.note, 100);
  } else if (safeSub === 'dues_paid') {
    if (p.creditor_name) meta.p = cleanStr(p.creditor_name, 48);
    if (p.liability_type) meta.lt = cleanStr(p.liability_type, 24);
    if (p.note) meta.n = cleanStr(p.note, 90);
  } else if (safeSub === 'attendance_wages') {
    const w0 = Array.isArray(p.workers) && p.workers[0] ? p.workers[0] : {};
    if (w0.worker_id) meta.w = cleanStr(w0.worker_id, 40);
    if (w0.worker_name) meta.p = cleanStr(w0.worker_name, 48);
    if (w0.attendance_status) meta.as = cleanStr(w0.attendance_status, 14);
    if (cleanNum(w0.overtime_hours) > 0) meta.oh = cleanNum(w0.overtime_hours);
    if (cleanNum(w0.overtime_pay) > 0) meta.op = cleanNum(w0.overtime_pay);
  }

  let noteJson = JSON.stringify(meta);
  if (noteJson.length > 300) {
    if (meta.n) meta.n = meta.n.slice(0, Math.max(0, meta.n.length - (noteJson.length - 295)));
    noteJson = JSON.stringify(meta);
  }
  if (noteJson.length > 300) {
    delete meta.n;
    noteJson = JSON.stringify(meta).slice(0, 300);
  }

  return {
    plan_date: /^\d{4}-\d{2}-\d{2}$/.test(String(entry_date || '')) ? entry_date : todayIST(),
    title,
    note: noteJson,
  };
}

export function decodeRwSubmissionRow(row, decisionMap = {}) {
  const rawTitle = String(row?.title || '');
  if (!rawTitle.startsWith(RW_SUB_PREFIX)) return null;
  const parts = rawTitle.slice(RW_SUB_PREFIX.length).split('|');
  const sub_type = cleanStr(parts[0] || 'daily_expenses', 32);
  const baseAmt = cleanNum(parts[1]);
  const baseMode = cleanMode(parts[2] || 'cash');
  const summaryTitle = cleanStr(parts.slice(3).join('|') || sub_type, 160);

  let meta = {};
  try {
    meta = row.note ? JSON.parse(row.note) : {};
  } catch {
    meta = {};
  }

  const id = `rwdp_${row.id}`;
  const dec = decisionMap[id] || (meta.k ? decisionMap[meta.k] : null) || null;
  if (dec?.status === 'deleted') return null;

  const entry_group = sub_type === 'money_received' || sub_type === 'customer_recovery' ? 'money_in' : 'money_out';
  const total_amount = dec?.amount !== undefined && dec?.amount !== null ? cleanNum(dec.amount) : baseAmt;
  const noteText = dec?.note !== undefined && dec?.note !== null ? cleanStr(dec.note, 260) : cleanStr(meta.n, 260);
  const status = dec?.status || 'pending';

  let current_payload = { note: noteText };
  if (sub_type === 'attendance_wages') {
    current_payload = {
      workers: [{
        worker_id: meta.w || '',
        worker_name: meta.p || summaryTitle.replace(/^हाज़िरी और मज़दूरी\s*·\s*/i, '') || 'कारीगर',
        attendance_status: meta.as || 'present',
        overtime_hours: cleanNum(meta.oh),
        overtime_pay: cleanNum(meta.op),
        paid_today: total_amount,
        payment_mode: baseMode,
      }],
      note: noteText,
    };
  } else if (sub_type === 'daily_expenses') {
    current_payload = {
      expenses: [{
        category_code: meta.c || 'other_expenses',
        category_hi: summaryTitle,
        amount: total_amount,
        payment_mode: baseMode,
        paid_to: meta.p || '',
        description: noteText,
      }],
      note: noteText,
    };
  } else if (sub_type === 'money_received') {
    current_payload = {
      sources: [{
        source: meta.sr || 'customer_payment',
        customer_name: meta.p || '',
        amount: total_amount,
        payment_mode: baseMode,
        note: noteText,
      }],
      note: noteText,
    };
  } else if (sub_type === 'customer_recovery') {
    current_payload = {
      customer_name: meta.p || '',
      order_label: meta.o || '',
      received_today: total_amount,
      payment_mode: baseMode,
      note: noteText,
    };
  } else if (sub_type === 'dues_paid') {
    current_payload = {
      creditor_name: meta.p || '',
      liability_type: meta.lt || 'supplier',
      amount_paid: total_amount,
      payment_mode: baseMode,
      note: noteText,
    };
  }

  return {
    id,
    source_kind: 'day_plan_queue',
    day_plan_id: row.id,
    client_key: meta.k || '',
    rw_code: `RW-${String(row.id || '').slice(0, 6).toUpperCase()}`,
    sub_type,
    entry_group,
    entry_date: String(row.plan_date || todayIST()).slice(0, 10),
    total_amount,
    payment_mode: baseMode,
    summary_title: summaryTitle,
    notes: noteText,
    status,
    autosaved: Boolean(meta.a),
    submitted_by: row.user_id || null,
    submitted_by_name: cleanStr(meta.u, 80) || 'कारीगर',
    reviewed_by_name: cleanStr(dec?.reviewed_by, 80) || '',
    reviewed_at: dec?.reviewed_at || null,
    review_reason: cleanStr(dec?.reason, 240) || '',
    cashbook_id: dec?.cashbook_id || null,
    created_at: row.created_at || `${row.plan_date || todayIST()}T09:00:00Z`,
    updated_at: dec?.reviewed_at || row.created_at || new Date().toISOString(),
    current_payload,
    payload: current_payload,
  };
}

export function encodeRwWorkRow({ entry_date, worker_names, work_done, client_key, user_name }) {
  const namesStr = (Array.isArray(worker_names) ? worker_names : []).map((n) => cleanStr(n, 40)).filter(Boolean).join(', ');
  const prefix = `${RW_WORK_PREFIX}${namesStr.replace(/\|/g, '/').slice(0, 60)}|`;
  const title = (prefix + cleanStr(work_done, Math.max(20, 198 - prefix.length))).slice(0, 200);
  const note = JSON.stringify({
    k: cleanStr(client_key, 36),
    u: cleanStr(user_name, 36),
    w: cleanStr(work_done, 190),
  }).slice(0, 300);
  return {
    plan_date: /^\d{4}-\d{2}-\d{2}$/.test(String(entry_date || '')) ? entry_date : todayIST(),
    title,
    note,
  };
}

export function decodeRwWorkRow(row) {
  const rawTitle = String(row?.title || '');
  if (!rawTitle.startsWith(RW_WORK_PREFIX)) return null;
  const parts = rawTitle.slice(RW_WORK_PREFIX.length).split('|');
  const names = cleanStr(parts[0], 120).split(',').map((s) => s.trim()).filter(Boolean);
  let meta = {};
  try { meta = row.note ? JSON.parse(row.note) : {}; } catch { meta = {}; }
  const workDone = cleanStr(meta.w || parts.slice(1).join('|'), 400);
  return {
    id: `rwwdp_${row.id}`,
    day_plan_id: row.id,
    client_key: meta.k || '',
    entry_date: String(row.plan_date || todayIST()).slice(0, 10),
    worker_ids: [],
    worker_names: names.length ? names : ['कारीगर'],
    work_done: workDone,
    project_label: '',
    created_by_name: cleanStr(meta.u, 60) || 'कारीगर',
    created_at: row.created_at || new Date().toISOString(),
  };
}

// ---------- Shared Approvals Store in site_settings (rw_approvals_v1) ----------
export async function fetchApprovalsState(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', RW_APPROVALS_KEY)
      .maybeSingle();
    if (error || !data?.value || typeof data.value !== 'object') {
      return { decisions: {}, queue: [] };
    }
    return {
      decisions: data.value.decisions && typeof data.value.decisions === 'object' ? data.value.decisions : {},
      queue: Array.isArray(data.value.queue) ? data.value.queue : [],
    };
  } catch {
    return { decisions: {}, queue: [] };
  }
}

export async function saveApprovalDecision(sb, subId, decision, extraKeys = []) {
  const cur = await fetchApprovalsState(sb);
  const nextDecisions = { ...(cur.decisions || {}) };
  nextDecisions[subId] = decision;
  for (const k of extraKeys) {
    if (k) nextDecisions[k] = decision;
  }
  // Keep latest 400 entries so site_settings payload stays compact and fast
  const entries = Object.entries(nextDecisions);
  const trimmed = entries.length > 400
    ? Object.fromEntries(entries.slice(entries.length - 400))
    : nextDecisions;

  const nextValue = {
    decisions: trimmed,
    queue: Array.isArray(cur.queue) ? cur.queue.slice(0, 200) : [],
    updated_at: new Date().toISOString(),
  };
  const { error } = await sb
    .from('site_settings')
    .upsert({ key: RW_APPROVALS_KEY, value: nextValue }, { onConflict: 'key' });
  return { ok: !error, error };
}

// ---------- Shared Live Orders Mirror in site_settings (rw_orders_mirror_v1) ----------
// Keeps Rudra Chief (/works/) in sync with exact Rudra Management (/app/) order amounts,
// item prices, payments, notes, and invoice numbers even when direct RLS on orders blocks reads.
function _calcOrderItemsFallbackTotal(items, delivery, discount) {
  const sum = (Array.isArray(items) ? items : []).reduce((acc, it) => {
    const q = Math.max(1, Number(it?.qty ?? it?.quantity) || 1);
    const rate = cleanNum(it?.rate ?? it?.unit_price);
    const amt = cleanNum(it?.amount ?? it?.line_total) || Math.round(q * rate * 100) / 100;
    return acc + amt;
  }, 0);
  if (!(sum > 0)) return 0;
  return Math.max(0, Math.round((sum + cleanNum(delivery) - cleanNum(discount)) * 100) / 100);
}

export async function fetchOrdersMirror(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', RW_ORDERS_MIRROR_KEY)
      .maybeSingle();
    if (error || !data?.value || typeof data.value !== 'object') {
      return { orders: [], updated_at: '' };
    }
    const orders = Array.isArray(data.value.orders) ? data.value.orders : [];
    return {
      orders,
      updated_at: String(data.value.updated_at || ''),
    };
  } catch {
    return { orders: [], updated_at: '' };
  }
}

export async function publishOrdersMirror(sb, { limit = 500 } = {}) {
  try {
    const [ordRes, billRes] = await Promise.all([
      sb
        .from('orders')
        .select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,status,payment_status,payment_method,payment_plan,advance_amount,notes,internal_notes,created_at,order_items(product_name,quantity,unit_price,line_total,selected_size),customer_payment_submissions(id,amount,status,mode,submitted_at,verified_at,transaction_reference)')
        .order('created_at', { ascending: false })
        .limit(limit),
      sb
        .from('bill_requests')
        .select('order_id,invoice_number,request_status,approved_at')
        .eq('request_status', 'approved')
        .order('approved_at', { ascending: false })
        .limit(limit),
    ]);
    if (ordRes?.error || !Array.isArray(ordRes?.data)) {
      return { ok: false, error: ordRes?.error || new Error('Orders fetch failed') };
    }
    const invoiceByOrder = new Map();
    if (!billRes?.error && Array.isArray(billRes?.data)) {
      for (const b of billRes.data) {
        if (b?.order_id && b.invoice_number && !invoiceByOrder.has(b.order_id)) {
          invoiceByOrder.set(b.order_id, cleanStr(b.invoice_number, 60));
        }
      }
    }

    const compactOrders = ordRes.data.map((o) => {
      const items = (Array.isArray(o.order_items) ? o.order_items : []).map((it) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const rate = cleanNum(it.unit_price);
        const amount = it.line_total != null ? cleanNum(it.line_total) : Math.round(qty * rate * 100) / 100;
        const row = {
          name: cleanStr(it.product_name, 100),
          qty,
        };
        if (rate > 0) row.rate = rate;
        if (amount > 0) row.amount = amount;
        if (it.selected_size) row.size = cleanStr(it.selected_size, 48);
        return row;
      }).filter((it) => it.name);

      const payments = (Array.isArray(o.customer_payment_submissions) ? o.customer_payment_submissions : [])
        .filter((p) => p && String(p.status || '').toLowerCase() !== 'rejected')
        .sort((a, b) => String(a.verified_at || a.submitted_at || '').localeCompare(String(b.verified_at || b.submitted_at || '')))
        .map((p) => {
          const pr = {
            id: p.id,
            amount: cleanNum(p.amount),
            mode: cleanMode(p.mode),
            status: cleanStr(p.status, 24),
            date: p.verified_at || p.submitted_at || '',
          };
          if (p.transaction_reference) pr.ref = cleanStr(p.transaction_reference, 60);
          return pr;
        });

      const paid = Math.round(
        payments
          .filter((p) => p.status === 'verified')
          .reduce((acc, p) => acc + cleanNum(p.amount), 0) * 100
      ) / 100;
      const delivery = cleanNum(o.delivery_charge);
      const discount = cleanNum(o.discount);
      let total = cleanNum(o.total);
      if (!(total > 0)) {
        const fallback = _calcOrderItemsFallbackTotal(items, delivery, discount);
        if (fallback > 0) total = fallback;
      }
      const subtotal = cleanNum(o.subtotal) || total;
      const due = Math.max(0, Math.round((total - paid) * 100) / 100);

      const entry = {
        id: o.id,
        order_number: cleanStr(o.order_number, 60),
        customer_name: cleanStr(o.customer_name, 120) || 'ग्राहक',
        status: cleanStr(o.status || 'received', 40),
        total,
        paid,
        due,
        created_at: o.created_at || '',
      };
      if (o.phone) entry.phone = cleanStr(o.phone, 24);
      if (o.email) entry.email = cleanStr(o.email, 120);
      if (o.address_line) entry.address_line = cleanStr(o.address_line, 200);
      if (o.city) entry.city = cleanStr(o.city, 80);
      if (o.state) entry.state = cleanStr(o.state, 60);
      if (o.pincode) entry.pincode = cleanStr(o.pincode, 16);
      if (o.payment_status) entry.payment_status = cleanStr(o.payment_status, 32);
      if (o.payment_method) entry.payment_method = cleanStr(o.payment_method, 32);
      if (o.payment_plan) entry.payment_plan = cleanStr(o.payment_plan, 32);
      if (cleanNum(o.advance_amount) > 0) entry.advance_amount = cleanNum(o.advance_amount);
      if (subtotal !== total) entry.subtotal = subtotal;
      if (delivery > 0) entry.delivery_charge = delivery;
      if (discount > 0) entry.discount = discount;
      const inv = invoiceByOrder.get(o.id);
      if (inv) entry.invoice_number = inv;
      if (o.notes) entry.notes = cleanStr(o.notes, 400);
      if (o.internal_notes) entry.internal_notes = cleanStr(o.internal_notes, 600);
      if (items.length) entry.items = items;
      if (payments.length) entry.payments = payments;
      return entry;
    });

    const payload = {
      orders: compactOrders,
      count: compactOrders.length,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb
      .from('site_settings')
      .upsert({ key: RW_ORDERS_MIRROR_KEY, value: payload }, { onConflict: 'key' });
    return { ok: !error, count: compactOrders.length, error };
  } catch (error) {
    return { ok: false, error };
  }
}

// Post an approved RUDRA WORKS submission into official Manager App Supabase tables
export async function postSubmissionToSupabaseTables(sb, sub) {
  const dt = sub.entry_date || todayIST();
  const p = sub.current_payload || sub.payload || {};
  const mode = cleanMode(sub.payment_mode) === 'mixed' ? 'cash' : cleanMode(sub.payment_mode);
  const tag = `[${sub.rw_code || 'RW'}]`;
  const rows = [];

  if (sub.sub_type === 'money_received') {
    const sources = Array.isArray(p.sources) && p.sources.length
      ? p.sources
      : [{ source: 'customer_payment', customer_name: sub.submitted_by_name, amount: sub.total_amount, payment_mode: mode, note: sub.notes }];
    for (const s of sources) {
      const a = cleanNum(s.amount || sub.total_amount);
      if (!(a > 0)) continue;
      const cat = s.source === 'furniture_sale' ? 'फ़र्नीचर बिक्री' : s.source === 'other_income' ? 'अन्य आमदनी' : 'ग्राहक से पैसा';
      rows.push({
        entry_date: dt,
        direction: 'in',
        category: cat,
        amount: a,
        mode: cleanMode(s.payment_mode || mode) === 'mixed' ? 'cash' : cleanMode(s.payment_mode || mode),
        party: cleanStr(s.customer_name || sub.submitted_by_name, 120) || 'ग्राहक',
        note: cleanStr(`${tag} ${s.note || sub.notes || ''}`, 280),
      });
    }
  } else if (sub.sub_type === 'customer_recovery') {
    const a = cleanNum(sub.total_amount || p.received_today);
    if (a > 0) {
      rows.push({
        entry_date: dt,
        direction: 'in',
        category: 'पुराना बकाया मिला',
        amount: a,
        mode,
        party: cleanStr(p.customer_name || sub.summary_title, 120),
        note: cleanStr(`${tag} ${sub.notes || p.note || 'बकाया वसूली'}`, 280),
      });
    }
  } else if (sub.sub_type === 'daily_expenses') {
    const exps = Array.isArray(p.expenses) && p.expenses.length
      ? p.expenses
      : [{ category_hi: sub.summary_title, amount: sub.total_amount, payment_mode: mode, description: sub.notes }];
    for (const ex of exps) {
      const a = cleanNum(ex.amount || sub.total_amount);
      if (!(a > 0)) continue;
      rows.push({
        entry_date: dt,
        direction: 'out',
        category: cleanStr(ex.category_hi || sub.summary_title || 'अन्य खर्च', 100),
        amount: a,
        mode: cleanMode(ex.payment_mode || mode) === 'mixed' ? 'cash' : cleanMode(ex.payment_mode || mode),
        party: cleanStr(ex.paid_to || sub.submitted_by_name, 120) || 'वर्कशॉप',
        note: cleanStr(`${tag} ${ex.description || sub.notes || ''}`, 280),
      });
    }
  } else if (sub.sub_type === 'dues_paid') {
    const a = cleanNum(sub.total_amount || p.amount_paid);
    if (a > 0) {
      rows.push({
        entry_date: dt,
        direction: 'out',
        category: 'बकाया चुकाया',
        amount: a,
        mode,
        party: cleanStr(p.creditor_name || sub.summary_title, 120),
        note: cleanStr(`${tag} ${sub.notes || p.note || ''}`, 280),
      });
    }
  } else if (sub.sub_type === 'attendance_wages') {
    const workers = Array.isArray(p.workers) ? p.workers : [];
    const attMap = { present: 'present', half_day: 'half', absent: 'absent', leave: 'paid_leave' };
    for (const w of workers) {
      const sbStatus = attMap[w.attendance_status] || 'present';
      const paidAmt = cleanNum(w.paid_today ?? sub.total_amount);
      const wMode = cleanMode(w.payment_mode || mode) === 'upi' ? 'upi' : 'cash';
      if (UUID_RE.test(String(w.worker_id || ''))) {
        try {
          await sb.from('shop_attendance').upsert(
            { worker_id: w.worker_id, work_date: dt, status: sbStatus, overtime_hours: cleanNum(w.overtime_hours) },
            { onConflict: 'worker_id,work_date' }
          );
        } catch { /* non-blocking */ }
        if (paidAmt > 0) {
          try {
            await sb.from('shop_worker_payments').insert({
              worker_id: w.worker_id,
              amount: paidAmt,
              kind: 'wage',
              mode: wMode,
              paid_on: dt,
              note: cleanStr(`${tag} ${w.attendance_status || 'present'}`, 200),
            });
          } catch { /* non-blocking */ }
        }
      }
      if (paidAmt > 0) {
        rows.push({
          entry_date: dt,
          direction: 'out',
          category: 'मज़दूरी',
          amount: paidAmt,
          mode: wMode,
          party: cleanStr(w.worker_name || sub.summary_title, 120),
          note: cleanStr(`${tag} ${w.attendance_status || 'present'}`, 280),
        });
      }
    }
  }

  let cashbookId = null;
  if (rows.length > 0) {
    const { data, error } = await sb.from('shop_cashbook').insert(rows).select('id');
    if (error) return { ok: false, error };
    cashbookId = Array.isArray(data) && data[0]?.id ? data[0].id : null;
  }
  return { ok: true, cashbook_id: cashbookId };
}

// ---------- Supabase Realtime + Cross-Tab Live Channel Helper ----------
const REALTIME_TABLES = [
  // Orders, payments, invoices and customer-facing activity
  ['orders', 'db_orders'],
  ['order_items', 'db_order_items'],
  ['order_status_history', 'db_orders'],
  ['customer_payment_submissions', 'db_payments'],
  ['bill_requests', 'db_bills'],
  ['custom_inquiries', 'db_inquiries'],
  ['customer_contacts', 'db_customers'],
  ['customer_profiles', 'db_customers'],
  ['addresses', 'db_customers'],
  ['coupons', 'db_coupons'],
  ['coupon_uses', 'db_coupons'],
  ['referrals', 'db_referrals'],
  ['referral_codes', 'db_referrals'],
  ['referral_rewards', 'db_referrals'],
  ['customer_reviews', 'db_reviews'],
  ['wishlists', 'db_customers'],
  ['cart_items', 'db_customers'],
  ['synced_contacts', 'db_customers'],
  // Catalogue and stock
  ['products', 'db_products'],
  ['product_images', 'db_products'],
  ['product_stock_moves', 'db_inventory'],
  ['categories', 'db_products'],
  // Workshop, orders-to-production and staff operations
  ['projects', 'db_projects'],
  ['project_items', 'db_projects'],
  ['project_stages', 'db_projects'],
  ['project_activity_log', 'db_projects'],
  ['shop_workers', 'db_workers'],
  ['shop_attendance', 'db_attendance'],
  ['shop_worker_payments', 'db_worker_payments'],
  ['work_assignments', 'db_work_assignments'],
  ['day_plans', 'db_day_plans'],
  ['daily_work_log', 'db_work_log'],
  ['daily_outcome', 'db_work_log'],
  ['worker_feedback_months', 'db_worker_feedback'],
  ['worker_feedback_responses', 'db_worker_feedback'],
  // Finance, accounting, inventory and procurement
  ['shop_cashbook', 'db_cashbook'],
  ['shop_dues', 'db_dues'],
  ['shop_due_payments', 'db_dues'],
  ['inv_items', 'db_inventory'],
  ['inv_moves', 'db_inventory'],
  ['inv_recipes', 'db_inventory'],
  ['inv_recipe_lines', 'db_inventory'],
  ['inv_suppliers', 'db_suppliers'],
  ['inv_purchases', 'db_inventory'],
  ['inv_supplier_payments', 'db_suppliers'],
  ['inv_counts', 'db_inventory'],
  ['organisations', 'db_organisation'],
  // Admin-controlled configuration and audit activity
  ['site_settings', 'db_settings'],
  ['admin_users', 'db_access'],
  ['staff_invites', 'db_access'],
  ['audit_log', 'db_audit'],
  ['deleted_records', 'db_audit'],
  ['alert_queue', 'db_alerts'],
  ['reminders', 'db_alerts'],
  ['banners', 'db_content'],
  ['gallery_items', 'db_content'],
  ['inquiry_images', 'db_inquiries'],
  ['testimonials', 'db_content'],
  ['push_subscriptions', 'db_notifications'],
  ['push_keys', 'db_notifications'],
  ['sheet_links', 'db_settings'],
];

const _senderId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function postCrossTab(msg) {
  try {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(RW_BC_NAME);
    bc.postMessage(msg);
    bc.close();
  } catch {
    // ignore BroadcastChannel restrictions
  }
}

export function createRwLiveChannel(sb, { onEvent, onStatus, source = '' } = {}) {
  let channel = null;
  let subscribed = false;
  let destroyed = false;
  let retryAttempt = 0;
  let retryTimer = null;
  let bc = null;

  const emit = (ev) => {
    if (destroyed || typeof onEvent !== 'function') return;
    try {
      onEvent(ev || { type: 'refresh' });
    } catch {
      // never break live channel callback loop
    }
  };

  const clearRetry = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (destroyed || retryTimer) return;
    const delay = Math.min(30000, 1500 * Math.pow(1.6, retryAttempt));
    retryAttempt = Math.min(retryAttempt + 1, 8);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!destroyed && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        connect();
      }
    }, delay);
  };

  // Same-device instant cross-tab sync (e.g. /works/ <-> /app/ <-> /admin/)
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(RW_BC_NAME);
      bc.onmessage = (e) => {
        const msg = e?.data;
        if (!msg || typeof msg !== 'object' || msg._sender === _senderId) return;
        emit(msg);
      };
    }
  } catch {
    bc = null;
  }

  const connect = () => {
    if (destroyed) return;
    clearRetry();
    if (channel) {
      try { sb.removeChannel(channel); } catch { /* ignore */ }
      channel = null;
    }

    // Use a unique client channel ref only internally while keeping the shared topic name
    channel = sb.channel(RW_CHANNEL_NAME, {
      config: { broadcast: { self: false, ack: false } },
    });

    channel.on('broadcast', { event: 'rw_live' }, (msg) => {
      const payload = msg?.payload;
      if (payload && payload._sender === _senderId) return;
      emit(payload || { type: 'refresh' });
    });

    for (const [table, eventTypeName] of REALTIME_TABLES) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        emit({
          type: eventTypeName,
          table,
          eventType: payload?.eventType || '*',
          row: payload?.new || payload?.old || null,
        });
      });
    }

    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'site_settings' }, (payload) => {
      const key = payload?.new?.key || payload?.old?.key;
      if (key === RW_APPROVALS_KEY || key === 'rudra_works_store_v1') {
        emit({ type: 'db_approvals', key });
      } else if (key === RW_ORDERS_MIRROR_KEY) {
        emit({ type: 'db_orders', key });
      } else if (key === RW_CAPITAL_KEY) {
        emit({ type: 'db_capital', key });
      } else if (key === 'rfm_force_logout_v1') {
        emit({ type: 'db_force_logout', key });
      } else if (key === RW_GST_KEY) {
        emit({ type: 'db_gst', key });
      } else if (key === RW_ACCT_KEY) {
        emit({ type: 'db_accounting', key });
      } else if (key && /^website_product_/i.test(key)) {
        emit({ type: 'db_products', key });
      }
    });

    channel.subscribe((status) => {
      subscribed = status === 'SUBSCRIBED';
      if (subscribed) {
        retryAttempt = 0;
        clearRetry();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        scheduleReconnect();
      }
      if (typeof onStatus === 'function') onStatus(status, subscribed);
    });
  };

  const broadcast = async (payload) => {
    const full = {
      ...payload,
      source: payload?.source || source || '',
      _sender: _senderId,
      ts: Date.now(),
    };
    // Instant local cross-tab delivery
    postCrossTab(full);
    // Cross-device delivery via Supabase Realtime broadcast
    if (!channel) return;
    try {
      await channel.send({
        type: 'broadcast',
        event: 'rw_live',
        payload: full,
      });
    } catch {
      // non-blocking broadcast
    }
  };

  const destroy = () => {
    destroyed = true;
    subscribed = false;
    clearRetry();
    if (bc) {
      try { bc.close(); } catch { /* ignore */ }
      bc = null;
    }
    if (channel) {
      try { sb.removeChannel(channel); } catch { /* ignore */ }
      channel = null;
    }
  };

  connect();
  return { broadcast, reconnect: connect, destroy, isConnected: () => subscribed };
}

export function broadcastRwCrossTab(payload) {
  postCrossTab({
    ...payload,
    _sender: _senderId,
    ts: Date.now(),
  });
}
