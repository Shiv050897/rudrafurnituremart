// "Attendance" page inside the admin portal: mark a day's attendance with in / out time,
// and see each worker's month (present, half, absent, leave, late, overtime).
import { sb } from './sb.js?v=1';
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const DAY_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const longDate = (iso) => { const d = new Date(iso + 'T12:00:00'); return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · ${T(DAY_EN[d.getDay()], DAY_HI[d.getDay()])}`; };
const STATUS = [
  ['present', '✅', 'Present', 'हाज़िर'], ['half', '🌗', 'Half day', 'आधा दिन'],
  ['absent', '❌', 'Absent', 'नहीं आया'], ['paid_leave', '🏖️', 'Paid leave', 'छुट्टी'],
];
const toMin = (t) => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };

const sec = document.getElementById('sec-attendance');
let day = today(), month = today().slice(0, 7), view = 'day', ws = null, workers = [];

function toast(m) { const p = sec.querySelector('#att-msg'); if (p) { p.innerHTML = m; p.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => p.classList.remove('show'), 2500); } }
async function settings() { if (!ws) { const { data } = await sb.rpc('work_settings'); ws = data || { start: '09:00', end: '18:00', grace: 10 }; } return ws; }
const isLate = (inT, s) => inT && toMin(inT) > toMin(s.start) + Number(s.grace || 0);

function shell() {
  sec.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('TEAM · ATTENDANCE', 'टीम · हाज़िरी')}</div><h2>✅ ${T('Attendance', 'हाज़िरी')}</h2></div></div>
    <div class="att-tabs"><button type="button" data-view="day" class="on">📅 ${T('Mark a day', 'एक दिन की हाज़िरी')}</button><button type="button" data-view="month">📊 ${T('Month report', 'महीने की रिपोर्ट')}</button></div>
    <div id="att-day-view">
      <div class="att-bar">
        <button type="button" class="secondary-btn" data-step="-1" aria-label="previous day">◀</button>
        <label class="att-date"><input type="date" id="att-date"></label>
        <button type="button" class="secondary-btn" data-step="1" aria-label="next day">▶</button>
        <button type="button" class="secondary-btn" id="att-today">${T('Today', 'आज')}</button>
        <button type="button" class="primary-btn" id="att-all">✅ ${T('Mark everyone present', 'सबको हाज़िर लगाएँ')}</button>
      </div>
      <p class="att-dayname" id="att-dayname"></p>
      <div class="att-chips" id="att-chips"></div>
      <div id="att-list" class="att-list"></div>
    </div>
    <div id="att-month-view" hidden>
      <div class="att-bar"><label class="att-date"><input type="month" id="att-month"></label><span class="subtle" id="att-rule"></span></div>
      <div id="att-month-box" class="att-month"></div>
    </div>
    <p class="att-toast" id="att-msg" role="status"></p>`;
  sec.querySelector('#att-date').value = day; sec.querySelector('#att-date').max = today();
  sec.querySelector('#att-month').value = month;
  sec.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view; sec.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b));
    sec.querySelector('#att-day-view').hidden = view !== 'day'; sec.querySelector('#att-month-view').hidden = view !== 'month';
    view === 'day' ? loadDay() : loadMonth();
  }));
  sec.querySelector('#att-date').addEventListener('change', (e) => { if (e.target.value) { day = e.target.value; loadDay(); } });
  sec.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + Number(b.dataset.step));
    const iso = d.toISOString().slice(0, 10); if (iso > today()) return;
    day = iso; sec.querySelector('#att-date').value = day; loadDay();
  }));
  sec.querySelector('#att-today').addEventListener('click', () => { day = today(); sec.querySelector('#att-date').value = day; loadDay(); });
  sec.querySelector('#att-all').addEventListener('click', markAll);
  sec.querySelector('#att-month').addEventListener('change', (e) => { if (e.target.value) { month = e.target.value; loadMonth(); } });
}

async function loadWorkers() {
  const { data } = await sb.from('shop_workers').select('id,name,work_type,daily_wage,is_active').order('name');
  workers = (data || []).filter((w) => w.is_active);
}

