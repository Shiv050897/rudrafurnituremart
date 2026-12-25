// Each menu item is its own page: only that page's sections are shown (#sec-orders, #sec-payments, …).
const PAGES = {
  overview: ['sec-overview'],
  gst: ['sec-gst'],
  accounting: ['sec-accounting'],
  projects: ['sec-projects'],
  orders: ['sec-orders'], payments: ['sec-payments'], bills: ['sec-bills'], enquiries: ['sec-enquiries'],
  add: ['sec-top', 'stats', 'sec-add'], products: ['sec-top', 'stats', 'sec-products'],
  reviews: ['sec-reviews'], feedback: ['sec-feedback'], settings: ['sec-settings'],
  team: ['sec-team'], accounts: ['sec-accounts'], apps: ['sec-apps'], delete: ['sec-delete'], attendance: ['sec-attendance'], customers: ['sec-customers'], storefront: ['sec-storefront'], coupons: ['sec-coupons'], referrals: ['sec-referrals'], pictures: ['sec-pictures'], layout: ['sec-layout'],
};
const TITLES = { overview: 'Overview', gst: 'GST & HSN Compliance', accounting: 'Accounting & Migration', projects: 'Project Management', orders: 'Orders', payments: 'Verify payments', bills: 'Bill requests', enquiries: 'Enquiries', add: 'Add product', products: 'All products', pictures: 'Website pictures', layout: 'Menus, sections & order', reviews: 'Reviews', feedback: 'Worker feedback', settings: 'Settings', team: 'Team logins', accounts: 'All accounts', apps: 'Download apps', delete: 'Delete data', attendance: 'Attendance', customers: 'Customers database', coupons: 'Coupons', referrals: 'Referrals' };
const dash = document.getElementById('dashboard');
const stats = dash.querySelector('.stats'); if (stats) stats.id = 'stats';
const note = dash.querySelector('.security-note');
const ALL = [...new Set(Object.values(PAGES).flat())];
let current = null;

function pageFromHash() {
  const h = (location.hash || '').replace(/^#/, '');
  if (h === 'sec-top') return 'products';
  const p = h.replace(/^sec-/, '');
  return PAGES[p] ? p : 'overview';
}
function show(page, scroll = true) {
  current = page;
  const on = new Set(PAGES[page]);
  ALL.forEach((id) => document.getElementById(id)?.classList.toggle('page-off', !on.has(id)));
  note?.classList.toggle('page-off', page !== 'add' && page !== 'products');
  document.body.dataset.page = page;
  document.querySelectorAll('#side-nav a[href^="#"]').forEach((a) => {
    const target = a.getAttribute('href').replace(/^#sec-/, '').replace('#', '');
    a.classList.toggle('is-on', target === page);
  });
  document.title = `${TITLES[page]} · Rudra Furniture Mart Admin`;
  if (scroll) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}
window.addEventListener('hashchange', () => show(pageFromHash()));
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#sec-"]'); if (!a) return;
  e.preventDefault();
  const h = a.getAttribute('href');
  if (location.hash === h) show(pageFromHash()); else location.hash = h;
});
// "Edit" on a product opens the Add/Edit product page
const title = document.getElementById('editor-title');
if (title) new MutationObserver(() => { if (title.textContent.includes('✏️') && (current === 'products' || current === 'layout')) { history.replaceState(null, '', '#sec-add'); show('add'); } }).observe(title, { childList: true, characterData: true, subtree: true });
show(pageFromHash(), false);
