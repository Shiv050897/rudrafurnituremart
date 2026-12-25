// RUDRA WORKS Live Approvals & Workshop Feed Module — embedded directly inside Rudra Management App (/app/)
// Shows all RUDRA WORKS entries (Money In, Money Out, Wages, Expenses, Dues, Plans & Work Done Today)
// with instant Supabase Realtime live updates and one-tap Approve / Edit & Approve / Reject / Delete.

import {
  createRwLiveChannel,
  decodeRwSubmissionRow,
  decodeRwWorkRow,
  isTaggedRwPlan,
  fetchApprovalsState,
  saveApprovalDecision,
  postSubmissionToSupabaseTables,
  cleanStr,
  cleanNum,
  todayIST,
  daysAgoIST,
} from '../shared/rw-live.js?v=3';

const IS_STATIC_HOST = /(^|\.)rudrafurnituremart\.com$|\.pages\.dev$|\.github\.io$/i.test(window.location.hostname || '');

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
}

function fmtShortDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '';
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  const ms = ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
  return `${d} ${ms[m - 1] || m}`;
}

function modeText(m) {
  const k = String(m || 'cash').toLowerCase();
  if (k === 'upi') return '📲 UPI';
  if (k === 'bank') return '🏦 बैंक';
  if (k === 'mixed') return '💵/📲 मिक्स';
  return '💵 नक़द';
}

function attText(st) {
  if (st === 'half_day') return 'आधा दिन';
  if (st === 'absent') return 'ग़ैरहाज़िर';
  if (st === 'leave') return 'छुट्टी';
  return 'हाज़िर';
}

function subTypeLabel(st) {
  switch (st) {
    case 'money_received': return 'पैसा आया';
    case 'customer_recovery': return 'पुराना बकाया मिला';
    case 'attendance_wages': return 'हाज़िरी और मज़दूरी';
    case 'daily_expenses': return 'रोज़ का खर्च';
    case 'dues_paid': return 'बकाया चुकाया';
    default: return 'वर्कशॉप एंट्री';
  }
}