async function loadDay() {
  const s = await settings();
  sec.querySelector('#att-dayname').innerHTML = `📅 ${longDate(day)} · ${T(`Work time ${s.start}–${s.end}, late after ${s.grace} min`, `काम का समय ${s.start}–${s.end}, ${s.grace} मिनट बाद देर`)}`;
  const list = sec.querySelector('#att-list');
  if (!workers.length) { list.innerHTML = `<p class="subtle">${T('No workers yet — add them in the Rudra Management app → Workers.', 'अभी कोई कारीगर नहीं — रुद्र मैनेजमेंट ऐप → कारीगर में जोड़ें।')}</p>`; sec.querySelector('#att-chips').innerHTML = ''; return; }
  const { data, error } = await sb.from('shop_attendance').select('worker_id,status,overtime_hours,check_in,check_out').eq('work_date', day);
  if (error) { list.innerHTML = `<p class="message">${esc(error.message)}</p>`; return; }
  const map = Object.fromEntries((data || []).map((a) => [a.worker_id, a]));
  const c = { present: 0, half: 0, absent: 0, paid_leave: 0, late: 0 };
  (data || []).forEach((a) => { c[a.status] = (c[a.status] || 0) + 1; if (isLate((a.check_in || '').slice(0, 5), s)) c.late++; });
  const left = workers.filter((w) => !map[w.id]).length;
  sec.querySelector('#att-chips').innerHTML = `<span class="chip in">✅ ${c.present} ${T('present', 'हाज़िर')}</span><span class="chip half">🌗 ${c.half} ${T('half', 'आधा')}</span><span class="chip out">❌ ${c.absent} ${T('absent', 'नहीं आए')}</span><span class="chip leave">🏖️ ${c.paid_leave} ${T('leave', 'छुट्टी')}</span><span class="chip late">⏰ ${c.late} ${T('late', 'देर से')}</span>${left ? `<span class="chip">⏳ ${left} ${T('not marked', 'बाक़ी')}</span>` : `<span class="chip in">✔ ${T('All marked', 'सबकी लग गई')}</span>`}`;
  list.innerHTML = workers.map((w) => {
    const a = map[w.id] || {}; const inT = (a.check_in || '').slice(0, 5), outT = (a.check_out || '').slice(0, 5);
    const late = isLate(inT, s) ? `<span class="att-late">⏰ ${T(`Late ${toMin(inT) - toMin(s.start)} min`, `${toMin(inT) - toMin(s.start)} मिनट देर`)}</span>` : inT ? `<span class="att-ontime">✔ ${T('On time', 'समय पर')}</span>` : '';
    return `<article class="att-card ${a.status ? 'st-' + a.status : 'st-none'}">
      <div class="att-who"><b data-noi18n>${esc(w.name)}</b><small><span data-noi18n>${esc(w.work_type || '')}</span> · ${rupee(w.daily_wage)} ${T('/day', 'रोज़')}</small></div>
      <div class="att-status">${STATUS.map(([k, ic, en, hi]) => `<button type="button" data-w="${w.id}" data-s="${k}" class="${a.status === k ? 'on ' + k : ''}">${ic} ${T(en, hi)}</button>`).join('')}</div>
      <div class="att-times">
        <label>⏱ ${T('In', 'आया')}<input type="time" data-w="${w.id}" data-t="in" value="${inT}"></label>
        <label>⏱ ${T('Out', 'गया')}<input type="time" data-w="${w.id}" data-t="out" value="${outT}"></label>
        <label>➕ ${T('Overtime hrs', 'ओवरटाइम घंटे')}<input type="number" min="0" max="12" step="0.5" data-w="${w.id}" data-ot value="${Number(a.overtime_hours) || ''}" placeholder="0"></label>
        ${late}
      </div>
    </article>`;
  }).join('');
  list.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => mark(b.dataset.w, b.dataset.s)));
  list.querySelectorAll('[data-t]').forEach((inp) => inp.addEventListener('change', async () => {
    if (!inp.value) return;
    const { data: r, error: e } = await sb.rpc('attendance_time', { p_worker: inp.dataset.w, p_date: day, p_kind: inp.dataset.t, p_time: inp.value });
    if (e || !r?.ok) { toast('⚠️ ' + esc(e?.message || r?.message)); return; }
    toast(`✔ ${T('Time saved', 'समय सेव')} ${esc(r.time || inp.value)}`); loadDay();
  }));
  list.querySelectorAll('[data-ot]').forEach((inp) => inp.addEventListener('change', async () => {
    if (!map[inp.dataset.w]) { toast(T('Mark attendance first, then overtime.', 'पहले हाज़िरी लगाएँ, फिर ओवरटाइम।')); inp.value = ''; return; }
    const { error: e } = await sb.from('shop_attendance').update({ overtime_hours: Math.min(12, Math.max(0, Number(inp.value) || 0)) }).eq('worker_id', inp.dataset.w).eq('work_date', day);
    if (e) { toast('⚠️ ' + esc(e.message)); return; } toast(`✔ ${T('Overtime saved', 'ओवरटाइम सेव')}`);
  }));
}

async function mark(workerId, status) {
  const { data: cur } = await sb.from('shop_attendance').select('overtime_hours').eq('worker_id', workerId).eq('work_date', day).maybeSingle();
  const ot = status === 'present' || status === 'half' ? Number(cur?.overtime_hours) || 0 : 0;
  const { error } = await sb.from('shop_attendance').upsert({ worker_id: workerId, work_date: day, status, overtime_hours: ot }, { onConflict: 'worker_id,work_date' });
  if (error) { toast('⚠️ ' + esc(error.message)); return; }
  toast(`✔ ${T('Saved', 'सेव हो गया')}`); loadDay();
}

