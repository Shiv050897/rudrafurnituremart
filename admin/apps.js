// "Download apps" page: every Rudra app with QR code, link, WhatsApp share and install steps.
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const SITE = window.location.origin;
const APPS = [
  { key: 'works', url: `${SITE}/works/`, icon: '../works/icon-192.png?v=3', name: ['🟢 RUDRA WORKS (Carpenter)', '🟢 रुद्र वर्क्स (केवल सीनियर कारीगर)'],
    who: ['For the Senior Carpenter only — Green logo, separate app & separate login.', 'केवल सीनियर कारीगर के लिए — हरा लोगो, अलग ऐप और अलग लॉगिन।'],
    does: ['Money In, Money Out, Attendance & Wages, 12 Expense Categories, 10 Ledgers & 10 Reports', 'पैसा आया, पैसा गया, हाजिरी-मजदूरी, 12 खर्च श्रेणियाँ, 10 खाते और 10 रिपोर्ट'],
    share: 'RUDRA WORKS ऐप (हरा लोगो · केवल सीनियर कारीगर · रुद्र फ़र्नीचर मार्ट) खोलें और Chrome में “ऐप इंस्टॉल करें” दबाएँ: ' },
  { key: 'mgmt', url: `${SITE}/app/`, icon: '../app/icon-192.png?v=3', name: ['🔵 Rudra MD (Management)', '🔵 रुद्र MD ऐप (MD व एडमिन)'],
    who: ['For MD and Owner only — Royal Blue logo, separate app & separate login with live approvals.', 'केवल MD और एडमिन के लिए — नीला लोगो, अलग ऐप और अलग लॉगिन (मंज़ूरी यहीं)।'],
    does: ['Attendance, cash book, orders, payments, wages, workshop, GST, team', 'हाज़िरी, हिसाब, ऑर्डर, भुगतान, मज़दूरी, वर्कशॉप, GST, टीम'],
    share: 'रुद्र फ़र्नीचर मार्ट का MD ऐप (नीला लोगो · Rudra MD) — इस लिंक को Chrome में खोलें और “ऐप इंस्टॉल करें” दबाएँ: ' },
  { key: 'cust', url: `${SITE}/get-app.html`, icon: '../icons/rudra-192.png', name: ['Rudra Customer app', 'रुद्र ग्राहक ऐप'],
    who: ['For customers — share it on WhatsApp, at the shop counter or on the bill.', 'ग्राहकों के लिए — WhatsApp पर, दुकान पर या बिल के साथ भेजें।'],
    does: ['Browse furniture, ask prices, order, pay by UPI, track order, download bill', 'फ़र्नीचर देखें, दाम पूछें, ऑर्डर करें, UPI से भुगतान, ऑर्डर ट्रैक, बिल डाउनलोड'],
    share: 'नमस्ते 🙏 रुद्र फ़र्नीचर मार्ट (जौनपुर) का ऐप अपने फ़ोन में डालें — फ़र्नीचर देखें, ऑर्डर करें, बिल पाएँ: ' },
  { key: 'admin', url: `${SITE}/admin/`, icon: 'icon-192.png', name: ['Rudra Admin', 'रुद्र एडमिन'],
    who: ['For the admin — this portal as an app on phone or computer.', 'एडमिन के लिए — यही पोर्टल फ़ोन या कंप्यूटर पर ऐप की तरह।'],
    does: ['Overview, orders, payments, bills, products, settings, team logins, all accounts', 'एक नज़र में, ऑर्डर, भुगतान, बिल, सामान, सेटिंग, टीम लॉगिन, सारे खाते'],
    share: 'रुद्र फ़र्नीचर मार्ट एडमिन पोर्टल: ' },
];
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; document.querySelectorAll('[data-install-here]').forEach((b) => { b.hidden = false; }); });
window.addEventListener('appinstalled', () => { deferred = null; document.querySelectorAll('[data-install-here]').forEach((b) => { b.hidden = true; }); document.querySelectorAll('[data-installed]').forEach((n) => { n.hidden = false; }); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});

