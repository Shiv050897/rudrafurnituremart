// Search + quick filters on each list page (orders, payments, bills, enquiries, reviews, feedback).
const ACTIVE = ['received', 'confirmed', 'design_approved', 'manufacturing', 'finishing', 'ready_for_delivery', 'out_for_delivery'];
const CONF = {
  'sec-orders': { list: '#order-list', chips: [['all', 'All', 'सब'], ['active', 'In progress', 'चल रहे'], ['ready_for_delivery', 'Ready', 'तैयार'], ['delivered', 'Delivered', 'पहुँच गए'], ['cancelled', 'Cancelled', 'रद्द'], ['unpaid', 'Unpaid', 'पैसे बाक़ी']] },
  'sec-enquiries': { list: '#inquiry-list', chips: [['all', 'All', 'सब'], ['new', 'New', 'नई'], ['contacted', 'Called', 'बात हुई'], ['quoted', 'Price told', 'दाम बताया'], ['done', 'Done', 'पूरी']] },
  'sec-payments': { list: '#customer-payment-list' },
  'sec-bills': { list: '#bill-request-list' },
  'sec-reviews': { list: '#review-list' },
  'sec-feedback': { list: '#worker-response-list' },
};
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
function vals(row) { return [...row.querySelectorAll('select')].map((s) => s.value); }
function match(chip, row) {
  if (chip === 'all') return true;
  const v = vals(row);
  if (chip === 'active') return v.some((x) => ACTIVE.includes(x));
  if (chip === 'unpaid') return v.some((x) => x === 'pending' || x === 'partial');
  if (chip === 'done') return v.some((x) => x === 'completed' || x === 'closed');
  return v.includes(chip);
}
for (const [id, c] of Object.entries(CONF)) {
  const sec = document.getElementById(id); const list = sec?.querySelector(c.list); if (!sec || !list) continue;
  const bar = document.createElement('div'); bar.className = 'page-tools';
  bar.innerHTML = `<input type="search" placeholder="🔎 खोजें — नाम, मोबाइल, ऑर्डर नंबर / 🔎 Search — name, mobile, order no." aria-label="Search">
    ${c.chips ? `<div class="chips">${c.chips.map(([k, en, hi], i) => `<button type="button" data-chip="${k}" class="${i ? '' : 'on'}">${T(en, hi)}</button>`).join('')}</div>` : ''}
    <span class="count" aria-live="polite"></span>`;
  list.before(bar);
  let chip = 'all';
  const input = bar.querySelector('input'), count = bar.querySelector('.count');
  const apply = () => {
    const q = input.value.trim().toLowerCase();
    const rows = [...list.querySelectorAll(':scope > .inquiry-row, :scope > article')];
    let n = 0;
    rows.forEach((r) => { const ok = match(chip, r) && (!q || r.textContent.toLowerCase().includes(q)); r.classList.toggle('page-off', !ok); if (ok) n++; });
    count.innerHTML = rows.length ? T(`${n} of ${rows.length}`, `${rows.length} में से ${n}`) : '';
  };
  input.addEventListener('input', apply);
  bar.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => { chip = b.dataset.chip; bar.querySelectorAll('[data-chip]').forEach((x) => x.classList.toggle('on', x === b)); apply(); }));
  list.addEventListener('change', apply);
  new MutationObserver(() => requestAnimationFrame(apply)).observe(list, { childList: true });
}