async function markAll() {
  const { data } = await sb.from('shop_attendance').select('worker_id').eq('work_date', day);
  const done = new Set((data || []).map((a) => a.worker_id));
  const rows = workers.filter((w) => !done.has(w.id)).map((w) => ({ worker_id: w.id, work_date: day, status: 'present' }));
  if (!rows.length) { toast(T('Everyone is already marked.', 'सबकी हाज़िरी पहले से लगी है।')); return; }
  if (!confirm(`${rows.length} workers → Present for ${day}?\n${rows.length} लोगों को ${day} के लिए हाज़िर लगाएँ?`)) return;
  const { error } = await sb.from('shop_attendance').insert(rows);
  if (error) { toast('⚠️ ' + esc(error.message)); return; }
  toast(`✔ ${rows.length} ${T('marked present', 'हाज़िर लगाए')}`); loadDay();
}

async function loadMonth() {
  const s = await settings(); const box = sec.querySelector('#att-month-box');
  sec.querySelector('#att-rule').innerHTML = T(`Late = in after ${s.start} + ${s.grace} min`, `देर = ${s.start} + ${s.grace} मिनट के बाद आना`);
  const [y, m] = month.split('-').map(Number); const last = new Date(y, m, 0).getDate();
  const from = `${month}-01`, to = `${month}-${String(last).padStart(2, '0')}`;
  const { data, error } = await sb.from('shop_attendance').select('worker_id,work_date,status,overtime_hours,check_in').gte('work_date', from).lte('work_date', to);
  if (error) { box.innerHTML = `<p class="message">${esc(error.message)}</p>`; return; }
  if (!workers.length) { box.innerHTML = `<p class="subtle">${T('No workers yet.', 'अभी कोई कारीगर नहीं।')}</p>`; return; }
  const by = {}; (data || []).forEach((a) => { (by[a.worker_id] = by[a.worker_id] || {})[a.work_date] = a; });
  const ICON = { present: '✅', half: '🌗', absent: '❌', paid_leave: '🏖️' };
  const days = Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  box.innerHTML = `<div class="att-table-wrap"><table class="att-table"><thead><tr><th>${T('Worker', 'कारीगर')}</th><th>✅</th><th>🌗</th><th>❌</th><th>🏖️</th><th>⏰ ${T('Late', 'देर')}</th><th>➕ OT</th><th>${T('Score', 'स्कोर')}</th>${days.map((d) => { const dt = new Date(d + 'T12:00:00'); return `<th class="d ${dt.getDay() === 0 ? 'sun' : ''}">${dt.getDate()}<small>${DAY_EN[dt.getDay()].slice(0, 2)}</small></th>`; }).join('')}</tr></thead><tbody>
    ${workers.map((w) => {
      const r = by[w.id] || {}; const list = Object.values(r);
      const n = (st) => list.filter((a) => a.status === st).length;
      const late = list.filter((a) => isLate((a.check_in || '').slice(0, 5), s)).length;
      const ot = list.reduce((x, a) => x + Number(a.overtime_hours || 0), 0);
      const marked = list.length; const worked = n('present') + n('half') * 0.5 + n('paid_leave');
      const score = marked ? Math.round((worked / marked) * 70 + (1 - late / Math.max(1, n('present') + n('half'))) * 30) : 0;
      return `<tr><th class="w" data-noi18n>${esc(w.name)}<small>${esc(w.work_type || '')}</small></th><td>${n('present')}</td><td>${n('half')}</td><td>${n('absent')}</td><td>${n('paid_leave')}</td><td class="${late ? 'bad' : ''}">${late}</td><td>${ot}</td><td><b class="score ${score >= 85 ? 'hi' : score >= 60 ? 'mid' : 'lo'}">${marked ? score : '—'}</b></td>
        ${days.map((d) => { const a = r[d]; const lt = a && isLate((a.check_in || '').slice(0, 5), s); return `<td class="d" title="${d}${a?.check_in ? ' · in ' + a.check_in.slice(0, 5) : ''}">${a ? ICON[a.status] || '' : ''}${lt ? '<i>⏰</i>' : ''}</td>`; }).join('')}</tr>`;
    }).join('')}</tbody></table></div>
    <p class="subtle">${T('Score = 70% days worked + 30% coming on time. Tap a day in "Mark a day" to change it.', 'स्कोर = 70% काम के दिन + 30% समय पर आना। बदलने के लिए “एक दिन की हाज़िरी” में वह दिन चुनें।')}</p>`;
}

let started = false;
async function check() {
  if (document.getElementById('dashboard').hidden || started) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  started = true; shell(); await loadWorkers(); loadDay();
}
new MutationObserver(check).observe(document.getElementById('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
window.addEventListener('hashchange', () => { if (location.hash === '#sec-attendance' && started) loadWorkers().then(() => (view === 'day' ? loadDay() : loadMonth())); });
check();