function render() {
  const sec = document.getElementById('sec-apps'); if (!sec) return;
  const standalone = matchMedia('(display-mode: standalone)').matches;
  sec.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('APPS', 'ऐप')}</div><h2>📲 ${T('Download apps', 'ऐप डाउनलोड करें')}</h2></div></div>
    <p class="subtle">${T('Scan the QR code with the phone camera, or send the link on WhatsApp. On the phone, open the link in Chrome and tap “Install app” — the app icon appears on the home screen. No Play Store needed.', 'फ़ोन के कैमरे से QR स्कैन करें या लिंक WhatsApp पर भेजें। फ़ोन पर लिंक Chrome में खोलें और “ऐप इंस्टॉल करें” दबाएँ — होम स्क्रीन पर ऐप का आइकन आ जाएगा। Play Store की ज़रूरत नहीं।')}</p>
    <div class="apps-grid">${APPS.map((a) => `
      <article class="app-card">
        <div class="app-top"><img src="${a.icon}" alt="" width="64" height="64"><div><h3>${T(a.name[0], a.name[1])}</h3><p>${T(a.who[0], a.who[1])}</p></div></div>
        <p class="app-does">✔ ${T(a.does[0], a.does[1])}</p>
        <div class="app-qr"><img src="https://api.qrserver.com/v1/create-qr-code/?size=320x320&ecc=M&margin=12&data=${encodeURIComponent(a.url)}" alt="QR code: ${a.url}" width="200" height="200" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'qr-fallback',textContent:'${a.url}'}))"></div>
        <div class="app-link"><code>${a.url.replace('https://', '')}</code></div>
        <div class="app-btns">
          ${a.key === 'admin' ? `<button type="button" class="primary-btn" data-install-here ${deferred ? '' : 'hidden'}>⬇️ ${T('Install on this device', 'इस डिवाइस पर इंस्टॉल करें')}</button><span class="ok-note" data-installed ${standalone ? '' : 'hidden'}>✅ ${T('Installed', 'इंस्टॉल हो गया')}</span>` : ''}
          <a class="${a.key === 'admin' ? 'secondary-btn' : 'primary-btn'}" href="${a.url}" target="_blank" rel="noopener">↗ ${T('Open', 'खोलें')}</a>
          <button type="button" class="secondary-btn" data-copy="${a.url}">📋 ${T('Copy link', 'लिंक कॉपी')}</button>
          <a class="secondary-btn wa" href="https://wa.me/?text=${encodeURIComponent(a.share + a.url)}" target="_blank" rel="noopener">💬 WhatsApp</a>
        </div>
        <details class="app-steps"><summary>${T('How to install', 'कैसे डालें')}</summary>
          <ol><li>${T('Android: open the link in <b>Chrome</b> → tap <b>⋮</b> → <b>Install app</b> / <b>Add to Home screen</b>.', 'Android: लिंक <b>Chrome</b> में खोलें → <b>⋮</b> दबाएँ → <b>ऐप इंस्टॉल करें</b> / <b>होम स्क्रीन में जोड़ें</b>।')}</li>
          <li>${T('iPhone: open in <b>Safari</b> → Share ⬆️ → <b>Add to Home Screen</b>.', 'iPhone: <b>Safari</b> में खोलें → शेयर ⬆️ → <b>Add to Home Screen</b>।')}</li>
          <li>${T('Computer: open in Chrome or Edge → click the install icon ⊕ in the address bar.', 'कंप्यूटर: Chrome या Edge में खोलें → पता-पट्टी में इंस्टॉल ⊕ आइकन दबाएँ।')}</li></ol></details>
      </article>`).join('')}</div>`;
  sec.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1500); }
    catch { prompt('Copy link / लिंक कॉपी करें', b.dataset.copy); }
  }));
  sec.querySelectorAll('[data-install-here]').forEach((b) => b.addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; b.hidden = true; }));
}
render();