export function createRwApprovalsModule({ supabase, $, esc, rupee, toast, getWorkers, onDataApproved, onPendingCount, onLiveEvent }) {
  const st = {
    mode: 'pending', // 'pending' | 'all' | 'work'
    dateFilter: '', // '' = all recent, or 'YYYY-MM-DD'
    loading: false,
    connected: false,
    useExpress: !IS_STATIC_HOST,
    submissions: [],
    dailyPlans: [],
    workLogs: [],
    editId: null,
    rejectId: null,
    busyId: null,
    liveActivity: '',
    liveActivityTimer: null,
    liveChannel: null,
    reloadTimer: null,
    pollTimer: null,
    listenersBound: false,
    lastToastTs: 0,
  };

  function getPendingCount() {
    return st.submissions.filter((s) => s.status === 'pending').length;
  }

  function updateBadges() {
    const count = getPendingCount();
    const sideN = $('#side-rw-n');
    if (sideN) {
      sideN.textContent = count > 0 ? String(count) : '';
      sideN.hidden = count === 0;
    }
    const homeBadge = $('#home-rw-badge');
    if (homeBadge) {
      if (count > 0) {
        homeBadge.textContent = `⏳ ${count} मंज़ूरी बाकी`;
        homeBadge.className = 'rwa-banner-pill is-pending';
      } else {
        homeBadge.textContent = st.connected ? '🟢 लाइव चालू' : '✓ सब मंज़ूर';
        homeBadge.className = 'rwa-banner-pill is-live';
      }
    }
    if (typeof onPendingCount === 'function') {
      onPendingCount(count);
    }
  }

  async function getAccessToken() {
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.access_token || '';
    } catch {
      return '';
    }
  }

  async function getActorName() {
    try {
      const { data } = await supabase.auth.getUser();
      const u = data?.user;
      return cleanStr(u?.user_metadata?.full_name || u?.user_metadata?.name || (u?.email || '').split('@')[0], 60) || 'Manager';
    } catch {
      return 'Manager';
    }
  }

  async function tryExpressJson(url, opts = {}) {
    if (!st.useExpress) return null;
    const token = await getAccessToken();
    if (!token) return null;
    try {
      const headers = { Authorization: `Bearer ${token}`, ...(opts.headers || {}) };
      const reqOpts = { ...opts, headers };
      if (opts.body && typeof opts.body !== 'string') {
        headers['Content-Type'] = 'application/json';
        reqOpts.body = JSON.stringify(opts.body);
      }
      const res = await fetch(url, reqOpts);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
        st.useExpress = false;
        return null;
      }
      const json = await res.json().catch(() => null);
      if (!json || typeof json !== 'object') {
        st.useExpress = false;
        return null;
      }
      return { ...json, _status: res.status };
    } catch {
      st.useExpress = false;
      return null;
    }
  }

  async function fetchDirectSupabaseData() {
    const safe = async (p, fb) => {
      try {
        const r = await p;
        return r?.error ? fb : (r?.data ?? fb);
      } catch {
        return fb;
      }
    };

    const [dpRows, workRows, approvalsState, teamPeople] = await Promise.all([
      safe(
        supabase
          .from('day_plans')
          .select('id,user_id,plan_date,title,note,created_at')
          .gte('plan_date', daysAgoIST(60))
          .order('created_at', { ascending: false })
          .limit(400),
        []
      ),
      safe(
        supabase
          .from('daily_work_log')
          .select('id,worker_id,work_date,work,qty,created_at')
          .gte('work_date', daysAgoIST(45))
          .order('created_at', { ascending: false })
          .limit(200),
        []
      ),
      fetchApprovalsState(supabase),
      safe(supabase.rpc('team_people'), []),
    ]);

    const peopleMap = new Map();
    for (const p of Array.isArray(teamPeople) ? teamPeople : []) {
      if (p?.id) peopleMap.set(p.id, cleanStr(p.name || (p.email || '').split('@')[0], 60));
    }
    const workersList = typeof getWorkers === 'function' ? (getWorkers() || []) : [];
    const workerById = new Map(workersList.map((w) => [w.id, w.name]));
    const decisions = approvalsState?.decisions || {};

    const submissions = [];
    const dailyPlans = [];
    const workLogs = [];

    for (const row of Array.isArray(dpRows) ? dpRows : []) {
      const decSub = decodeRwSubmissionRow(row, decisions);
      if (decSub) {
        if ((!decSub.submitted_by_name || decSub.submitted_by_name === 'कारीगर') && peopleMap.has(row.user_id)) {
          decSub.submitted_by_name = peopleMap.get(row.user_id);
        }
        submissions.push(decSub);
        continue;
      }
      const decWork = decodeRwWorkRow(row);
      if (decWork) {
        if (peopleMap.has(row.user_id)) decWork.created_by_name = peopleMap.get(row.user_id);
        workLogs.push(decWork);
        continue;
      }
      if (!isTaggedRwPlan(row.title)) {
        dailyPlans.push({
          id: `dp_${row.id}`,
          entry_date: String(row.plan_date || todayIST()).slice(0, 10),
          plan_text: cleanStr(row.title, 400),
          note_text: cleanStr(row.note, 400),
          created_by_name: peopleMap.get(row.user_id) || 'टीम',
          created_at: row.created_at || new Date().toISOString(),
        });
      }
    }

    for (const wl of Array.isArray(workRows) ? workRows : []) {
      workLogs.push({
        id: `dwl_${wl.id}`,
        entry_date: String(wl.work_date || todayIST()).slice(0, 10),
        worker_names: [workerById.get(wl.worker_id) || 'कारीगर'],
        work_done: cleanStr(wl.work, 400),
        project_label: cleanStr(wl.qty, 120),
        created_by_name: 'वर्कशॉप',
        created_at: wl.created_at || new Date().toISOString(),
      });
    }

    return { submissions, dailyPlans, workLogs };
  }

  async function loadData({ silent = false } = {}) {
    if (!silent) {
      st.loading = true;
      renderIfVisible();
    }

    try {
      const [expData, sbData] = await Promise.all([
        tryExpressJson('/api/rw/bootstrap'),
        fetchDirectSupabaseData(),
      ]);

      // Merge Express + Direct Supabase cleanly (idempotent deduplication by id)
      const subMap = new Map();
      if (expData?.ok && Array.isArray(expData.submissions)) {
        for (const s of expData.submissions) {
          subMap.set(s.id, { ...s, source_kind: 'express' });
        }
      }
      for (const s of sbData.submissions) {
        if (!subMap.has(s.id)) subMap.set(s.id, s);
      }

      const planMap = new Map();
      if (expData?.ok && Array.isArray(expData.daily_plans)) {
        for (const p of expData.daily_plans) planMap.set(p.id, p);
      }
      for (const p of sbData.dailyPlans) {
        if (!planMap.has(p.id)) planMap.set(p.id, p);
      }

      const workMap = new Map();
      if (expData?.ok && Array.isArray(expData.work_logs)) {
        for (const w of expData.work_logs) workMap.set(w.id, w);
      }
      for (const w of sbData.workLogs) {
        if (!workMap.has(w.id)) workMap.set(w.id, w);
      }

      st.submissions = [...subMap.values()].sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
      st.dailyPlans = [...planMap.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      st.workLogs = [...workMap.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    } catch {
      // keep previous state on transient network glitch
    } finally {
      st.loading = false;
      updateBadges();
      renderIfVisible();
    }
  }

  function scheduleReload(delayMs = 250) {
    clearTimeout(st.reloadTimer);
    st.reloadTimer = setTimeout(() => loadData({ silent: true }), delayMs);
  }

  function setLiveBanner(msg) {
    st.liveActivity = cleanStr(msg, 140);
    clearTimeout(st.liveActivityTimer);
    renderIfVisible();
    st.liveActivityTimer = setTimeout(() => {
      st.liveActivity = '';
      renderIfVisible();
    }, 6500);
  }

  function startLive() {
    if (!st.liveChannel) {
      st.liveChannel = createRwLiveChannel(supabase, {
        source: 'app',
        onStatus: (_status, isSub) => {
          st.connected = isSub;
          updateBadges();
          renderIfVisible();
          if (isSub) {
            scheduleReload(200);
            if (typeof onLiveEvent === 'function') onLiveEvent({ type: 'refresh' });
          }
        },
        onEvent: (ev) => {
          const type = ev?.type || '';
          if (type === 'rw:typing') {
            setLiveBanner(`✍️ ${ev.user_name || 'कारीगर'} अभी ${ev.label || 'एंट्री'} भर रहे हैं…`);
            return;
          }
          if (type === 'rw:submission' || type === 'rw:autosave') {
            const label = ev.summary_title || subTypeLabel(ev.sub_type);
            const amtPart = cleanNum(ev.total_amount) > 0 ? ` · ${rupee(ev.total_amount)}` : '';
            const who = ev.user_name || 'RUDRA WORKS';
            const verb = type === 'rw:autosave' ? 'ऑटो-सेव हुआ' : 'नई एंट्री आई';
            setLiveBanner(`⚡ ${who}: ${label}${amtPart} (${verb})`);
            const now = Date.now();
            if (now - st.lastToastTs > 2500) {
              st.lastToastTs = now;
              toast(`🛠️ RUDRA WORKS: ${label}${amtPart}`);
            }
          } else if (type === 'rw:plan') {
            setLiveBanner(`📝 ${ev.user_name || 'कारीगर'} ने आज का प्लान/नोट अपडेट किया`);
          } else if (type === 'rw:work') {
            setLiveBanner(`🔨 ${ev.user_name || 'कारीगर'} ने आज का काम दर्ज किया`);
          }

          const affectsApprovals =
            type === 'refresh' ||
            type === 'rw:submission' ||
            type === 'rw:autosave' ||
            type === 'rw:submission_delete' ||
            type === 'rw:decision' ||
            type === 'rw:plan' ||
            type === 'rw:plan_delete' ||
            type === 'rw:work' ||
            type === 'rw:work_delete' ||
            type === 'db_day_plans' ||
            type === 'db_work_log' ||
            type === 'db_approvals' ||
            type === 'db_cashbook';
          if (affectsApprovals) {
            scheduleReload(280);
          }
          if (typeof onLiveEvent === 'function') {
            onLiveEvent(ev);
          }
        },
      });

      if (!st.listenersBound) {
        st.listenersBound = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            st.liveChannel?.reconnect?.();
            scheduleReload(150);
            if (typeof onLiveEvent === 'function') onLiveEvent({ type: 'refresh' });
          }
        });
        window.addEventListener('focus', () => {
          if (navigator.onLine) {
            scheduleReload(250);
            if (typeof onLiveEvent === 'function') onLiveEvent({ type: 'refresh' });
          }
        });
        window.addEventListener('online', () => {
          st.liveChannel?.reconnect?.();
          scheduleReload(200);
          if (typeof onLiveEvent === 'function') onLiveEvent({ type: 'refresh' });
        });
      }
      if (!st.pollTimer) {
        st.pollTimer = setInterval(() => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            scheduleReload(100);
            if (typeof onLiveEvent === 'function') onLiveEvent({ type: 'refresh', poll: true });
          }
        }, 20000);
      }
    }
    loadData({ silent: true });
  }

  function stopLive() {
    if (st.pollTimer) {
      clearInterval(st.pollTimer);
      st.pollTimer = null;
    }
    st.liveChannel?.destroy?.();
    st.liveChannel = null;
    st.connected = false;
  }

  // ---------- Manager Review Actions ----------
  async function approveSubmission(sub, { editedAmount = null, editedNote = null } = {}) {
    if (!sub || st.busyId) return;
    st.busyId = sub.id;
    renderIfVisible();

    try {
      const actorName = await getActorName();
      if (sub.source_kind === 'express' && st.useExpress) {
        const res = await tryExpressJson(`/api/rw/submissions/${encodeURIComponent(sub.id)}/review`, {
          method: 'POST',
          body: {
            action: 'approve',
            edited_amount: editedAmount !== null ? cleanNum(editedAmount) : undefined,
            edited_note: editedNote !== null ? cleanStr(editedNote, 300) : undefined,
          },
        });
        if (!res?.ok) {
          toast(res?.error || 'मंज़ूर नहीं हो पाया');
          return;
        }
      } else {
        const effectiveSub = {
          ...sub,
          total_amount: editedAmount !== null ? cleanNum(editedAmount) : sub.total_amount,
          notes: editedNote !== null ? cleanStr(editedNote, 260) : sub.notes,
        };
        if (editedAmount !== null && effectiveSub.current_payload) {
          const cp = structuredClone(effectiveSub.current_payload);
          if (effectiveSub.sub_type === 'daily_expenses' && cp.expenses?.[0]) cp.expenses[0].amount = effectiveSub.total_amount;
          if (effectiveSub.sub_type === 'money_received' && cp.sources?.[0]) cp.sources[0].amount = effectiveSub.total_amount;
          if (effectiveSub.sub_type === 'customer_recovery') cp.received_today = effectiveSub.total_amount;
          if (effectiveSub.sub_type === 'dues_paid') cp.amount_paid = effectiveSub.total_amount;
          if (effectiveSub.sub_type === 'attendance_wages' && cp.workers?.[0]) cp.workers[0].paid_today = effectiveSub.total_amount;
          effectiveSub.current_payload = cp;
        }

        const posted = await postSubmissionToSupabaseTables(supabase, effectiveSub);
        if (!posted.ok) {
          toast('हिसाब में सेव नहीं हो पाया — इंटरनेट या अनुमति जाँचें');
          return;
        }
        const saved = await saveApprovalDecision(
          supabase,
          sub.id,
          {
            status: 'approved',
            amount: effectiveSub.total_amount,
            note: effectiveSub.notes,
            reviewed_by: actorName,
            reviewed_at: new Date().toISOString(),
            cashbook_id: posted.cashbook_id || null,
          },
          sub.client_key ? [sub.client_key] : []
        );
        if (!saved.ok) {
          toast('मंज़ूरी स्थिति सेव नहीं हुई');
          return;
        }
      }

      st.editId = null;
      st.rejectId = null;
      await st.liveChannel?.broadcast({
        type: 'rw:decision',
        id: sub.id,
        status: 'approved',
        summary_title: sub.summary_title,
        reviewed_by: actorName,
      });
      toast(`✅ मंज़ूर हो गया · ${sub.summary_title}`);
      await loadData({ silent: true });
      if (typeof onDataApproved === 'function') onDataApproved();
    } finally {
      st.busyId = null;
      renderIfVisible();
    }
  }

  async function rejectSubmission(sub, reason) {
    if (!sub || st.busyId) return;
    const cleanReason = cleanStr(reason, 240);
    if (!cleanReason) {
      toast('कृपया अस्वीकार का कारण लिखें');
      return;
    }
    st.busyId = sub.id;
    renderIfVisible();

    try {
      const actorName = await getActorName();
      if (sub.source_kind === 'express' && st.useExpress) {
        const res = await tryExpressJson(`/api/rw/submissions/${encodeURIComponent(sub.id)}/review`, {
          method: 'POST',
          body: { action: 'reject', reason: cleanReason },
        });
        if (!res?.ok) {
          toast(res?.error || 'अस्वीकार नहीं हो पाया');
          return;
        }
      } else {
        const saved = await saveApprovalDecision(
          supabase,
          sub.id,
          {
            status: 'rejected',
            reason: cleanReason,
            reviewed_by: actorName,
            reviewed_at: new Date().toISOString(),
          },
          sub.client_key ? [sub.client_key] : []
        );
        if (!saved.ok) {
          toast('अस्वीकार सेव नहीं हो पाया');
          return;
        }
      }

      st.rejectId = null;
      await st.liveChannel?.broadcast({
        type: 'rw:decision',
        id: sub.id,
        status: 'rejected',
        reason: cleanReason,
        reviewed_by: actorName,
      });
      toast('❌ एंट्री अस्वीकार की गई');
      await loadData({ silent: true });
    } finally {
      st.busyId = null;
      renderIfVisible();
    }
  }

  async function deleteSubmission(sub) {
    if (!sub || st.busyId) return;
    if (!confirm(`“${sub.summary_title}” (${rupee(sub.total_amount)}) हटाएँ?\nDelete this entry?`)) return;
    st.busyId = sub.id;
    renderIfVisible();

    try {
      if (sub.source_kind === 'express' && st.useExpress) {
        const res = await tryExpressJson(`/api/rw/submissions/${encodeURIComponent(sub.id)}`, { method: 'DELETE' });
        if (!res?.ok) {
          toast(res?.error || 'हटाया नहीं जा सका');
          return;
        }
      } else {
        if (sub.day_plan_id) {
          await supabase.from('day_plans').delete().eq('id', sub.day_plan_id);
        }
        const actorName = await getActorName();
        await saveApprovalDecision(
          supabase,
          sub.id,
          { status: 'deleted', reviewed_by: actorName, reviewed_at: new Date().toISOString() },
          sub.client_key ? [sub.client_key] : []
        );
      }

      await st.liveChannel?.broadcast({ type: 'rw:submission_delete', id: sub.id });
      toast('🗑️ एंट्री हटा दी गई');
      await loadData({ silent: true });
    } finally {
      st.busyId = null;
      renderIfVisible();
    }
  }

  // ---------- Rendering inside #tab-rwapprove ----------
  function renderIfVisible() {
    const panel = $('#tab-rwapprove');
    if (!panel || panel.hidden) return;
    render();
  }

  function renderSubmissionCard(s) {
    const isIn = s.entry_group === 'money_in';
    const isPending = s.status === 'pending';
    const isEditing = st.editId === s.id;
    const isRejecting = st.rejectId === s.id;
    const isBusy = st.busyId === s.id;
    const workers = Array.isArray(s.current_payload?.workers) ? s.current_payload.workers : [];
    const statusPill =
      s.status === 'approved'
        ? `<span class="pill ok">✅ मंज़ूर</span>`
        : s.status === 'rejected'
          ? `<span class="pill bad">❌ अस्वीकृत</span>`
          : `<span class="pill warn">⏳ मंज़ूरी बाकी</span>`;

    return `
      <div class="item rwa-card ${isIn ? 'is-in' : 'is-out'} ${isPending ? 'is-pending' : ''}" data-nofold>
        <div class="item-top" style="align-items:flex-start;gap:10px">
          <div style="min-width:0;flex:1">
            <div class="rwa-tags">
              <span class="rwa-dir ${isIn ? 'in' : 'out'}">${isIn ? '⬇️ आया' : '⬆️ गया'}</span>
              <span class="rwa-type">${esc(subTypeLabel(s.sub_type))}</span>
              ${statusPill}
              ${s.autosaved && isPending ? `<span class="rwa-auto-pill">⚡ ऑटो-सेव</span>` : ''}
            </div>
            <div class="item-name" style="margin-top:4px">${esc(s.summary_title)}</div>
            <div class="item-sub">
              👤 ${esc(s.submitted_by_name || 'कारीगर')} · 📅 ${esc(fmtShortDate(s.entry_date))} · ⏰ ${esc(fmtTime(s.updated_at || s.created_at))} · ${modeText(s.payment_mode)}
            </div>
          </div>
          <div class="rwa-amt ${isIn ? 'in' : 'out'}">${isIn ? '+' : '-'}${rupee(s.total_amount)}</div>
        </div>

        ${workers.length ? `
          <div class="rwa-workers">
            ${workers.map((w) => `<span>👷 <b>${esc(w.worker_name)}</b> · ${attText(w.attendance_status)}${cleanNum(w.paid_today) > 0 ? ` · दिया ${rupee(w.paid_today)}` : ''}</span>`).join('')}
          </div>
        ` : ''}

        ${s.notes ? `<p class="note" style="margin:6px 0 0">📝 ${esc(s.notes)}</p>` : ''}
        ${s.review_reason ? `<p class="note" style="margin:6px 0 0;color:#B91C1C">💬 कारण: ${esc(s.review_reason)}</p>` : ''}
        ${s.reviewed_by_name && !isPending ? `<div class="item-sub" style="margin-top:4px">✔️ ${esc(s.reviewed_by_name)} · ${esc(fmtTime(s.reviewed_at))}</div>` : ''}

        ${isEditing ? `
          <div class="rwa-inline-box">
            <div class="row">
              <label>💰 नई रक़म (₹)<input type="number" inputmode="decimal" min="0" step="any" data-rwa-eamt="${esc(s.id)}" value="${esc(s.total_amount)}"></label>
              <label>📝 नोट<input type="text" maxlength="200" data-rwa-enote="${esc(s.id)}" value="${esc(s.notes || '')}" placeholder="नोट (वैकल्पिक)"></label>
            </div>
            <div class="row-btns" style="margin-top:8px">
              <button type="button" class="btn btn-main small" data-rwa-esave="${esc(s.id)}" ${isBusy ? 'disabled' : ''}>✅ सुधार कर मंज़ूर करें</button>
              <button type="button" class="btn btn-soft small" data-rwa-ecancel>रुकें</button>
            </div>
          </div>
        ` : ''}

        ${isRejecting ? `
          <div class="rwa-inline-box is-danger">
            <div class="rwa-reason-chips">
              <button type="button" class="chip" data-rwa-rchip="${esc(s.id)}" data-rtxt="रक़म ग़लत है">रक़म ग़लत है</button>
              <button type="button" class="chip" data-rwa-rchip="${esc(s.id)}" data-rtxt="दोबारा एंट्री है">दोबारा एंट्री है</button>
              <button type="button" class="chip" data-rwa-rchip="${esc(s.id)}" data-rtxt="जानकारी अधूरी है">जानकारी अधूरी है</button>
            </div>
            <input type="text" maxlength="200" data-rwa-rtxt="${esc(s.id)}" placeholder="अस्वीकार करने का कारण लिखें…" style="margin-top:6px">
            <div class="row-btns" style="margin-top:8px">
              <button type="button" class="btn btn-soft small btn-danger-soft" data-rwa-rconfirm="${esc(s.id)}" ${isBusy ? 'disabled' : ''}>❌ पक्का अस्वीकार करें</button>
              <button type="button" class="btn btn-soft small" data-rwa-rcancel>रुकें</button>
            </div>
          </div>
        ` : ''}

        ${isPending && !isEditing && !isRejecting ? `
          <div class="rwa-actions">
            <button type="button" class="btn btn-main small" data-rwa-approve="${esc(s.id)}" ${isBusy ? 'disabled' : ''}>${isBusy ? '⏳…' : '✅ मंज़ूर करें'}</button>
            <button type="button" class="btn btn-soft small" data-rwa-edit="${esc(s.id)}" ${isBusy ? 'disabled' : ''}>✏️ सुधारें</button>
            <button type="button" class="btn btn-soft small btn-danger-soft" data-rwa-reject="${esc(s.id)}" ${isBusy ? 'disabled' : ''}>❌ अस्वीकार</button>
            <button type="button" class="del" data-rwa-del="${esc(s.id)}" title="हटाएँ" ${isBusy ? 'disabled' : ''}>🗑️</button>
          </div>
        ` : !isPending ? `
          <div class="rwa-actions" style="justify-content:flex-end">
            <button type="button" class="del" data-rwa-del="${esc(s.id)}" title="हटाएँ" ${isBusy ? 'disabled' : ''}>🗑️ हटाएँ</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function render() {
    const root = $('#rwa-root');
    if (!root) return;

    const today = todayIST();
    const pendingList = st.submissions.filter((s) => s.status === 'pending');
    const todaySubs = st.submissions.filter((s) => s.entry_date === today && s.status !== 'rejected');
    const todayIn = todaySubs.filter((s) => s.entry_group === 'money_in').reduce((a, b) => a + cleanNum(b.total_amount), 0);
    const todayOut = todaySubs.filter((s) => s.entry_group === 'money_out').reduce((a, b) => a + cleanNum(b.total_amount), 0);

    const filterByDate = (arr) => (st.dateFilter ? arr.filter((x) => x.entry_date === st.dateFilter) : arr);
    const visibleSubs = st.mode === 'pending' ? filterByDate(pendingList) : filterByDate(st.submissions);
    const visiblePlans = filterByDate(st.dailyPlans);
    const visibleWork = filterByDate(st.workLogs);

    root.innerHTML = `
      <div class="rwa-live-bar">
        <span class="rwa-live-dot ${st.connected ? 'on' : ''}"></span>
        <span class="rwa-live-txt">${st.connected ? '🟢 लाइव अपडेट चालू — RUDRA WORKS से तुरंत जुड़ता है' : '🔄 लाइव सिंक जुड़ रहा है…'}</span>
        <button type="button" class="btn btn-soft small" id="rwa-refresh" style="padding:5px 10px">🔄 ताज़ा</button>
      </div>

      ${st.liveActivity ? `<div class="rwa-activity-banner">${esc(st.liveActivity)}</div>` : ''}

      <div class="rwa-kpi-row">
        <div class="rwa-kpi warn">
          <small>⏳ मंज़ूरी बाकी</small>
          <b>${pendingList.length}</b>
        </div>
        <div class="rwa-kpi in">
          <small>⬇️ आज आया (RW)</small>
          <b>${rupee(todayIn)}</b>
        </div>
        <div class="rwa-kpi out">
          <small>⬆️ आज गया (RW)</small>
          <b>${rupee(todayOut)}</b>
        </div>
      </div>

      <div class="seg rwa-seg">
        <button type="button" data-rwa-tab="pending" class="${st.mode === 'pending' ? 'is-on' : ''}">⏳ मंज़ूरी बाकी (${pendingList.length})</button>
        <button type="button" data-rwa-tab="all" class="${st.mode === 'all' ? 'is-on' : ''}">📡 सभी लाइव (${st.submissions.length})</button>
        <button type="button" data-rwa-tab="work" class="${st.mode === 'work' ? 'is-on' : ''}">📝 प्लान व काम (${st.dailyPlans.length + st.workLogs.length})</button>
      </div>

      <div class="rwa-filter-row">
        <input type="date" id="rwa-date" value="${esc(st.dateFilter)}" aria-label="तारीख़ चुनें">
        ${st.dateFilter ? `<button type="button" class="btn btn-soft small" id="rwa-date-clear">सभी तारीख़ें</button>` : `<button type="button" class="btn btn-soft small" id="rwa-date-today">सिर्फ़ आज (${esc(fmtShortDate(today))})</button>`}
      </div>

      ${st.loading && !st.submissions.length ? `<div class="empty">⏳ लाइव डेटा लोड हो रहा है…</div>` : ''}

      ${st.mode === 'work' ? `
        <div class="card" style="margin-top:10px">
          <h2 style="margin:0 0 8px;font-size:16px">📝 आज का प्लान और नोट (${visiblePlans.length})</h2>
          ${visiblePlans.length ? `<div class="list">${visiblePlans.slice(0, 60).map((p) => `
            <div class="item" data-nofold>
              <div class="item-name">${esc(p.plan_text)}</div>
              ${p.note_text ? `<p class="note" style="margin:4px 0 0">${esc(p.note_text)}</p>` : ''}
              <div class="item-sub" style="margin-top:4px">👤 ${esc(p.created_by_name || 'टीम')} · 📅 ${esc(fmtShortDate(p.entry_date))} · ⏰ ${esc(fmtTime(p.created_at))}</div>
            </div>
          `).join('')}</div>` : `<div class="empty">अभी कोई प्लान / नोट दर्ज नहीं है।</div>`}
        </div>

        <div class="card" style="margin-top:10px">
          <h2 style="margin:0 0 8px;font-size:16px">🔨 आज किया गया काम (${visibleWork.length})</h2>
          ${visibleWork.length ? `<div class="list">${visibleWork.slice(0, 80).map((w) => `
            <div class="item" data-nofold>
              <div class="item-name">👷 ${esc((w.worker_names || []).join(', ') || 'कारीगर')}</div>
              <p class="note" style="margin:4px 0 0">🔨 ${esc(w.work_done)}</p>
              <div class="item-sub" style="margin-top:4px">📅 ${esc(fmtShortDate(w.entry_date))} · ⏰ ${esc(fmtTime(w.created_at))}${w.created_by_name ? ` · 👤 ${esc(w.created_by_name)}` : ''}</div>
            </div>
          `).join('')}</div>` : `<div class="empty">अभी कोई काम दर्ज नहीं है।</div>`}
        </div>
      ` : `
        <div class="list" style="margin-top:10px">
          ${visibleSubs.length ? visibleSubs.slice(0, 120).map(renderSubmissionCard).join('') : `
            <div class="empty">
              ${st.mode === 'pending'
                ? '🎉 अभी कोई एंट्री मंज़ूरी के लिए बाकी नहीं है!<br><small>RUDRA WORKS में जो भी भरा जाएगा, वह यहीं लाइव दिखेगा।</small>'
                : 'इस अवधि में RUDRA WORKS की कोई एंट्री नहीं है।'}
            </div>
          `}
        </div>
      `}
    `;

    // Bind events
    root.querySelector('#rwa-refresh')?.addEventListener('click', () => loadData());
    root.querySelectorAll('[data-rwa-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        st.mode = b.dataset.rwaTab;
        render();
      });
    });
    root.querySelector('#rwa-date')?.addEventListener('change', (e) => {
      st.dateFilter = e.target.value || '';
      render();
    });
    root.querySelector('#rwa-date-clear')?.addEventListener('click', () => {
      st.dateFilter = '';
      render();
    });
    root.querySelector('#rwa-date-today')?.addEventListener('click', () => {
      st.dateFilter = today;
      render();
    });

    const findSub = (id) => st.submissions.find((s) => s.id === id);

    root.querySelectorAll('[data-rwa-approve]').forEach((b) => {
      b.addEventListener('click', () => approveSubmission(findSub(b.dataset.rwaApprove)));
    });
    root.querySelectorAll('[data-rwa-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        st.editId = b.dataset.rwaEdit;
        st.rejectId = null;
        render();
      });
    });
    root.querySelectorAll('[data-rwa-ecancel]').forEach((b) => {
      b.addEventListener('click', () => { st.editId = null; render(); });
    });
    root.querySelectorAll('[data-rwa-esave]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.rwaEsave;
        const amtInp = root.querySelector(`[data-rwa-eamt="${CSS.escape(id)}"]`);
        const noteInp = root.querySelector(`[data-rwa-enote="${CSS.escape(id)}"]`);
        approveSubmission(findSub(id), {
          editedAmount: amtInp ? amtInp.value : null,
          editedNote: noteInp ? noteInp.value : null,
        });
      });
    });

    root.querySelectorAll('[data-rwa-reject]').forEach((b) => {
      b.addEventListener('click', () => {
        st.rejectId = b.dataset.rwaReject;
        st.editId = null;
        render();
      });
    });
    root.querySelectorAll('[data-rwa-rcancel]').forEach((b) => {
      b.addEventListener('click', () => { st.rejectId = null; render(); });
    });
    root.querySelectorAll('[data-rwa-rchip]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.rwaRchip;
        const inp = root.querySelector(`[data-rwa-rtxt="${CSS.escape(id)}"]`);
        if (inp) inp.value = b.dataset.rtxt || '';
      });
    });
    root.querySelectorAll('[data-rwa-rconfirm]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.rwaRconfirm;
        const inp = root.querySelector(`[data-rwa-rtxt="${CSS.escape(id)}"]`);
        rejectSubmission(findSub(id), inp ? inp.value : '');
      });
    });
    root.querySelectorAll('[data-rwa-del]').forEach((b) => {
      b.addEventListener('click', () => deleteSubmission(findSub(b.dataset.rwaDel)));
    });
  }

  return {
    startLive,
    stopLive,
    load: () => loadData(),
    getPendingCount,
    broadcast: (payload) => st.liveChannel?.broadcast?.(payload),
    isConnected: () => st.connected,
  };
}
