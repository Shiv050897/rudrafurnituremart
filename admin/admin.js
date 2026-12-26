import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
import { createRwLiveChannel } from '../shared/rw-live.js?v=9';
import { fetchGstStore, saveGstStore, suggestHsnForProduct, normalizeGstStore, HSN_RE, r2 as gstR2 } from '../shared/gst.js?v=1';
import {
 createSessionKeeper,
 recordLoginAt,
 ensureLoginAt,
 getLoginAt,
 saveCachedUser,
 getCachedUser,
 clearSessionMeta,
 formatForceLogoutMessage,
} from '../shared/session-guard.js?v=1';

const SUPABASE_URL = 'https://txueuktoagvcidwdxjxe.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
const ADMIN_AUTH_KEY = 'rfm-auth-admin';
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
 auth: { persistSession: true, autoRefreshToken: true, storageKey: ADMIN_AUTH_KEY }
});
const $ = (selector) => document.querySelector(selector);
let adminSessionKeeper = null;
let adminManualLogout = false;
let adminUserId = '', adminUserEmail = '';
window.__adminBroadcastForceLogout = (payload) => {
 try { adminLiveChannel?.broadcast?.({ type: 'rw:force_logout', source: 'admin', ...payload }); } catch {}
};
let adminLiveChannel = null;
let adminLiveTimer = null;
let adminLiveBusy = false;
let adminPollTimer = null;
let adminListenersBound = false;

function adminBroadcastLive(entity, extra = {}) {
 try { adminLiveChannel?.broadcast?.({ type: 'rw:data', entity, source: 'admin', ...extra }); } catch {}
}
function isAdminBusyEditing() {
 const ae = document.activeElement;
 if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return true;
 if (document.querySelector('[role="dialog"]:not([hidden]), .modal:not([hidden]), #aoe-dialog:not([hidden]), #acm-dialog:not([hidden])')) return true;
 return false;
}
function scheduleAdminLiveRefresh(ev) {
 if ($('#dashboard')?.hidden) return;
 const tEv = ev?.type || '';
 const ent = ev?.entity || '';
 const all = tEv === 'refresh' || ent === 'all';
 const match = (...keys) => all || keys.includes(tEv) || keys.includes(ent);
 clearTimeout(adminLiveTimer);
 adminLiveTimer = setTimeout(async () => {
  if (adminLiveBusy || isAdminBusyEditing() || !navigator.onLine) return;
  adminLiveBusy = true;
  try {
   const tasks = [];
   if (match('db_orders', 'db_order_items', 'db_payments', 'orders', 'payments')) {
    if (typeof loadOrders === 'function') tasks.push(loadOrders());
    if (typeof loadCustomerPayments === 'function') tasks.push(loadCustomerPayments());
   }
   if (match('db_bills', 'db_orders', 'db_payments', 'bills', 'orders', 'payments')) {
    if (typeof loadBillRequests === 'function') tasks.push(loadBillRequests());
   }
   if (match('db_inquiries', 'inquiries')) {
    if (typeof loadInquiries === 'function') tasks.push(loadInquiries());
   }
   if (match('db_reviews', 'reviews')) {
    if (typeof loadReviews === 'function') tasks.push(loadReviews());
   }
   // Keep the public catalogue and admin dashboard current when changes arrive
   // from the Manager or Chief applications.
   if (match('db_products', 'db_content', 'db_settings', 'db_inventory', 'db_coupons')) {
    if (typeof loadDashboard === 'function') tasks.push(loadDashboard());
   }
   if (tasks.length) await Promise.allSettled(tasks);
  } finally { adminLiveBusy = false; }
 }, 550);
}
function startAdminLiveSync() {
 if (!adminLiveChannel) {
  adminLiveChannel = createRwLiveChannel(supabase, {
   source: 'admin',
   onStatus: (_s, isSub) => { if (isSub) scheduleAdminLiveRefresh({ type: 'refresh' }); },
   onEvent: (ev) => {
    if (ev?.type === 'rw:typing') return;
    if (ev?.type === 'rw:force_logout' || ev?.type === 'db_force_logout') {
     adminSessionKeeper?.verifyNow?.();
     return;
    }
    if (ev?.type === 'rw:capital' || ev?.type === 'db_capital') {
     window.dispatchEvent(new CustomEvent('rfm:capital-remote', { detail: ev }));
     return;
    }
    if (ev?.type === 'rw:gst' || ev?.type === 'db_gst') {
     window.dispatchEvent(new CustomEvent('rfm:gst-remote', { detail: ev }));
     return;
    }
    if (ev?.type === 'rw:accounting' || ev?.type === 'db_accounting') {
     window.dispatchEvent(new CustomEvent('rfm:accounting-remote', { detail: ev }));
     return;
    }
    scheduleAdminLiveRefresh(ev);
   },
  });
 }
 if (!adminListenersBound) {
  window.addEventListener('rfm:capital-changed', (e) => {
   try { adminLiveChannel?.broadcast?.({ type: 'rw:capital', source: 'admin', current_capital: e?.detail?.current_capital }); } catch {}
  });
  window.addEventListener('rfm:gst-changed', () => {
   try { adminLiveChannel?.broadcast?.({ type: 'rw:gst', source: 'admin' }); } catch {}
  });
  window.addEventListener('rfm:accounting-changed', () => {
   try { adminLiveChannel?.broadcast?.({ type: 'rw:accounting', source: 'admin' }); } catch {}
  });
  adminListenersBound = true;
  document.addEventListener('visibilitychange', () => {
   if (document.visibilityState === 'visible' && !$('#dashboard')?.hidden) {
    adminLiveChannel?.reconnect?.();
    scheduleAdminLiveRefresh({ type: 'refresh' });
   }
  });
  window.addEventListener('online', () => {
   adminLiveChannel?.reconnect?.();
   scheduleAdminLiveRefresh({ type: 'refresh' });
  });
 }
 if (!adminPollTimer) {
  adminPollTimer = setInterval(() => {
   if (document.visibilityState === 'visible' && !$('#dashboard')?.hidden && navigator.onLine && !isAdminBusyEditing()) {
    scheduleAdminLiveRefresh({ type: 'refresh' });
   }
  }, 25000);
 }
}
function stopAdminLiveSync() {
 if (adminPollTimer) { clearInterval(adminPollTimer); adminPollTimer = null; }
 adminLiveChannel?.destroy?.();
 adminLiveChannel = null;
}
const HI_STATUS={new:'नई',contacted:'बात हुई',quoted:'दाम बताया',in_progress:'काम चल रहा',completed:'पूरा',closed:'बंद',received:'ऑर्डर मिला',confirmed:'पक्का',design_approved:'डिज़ाइन तय',manufacturing:'बन रहा है',finishing:'फ़िनिशिंग',ready_for_delivery:'डिलीवरी को तैयार',out_for_delivery:'रास्ते में',delivered:'पहुँच गया',cancelled:'रद्द',pending:'बाक़ी',paid:'पैसे मिले',partial:'आधे पैसे',refunded:'पैसे लौटाए',approved:'पास',rejected:'नामंज़ूर',verified:'जाँच हो गई',fulfilled:'पूरा'};const hiStatus=v=>(HI_STATUS[v]?HI_STATUS[v]+' / ':'')+String(v).replaceAll('_',' ');

let categories = [], products = [], productOrder = [], productReviewsMap = {}, productThumbnailsMap = {}, productMerchMap = {};
let prodVisFilter = 'all';
let editorNewPhotoThumbIdx = 0, editorThumbPreviewUrl = '', editorNewPhotosPreviewUrls = [];

$('#year').textContent = new Date().getFullYear();
const message = (selector, text, good=false) => { const node=$(selector); node.textContent=text; node.style.color=good?'#2f5d46':'#a1552a'; };
const slugify = value => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const money = (value,type) => value==null||type==='quote'?'Quote on request':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value);

function ensureAdminSessionKeeper(){
 if(adminSessionKeeper)return;
 adminSessionKeeper=createSessionKeeper(supabase,{
  appKey:'admin',
  getContext:()=>({userId:adminUserId,email:adminUserEmail,role:'admin',loginAt:getLoginAt('admin')}),
  onForceLogout:async(res)=>{
   adminManualLogout=true;
   stopAdminLiveSync();
   try{adminSessionKeeper?.destroy?.();}catch{}
   adminSessionKeeper=null;
   try{await supabase.auth.signOut({scope:'local'});}catch{}
   try{localStorage.removeItem(ADMIN_AUTH_KEY);}catch{}
   clearSessionMeta('admin');
   showLogin();
   message('#login-message',formatForceLogoutMessage(res));
   adminManualLogout=false;
  },
 });
}
async function checkAdmin(){
 const {data:{session}} = await supabase.auth.getSession();
 if(!session){showLogin();return;}
 let user=session.user||null, userError=null;
 try{
  const ur=await supabase.auth.getUser();
  if(ur.data?.user)user=ur.data.user;
  userError=ur.error||null;
 }catch(e){userError=e;}
 if(!user){showLogin();return;}
 let role=null, error=null;
 try{
  const rr=await supabase.from('admin_users').select('role').eq('user_id',user.id).maybeSingle();
  role=rr.data||null; error=rr.error||null;
 }catch(e){error=e;}
 // Never auto-logout admin on transient network/offline glitch; trust last verified cached admin session.
 if(error||userError){
  const cached=getCachedUser('admin');
  if(cached&&cached.id===user.id&&cached.role==='admin'){role={role:'admin'};error=null;}
  else if(navigator.onLine===false){return;}
 }
 if(!error&&role&&role.role==='staff'){adminManualLogout=true;await supabase.auth.signOut({scope:'local'});try{localStorage.removeItem(ADMIN_AUTH_KEY);}catch(e){}clearSessionMeta('admin');showLogin();message('#login-message','यह पोर्टल सिर्फ़ एडमिन के लिए है। MD अपने Rudra Management ऐप से लॉग इन करें: rudrafurnituremart.com/app / This portal is only for Admin. MD should use Rudra Management: rudrafurnituremart.com/app');adminManualLogout=false;return;}
 if(!error&&role&&role.role==='senior_carpenter'){adminManualLogout=true;await supabase.auth.signOut({scope:'local'});try{localStorage.removeItem(ADMIN_AUTH_KEY);}catch(e){}clearSessionMeta('admin');showLogin();message('#login-message','यह पोर्टल सिर्फ़ एडमिन के लिए है। Rudra Chief अपने RUDRA WORKS ऐप से लॉग इन करें: rudrafurnituremart.com/works / This portal is only for Admin. Rudra Chief should use RUDRA WORKS: rudrafurnituremart.com/works');adminManualLogout=false;return;}
 if(!role||role.role!=='admin'){
  if(!error){adminManualLogout=true;await supabase.auth.signOut({scope:'local'});try{localStorage.removeItem(ADMIN_AUTH_KEY);}catch(e){}clearSessionMeta('admin');showLogin();message('#login-message','इस खाते को एडमिन पोर्टल की अनुमति नहीं है। / This account does not have access to the admin portal.');adminManualLogout=false;}
  return;
 }
 adminUserId=user.id; adminUserEmail=user.email||'';
 ensureLoginAt('admin');
 saveCachedUser('admin',{id:adminUserId,email:adminUserEmail,role:'admin',isManager:true,isAdmin:true});
 ensureAdminSessionKeeper();
 adminSessionKeeper?.verifyNow?.();
 $('#login-panel').hidden=true;$('#dashboard').hidden=false;$('#signed-in-as').textContent=adminUserEmail;
 await loadDashboard();
 startAdminLiveSync();
}
async function loadStoreSettings(){
 const {data,error}=await supabase.from('site_settings').select('key,value').in('key',['upi_id','upi_name','phone','upi_qr_url','business_gstin','business_legal_name','business_address']);
 if(error){message('#settings-message','Could not load settings: '+error.message);return;}
 const settings=Object.fromEntries((data||[]).map(x=>[x.key,x.value]));
 const form=$('#store-settings-form');if(!form)return;
 form.elements.upi_id.value=String(settings.upi_id||'').replace(/^"|"$/g,'');
 form.elements.upi_name.value=String(settings.upi_name||'Rudra Furniture Mart').replace(/^"|"$/g,'');
 form.elements.phone.value=String(settings.phone||'').replace(/^"|"$/g,'');
 form.elements.business_gstin.value=String(settings.business_gstin||'').replace(/^"|"$/g,'');
 form.elements.business_legal_name.value=String(settings.business_legal_name||'Rudra Furniture Mart').replace(/^"|"$/g,'');
 form.elements.business_address.value=String(settings.business_address||'Vishwakarmanagar, Bataubeer, Shahpur Badlapur, Jaunpur, Uttar Pradesh - 222125, India').replace(/^"|"$/g,'');
}
$('#store-settings-form')?.addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Saving…';
 const values=new FormData(form);
 const entries=[['upi_id',String(values.get('upi_id')).trim()],['upi_name',String(values.get('upi_name')).trim()],['phone',String(values.get('phone')).trim()],['business_gstin',String(values.get('business_gstin')).trim().toUpperCase()],['business_legal_name',String(values.get('business_legal_name')).trim()],['business_address',String(values.get('business_address')).trim()]];
 const qr=form.elements.upi_qr.files[0]; if(qr){if(qr.size>3*1024*1024||!['image/png','image/jpeg','image/webp'].includes(qr.type)){message('#settings-message','QR must be PNG, JPG or WebP under 3 MB.');button.disabled=false;button.textContent='Save store settings';return;}const path='payment/upi-qr-'+Date.now()+'.'+(qr.type==='image/png'?'png':qr.type==='image/webp'?'webp':'jpg');const {error:upErr}=await supabase.storage.from('product-images').upload(path,qr,{contentType:qr.type,upsert:false});if(upErr){message('#settings-message','Could not upload QR: '+upErr.message);button.disabled=false;button.textContent='Save store settings';return;}const {data:pub}=supabase.storage.from('product-images').getPublicUrl(path);entries.push(['upi_qr_url',pub.publicUrl]);}
 for(const [key,value] of entries){const {error}=await supabase.from('site_settings').upsert({key,value:JSON.stringify(value)},{onConflict:'key'});if(error){message('#settings-message','Could not save '+key+': '+error.message);button.disabled=false;button.textContent='Save store settings';return;}}
 message('#settings-message','Payment, QR and billing settings saved.',true);button.disabled=false;button.textContent='Save store settings';
});
function showLogin(){ $('#login-panel').hidden=false;$('#dashboard').hidden=true; }
$('#login-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;button.textContent='Signing in…';message('#login-message','');
 const form=new FormData(event.currentTarget);
 const {error}=await supabase.auth.signInWithPassword({email:form.get('email').trim(),password:form.get('password')});
 button.disabled=false;button.textContent='Sign in to dashboard';
 if(error){message('#login-message',error.message);return;}recordLoginAt('admin');await checkAdmin();
});
$('#forgot-password').addEventListener('click',async()=>{
 const email=$('#login-form [name="email"]').value.trim();
 if(!email){message('#login-message','Enter your admin email first.');return;}
 const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/admin/'});
 message('#login-message',error?error.message:'If this email is registered, a password reset link has been sent.',!error);
});
$('#logout').addEventListener('click',async()=>{adminManualLogout=true;stopAdminLiveSync();try{adminSessionKeeper?.destroy?.();}catch{}adminSessionKeeper=null;try{await supabase.auth.signOut({scope:'local'});}catch(e){}try{localStorage.removeItem(ADMIN_AUTH_KEY);}catch(e){}clearSessionMeta('admin');showLogin();location.replace(location.pathname);});
$('#refresh').addEventListener('click',loadDashboard);
$('#filter-products').addEventListener('input',renderProducts);
$('#reset-form').addEventListener('click',resetForm);

async function loadDashboard(){
 const productRoot=$('#product-list');
 productRoot.textContent='Loading products…';
 const tasks=await Promise.allSettled([
  supabase.from('categories').select('id,name').eq('is_active',true).order('sort_order'),
  supabase.from('products').select('id,category_id,name,slug,short_description,description,material,dimensions,colors,price_type,price,price_tier,size_options,space_type,sales_mode,is_featured,is_bestseller,is_active,product_images(id,url,alt,sort_order),categories(name)').order('is_featured',{ascending:false}).order('created_at',{ascending:false}),
   supabase.from('site_settings').select('key,value').in('key',['website_product_order','website_product_reviews','website_product_thumbnails','website_product_merch'])
 ]);
 const catResult=tasks[0].status==='fulfilled'?tasks[0].value:{error:tasks[0].reason};
 const prodResult=tasks[1].status==='fulfilled'?tasks[1].value:{error:tasks[1].reason};
 const settingsRows=(tasks[2].status==='fulfilled'&&Array.isArray(tasks[2].value?.data))?tasks[2].value.data:[];
 const settingsByKey=Object.fromEntries(settingsRows.map(r=>[r.key,r.value]));
 if(settingsByKey.website_product_order!=null){
  let raw=settingsByKey.website_product_order;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{raw=[];}}
  productOrder=Array.isArray(raw)?raw:[];
 }else{productOrder=[];}
 if(settingsByKey.website_product_reviews!=null){
  let rawRev=settingsByKey.website_product_reviews;
  if(typeof rawRev==='string'){try{rawRev=JSON.parse(rawRev);}catch{rawRev={};}}
  productReviewsMap=(rawRev&&typeof rawRev==='object'&&!Array.isArray(rawRev))?rawRev:{};
 }else{productReviewsMap={};}
 if(settingsByKey.website_product_thumbnails!=null){
  let rawTh=settingsByKey.website_product_thumbnails;
  if(typeof rawTh==='string'){try{rawTh=JSON.parse(rawTh);}catch{rawTh={};}}
  productThumbnailsMap=(rawTh&&typeof rawTh==='object'&&!Array.isArray(rawTh))?rawTh:{};
 }else{productThumbnailsMap={};}
 if(settingsByKey.website_product_merch!=null){
  let rawM=settingsByKey.website_product_merch;
  if(typeof rawM==='string'){try{rawM=JSON.parse(rawM);}catch{rawM={};}}
  productMerchMap=(rawM&&typeof rawM==='object'&&!Array.isArray(rawM))?rawM:{};
 }else{productMerchMap={};}
 if(catResult.error){message('#form-message','Could not load categories: '+(catResult.error.message||catResult.error));$('#category-total').textContent='—';}
 else{
  categories=catResult.data||[];
  const select=$('#category-select'),selected=select.value;
  select.replaceChildren(new Option('Choose a category',''),...categories.map(c=>new Option(c.name,c.id)));
  if(selected)select.value=selected;
  $('#category-total').textContent=categories.length;
 }
 if(prodResult.error){productRoot.textContent='Could not load products: '+(prodResult.error.message||prodResult.error);$('#product-total').textContent='—';$('#active-total').textContent='—';}
 else{
  const rawProducts=prodResult.data||[];
  if(productOrder.length){
   const rank=new Map(productOrder.map((id,i)=>[id,i]));
   rawProducts.sort((a,b)=>(rank.has(a.id)?rank.get(a.id):999999)-(rank.has(b.id)?rank.get(b.id):999999));
  }
  products=rawProducts;
  $('#product-total').textContent=products.length;
  $('#active-total').textContent=products.filter(p=>p.is_active).length;
  renderProducts();
  renderQuickReviewBooster();
 }
 await Promise.allSettled([loadInquiries(),loadOrders(),loadStoreSettings(),loadBillRequests(),loadReviews(),loadWorkerMonths()]);
}
async function moveProductSequence(productId,dir){
 const idx=products.findIndex(x=>x.id===productId);
 const next=idx+dir;
 if(idx<0||next<0||next>=products.length)return;
 [products[idx],products[next]]=[products[next],products[idx]];
 productOrder=products.map(x=>x.id);
 renderProducts();
 const {error}=await supabase.from('site_settings').upsert({key:'website_product_order',value:productOrder},{onConflict:'key'});
 if(error){showAdminToast('Could not save sequence: '+error.message,true);}
 else{showAdminToast('Product sequence updated (#1–#'+products.length+') ✓');adminBroadcastLive('products');}
}

async function loadInquiries(){
 const root=$('#inquiry-list');root.textContent='Loading enquiries…';
 try{
 const {data,error}=await supabase.from('custom_inquiries').select('id,name,phone,furniture_type,dimensions,material,budget,requirements,status,created_at').order('created_at',{ascending:false}).limit(40);
 if(error){root.textContent='Could not load enquiries: '+error.message;return;}
 root.replaceChildren();
 if(!data?.length){const p=document.createElement('p');p.className='subtle';p.textContent='No customer enquiries yet.';root.append(p);return;}
 data.forEach(item=>{
  const row=document.createElement('article');row.className='inquiry-row';
  const info=document.createElement('div');const title=document.createElement('h3');title.textContent=item.name+' · '+item.furniture_type;
  const phone=document.createElement('p');phone.textContent=item.phone;
  const cleanReq=String(item.requirements||'').replace(/\n?\[REF_DATA\][\s\S]*$/,'').trim();
  const detail=document.createElement('p');detail.textContent=[item.dimensions,item.material,item.budget,cleanReq].filter(Boolean).join(' · ')||'No additional details';
  const date=document.createElement('small');date.textContent=new Date(item.created_at).toLocaleString('en-IN');
  info.append(title,phone,detail,date);
  const controls=document.createElement('div');controls.className='inquiry-controls';
  const status=document.createElement('select');['new','contacted','quoted','closed'].forEach(v=>status.add(new Option(hiStatus(v),v)));status.value=item.status||'new';
  status.addEventListener('change',async()=>{const {error}=await supabase.from('custom_inquiries').update({status:status.value}).eq('id',item.id);if(error){alert('Could not update enquiry: '+error.message);status.value=item.status||'new';}else item.status=status.value;});
  const call=document.createElement('a');call.href='tel:'+item.phone.replace(/[^+0-9]/g,'');call.textContent='Call';call.className='secondary-btn';
  const wa=document.createElement('a');wa.href='https://wa.me/'+item.phone.replace(/[^0-9]/g,'');wa.target='_blank';wa.rel='noopener';wa.textContent='WhatsApp';wa.className='secondary-btn';
  controls.append(status,call,wa);row.append(info,controls);root.append(row);
 });
 }catch(error){root.textContent='Enquiry loading failed: '+(error?.message||String(error));}
}
$('#refresh-inquiries')?.addEventListener('click',loadInquiries);


function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function isOrderPaymentFinished(order){
 if(!order||order.status==='cancelled')return false;
 if(order.payment_status!=='paid')return false;
 const subs=Array.isArray(order.customer_payment_submissions)?order.customer_payment_submissions.filter(p=>p&&p.status!=='rejected'):[];
 if(subs.length){
  const verifiedPaid=subs.filter(p=>p.status==='verified').reduce((s,p)=>s+Number(p.amount||0),0);
  const total=Number(order.total||0);
  if(total>0&&verifiedPaid<total-0.01)return false;
 }
 return true;
}
function printInvoice(order){
 if(!isOrderPaymentFinished(order)){
  const msg='🔒 Bill can only be generated by Admin after full payment is finished and verified.';
  if(typeof showAdminToast==='function')showAdminToast(msg,true);else alert(msg);
  return;
 }
 const rows=(order.order_items||[]).map((item,i)=>'<tr><td>'+(i+1)+'</td><td>'+escapeHtml(item.product_name)+'</td><td>'+item.quantity+'</td><td>'+money(item.unit_price,'fixed')+'</td><td>'+money(item.line_total,'fixed')+'</td></tr>').join('');
 const doc='<!doctype html><html><head><meta charset="utf-8"><title>Invoice '+escapeHtml(order.order_number)+'</title><style>body{font:14px Arial,sans-serif;color:#222;margin:32px}header{display:flex;justify-content:space-between;border-bottom:2px solid #2f5d46;padding-bottom:16px}h1{color:#1e3f2f;margin:0}small{color:#666}.meta{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:24px 0}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #ddd;padding:10px;text-align:left}th{background:#edf2ed}.totals{margin-left:auto;width:280px}.totals div{display:flex;justify-content:space-between;padding:6px}.grand{font-size:18px;font-weight:bold;border-top:2px solid #2f5d46}.foot{margin-top:50px;border-top:1px solid #ddd;padding-top:14px;color:#666}@media print{button{display:none}body{margin:15mm}}</style></head><body><header><div><h1>Rudra Furniture Mart</h1><p>Shahpur Badlapur, Jaunpur, Uttar Pradesh</p><p>Phone: +91 94517 13626</p></div><div><h2>INVOICE / ORDER BILL</h2><strong>'+escapeHtml(order.order_number)+'</strong><p>'+new Date(order.created_at).toLocaleDateString('en-IN')+'</p></div></header><div class="meta"><div><strong>Bill to</strong><p>'+escapeHtml(order.customer_name)+'<br>'+escapeHtml(order.phone)+'<br>'+escapeHtml(order.email||'')+'</p><p>'+escapeHtml(order.address_line)+'<br>'+escapeHtml(order.city)+', '+escapeHtml(order.state)+' - '+escapeHtml(order.pincode)+'</p></div><div><strong>Payment details</strong><p>Method: '+escapeHtml(String(order.payment_method||'').toUpperCase())+'<br>Status: '+escapeHtml(order.payment_status)+'<br>Order status: '+escapeHtml(order.status)+'</p></div></div><table><thead><tr><th>#</th><th>Product</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>'+rows+'</tbody></table><div class="totals"><div><span>Subtotal</span><strong>'+money(order.subtotal,'fixed')+'</strong></div><div><span>Delivery</span><strong>'+money(order.delivery_charge,'fixed')+'</strong></div><div><span>Discount</span><strong>- '+money(order.discount,'fixed')+'</strong></div><div class="grand"><span>Total</span><strong>'+money(order.total,'fixed')+'</strong></div></div><p class="foot">Thank you for choosing Rudra Furniture Mart. Please retain this bill for your records. This is a computer-generated order bill.</p><script>window.onload=()=>window.print()</script></body></html>';
 const win=window.open('','_blank','width=900,height=700');if(!win){alert('Please allow pop-ups to generate the bill.');return;}win.document.open();win.document.write(doc);win.document.close();
}


async function loadCustomerPayments(){
 const root=$('#customer-payment-list');if(!root)return;root.textContent='Loading payment submissions…';
 const {data,error}=await supabase.from('customer_payment_submissions').select('*,orders(order_number,customer_name,phone,total)').order('submitted_at',{ascending:false});
 if(error){root.textContent='Could not load payment submissions: '+error.message;return;}
 root.replaceChildren();const pending=(data||[]).filter(p=>p.status==='pending');
 if(!pending.length){root.textContent='No UPI payment submissions awaiting verification.';return;}
 pending.forEach(p=>{const row=document.createElement('article');row.className='inquiry-row';const info=document.createElement('div');const title=document.createElement('h3');title.textContent=(p.orders?.order_number||'Order')+' · '+Number(p.amount).toLocaleString('en-IN',{style:'currency',currency:'INR'});const details=document.createElement('p');details.textContent=(p.orders?.customer_name||'Customer')+' · '+p.phone+' · UTR: '+p.transaction_reference;info.append(title,details);const controls=document.createElement('div');controls.className='inquiry-controls';['verified','rejected'].forEach(status=>{const btn=document.createElement('button');btn.className='secondary-btn';btn.textContent=status==='verified'?'✅ वेरिफ़ाई करें / Verify payment':'❌ नामंज़ूर / Reject';btn.addEventListener('click',async()=>{if(!confirm('Mark this payment as '+status+'?'))return;const {data:vr,error}=await supabase.rpc('verify_payment',{p_id:p.id,p_ok:status==='verified'});if(error||!vr?.ok){alert(error?error.message:(vr?.message||'Could not update'));return;}if(status==='verified')alert(vr.payment_status==='paid'?'✅ पूरा भुगतान वेरिफ़ाई हो गया — अब एडमिन बिल बना सकते हैं / Full payment verified — Admin can now generate bill.':'✅ वेरिफ़ाई — बाक़ी / Partial payment verified — Balance: ₹'+vr.balance);adminBroadcastLive('payments',{order_id:p.order_id});loadCustomerPayments();loadOrders?.();loadBillRequests?.();});controls.append(btn);});row.append(info,controls);root.append(row);});
}
$('#refresh-customer-payments')?.addEventListener('click',loadCustomerPayments);

function buildAdminOrderWaBillLink(order){
 const fmtInr=n=>'₹'+Math.round(Number(n)||0).toLocaleString('en-IN');
 const dt=order.created_at?new Date(order.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
 const items=Array.isArray(order.order_items)?order.order_items:[];
 const pays=(order.customer_payment_submissions||[]).filter(p=>p.status==='verified');
 const total=Math.round(Number(order.total)||0);
 const paid=pays.length?Math.round(pays.reduce((s,p)=>s+(Number(p.amount)||0),0)):(order.payment_status==='paid'?total:0);
 const bal=Math.max(0,total-paid);
 const deliv=Math.round(Number(order.delivery_charge)||0);
 const disc=Math.round(Number(order.discount)||0);
 const sub=Math.round(Number(order.subtotal)||Math.max(0,total-deliv+disc));
 const dlMatch=String(order.internal_notes||'').match(/\[DEADLINE:(\d{4}-\d{2}-\d{2})\]/);
 const dl=dlMatch?dlMatch[1]:'';
 const lines=[
  '*🪵 RUDRA FURNITURE MART · रुद्र फ़र्नीचर मार्ट*',
  '*🧾 ऑर्डर बिल / Order Bill*',
  '━━━━━━━━━━━━━━━━━━',
  '🆔 *ऑर्डर नंबर:* #'+(order.order_number||''),
 ];
 if(dt)lines.push('📅 *ऑर्डर तारीख़:* '+dt);
 lines.push('📌 *वर्तमान स्थिति (Status):* '+hiStatus(order.status||'received'));
 if(dl&&order.status!=='delivered'&&order.status!=='cancelled')lines.push('⏰ *लक्ष्य तारीख़ (Deadline):* '+dl);
 lines.push('','👤 *ग्राहक:* '+(order.customer_name||''));
 const ph=String(order.phone||'').replace(/\D/g,'').slice(-10);
 const cleanPh=/^[6-9]\d{9}$/.test(ph)?ph:'';
 if(cleanPh)lines.push('📱 *मोबाइल:* '+cleanPh);
 const rawAddr=String(order.address_line||'').trim();
 const addr=[/shop counter sale|दुकान से ख़रीद/i.test(rawAddr)?'':rawAddr,order.city,order.pincode].filter(Boolean).join(', ');
 if(addr)lines.push('📍 *पता:* '+addr);
 if(items.length){
  lines.push('','*🛋️ सामान का विवरण (Items):*');
  items.forEach((it,i)=>{
   const q=Number(it.quantity)||1,r=Number(it.unit_price)||0,lt=Number(it.line_total)||(q*r);
   const pr=lt>0?(q>1&&r>0?' @ '+fmtInr(r)+' = '+fmtInr(lt):' = '+fmtInr(lt)):'';
   lines.push((i+1)+'. '+it.product_name+(it.selected_size?' ('+it.selected_size+')':'')+' × '+q+pr);
  });
 }
 lines.push('','*💰 भुगतान विवरण (Payment Summary):*');
 if(deliv>0||disc>0)lines.push('• उप-कुल (Subtotal): '+fmtInr(sub));
 if(deliv>0)lines.push('• डिलीवरी (Delivery): +'+fmtInr(deliv));
 if(disc>0)lines.push('• छूट (Discount): −'+fmtInr(disc));
 lines.push('• *कुल बिल (Total): '+fmtInr(total)+'*');
 lines.push('• *मिला (Paid): '+fmtInr(paid)+'*');
 lines.push(bal>0?'• *बाक़ी (Balance Due): '+fmtInr(bal)+'*':'• *बाक़ी: ₹0 (पूरा भुगतान हो गया ✓)*');
 lines.push('• *भुगतान स्थिति:* '+hiStatus(order.payment_status||'pending'));
 if(order.notes)lines.push('','📝 *नोट:* '+String(order.notes).trim());
 lines.push('━━━━━━━━━━━━━━━━━━','धन्यवाद! 🙏','*Rudra Furniture Mart, Jaunpur*','📞 94517 13626 · https://rudrafurnituremart.com');
 const text=lines.join('\n');
 return cleanPh?'https://wa.me/91'+cleanPh+'?text='+encodeURIComponent(text):'https://wa.me/?text='+encodeURIComponent(text);
}

const ADMIN_DL_RE=/\[DEADLINE:(\d{4}-\d{2}-\d{2})\]/;
function adminExtractDeadline(o){const m=String(o?.internal_notes||'').match(ADMIN_DL_RE);return m?m[1]:'';}
function adminStripDeadline(t){return String(t||'').replace(/\s*\[DEADLINE:\d{4}-\d{2}-\d{2}\]\s*/g,' ').replace(/\s{2,}/g,' ').trim();}
function adminUpsertDeadline(t,dl){const clean=adminStripDeadline(t);const v=/^\d{4}-\d{2}-\d{2}$/.test(String(dl||'').trim())?String(dl).trim():'';if(!v)return clean||null;return clean?clean+'\n[DEADLINE:'+v+']':'[DEADLINE:'+v+']';}
function adminTodayISO(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}

async function syncAdminOrderPaymentStatus(orderId){
 const [{data:ord},{data:subs}]=await Promise.all([
  supabase.from('orders').select('total').eq('id',orderId).maybeSingle(),
  supabase.from('customer_payment_submissions').select('amount,status').eq('order_id',orderId)
 ]);
 if(!ord)return null;
 const total=Number(ord.total||0);
 const paid=(subs||[]).filter(p=>p.status==='verified').reduce((s,p)=>s+Number(p.amount||0),0);
 const nextSt=(total>0&&paid>=total-0.01)?'paid':(paid>0.009?'partial':'pending');
 await supabase.from('orders').update({payment_status:nextSt}).eq('id',orderId);
 return {paid,total,balance:Math.max(0,total-paid),payment_status:nextSt};
}

async function loadOrders(){
 const root=$('#order-list');root.textContent='Loading orders…';
 try{
 const {data,error}=await supabase.from('orders').select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,payment_method,payment_status,status,notes,internal_notes,created_at,order_items(id,product_name,quantity,unit_price,line_total,selected_size),customer_payment_submissions(id,amount,status,mode,submitted_at,verified_at,transaction_reference)').order('created_at',{ascending:false}).limit(100);
 if(error){root.textContent='Could not load orders: '+error.message;return;}
 root.replaceChildren();
 if(!data?.length){const p=document.createElement('p');p.className='subtle';p.textContent='No orders received yet.';root.append(p);return;}
 const statuses=['received','confirmed','design_approved','manufacturing','finishing','ready_for_delivery','out_for_delivery','delivered'];
 data.forEach(order=>{
  const row=document.createElement('article');row.className='inquiry-row order-row';
  const verifiedPays=(order.customer_payment_submissions||[]).filter(p=>p.status==='verified');
  const paidSum=verifiedPays.reduce((s,p)=>s+Number(p.amount||0),0);
  const balSum=Math.max(0,Number(order.total||0)-paidSum);
  const info=document.createElement('div');
  const title=document.createElement('h3');title.textContent=order.order_number+' · '+order.customer_name;
  const items=document.createElement('p');items.textContent=(order.order_items||[]).map(i=>i.product_name+' × '+i.quantity).join(' · ');
  const address=document.createElement('p');address.textContent=[order.address_line,order.city,order.state,order.pincode].filter(Boolean).join(', ');
  const total=document.createElement('p');
  const syncTotalLine=()=>{total.textContent='Total: '+money(order.total,'fixed')+' · Paid: '+money(paidSum,'fixed')+' · Due: '+money(balSum,'fixed')+(verifiedPays.length?' ('+verifiedPays.length+' inst.)':'')+' · '+hiStatus(order.payment_status||'pending');};
  syncTotalLine();
  const dlStr=adminExtractDeadline(order);
  const date=document.createElement('small');
  date.textContent='📅 '+new Date(order.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+(dlStr?' · ⏰ Deadline: '+dlStr:'');
  info.append(title,items,address,total,date);
  const controls=document.createElement('div');controls.className='inquiry-controls';
  const editBtn=document.createElement('button');
  editBtn.type='button';
  editBtn.className='primary-btn aoe-open-btn';
  editBtn.textContent='✏️ Edit Order & Installments';
  editBtn.title='Full admin authority: edit order date, items, customer details, installments & payment dates';
  editBtn.addEventListener('click',()=>openAdminOrderEditor(order.id));
  const waBill=document.createElement('a');
  waBill.className='primary-btn';
  waBill.style.cssText='background:#15803D;color:#fff;text-decoration:none;display:inline-flex;align-items:center;gap:6px';
  waBill.target='_blank';
  waBill.rel='noopener';
  waBill.textContent='💬 WhatsApp Bill';
  waBill.title='Send complete order bill with current status directly on WhatsApp';
  const syncWaBill=()=>{waBill.href=buildAdminOrderWaBillLink(order);};
  syncWaBill();
  controls.append(editBtn);
  if(order.status==='cancelled'){
   const badge=document.createElement('span');badge.className='secondary-btn';badge.style.color='#B91C1C';badge.style.borderColor='#FCA5A5';badge.textContent='❌ रद्द / Cancelled';
   controls.append(badge);
  }else{
   const status=document.createElement('select');statuses.forEach(v=>status.add(new Option(hiStatus(v),v)));status.value=statuses.includes(order.status)?order.status:'received';
   status.addEventListener('change',async()=>{
    const prev=order.status;
    if(status.value==='cancelled'){status.value=prev;return;}
    const {error}=await supabase.from('orders').update({status:status.value}).eq('id',order.id);
    if(error){status.value=prev;showAdminToast('Could not update order: '+error.message,true);}
    else{order.status=status.value;syncWaBill();showAdminToast('Order '+order.order_number+' → '+hiStatus(status.value));adminBroadcastLive('orders',{order_id:order.id});}
   });
   controls.append(status);
  }
  const payment=document.createElement('select');
  [['pending','पैसे बाक़ी / Payment pending'],['partial','आधे पैसे / Partially paid'],['paid','पैसे मिले / Payment received'],['failed','भुगतान फ़ेल / Payment failed'],['refunded','पैसे लौटाए / Refunded']].forEach(([v,label])=>payment.add(new Option(label,v)));
  payment.value=order.payment_status||'pending';
  const call=document.createElement('a');call.href='tel:'+order.phone;call.textContent='Call';call.className='secondary-btn';
  const wa=document.createElement('a');wa.href='https://wa.me/91'+order.phone+'?text='+encodeURIComponent('Hello '+order.customer_name+', regarding your Rudra Furniture Mart order '+order.order_number+'.');wa.target='_blank';wa.rel='noopener';wa.textContent='WhatsApp';wa.className='secondary-btn';
  const bill=document.createElement('button');bill.type='button';
  const syncBillBtn=()=>{
   const allowed=isOrderPaymentFinished(order);
   bill.disabled=!allowed;
   bill.className='secondary-btn'+(allowed?'':' bill-lock-btn');
   bill.textContent=allowed?'🧾 Generate bill':'🔒 Pay full to bill';
   bill.title=allowed?'Full payment finished — generate official bill':'Bill generation is locked until full payment is finished & verified';
  };
  syncBillBtn();
  bill.addEventListener('click',()=>printInvoice(order));
  payment.addEventListener('change',async()=>{
   const prev=order.payment_status||'pending';
   const {error}=await supabase.from('orders').update({payment_status:payment.value}).eq('id',order.id);
   if(error){payment.value=prev;showAdminToast('Could not update payment status: '+error.message,true);}
   else{order.payment_status=payment.value;syncWaBill();syncTotalLine();syncBillBtn();showAdminToast('Payment status updated');adminBroadcastLive('orders',{order_id:order.id});}
  });
  controls.append(payment,waBill,call,wa,bill);
  if(order.status!=='cancelled'){
   const cancelBtn=document.createElement('button');cancelBtn.type='button';cancelBtn.className='secondary-btn';cancelBtn.style.color='#B91C1C';cancelBtn.style.borderColor='#FCA5A5';cancelBtn.textContent='🛡️ Cancel order';
   cancelBtn.addEventListener('click',()=>openAdminCancelModal(order));
   controls.append(cancelBtn);
  }
  row.append(info,controls);root.append(row);
 });
 }catch(error){root.textContent='Order loading failed: '+(error?.message||String(error));}
}

async function openAdminOrderEditor(orderId){
 let dlg=document.getElementById('admin-order-editor-modal');
 if(!dlg){
  dlg=document.createElement('div');
  dlg.id='admin-order-editor-modal';
  dlg.className='aoe-backdrop';
  dlg.innerHTML=`<div class="aoe-card" role="dialog" aria-modal="true" aria-labelledby="aoe-heading">
   <div class="aoe-head">
    <div>
     <div class="kicker">👑 ADMIN FULL AUTHORITY · ORDER &amp; INSTALLMENT EDITOR</div>
     <h2 id="aoe-heading">Edit Order</h2>
     <p id="aoe-sub" class="subtle" style="margin:2px 0 0"></p>
    </div>
    <button type="button" id="aoe-close" class="secondary-btn">✖ Close</button>
   </div>
   <div class="aoe-body">
    <form id="aoe-order-form" class="aoe-section">
     <input type="hidden" name="order_id">
     <h3>📅 Order Date, Deadline &amp; Status</h3>
     <div class="aoe-grid-4">
      <label>📅 ऑर्डर तारीख़ / Order Date<input name="order_date" type="date" required></label>
      <label>⏰ डेडलाइन / Deadline<input name="deadline" type="date"></label>
      <label>📌 ऑर्डर स्थिति / Order Status<select name="status">
       <option value="received">ऑर्डर मिला / Received</option>
       <option value="confirmed">पक्का / Confirmed</option>
       <option value="design_approved">डिज़ाइन तय / Design Approved</option>
       <option value="manufacturing">बन रहा है / Manufacturing</option>
       <option value="finishing">फ़िनिशिंग / Finishing</option>
       <option value="ready_for_delivery">तैयार / Ready for Delivery</option>
       <option value="out_for_delivery">रास्ते में / Out for Delivery</option>
       <option value="delivered">पहुँच गया / Delivered</option>
       <option value="cancelled">रद्द / Cancelled</option>
      </select></label>
      <label>💳 भुगतान स्थिति / Payment Status<select name="payment_status">
       <option value="pending">पैसे बाक़ी / Pending</option>
       <option value="partial">आधे पैसे / Partial</option>
       <option value="paid">पैसे मिले / Paid</option>
       <option value="failed">फ़ेल / Failed</option>
       <option value="refunded">वापस / Refunded</option>
      </select></label>
     </div>

     <h3>👤 Customer Details</h3>
     <div class="aoe-grid-3">
      <label>नाम / Name *<input name="customer_name" required maxlength="140"></label>
      <label>मोबाइल / Phone<input name="phone" maxlength="20"></label>
      <label>ईमेल / Email<input name="email" type="email" maxlength="160"></label>
     </div>
     <div class="aoe-grid-3">
      <label class="aoe-span-2">पता / Address<input name="address_line" maxlength="260"></label>
      <label>शहर / City<input name="city" maxlength="80"></label>
     </div>
     <div class="aoe-grid-3">
      <label>राज्य / State<input name="state" maxlength="80"></label>
      <label>पिन कोड / Pincode<input name="pincode" maxlength="12"></label>
      <label>भुगतान तरीका / Method<select name="payment_method">
       <option value="store">Store / Counter</option>
       <option value="upi">UPI</option>
       <option value="cash">Cash</option>
       <option value="cod">COD</option>
      </select></label>
     </div>

     <div class="aoe-sec-row">
      <h3>🛋️ Ordered Items &amp; Pricing</h3>
      <button type="button" id="aoe-add-item" class="secondary-btn">➕ Add Item</button>
     </div>
     <div id="aoe-items-box" class="aoe-items-box"></div>
     <div class="aoe-grid-3">
      <label>🚚 डिलीवरी चार्ज ₹ / Delivery<input name="delivery_charge" type="number" min="0" step="1" value="0"></label>
      <label>🏷️ छूट ₹ / Discount<input name="discount" type="number" min="0" step="1" value="0"></label>
      <div class="aoe-totals-pill" id="aoe-totals-live">Subtotal ₹0 · Total ₹0</div>
     </div>

     <h3>📝 Notes</h3>
     <div class="aoe-grid-2">
      <label>ऑर्डर नोट / Order Note<textarea name="notes" rows="2" maxlength="500"></textarea></label>
      <label>वर्कशॉप / अंदरूनी नोट / Internal Note<textarea name="internal_notes" rows="2" maxlength="500"></textarea></label>
     </div>
     <div class="aoe-form-foot">
      <p id="aoe-order-msg" class="aoe-msg" role="status"></p>
      <button type="submit" id="aoe-save-order" class="primary-btn">✔ Save Order Changes</button>
     </div>
    </form>

    <div class="aoe-section">
     <div class="aoe-sec-row">
      <h3>💳 Installments &amp; Payments (Edit Date, Amount, Mode, UTR, Status)</h3>
      <span id="aoe-pay-ledger" class="aoe-ledger-badge"></span>
     </div>
     <div id="aoe-inst-list" class="aoe-inst-list"></div>
     <form id="aoe-add-inst-form" class="aoe-add-inst">
      <div class="aoe-add-inst-title">➕ नई किस्त जोड़ें / Add New Installment (with any date)</div>
      <div class="aoe-grid-4">
       <label>📅 तारीख़ / Date<input name="paid_date" type="date" required></label>
       <label>💰 रक़म ₹ / Amount<input name="amount" type="number" min="1" step="any" required placeholder="₹"></label>
       <label>💳 माध्यम / Mode<select name="mode"><option value="cash">💵 Cash</option><option value="upi">📱 UPI</option></select></label>
       <label>🔢 UTR / Ref<input name="ref" maxlength="120" placeholder="Optional"></label>
      </div>
      <div class="aoe-form-foot">
       <p id="aoe-inst-msg" class="aoe-msg" role="status"></p>
       <button type="submit" id="aoe-add-inst-btn" class="primary-btn">➕ Add Installment</button>
      </div>
     </form>
    </div>

    <div class="aoe-danger-zone">
     <div>
      <strong>🗑️ Admin Danger Zone</strong>
      <small>Move this order to the 90-day recycle bin (recoverable from Recycle Bin).</small>
     </div>
     <button type="button" id="aoe-delete-order" class="secondary-btn aoe-del-btn">🗑️ Delete Order</button>
    </div>
   </div>
  </div>`;
  document.body.append(dlg);
  dlg.querySelector('#aoe-close').addEventListener('click',()=>{dlg.hidden=true;});
  dlg.addEventListener('click',(ev)=>{if(ev.target===dlg)dlg.hidden=true;});
  document.addEventListener('keydown',(ev)=>{if(ev.key==='Escape'&&!dlg.hidden)dlg.hidden=true;});
 }

 const loadIntoModal=async()=>{
  const {data:ord,error}=await supabase
   .from('orders')
   .select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,payment_method,payment_status,status,notes,internal_notes,created_at,order_items(id,product_name,quantity,unit_price,line_total,selected_size),customer_payment_submissions(id,amount,status,mode,submitted_at,verified_at,transaction_reference)')
   .eq('id',orderId)
   .maybeSingle();
  if(error||!ord){showAdminToast('Could not load order: '+(error?.message||'Not found'),true);return;}

  const f=dlg.querySelector('#aoe-order-form');
  dlg.querySelector('#aoe-heading').textContent='Order #'+ord.order_number+' · '+ord.customer_name;
  dlg.querySelector('#aoe-sub').textContent='Created '+new Date(ord.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+' · Full Admin Control';
  dlg.querySelector('#aoe-order-msg').textContent='';
  dlg.querySelector('#aoe-inst-msg').textContent='';

  f.order_id.value=ord.id;
  f.order_date.value=String(ord.created_at||adminTodayISO()).slice(0,10);
  f.deadline.value=adminExtractDeadline(ord);
  f.status.value=ord.status||'received';
  f.payment_status.value=ord.payment_status||'pending';
  f.customer_name.value=ord.customer_name||'';
  f.phone.value=ord.phone||'';
  f.email.value=ord.email||'';
  f.address_line.value=ord.address_line||'';
  f.city.value=ord.city||'';
  f.state.value=ord.state||'';
  f.pincode.value=ord.pincode||'';
  f.payment_method.value=['store','upi','cash','cod'].includes(ord.payment_method)?ord.payment_method:'store';
  f.delivery_charge.value=Math.round(Number(ord.delivery_charge)||0);
  f.discount.value=Math.round(Number(ord.discount)||0);
  f.notes.value=ord.notes||'';
  f.internal_notes.value=adminStripDeadline(ord.internal_notes);

  const origPayStatus=ord.payment_status||'pending';
  const itemsBox=dlg.querySelector('#aoe-items-box');
  itemsBox.replaceChildren();
  const recalcTotals=()=>{
   const rows=[...itemsBox.querySelectorAll('.aoe-item-row')];
   let sub=0;
   rows.forEach(r=>{
    const q=Math.max(1,Number(r.querySelector('[data-af="qty"]').value)||1);
    const rate=Math.max(0,Number(r.querySelector('[data-af="rate"]').value)||0);
    const lt=Math.round(q*rate*100)/100;
    sub+=lt;
    r.querySelector('.aoe-line-tot').textContent=money(lt,'fixed');
   });
   const deliv=Math.max(0,Number(f.delivery_charge.value)||0);
   const disc=Math.max(0,Number(f.discount.value)||0);
   const grand=Math.max(0,sub+deliv-disc);
   const verifiedPaid=(ord.customer_payment_submissions||[]).filter(p=>p.status==='verified').reduce((s,p)=>s+Number(p.amount||0),0);
   const bal=Math.max(0,grand-verifiedPaid);
   dlg.querySelector('#aoe-totals-live').innerHTML='Subtotal <b>'+money(sub,'fixed')+'</b> · Total <b>'+money(grand,'fixed')+'</b><br><small>Paid '+money(verifiedPaid,'fixed')+' · Due '+money(bal,'fixed')+'</small>';
   return {sub,deliv,disc,grand};
  };
  const addItemRow=(it={})=>{
   const r=document.createElement('div');
   r.className='aoe-item-row';
   r.innerHTML=`<input data-af="name" placeholder="Product name *" maxlength="160" value="${escapeHtml(it.product_name||'')}">
    <input data-af="size" placeholder="Size / spec" maxlength="120" value="${escapeHtml(it.selected_size||'')}">
    <input data-af="qty" type="number" min="1" step="1" value="${Number(it.quantity)||1}" aria-label="Qty">
    <input data-af="rate" type="number" min="0" step="1" value="${Math.round(Number(it.unit_price)||0)}" aria-label="Rate">
    <span class="aoe-line-tot">₹0</span>
    <button type="button" class="secondary-btn aoe-rm-item" title="Remove item">✖</button>`;
   r.querySelectorAll('input').forEach(inp=>inp.addEventListener('input',recalcTotals));
   r.querySelector('.aoe-rm-item').addEventListener('click',()=>{r.remove();if(!itemsBox.children.length)addItemRow();recalcTotals();});
   itemsBox.append(r);
   recalcTotals();
  };
  const existingItems=Array.isArray(ord.order_items)&&ord.order_items.length?ord.order_items:[{}];
  existingItems.forEach(addItemRow);
  f.delivery_charge.oninput=recalcTotals;
  f.discount.oninput=recalcTotals;
  dlg.querySelector('#aoe-add-item').onclick=()=>addItemRow();

  f.onsubmit=async(ev)=>{
   ev.preventDefault();
   const msgEl=dlg.querySelector('#aoe-order-msg');
   const btn=dlg.querySelector('#aoe-save-order');
   msgEl.textContent='';
   const name=f.customer_name.value.trim();
   if(!name){msgEl.textContent='Customer name is required.';f.customer_name.focus();return;}
   const dateVal=(f.order_date.value||'').trim().slice(0,10);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(dateVal)){msgEl.textContent='Valid order date is required.';f.order_date.focus();return;}
   const collectedItems=[...itemsBox.querySelectorAll('.aoe-item-row')].map(r=>({
    product_name:r.querySelector('[data-af="name"]').value.trim(),
    selected_size:r.querySelector('[data-af="size"]').value.trim()||null,
    quantity:Math.max(1,Math.round(Number(r.querySelector('[data-af="qty"]').value)||1)),
    unit_price:Math.max(0,Number(r.querySelector('[data-af="rate"]').value)||0),
   })).filter(x=>x.product_name);
   if(!collectedItems.length){msgEl.textContent='Add at least one item with a name.';return;}
   const {sub,deliv,disc,grand}=recalcTotals();
   const patch={
    created_at:dateVal+'T12:00:00+05:30',
    status:f.status.value,
    payment_status:f.payment_status.value,
    customer_name:name,
    phone:f.phone.value.trim(),
    email:f.email.value.trim()||null,
    address_line:f.address_line.value.trim()||'Shop counter sale',
    city:f.city.value.trim()||'Jaunpur',
    state:f.state.value.trim()||'Uttar Pradesh',
    pincode:f.pincode.value.trim()||'222125',
    payment_method:f.payment_method.value,
    subtotal:sub,
    delivery_charge:deliv,
    discount:disc,
    total:grand,
    notes:f.notes.value.trim()||null,
    internal_notes:adminUpsertDeadline(f.internal_notes.value,f.deadline.value),
   };
   btn.disabled=true;btn.textContent='Saving…';
   const {error:uErr}=await supabase.from('orders').update(patch).eq('id',ord.id);
   if(uErr){btn.disabled=false;btn.textContent='✔ Save Order Changes';msgEl.textContent='Order update failed: '+uErr.message;return;}
   const {error:dErr}=await supabase.from('order_items').delete().eq('order_id',ord.id);
   if(!dErr){
    const insRows=collectedItems.map(x=>({
     order_id:ord.id,
     product_id:null,
     product_name:x.product_name.slice(0,160),
     selected_size:x.selected_size?x.selected_size.slice(0,120):null,
     quantity:x.quantity,
     unit_price:x.unit_price,
     line_total:Math.round(x.quantity*x.unit_price*100)/100,
    }));
    const {error:iErr}=await supabase.from('order_items').insert(insRows);
    if(iErr){btn.disabled=false;btn.textContent='✔ Save Order Changes';msgEl.textContent='Items update failed: '+iErr.message;return;}
   }
   if(f.payment_status.value===origPayStatus){
    await syncAdminOrderPaymentStatus(ord.id);
   }
   btn.disabled=false;btn.textContent='✔ Save Order Changes';
   showAdminToast('✅ Order #'+ord.order_number+' updated ✓');
   await Promise.all([loadIntoModal(),loadOrders()]);
  };

  // Render Installments section
  const allSubs=(ord.customer_payment_submissions||[])
   .filter(p=>p.status!=='rejected')
   .sort((a,b)=>String(a.verified_at||a.submitted_at||'').localeCompare(String(b.verified_at||b.submitted_at||'')));
  const paidVer=allSubs.filter(p=>p.status==='verified').reduce((s,p)=>s+Number(p.amount||0),0);
  const dueBal=Math.max(0,Number(ord.total||0)-paidVer);
  dlg.querySelector('#aoe-pay-ledger').textContent='Total '+money(ord.total,'fixed')+' · Paid '+money(paidVer,'fixed')+' · Due '+money(dueBal,'fixed');

  const instList=dlg.querySelector('#aoe-inst-list');
  instList.replaceChildren();
  if(!allSubs.length){
   const empty=document.createElement('p');empty.className='subtle';empty.textContent='No installments recorded yet. Use the form below to add one.';
   instList.append(empty);
  }else{
   allSubs.forEach((p,idx)=>{
    const curDate=String(p.verified_at||p.submitted_at||adminTodayISO()).slice(0,10);
    const curAmt=Number(p.amount||0);
    const curMode=p.mode==='upi'?'upi':'cash';
    const curStatus=p.status||'verified';
    const row=document.createElement('div');
    row.className='aoe-inst-row';
    row.innerHTML=`<div class="aoe-inst-tag">#${idx+1}</div>
     <input data-pi="date" type="date" value="${escapeHtml(curDate)}" aria-label="Installment date">
     <input data-pi="amount" type="number" min="1" step="any" value="${curAmt}" aria-label="Amount">
     <select data-pi="mode" aria-label="Mode"><option value="cash"${curMode==='cash'?' selected':''}>💵 Cash</option><option value="upi"${curMode==='upi'?' selected':''}>📱 UPI</option></select>
     <input data-pi="ref" maxlength="120" placeholder="UTR / Note" value="${escapeHtml(p.transaction_reference||'')}" aria-label="Reference">
     <select data-pi="status" aria-label="Status"><option value="verified"${curStatus==='verified'?' selected':''}>✅ Verified</option><option value="pending"${curStatus==='pending'?' selected':''}>⏳ Pending</option></select>
     <div class="aoe-inst-btns">
      <button type="button" class="primary-btn aoe-inst-save">💾 Save</button>
      ${curStatus==='verified'?'<button type="button" class="secondary-btn aoe-inst-rev">↩️ Reverse</button>':''}
      <button type="button" class="secondary-btn aoe-inst-del" title="Delete installment">🗑️</button>
     </div>`;
    row.querySelector('.aoe-inst-save').addEventListener('click',async(ev)=>{
     const b=ev.currentTarget;
     const newDate=(row.querySelector('[data-pi="date"]').value||'').trim().slice(0,10);
     const newAmt=Number(row.querySelector('[data-pi="amount"]').value);
     const newMode=row.querySelector('[data-pi="mode"]').value==='upi'?'upi':'cash';
     const newRef=row.querySelector('[data-pi="ref"]').value.trim()||null;
     const newStatus=row.querySelector('[data-pi="status"]').value==='pending'?'pending':'verified';
     if(!/^\d{4}-\d{2}-\d{2}$/.test(newDate)||!(newAmt>0)){showAdminToast('Enter valid installment date and amount',true);return;}
     b.disabled=true;b.textContent='…';
     const isoTs=newDate+'T12:00:00+05:30';
     const up={amount:newAmt,mode:newMode,transaction_reference:newRef,status:newStatus,submitted_at:isoTs};
     if(newStatus==='verified')up.verified_at=isoTs;
     const {error:pErr}=await supabase.from('customer_payment_submissions').update(up).eq('id',p.id);
     if(pErr){b.disabled=false;b.textContent='💾 Save';showAdminToast('Installment update failed: '+pErr.message,true);return;}
     try{
      const {data:cbRows}=await supabase.from('shop_cashbook').select('id,mode').eq('direction','in').eq('amount',curAmt).eq('entry_date',curDate).order('created_at',{ascending:false}).limit(5);
      const match=(cbRows||[]).find(r=>r.mode===curMode)||(cbRows||[])[0];
      if(match?.id){await supabase.from('shop_cashbook').update({entry_date:newDate,amount:newAmt,mode:newMode}).eq('id',match.id);}
     }catch{}
     await syncAdminOrderPaymentStatus(ord.id);
     b.disabled=false;b.textContent='💾 Save';
     showAdminToast('✅ Installment #'+String(idx+1)+' updated ('+newDate+' · '+money(newAmt,'fixed')+')');
     await Promise.all([loadIntoModal(),loadOrders()]);
    });
    row.querySelector('.aoe-inst-rev')?.addEventListener('click',async(ev)=>{
     const reason=prompt('Reverse payment of '+money(curAmt,'fixed')+'?\nEnter reason:');
     if(reason===null)return;
     if(!reason.trim()){showAdminToast('Reason is required',true);return;}
     const b=ev.currentTarget;b.disabled=true;
     const {data:rData,error:rErr}=await supabase.rpc('reverse_payment',{p_id:p.id,p_reason:reason.trim()});
     b.disabled=false;
     if(rErr||!rData?.ok){showAdminToast(rErr?rErr.message:(rData?.message||'Reverse failed'),true);return;}
     showAdminToast('↩️ Payment reversed ✓');
     await Promise.all([loadIntoModal(),loadOrders()]);
    });
    row.querySelector('.aoe-inst-del').addEventListener('click',async(ev)=>{
     if(!confirm('Delete installment #'+String(idx+1)+' ('+money(curAmt,'fixed')+' on '+curDate+') permanently?'))return;
     const b=ev.currentTarget;b.disabled=true;
     const {error:delErr}=await supabase.from('customer_payment_submissions').delete().eq('id',p.id);
     b.disabled=false;
     if(delErr){showAdminToast('Delete failed: '+delErr.message,true);return;}
     await syncAdminOrderPaymentStatus(ord.id);
     showAdminToast('🗑️ Installment deleted ✓');
     await Promise.all([loadIntoModal(),loadOrders()]);
    });
    instList.append(row);
   });
  }

  // Add New Installment form
  const addF=dlg.querySelector('#aoe-add-inst-form');
  addF.reset();
  addF.paid_date.value=adminTodayISO();
  addF.onsubmit=async(ev)=>{
   ev.preventDefault();
   const msgEl=dlg.querySelector('#aoe-inst-msg');
   const btn=dlg.querySelector('#aoe-add-inst-btn');
   msgEl.textContent='';
   const paidDate=(addF.paid_date.value||adminTodayISO()).slice(0,10);
   const amt=Number(addF.amount.value);
   const mode=addF.mode.value==='upi'?'upi':'cash';
   const ref=addF.ref.value.trim()||null;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(paidDate)||!(amt>0)){msgEl.textContent='Enter a valid date and amount.';return;}
   btn.disabled=true;btn.textContent='Adding…';
   const {data:rp,error:rpErr}=await supabase.rpc('record_payment',{p_order_id:ord.id,p_amount:amt,p_mode:mode,p_ref:ref});
   if(!rpErr&&rp?.ok){
    if(paidDate!==adminTodayISO()){
     const isoTs=paidDate+'T12:00:00+05:30';
     let payId=rp.payment_id||rp.id||null;
     if(!payId){
      const {data:latest}=await supabase.from('customer_payment_submissions').select('id').eq('order_id',ord.id).eq('status','verified').eq('amount',amt).order('submitted_at',{ascending:false}).limit(1).maybeSingle();
      payId=latest?.id||null;
     }
     if(payId){await supabase.from('customer_payment_submissions').update({submitted_at:isoTs,verified_at:isoTs}).eq('id',payId);}
     const {data:cb}=await supabase.from('shop_cashbook').select('id').eq('direction','in').eq('amount',amt).eq('entry_date',adminTodayISO()).order('created_at',{ascending:false}).limit(1).maybeSingle();
     if(cb?.id){await supabase.from('shop_cashbook').update({entry_date:paidDate}).eq('id',cb.id);}
    }
   }else{
    // Direct admin insert fallback
    const isoTs=paidDate+'T12:00:00+05:30';
    const {error:insErr}=await supabase.from('customer_payment_submissions').insert({
     order_id:ord.id,
     phone:ord.phone||'',
     amount:amt,
     mode,
     transaction_reference:ref,
     status:'verified',
     submitted_at:isoTs,
     verified_at:isoTs,
    });
    if(insErr){btn.disabled=false;btn.textContent='➕ Add Installment';msgEl.textContent='Could not add installment: '+insErr.message;return;}
    await syncAdminOrderPaymentStatus(ord.id);
   }
   btn.disabled=false;btn.textContent='➕ Add Installment';
   showAdminToast('✅ Installment added ('+paidDate+' · '+money(amt,'fixed')+')');
   adminBroadcastLive('payments',{order_id:ord.id});
   await Promise.all([loadIntoModal(),loadOrders()]);
  };

  // Delete Order button (moves to 90-day bin)
  dlg.querySelector('#aoe-delete-order').onclick=async()=>{
   if(!confirm('Move Order #'+ord.order_number+' ('+ord.customer_name+') to the 90-day Recycle Bin?'))return;
   const {data:dr,error:dErr}=await supabase.rpc('owner_delete',{p_table:'orders',p_id:ord.id});
   if(dErr||!dr?.ok){showAdminToast(dErr?dErr.message:(dr?.message||'Delete failed'),true);return;}
   dlg.hidden=true;
   showAdminToast('🗑️ Order #'+ord.order_number+' moved to Recycle Bin');
   adminBroadcastLive('orders',{order_id:ord.id});
   loadOrders();
  };

  dlg.hidden=false;
 };

 await loadIntoModal();
}
function showAdminToast(text,isErr=false){
 let el=document.getElementById('admin-toast-bar');
 if(!el){el=document.createElement('div');el.id='admin-toast-bar';el.style.cssText='position:fixed;bottom:18px;right:18px;z-index:9999;padding:12px 16px;border-radius:12px;font-weight:700;max-width:360px;box-shadow:0 10px 28px rgba(0,0,0,.2);transition:opacity .2s';document.body.append(el);}
 el.style.background=isErr?'#991B1B':'#14532D';el.style.color='#fff';el.textContent=text;el.hidden=false;
 clearTimeout(el._t);el._t=setTimeout(()=>{el.hidden=true;},3600);
}
function openAdminCancelModal(order){
 let dlg=document.getElementById('admin-cancel-modal');
 if(!dlg){
  dlg=document.createElement('div');dlg.id='admin-cancel-modal';
  dlg.style.cssText='position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);display:grid;place-items:center;padding:16px';
  dlg.innerHTML='<form id="acm-form" style="background:#fff;color:#1e293b;border-radius:16px;max-width:460px;width:100%;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:12px"><h3 style="margin:0;color:#991B1B">🛡️ Authorised Order Cancellation (Owner Only)</h3><p id="acm-info" style="margin:0;font-size:14px"></p><label style="display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:13px">Mandatory reason (min 5 chars) *<textarea name="reason" rows="2" required minlength="5" maxlength="500" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit" placeholder="e.g. Customer requested cancellation"></textarea></label><label style="display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:13px">Supporting notes (optional)<input name="notes" maxlength="500" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"></label><label style="display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:13px">Type CANCEL to confirm *<input name="word" required autocomplete="off" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit" placeholder="CANCEL"></label><p id="acm-msg" style="margin:0;font-size:13px;color:#b91c1c;font-weight:600"></p><div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" id="acm-close" class="secondary-btn">Close</button><button type="submit" id="acm-go" class="primary-btn" style="background:#b91c1c;color:#fff">Confirm Cancellation</button></div></form>';
  document.body.append(dlg);
  dlg.querySelector('#acm-close').addEventListener('click',()=>{dlg.hidden=true;});
  dlg.addEventListener('click',(ev)=>{if(ev.target===dlg)dlg.hidden=true;});
  dlg.querySelector('#acm-form').addEventListener('submit',async(ev)=>{
   ev.preventDefault();
   const f=ev.target,msgEl=dlg.querySelector('#acm-msg'),btn=dlg.querySelector('#acm-go');
   const reason=f.reason.value.trim(),notes=f.notes.value.trim(),word=f.word.value.trim().toUpperCase();
   if(reason.length<5){msgEl.textContent='Enter a cancellation reason (at least 5 characters).';return;}
   if(word!=='CANCEL'){msgEl.textContent='Please type CANCEL to confirm.';return;}
   btn.disabled=true;msgEl.textContent='Processing…';
   const {data,error}=await supabase.rpc('cancel_order',{p_order_id:dlg.dataset.oid,p_reason:reason,p_notes:notes||null,p_source:'admin_ui'});
   btn.disabled=false;
   if(error){msgEl.textContent=error.message.includes('cancel_order')?'Run Phase 1B cancellation safeguard SQL in Supabase first.':error.message;return;}
   if(!data?.ok){msgEl.textContent=data?.message||'Cancellation failed.';return;}
   dlg.hidden=true;showAdminToast('Order #'+data.order_number+' cancelled & logged ✓');adminBroadcastLive('orders',{order_id:dlg.dataset.oid});loadOrders();
  });
 }
 dlg.dataset.oid=order.id;
 dlg.querySelector('#acm-form').reset();
 dlg.querySelector('#acm-msg').textContent='';
 dlg.querySelector('#acm-info').textContent='Order #'+order.order_number+' · '+order.customer_name+' · Total '+money(order.total,'fixed')+' ('+hiStatus(order.payment_status||'pending')+')';
 dlg.hidden=false;
}
$('#refresh-orders')?.addEventListener('click',loadOrders);

function getSortedProductImages(p){
 return [...(p?.product_images||[])].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
}
function getProductThumbEntry(p){
 if(!p||!productThumbnailsMap||typeof productThumbnailsMap!=='object')return null;
 return productThumbnailsMap[p.id]||(p.slug&&productThumbnailsMap[p.slug])||null;
}
function getProductThumbnail(p){
 const sorted=getSortedProductImages(p);
 const entry=getProductThumbEntry(p);
 const fit=['contain','cover-top','cover-center'].includes(entry?.fit)?entry.fit:'contain';
 if(entry&&typeof entry.url==='string'&&entry.url.trim()){
  const matched=sorted.find(x=>x.id===entry.image_id||x.url===entry.url);
  return {url:entry.url.trim(),isCustom:entry.mode==='custom'||!matched,fit,imageId:matched?.id||null};
 }
 return {url:sorted[0]?.url||'',isCustom:false,fit,imageId:sorted[0]?.id||null};
}
async function saveProductThumbnailsMap(toastText){
 const {error}=await supabase.from('site_settings').upsert({key:'website_product_thumbnails',value:productThumbnailsMap},{onConflict:'key'});
 if(error){showAdminToast('Could not save thumbnail: '+error.message,true);return false;}
 if(toastText)showAdminToast(toastText);
 renderProducts();
 window.dispatchEvent(new CustomEvent('rfm-thumbnails-changed'));
 return true;
}
async function uploadSingleProductPhoto(productId,file,nameHint){
 if(!file)throw new Error('No image selected.');
 if(file.size>5*1024*1024)throw new Error(file.name+' is larger than 5 MB.');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Use JPG, PNG or WebP photos only.');
 const safeName=slugify(nameHint||file.name.replace(/\.[^.]+$/,''))||'product-photo';
 const ext=file.type.split('/')[1].replace('jpeg','jpg');
 const path=productId+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,6)+'-'+safeName+'.'+ext;
 const {error:uploadError}=await supabase.storage.from('product-images').upload(path,file,{contentType:file.type,upsert:false});
 if(uploadError)throw uploadError;
 const {data:pub}=supabase.storage.from('product-images').getPublicUrl(path);
 return pub.publicUrl;
}
async function setProductThumbnailFromGallery(p,imageId){
 const sorted=getSortedProductImages(p);
 const picked=sorted.find(x=>x.id===imageId);
 if(!picked)return false;
 const ordered=[picked,...sorted.filter(x=>x.id!==imageId)];
 for(let i=0;i<ordered.length;i++){
  const {error}=await supabase.from('product_images').update({sort_order:i}).eq('id',ordered[i].id);
  if(error){showAdminToast('Could not update thumbnail: '+error.message,true);return false;}
 }
 const prevFit=getProductThumbnail(p).fit;
 productThumbnailsMap[p.id]={url:picked.url,mode:'gallery',image_id:picked.id,fit:prevFit,slug:p.slug||''};
 const ok=await saveProductThumbnailsMap('🖼️ '+p.name+' का थंबनेल अपडेट हो गया ✓');
 await loadDashboard();
 const currentEditId=$('#product-form [name="id"]')?.value;
 if(currentEditId===p.id){
  const fresh=products.find(x=>x.id===p.id);
  if(fresh){renderEditorPhotos(fresh);renderEditorCurrentThumb(fresh);}
 }
 return ok;
}
async function uploadNewProductThumbnail(p,file,addToGallery=true){
 const url=await uploadSingleProductPhoto(p.id,file,p.name+'-thumb');
 let insertedId=null;
 if(addToGallery){
  const sorted=getSortedProductImages(p);
  for(let i=0;i<sorted.length;i++){
   const {error}=await supabase.from('product_images').update({sort_order:i+1}).eq('id',sorted[i].id);
   if(error)throw error;
  }
  const {data:ins,error:insErr}=await supabase.from('product_images').insert({product_id:p.id,url,alt:p.name,sort_order:0}).select('id').single();
  if(insErr)throw insErr;
  insertedId=ins?.id||null;
 }
 const prevFit=getProductThumbnail(p).fit;
 productThumbnailsMap[p.id]={url,mode:addToGallery?'gallery':'custom',image_id:insertedId,fit:prevFit,slug:p.slug||''};
 await saveProductThumbnailsMap('🖼️ '+p.name+' का नया थंबनेल सेव हो गया ✓');
 await loadDashboard();
 const currentEditId=$('#product-form [name="id"]')?.value;
 if(currentEditId===p.id){
  const fresh=products.find(x=>x.id===p.id);
  if(fresh){renderEditorPhotos(fresh);renderEditorCurrentThumb(fresh);}
 }
 return true;
}
async function setProductThumbnailFit(p,fit){
 const safeFit=['contain','cover-top','cover-center'].includes(fit)?fit:'contain';
 const cur=getProductThumbnail(p);
 productThumbnailsMap[p.id]={
  url:cur.url||'',
  mode:cur.isCustom?'custom':'gallery',
  image_id:cur.imageId||null,
  fit:safeFit,
  slug:p.slug||''
 };
 await saveProductThumbnailsMap('🖼️ थंबनेल फ़्रेमिंग अपडेट हुई ✓');
}
async function revertCustomThumbnailToGallery(p){
 const sorted=getSortedProductImages(p);
 const prevFit=getProductThumbnail(p).fit;
 if(sorted.length){
  productThumbnailsMap[p.id]={url:sorted[0].url,mode:'gallery',image_id:sorted[0].id,fit:prevFit,slug:p.slug||''};
 }else{
  delete productThumbnailsMap[p.id];
 }
 await saveProductThumbnailsMap('↺ गैलरी फ़ोटो थंबनेल में सेट हो गई ✓');
 await loadDashboard();
 const currentEditId=$('#product-form [name="id"]')?.value;
 if(currentEditId===p.id){
  const fresh=products.find(x=>x.id===p.id);
  if(fresh){renderEditorPhotos(fresh);renderEditorCurrentThumb(fresh);}
 }
}
function openThumbnailModal(productId){
 const p=products.find(x=>x.id===productId);
 if(!p)return;
 let dlg=document.getElementById('admin-thumb-modal');
 if(!dlg){
  dlg=document.createElement('div');
  dlg.id='admin-thumb-modal';
  dlg.className='thumb-modal';
  dlg.setAttribute('role','dialog');
  dlg.setAttribute('aria-modal','true');
  dlg.addEventListener('click',(ev)=>{if(ev.target===dlg)dlg.hidden=true;});
  document.addEventListener('keydown',(ev)=>{if(ev.key==='Escape'&&!dlg.hidden)dlg.hidden=true;});
  document.body.append(dlg);
 }
 dlg.dataset.pid=p.id;
 renderThumbnailModalContent(dlg,p.id);
 dlg.hidden=false;
}
function renderThumbnailModalContent(dlg,productId,statusMsg=''){
 const p=products.find(x=>x.id===productId);
 if(!p){dlg.hidden=true;return;}
 const sorted=getSortedProductImages(p);
 const th=getProductThumbnail(p);
 const fitClass=th.fit==='cover-top'?' is-fit-cover-top':th.fit==='cover-center'?' is-fit-cover-center':'';
 const activeLabel=th.url
  ? (th.isCustom ? '★ कस्टम थंबनेल सक्रिय · Custom thumbnail active' : '★ सक्रिय थंबनेल · Active website thumbnail')
  : 'अभी कोई थंबनेल नहीं चुना गया · No thumbnail set yet';

 dlg.innerHTML=`<div class="thumb-modal-card">
  <div class="thumb-modal-head">
   <div>
    <div class="kicker">PRODUCT THUMBNAIL · प्रोडक्ट थंबनेल</div>
    <h3>🖼️ ${escapeHtml(p.name)}</h3>
    <p class="thumb-modal-sub">${escapeHtml(p.categories?.name||'Furniture')} · वेबसाइट के प्रोडक्ट कार्ड पर दिखने वाला मुख्य थंबनेल चुनें या अपलोड करें।</p>
   </div>
   <button type="button" class="thumb-modal-close" id="thm-close" aria-label="Close">✖</button>
  </div>
  <div class="thumb-stage">
   <div class="thumb-stage-frame${fitClass}" id="thm-stage-frame">
    ${th.url ? `<img src="${escapeHtml(th.url)}" alt="${escapeHtml(p.name)} thumbnail">` : `<div class="thumb-stage-ph">🖼️</div>`}
   </div>
   <div class="thumb-stage-info">
    <div class="thumb-stage-label">${activeLabel}</div>
    <div class="thumb-upload-row">
     <label class="primary-btn pic-upload-btn pic-sm-upload" id="thm-upload-lbl">
      📷 नया थंबनेल अपलोड करें <small class="en">Upload thumbnail</small>
      <input type="file" id="thm-upload-inp" accept="image/jpeg,image/png,image/webp" hidden>
     </label>
     ${th.isCustom && sorted.length ? `<button type="button" class="secondary-btn pic-sm-upload" id="thm-revert">↺ गैलरी फ़ोटो चुनें</button>` : ''}
    </div>
    <label class="thumb-gal-chk">
     <input type="checkbox" id="thm-add-gal" checked>
     <span>अपलोड की गई फ़ोटो को प्रोडक्ट गैलरी में भी जोड़ें <small class="en">(Uncheck for card-only thumbnail)</small></span>
    </label>
    <div class="thumb-fit-row">
     <span>कार्ड फ़्रेमिंग · Card framing</span>
     <div class="thumb-fit-seg" role="group">
      <button type="button" data-thm-fit="contain" class="${th.fit==='contain'?'is-on':''}">🖼️ पूरा सामान (Full)</button>
      <button type="button" data-thm-fit="cover-top" class="${th.fit==='cover-top'?'is-on':''}">⬆️ ऊपर से भरा (Fill Top)</button>
      <button type="button" data-thm-fit="cover-center" class="${th.fit==='cover-center'?'is-on':''}">🎯 बीच से (Fill Center)</button>
     </div>
    </div>
   </div>
  </div>
  <p class="thumb-modal-msg" id="thm-msg" role="status">${escapeHtml(statusMsg)}</p>
  <div class="thumb-sec-head">
   <strong>प्रोडक्ट की फ़ोटो में से थंबनेल चुनें <small class="en">Choose from existing photos (${sorted.length})</small></strong>
   <span>चुनने के लिए फ़ोटो पर टैप करें</span>
  </div>
  ${sorted.length ? `<div class="thumb-grid">
   ${sorted.map((img,idx)=>{
    const isPicked=!th.isCustom && (th.imageId===img.id || (!th.imageId && idx===0) || th.url===img.url);
    return `<button type="button" class="thumb-opt${isPicked?' is-picked':''}" data-thm-pick="${escapeHtml(img.id)}">
     <div class="thumb-opt-img">
      <img src="${escapeHtml(img.url)}" alt="${escapeHtml(p.name)} photo ${idx+1}" loading="lazy">
      ${isPicked ? '<span class="thumb-opt-tag">★ Thumbnail</span>' : ''}
     </div>
     <div class="thumb-opt-foot">
      <span>फ़ोटो #${idx+1}</span>
      <span>${isPicked ? '✓ चुना हुआ' : 'थंबनेल बनाएँ'}</span>
     </div>
    </button>`;
   }).join('')}
  </div>` : `<div class="pic-empty-slot"><span>इस प्रोडक्ट में अभी कोई फ़ोटो नहीं है। ऊपर “नया थंबनेल अपलोड करें” बटन से फ़ोटो डालें।</span></div>`}
 </div>`;

 dlg.querySelector('#thm-close')?.addEventListener('click',()=>{dlg.hidden=true;});
 const msgEl=dlg.querySelector('#thm-msg');

 dlg.querySelector('#thm-upload-inp')?.addEventListener('change',async(ev)=>{
  const file=ev.target.files?.[0];
  ev.target.value='';
  if(!file)return;
  const lbl=dlg.querySelector('#thm-upload-lbl');
  const addGal=dlg.querySelector('#thm-add-gal')?.checked!==false;
  if(lbl)lbl.classList.add('is-busy');
  if(msgEl){msgEl.style.color='#1D5237';msgEl.textContent='थंबनेल अपलोड हो रहा है… Uploading…';}
  try{
   await uploadNewProductThumbnail(p,file,addGal);
   renderThumbnailModalContent(dlg,p.id,'✔ नया थंबनेल सेट हो गया! वेबसाइट पर तुरंत दिखेगा।');
  }catch(err){
   if(msgEl){msgEl.style.color='#B91C1C';msgEl.textContent='अपलोड नहीं हुआ: '+(err.message||err);}
  }finally{
   if(lbl)lbl.classList.remove('is-busy');
  }
 });

 dlg.querySelector('#thm-revert')?.addEventListener('click',async(ev)=>{
  ev.currentTarget.disabled=true;
  await revertCustomThumbnailToGallery(p);
  renderThumbnailModalContent(dlg,p.id,'↺ गैलरी की पहली फ़ोटो थंबनेल बन गई।');
 });

 dlg.querySelectorAll('[data-thm-fit]').forEach((btn)=>{
  btn.addEventListener('click',async()=>{
   const fit=btn.dataset.thmFit;
   btn.disabled=true;
   await setProductThumbnailFit(p,fit);
   renderThumbnailModalContent(dlg,p.id,'✔ कार्ड फ़्रेमिंग सेव हो गई।');
  });
 });

 dlg.querySelectorAll('[data-thm-pick]').forEach((btn)=>{
  btn.addEventListener('click',async()=>{
   const imgId=btn.dataset.thmPick;
   if(msgEl){msgEl.style.color='#1D5237';msgEl.textContent='थंबनेल बदला जा रहा है… Updating…';}
   dlg.querySelectorAll('[data-thm-pick]').forEach(x=>{x.disabled=true;});
   const ok=await setProductThumbnailFromGallery(p,imgId);
   renderThumbnailModalContent(dlg,p.id,ok?'✔ थंबनेल बदल गया! वेबसाइट पर तुरंत दिखेगा।':'थंबनेल अपडेट नहीं हो पाया।');
  });
 });
}

function getProductMerch(p){
 const raw=(p&&productMerchMap&&(productMerchMap[p.id]||(p.slug&&productMerchMap[p.slug])))||null;
 const st=raw?.stock_status;
 const stock_status=(st==='out_of_stock'||st==='last_one')?st:'in_stock';
 const offer_text=String(raw?.offer_text||'').trim();
 return {offer_text,stock_status};
}
async function saveProductMerchMap(toastText){
 const {error}=await supabase.from('site_settings').upsert({key:'website_product_merch',value:productMerchMap},{onConflict:'key'});
 if(error){showAdminToast('Could not save offer/stock: '+error.message,true);return false;}
 if(toastText)showAdminToast(toastText);
 renderProducts();
 return true;
}
async function setProductMerchFields(p,patch,toastText){
 const cur=getProductMerch(p);
 const next={
  slug:p.slug||'',
  offer_text:patch.offer_text!==undefined?String(patch.offer_text||'').trim().slice(0,120):cur.offer_text,
  stock_status:patch.stock_status!==undefined?(patch.stock_status==='out_of_stock'||patch.stock_status==='last_one'?patch.stock_status:'in_stock'):cur.stock_status
 };
 if(!next.offer_text && next.stock_status==='in_stock'){
  delete productMerchMap[p.id];
  if(p.slug&&productMerchMap[p.slug])delete productMerchMap[p.slug];
 }else{
  productMerchMap[p.id]=next;
 }
 const ok=await saveProductMerchMap(toastText);
 const curEditId=$('#product-form [name="id"]')?.value;
 if(ok&&curEditId===p.id){
  const f=$('#product-form');
  if(f?.elements?.stock_status)f.elements.stock_status.value=next.stock_status;
  if(f?.elements?.offer_text)f.elements.offer_text.value=next.offer_text;
 }
 return ok;
}
async function toggleProductVisibility(p,btn){
 const nextActive=!p.is_active;
 if(btn)btn.disabled=true;
 try{
  const {error}=await supabase.from('products').update({is_active:nextActive}).eq('id',p.id);
  if(error)throw error;
  p.is_active=nextActive;
  $('#active-total').textContent=products.filter(x=>x.is_active).length;
  const curEditId=$('#product-form [name="id"]')?.value;
  if(curEditId===p.id&&$('#product-form [name="is_active"]'))$('#product-form [name="is_active"]').checked=nextActive;
  renderProducts();
  showAdminToast(nextActive?('👁️ "'+p.name+'" वेबसाइट पर फिर से दिख रहा है ✓'):('🙈 "'+p.name+'" वेबसाइट से छिपा दिया गया (जब चाहें Unhide करें)'));
 }catch(err){
  showAdminToast('Visibility update failed: '+(err.message||err),true);
  if(btn)btn.disabled=false;
 }
}
function openMerchModal(productId){
 const p=products.find(x=>x.id===productId);
 if(!p)return;
 let dlg=document.getElementById('admin-merch-modal');
 if(!dlg){
  dlg=document.createElement('div');
  dlg.id='admin-merch-modal';
  dlg.className='thumb-modal';
  dlg.setAttribute('role','dialog');
  dlg.setAttribute('aria-modal','true');
  dlg.addEventListener('click',(ev)=>{if(ev.target===dlg)dlg.hidden=true;});
  document.addEventListener('keydown',(ev)=>{if(ev.key==='Escape'&&!dlg.hidden)dlg.hidden=true;});
  document.body.append(dlg);
 }
 renderMerchModalContent(dlg,p.id);
 dlg.hidden=false;
}
function renderMerchModalContent(dlg,productId){
 const p=products.find(x=>x.id===productId);
 if(!p){dlg.hidden=true;return;}
 const m=getProductMerch(p);
 dlg.innerHTML=`<div class="thumb-modal-card merch-modal-card">
  <div class="thumb-modal-head">
   <div>
    <div class="kicker">OFFER ANNOUNCEMENT &amp; STOCK CONTROL</div>
    <h3>🎁 ${escapeHtml(p.name)}</h3>
    <p class="thumb-modal-sub">${escapeHtml(p.categories?.name||'Furniture')} · ऑफ़र घोषणा, “सिर्फ़ 1 बचा — अभी बुक करें”, “स्टॉक समाप्त” या प्रोडक्ट छिपाएँ।</p>
   </div>
   <button type="button" class="thumb-modal-close" id="mm-close" aria-label="Close">✖</button>
  </div>
  <div class="mm-section">
   <label class="mm-lbl">🏷️ ऑफ़र घोषणा · Offer Announcement (ग्राहकों को आकर्षित करने के लिए)
    <input type="text" id="mm-offer-inp" maxlength="120" value="${escapeHtml(m.offer_text)}" placeholder="जैसे: 🔥 फेस्टिव ऑफर · ₹2,500 की छूट! या 🎁 फ़्री डिलीवरी">
   </label>
   <div class="ed-offer-chips" id="mm-offer-chips">
    <button type="button" data-mm-preset="🔥 ख़ास ऑफर · ₹2,000 की सीधी छूट!">🔥 ₹2,000 छूट</button>
    <button type="button" data-mm-preset="🎁 फ़्री होम डिलीवरी + पिलो सेट!">🎁 फ़्री डिलीवरी</button>
    <button type="button" data-mm-preset="✨ लिमिटेड टाइम ऑफर · आज ही बुक करें!">✨ लिमिटेड ऑफर</button>
    <button type="button" data-mm-preset="💥 सीज़न सेल · 15% तक विशेष छूट!">💥 15% सेल</button>
    <button type="button" data-mm-preset="🎉 शादी सीज़न ऑफर · पक्का बिल व विशेष छूट!">🎉 शादी सीज़न</button>
    <button type="button" data-mm-preset="" class="is-clear">✖ ऑफ़र हटाएँ</button>
   </div>
  </div>
  <div class="mm-section">
   <span class="mm-lbl-txt">📦 स्टॉक और बुकिंग स्थिति · Stock &amp; Urgency Status</span>
   <div class="mm-stock-grid" id="mm-stock-grid">
    <button type="button" data-mm-stock="in_stock" class="mm-stock-opt${m.stock_status==='in_stock'?' is-on':''}">
     <strong>✅ स्टॉक में उपलब्ध</strong>
     <small>In Stock (Normal)</small>
    </button>
    <button type="button" data-mm-stock="last_one" class="mm-stock-opt is-urgent${m.stock_status==='last_one'?' is-on':''}">
     <strong>⚡ सिर्फ़ 1 बचा — अभी बुक करें!</strong>
     <small>Only 1 Left · Book Now CTA</small>
    </button>
    <button type="button" data-mm-stock="out_of_stock" class="mm-stock-opt is-oos${m.stock_status==='out_of_stock'?' is-on':''}">
     <strong>🚫 स्टॉक समाप्त</strong>
     <small>Out of Stock · Notify Me</small>
    </button>
   </div>
  </div>
  <div class="mm-vis-bar">
   <div>
    <strong>${p.is_active?'👁️ वेबसाइट पर दिख रहा है · Visible on website':'🙈 वेबसाइट से छिपा हुआ है · Hidden from website'}</strong>
    <small>${p.is_active?'चाहें तो इसे तुरंत वेबसाइट से छिपा सकते हैं।':'यह प्रोडक्ट अभी ग्राहकों को नहीं दिख रहा है।'}</small>
   </div>
   <button type="button" id="mm-vis-toggle" class="${p.is_active?'secondary-btn':'primary-btn'} pic-sm-upload">${p.is_active?'🙈 छिपाएँ · Hide':'👁️ दिखाएँ · Unhide'}</button>
  </div>
  <div class="mm-preview" id="mm-preview"></div>
  <div class="mm-foot">
   <button type="button" class="secondary-btn" id="mm-cancel">बंद करें · Cancel</button>
   <button type="button" class="primary-btn" id="mm-save">✔ सेव करें · Save Offer &amp; Stock</button>
  </div>
 </div>`;

 let chosenStock=m.stock_status;
 const offerInp=dlg.querySelector('#mm-offer-inp');
 const previewBox=dlg.querySelector('#mm-preview');
 const syncPreview=()=>{
  const txt=offerInp.value.trim();
  const parts=[];
  if(txt)parts.push(`<span class="mm-prev-offer">🏷️ ${escapeHtml(txt)}</span>`);
  if(chosenStock==='last_one')parts.push(`<span class="mm-prev-last">⚡ सिर्फ़ 1 बचा · अभी बुक करें!</span>`);
  else if(chosenStock==='out_of_stock')parts.push(`<span class="mm-prev-oos">🚫 स्टॉक समाप्त · Out of Stock</span>`);
  else parts.push(`<span class="mm-prev-ok">✅ स्टॉक में उपलब्ध</span>`);
  previewBox.innerHTML=`<small>वेबसाइट प्रीव्यू · Website preview:</small><div class="mm-prev-row">${parts.join('')}</div>`;
 };
 syncPreview();
 offerInp.addEventListener('input',syncPreview);
 dlg.querySelectorAll('[data-mm-preset]').forEach(btn=>{
  btn.addEventListener('click',()=>{offerInp.value=btn.dataset.mmPreset||'';syncPreview();offerInp.focus();});
 });
 dlg.querySelectorAll('[data-mm-stock]').forEach(btn=>{
  btn.addEventListener('click',()=>{
   chosenStock=btn.dataset.mmStock;
   dlg.querySelectorAll('[data-mm-stock]').forEach(b=>b.classList.toggle('is-on',b===btn));
   syncPreview();
  });
 });
 dlg.querySelector('#mm-vis-toggle')?.addEventListener('click',async(ev)=>{
  await toggleProductVisibility(p,ev.currentTarget);
  renderMerchModalContent(dlg,p.id);
 });
 dlg.querySelector('#mm-close')?.addEventListener('click',()=>{dlg.hidden=true;});
 dlg.querySelector('#mm-cancel')?.addEventListener('click',()=>{dlg.hidden=true;});
 dlg.querySelector('#mm-save')?.addEventListener('click',async(ev)=>{
  const btn=ev.currentTarget;btn.disabled=true;btn.textContent='Saving…';
  const ok=await setProductMerchFields(p,{offer_text:offerInp.value,stock_status:chosenStock},'🎁 '+p.name+' का ऑफ़र और स्टॉक अपडेट हो गया ✓');
  btn.disabled=false;
  if(ok)dlg.hidden=true;
 });
}
$('#prod-vis-filter')?.addEventListener('click',(ev)=>{
 const btn=ev.target.closest('[data-vis]');if(!btn)return;
 prodVisFilter=btn.dataset.vis||'all';
 document.querySelectorAll('#prod-vis-filter [data-vis]').forEach(b=>b.classList.toggle('is-on',b===btn));
 renderProducts();
});
$('#editor-offer-chips')?.addEventListener('click',(ev)=>{
 const btn=ev.target.closest('[data-offer-preset]');if(!btn)return;
 const inp=$('#editor-offer-input');
 if(inp){inp.value=btn.dataset.offerPreset||'';inp.focus();}
});

function renderProducts(){
 const query=$('#filter-products').value.trim().toLowerCase();
 const visCount=products.filter(p=>p.is_active).length;
 const hidCount=products.length-visCount;
 const offCount=products.filter(p=>getProductMerch(p).offer_text).length;
 const stkCount=products.filter(p=>getProductMerch(p).stock_status!=='in_stock').length;
 const filterLabels={all:'सभी ('+products.length+')',visible:'👁️ दिख रहे ('+visCount+')',hidden:'🙈 छिपे ('+hidCount+')',offer:'🏷️ ऑफ़र ('+offCount+')',stock:'⚡ स्टॉक ('+stkCount+')'};
 document.querySelectorAll('#prod-vis-filter [data-vis]').forEach(b=>{
  const k=b.dataset.vis;
  if(filterLabels[k])b.textContent=filterLabels[k];
  b.classList.toggle('is-on',k===prodVisFilter);
 });
 const list=products.filter(p=>{
  const matchQ=(p.name+' '+(p.categories?.name||'')+' '+getProductMerch(p).offer_text).toLowerCase().includes(query);
  if(!matchQ)return false;
  if(prodVisFilter==='visible')return !!p.is_active;
  if(prodVisFilter==='hidden')return !p.is_active;
  if(prodVisFilter==='offer')return !!getProductMerch(p).offer_text;
  if(prodVisFilter==='stock')return getProductMerch(p).stock_status!=='in_stock';
  return true;
 });
 $('#list-count').textContent=list.length+' items';
 const root=$('#product-list');root.replaceChildren();
 if(!list.length){const p=document.createElement('p');p.className='subtle';p.textContent=products.length?'No products match this filter.':'No products found. Add your first product using the form.';root.append(p);return;}
 list.forEach(p=>{
  const fullIdx=products.findIndex(x=>x.id===p.id);
  const merch=getProductMerch(p);
  const row=document.createElement('article');row.className='product-row'+(p.is_active?'':' is-hidden-prod');
  const th=getProductThumbnail(p);
  const thumbBtn=document.createElement('button');
  thumbBtn.type='button';
  thumbBtn.className='product-thumb-wrap';
  thumbBtn.title='Click to choose or upload thumbnail for '+p.name;
  thumbBtn.addEventListener('click',()=>openThumbnailModal(p.id));
  if(th.url){const image=document.createElement('img');image.src=th.url;image.alt=p.name;thumbBtn.append(image);}
  else{const placeholder=document.createElement('div');placeholder.className='product-placeholder';placeholder.textContent='🖼️';thumbBtn.append(placeholder);}
  const chip=document.createElement('span');chip.className='product-thumb-chip';chip.textContent=th.isCustom?'★':'🖼️';thumbBtn.append(chip);
  row.append(thumbBtn);
  const info=document.createElement('div');const title=document.createElement('h3');title.textContent='#'+(fullIdx+1)+' · '+p.name;
  const detail=document.createElement('p');detail.textContent=(p.categories?.name||'Uncategorised')+' · '+(p.space_type||'indoor')+' · '+money(p.price,p.price_type)+' · '+(p.is_active?'Visible':'Hidden')+' · '+(p.product_images?.length||0)+' photo(s)'+(th.isCustom?' · ★ Custom thumb':'');
  const tagsRow=document.createElement('div');tagsRow.className='prod-merch-tags';
  if(!p.is_active){
   const t=document.createElement('span');t.className='pm-tag is-hidden';t.textContent='🙈 वेबसाइट से छिपा हुआ · Hidden';tagsRow.append(t);
  }
  if(merch.offer_text){
   const t=document.createElement('span');t.className='pm-tag is-offer';t.textContent='🏷️ '+merch.offer_text;tagsRow.append(t);
  }
  if(merch.stock_status==='last_one'){
   const t=document.createElement('span');t.className='pm-tag is-last';t.textContent='⚡ सिर्फ़ 1 बचा — अभी बुक करें!';tagsRow.append(t);
  }else if(merch.stock_status==='out_of_stock'){
   const t=document.createElement('span');t.className='pm-tag is-oos';t.textContent='🚫 स्टॉक समाप्त · Out of Stock';tagsRow.append(t);
  }
  const mode=document.createElement('p');mode.className='product-sales-mode';mode.textContent='Customer option: '+(p.sales_mode==='cart'?'Add to cart':'Enquiry only');
  const revInfo=getProductRevEntry(p);
  const revLine=document.createElement('p');
  revLine.className='prod-rev-line'+(revInfo.count?'':' is-zero');
  revLine.textContent=revInfo.count
   ? '★ '+revInfo.rating.toFixed(1)+' · '+revInfo.count+' समीक्षाएँ (Website पर लाइव)'
   : '☆ 0 reviews · नीचे बटन से तुरंत रिव्यू बढ़ाएँ';
  info.append(title,detail);
  if(tagsRow.childNodes.length)info.append(tagsRow);
  info.append(mode,revLine);row.append(info);
  const actions=document.createElement('div');actions.className='product-actions';
  const upBtn=document.createElement('button');upBtn.type='button';upBtn.className='seq-btn';upBtn.textContent='↑';upBtn.title='Move product up in website sequence';upBtn.disabled=fullIdx<=0;upBtn.addEventListener('click',()=>moveProductSequence(p.id,-1));
  const downBtn=document.createElement('button');downBtn.type='button';downBtn.className='seq-btn';downBtn.textContent='↓';downBtn.title='Move product down in website sequence';downBtn.disabled=fullIdx>=products.length-1;downBtn.addEventListener('click',()=>moveProductSequence(p.id,1));
  const visBtn=document.createElement('button');visBtn.type='button';visBtn.className='prod-vis-btn'+(p.is_active?'':' is-unhide');visBtn.textContent=p.is_active?'🙈 Hide':'👁️ Unhide';visBtn.title=p.is_active?'Hide this product from the website':'Show this product on the website again';visBtn.addEventListener('click',()=>toggleProductVisibility(p,visBtn));
  const offerBtn=document.createElement('button');offerBtn.type='button';offerBtn.className='prod-offer-btn'+(merch.offer_text?' is-set':'');offerBtn.textContent=merch.offer_text?'🏷️ Edit Offer':'🎁 Add Offer';offerBtn.title='Set offer announcement or stock status for this product';offerBtn.addEventListener('click',()=>openMerchModal(p.id));
  const lastOneBtn=document.createElement('button');lastOneBtn.type='button';lastOneBtn.className='prod-stock-btn is-last'+(merch.stock_status==='last_one'?' is-on':'');lastOneBtn.textContent=merch.stock_status==='last_one'?'⚡ 1 Left ✓':'⚡ 1 Left';lastOneBtn.title='Toggle "Only 1 Left — Book Now!" urgency badge on website';lastOneBtn.addEventListener('click',()=>{const next=merch.stock_status==='last_one'?'in_stock':'last_one';setProductMerchFields(p,{stock_status:next},next==='last_one'?'⚡ "'+p.name+'" पर "सिर्फ़ 1 बचा — अभी बुक करें" लागू ✓':'✅ "'+p.name+'" सामान्य स्टॉक में सेट ✓');});
  const oosBtn=document.createElement('button');oosBtn.type='button';oosBtn.className='prod-stock-btn is-oos'+(merch.stock_status==='out_of_stock'?' is-on':'');oosBtn.textContent=merch.stock_status==='out_of_stock'?'🚫 Out of Stock ✓':'🚫 Out of Stock';oosBtn.title='Mark product as Out of Stock on website';oosBtn.addEventListener('click',()=>{const next=merch.stock_status==='out_of_stock'?'in_stock':'out_of_stock';setProductMerchFields(p,{stock_status:next},next==='out_of_stock'?'🚫 "'+p.name+'" स्टॉक समाप्त (Out of Stock) सेट ✓':'✅ "'+p.name+'" फिर से स्टॉक में उपलब्ध ✓');});
  const thumbPickBtn=document.createElement('button');thumbPickBtn.type='button';thumbPickBtn.className='thumb-pick-btn';thumbPickBtn.textContent='🖼️ Thumbnail';thumbPickBtn.title='Choose or upload cover thumbnail for this product';thumbPickBtn.addEventListener('click',()=>openThumbnailModal(p.id));
  const revPlus1=document.createElement('button');revPlus1.type='button';revPlus1.className='rev-quick-btn';revPlus1.textContent='⭐ +1';revPlus1.title='Add 1 review to this product immediately';revPlus1.addEventListener('click',()=>quickBoostProductReviews(p.id,1,revPlus1));
  const revPlus5=document.createElement('button');revPlus5.type='button';revPlus5.className='rev-quick-btn';revPlus5.textContent='⭐ +5';revPlus5.title='Add 5 reviews to this product immediately';revPlus5.addEventListener('click',()=>quickBoostProductReviews(p.id,5,revPlus5));
  const revPlus10=document.createElement('button');revPlus10.type='button';revPlus10.className='rev-quick-btn';revPlus10.textContent='⭐ +10';revPlus10.title='Add 10 reviews to this product immediately';revPlus10.addEventListener('click',()=>quickBoostProductReviews(p.id,10,revPlus10));
  const revManage=document.createElement('button');revManage.type='button';revManage.className='rev-quick-btn';revManage.textContent='⭐ Manage';revManage.title='Open Quick Review Booster for this product';revManage.addEventListener('click',()=>openProductInReviewBooster(p.id));
  const edit=document.createElement('button');edit.type='button';edit.textContent='Edit';edit.addEventListener('click',()=>editProduct(p));
  const modeToggle=document.createElement('button');modeToggle.type='button';modeToggle.textContent=p.sales_mode==='cart'?'Set Enquiry Only':'Enable Add to Cart';modeToggle.title='Choose whether visitors can add this product to cart or must enquire';
  modeToggle.addEventListener('click',async()=>{modeToggle.disabled=true;try{const next=p.sales_mode==='cart'?'enquiry':'cart';const {error}=await supabase.from('products').update({sales_mode:next}).eq('id',p.id);if(error)throw error;await loadDashboard();}catch(error){alert('Could not update product purchase option: '+(error.message||error));modeToggle.disabled=false;}});

  const editPhotos=document.createElement('button');editPhotos.type='button';editPhotos.textContent='🖼️ Photos';editPhotos.title='View, replace, reorder or delete photos for this product';
  editPhotos.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('rfm-open-product-photos',{detail:{id:p.id,name:p.name}})));
  const addPhotos=document.createElement('button');addPhotos.type='button';addPhotos.textContent='Add photos';addPhotos.title='Add more photos without replacing existing photos';
  const photoPicker=document.createElement('input');photoPicker.type='file';photoPicker.accept='image/jpeg,image/png,image/webp';photoPicker.multiple=true;photoPicker.hidden=true;
  addPhotos.addEventListener('click',()=>photoPicker.click());
  photoPicker.addEventListener('change',async()=>{const files=Array.from(photoPicker.files||[]);if(!files.length)return;addPhotos.disabled=true;addPhotos.textContent='Uploading…';try{if(files.length>10)throw new Error('Please select no more than 10 photos at a time.');let nextOrder=Math.max(-1,...(p.product_images||[]).map(image=>Number(image.sort_order)||0))+1;for(let index=0;index<files.length;index++){const photo=files[index];const publicUrl=await uploadSingleProductPhoto(p.id,photo,photo.name);const {error:imageError}=await supabase.from('product_images').insert({product_id:p.id,url:publicUrl,alt:p.name,sort_order:nextOrder+index});if(imageError)throw imageError;}alert(files.length+' photo(s) added to '+p.name+'.');await loadDashboard();}catch(error){alert('Could not add photos: '+(error.message||error));}finally{addPhotos.disabled=false;addPhotos.textContent='Add photos';photoPicker.value='';}});
  const share=document.createElement('button');share.type='button';share.textContent='Share';share.title='Share this product link';share.addEventListener('click',async()=>{const url='https://rudrafurnituremart.com/?product='+encodeURIComponent(p.slug||p.id);const payload={title:p.name,text:'View '+p.name+' at Rudra Furniture Mart',url};try{if(navigator.share){await navigator.share(payload);}else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);alert('Product link copied. You can now share it with anyone.');}else{window.prompt('Copy this product link:',url);}}catch(error){if(error.name!=='AbortError')window.prompt('Copy this product link:',url);}});
  const del=document.createElement('button');del.type='button';del.textContent='Delete';del.addEventListener('click',()=>deleteProduct(p));
  actions.append(upBtn,downBtn,visBtn,offerBtn,lastOneBtn,oosBtn,thumbPickBtn,revPlus1,revPlus5,revPlus10,revManage,edit,editPhotos,modeToggle,addPhotos,photoPicker,share,del);row.append(actions);root.append(row);
 });
}
function renderEditorCurrentThumb(p){
 const box=$('#editor-thumb-preview');if(!box)return;
 const inp=$('#editor-thumb-input');
 const pendingFile=inp?.files?.[0]||null;
 if(editorThumbPreviewUrl){try{URL.revokeObjectURL(editorThumbPreviewUrl);}catch{}editorThumbPreviewUrl='';}
 if(pendingFile){
  editorThumbPreviewUrl=URL.createObjectURL(pendingFile);
  box.hidden=false;
  box.innerHTML=`<img src="${editorThumbPreviewUrl}" alt="Selected thumbnail preview"><div class="ed-thumb-preview-meta"><b>★ नया थंबनेल चुना गया (Save पर लागू होगा)</b><small>${escapeHtml(pendingFile.name)} · ${(pendingFile.size/1024/1024).toFixed(2)} MB</small></div><button type="button" class="secondary-btn pic-sm-upload" id="ed-thumb-clear">✖ हटाएँ</button>`;
  box.querySelector('#ed-thumb-clear')?.addEventListener('click',()=>{if(inp)inp.value='';renderEditorCurrentThumb(p);});
  return;
 }
 const th=p?getProductThumbnail(p):null;
 if(!p||!th?.url){box.hidden=true;box.replaceChildren();return;}
 box.hidden=false;
 box.innerHTML=`<img src="${escapeHtml(th.url)}" alt="${escapeHtml(p.name)} thumbnail"><div class="ed-thumb-preview-meta"><b>${th.isCustom?'★ कस्टम थंबनेल सक्रिय':'★ वर्तमान थंबनेल (Current Thumbnail)'}</b><small>वेबसाइट के कार्ड पर यही फ़ोटो दिखती है।</small></div><button type="button" class="secondary-btn pic-sm-upload" id="ed-thumb-open-modal">🖼️ बदलें / Framing</button>`;
 box.querySelector('#ed-thumb-open-modal')?.addEventListener('click',()=>openThumbnailModal(p.id));
}
function renderEditorNewPhotosPreview(){
 const box=$('#editor-new-photos-preview');if(!box)return;
 editorNewPhotosPreviewUrls.forEach(u=>{try{URL.revokeObjectURL(u);}catch{}});
 editorNewPhotosPreviewUrls=[];
 const files=Array.from($('#editor-photos-input')?.files||[]);
 if(!files.length){box.hidden=true;box.replaceChildren();editorNewPhotoThumbIdx=0;return;}
 if(editorNewPhotoThumbIdx>=files.length)editorNewPhotoThumbIdx=0;
 const hasDedicatedThumb=!!$('#editor-thumb-input')?.files?.[0];
 box.hidden=false;
 box.replaceChildren();
 const head=document.createElement('div');head.className='ed-photos-head';
 head.textContent=hasDedicatedThumb
  ? 'Selected gallery photos ('+files.length+') — above dedicated Thumbnail will be used first'
  : 'Selected photos ('+files.length+') — tap any photo to choose it as the Thumbnail ★';
 const grid=document.createElement('div');grid.className='pic-thumb-grid';
 files.forEach((file,idx)=>{
  const url=URL.createObjectURL(file);
  editorNewPhotosPreviewUrls.push(url);
  const isThumb=!hasDedicatedThumb && idx===editorNewPhotoThumbIdx;
  const card=document.createElement('div');card.className='pic-thumb-card'+(isThumb?' is-active-thumb':'');
  const frame=document.createElement('div');frame.className='pic-thumb-frame is-clickable';
  const im=document.createElement('img');im.src=url;im.alt=file.name;frame.append(im);
  if(isThumb){const tag=document.createElement('span');tag.className='pic-main-tag';tag.textContent='★ Thumbnail';frame.append(tag);}
  const pickThis=()=>{editorNewPhotoThumbIdx=idx;if($('#editor-thumb-input'))$('#editor-thumb-input').value='';renderEditorCurrentThumb(products.find(x=>x.id===$('#product-form [name="id"]')?.value)||null);renderEditorNewPhotosPreview();};
  frame.addEventListener('click',pickThis);
  const acts=document.createElement('div');acts.className='pic-thumb-acts';
  const btn=document.createElement('button');btn.type='button';
  btn.textContent=isThumb?'✓ Thumbnail':'★ Set Thumbnail';
  btn.disabled=isThumb;
  btn.addEventListener('click',pickThis);
  acts.append(btn);
  card.append(frame,acts);
  grid.append(card);
 });
 box.append(head,grid);
}
$('#editor-thumb-input')?.addEventListener('change',()=>{
 const curId=$('#product-form [name="id"]')?.value;
 renderEditorCurrentThumb(products.find(x=>x.id===curId)||null);
 renderEditorNewPhotosPreview();
});
$('#editor-photos-input')?.addEventListener('change',()=>{
 editorNewPhotoThumbIdx=0;
 renderEditorNewPhotosPreview();
});

function renderEditorPhotos(p){
 const box=$('#editor-existing-photos');if(!box)return;
 const imgs=getSortedProductImages(p);
 if(!p||!imgs.length){box.hidden=true;box.replaceChildren();return;}
 const th=getProductThumbnail(p);
 box.hidden=false;
 box.replaceChildren();
 const head=document.createElement('div');head.className='ed-photos-head';head.textContent='Current photos ('+imgs.length+') — tap any photo to set as Thumbnail ★, replace or delete';
 const grid=document.createElement('div');grid.className='pic-thumb-grid';
 imgs.forEach((img,idx)=>{
  const isThumb=!th.isCustom && (th.imageId===img.id || (!th.imageId && idx===0) || th.url===img.url);
  const card=document.createElement('div');card.className='pic-thumb-card'+(isThumb?' is-active-thumb':'');
  const frame=document.createElement('div');frame.className='pic-thumb-frame'+(isThumb?'':' is-clickable');
  const im=document.createElement('img');im.src=img.url;im.alt=p.name+' photo '+(idx+1);frame.append(im);
  if(isThumb){const tag=document.createElement('span');tag.className='pic-main-tag';tag.textContent='★ Thumbnail';frame.append(tag);}
  else{frame.title='Click to set as product thumbnail';frame.addEventListener('click',()=>setProductThumbnailFromGallery(p,img.id));}
  const acts=document.createElement('div');acts.className='pic-thumb-acts';
  if(!isThumb){
   const mk=document.createElement('button');mk.type='button';mk.textContent='★ Thumbnail';
   mk.addEventListener('click',()=>setProductThumbnailFromGallery(p,img.id));
   acts.append(mk);
  }
  const repLbl=document.createElement('label');repLbl.className='pic-thumb-rep';repLbl.textContent='📷 Replace';
  const repInp=document.createElement('input');repInp.type='file';repInp.accept='image/jpeg,image/png,image/webp';repInp.hidden=true;
  repInp.addEventListener('change',async()=>{
   const file=repInp.files?.[0];if(!file)return;
   try{
    const url=await uploadSingleProductPhoto(p.id,file,file.name);
    const {error:updErr}=await supabase.from('product_images').update({url,alt:p.name}).eq('id',img.id);
    if(updErr)throw updErr;
    if(isThumb&&productThumbnailsMap[p.id]){
     productThumbnailsMap[p.id]={...productThumbnailsMap[p.id],url};
     await saveProductThumbnailsMap();
    }
    await loadDashboard();const updated=products.find(x=>x.id===p.id);if(updated){renderEditorPhotos(updated);renderEditorCurrentThumb(updated);}
   }catch(err){alert('Could not replace photo: '+(err.message||err));}finally{repInp.value='';}
  });
  repLbl.append(repInp);acts.append(repLbl);
  const delB=document.createElement('button');delB.type='button';delB.className='del-btn';delB.textContent='🗑';delB.title='Delete photo';
  delB.addEventListener('click',async()=>{
   if(!confirm('Delete this photo from '+p.name+'?'))return;
   const {error}=await supabase.from('product_images').delete().eq('id',img.id);
   if(error){alert(error.message);return;}
   if(isThumb&&productThumbnailsMap[p.id]&&productThumbnailsMap[p.id].mode!=='custom'){
    delete productThumbnailsMap[p.id];
    await saveProductThumbnailsMap();
   }
   await loadDashboard();const updated=products.find(x=>x.id===p.id);if(updated){renderEditorPhotos(updated);renderEditorCurrentThumb(updated);}else{renderEditorPhotos(null);renderEditorCurrentThumb(null);}
  });
  acts.append(delB);card.append(frame,acts);grid.append(card);
 });
 box.append(head,grid);
}
window.addEventListener('rfm-products-changed',()=>{if(!$('#dashboard').hidden)loadDashboard();});
window.addEventListener('rfm-categories-changed',()=>{if(!$('#dashboard').hidden)loadDashboard();});
window.addEventListener('rfm-edit-product',(e)=>{
 const p=products.find(x=>x.id===e.detail?.id);
 if(p)editProduct(p);
});
window.addEventListener('rfm-choose-product-thumbnail',(e)=>{
 if(e.detail?.id)openThumbnailModal(e.detail.id);
});
function resetForm(){
 $('#product-form').reset();$('#product-form [name="id"]').value='';$('#editor-title').textContent='➕ नया सामान जोड़ें / Add a product';$('#save-product').textContent='✔ सामान सेव करें / Save product';message('#form-message','');editorNewPhotoThumbIdx=0;renderEditorPhotos(null);renderEditorCurrentThumb(null);renderEditorNewPhotosPreview();
}
function editProduct(p){
 const form=$('#product-form');
 for(const key of ['id','name','category_id','sales_mode','short_description','description','material','dimensions','colors','size_options','customization','delivery_estimate','price_type','price','price_tier','space_type'])form.elements[key].value=p[key]??'';
 for(const key of ['is_featured','is_bestseller','is_active'])form.elements[key].checked=!!p[key];
 const merch=getProductMerch(p);
 if(form.elements.stock_status)form.elements.stock_status.value=merch.stock_status;
 if(form.elements.offer_text)form.elements.offer_text.value=merch.offer_text;
 // Populate GST/HSN/Costing fields from shared GST master metadata
 fetchGstStore(supabase).then(st=>{
  const pm=st?.product_meta?.[p.id]||{};
  if(form.elements.product_type)form.elements.product_type.value=pm.product_type||'finished_goods';
  if(form.elements.unit_of_measure)form.elements.unit_of_measure.value=pm.unit_of_measure||'NOS';
  if(form.elements.purchase_price)form.elements.purchase_price.value=pm.purchase_price??'';
  if(form.elements.manufacturing_cost)form.elements.manufacturing_cost.value=pm.manufacturing_cost??'';
  if(form.elements.hsn_code)form.elements.hsn_code.value=pm.hsn_code??p.hsn_code??'';
  if(form.elements.gst_rate)form.elements.gst_rate.value=pm.gst_rate??p.gst_rate??'';
  if(form.elements.tax_mode)form.elements.tax_mode.value=pm.tax_mode||'inclusive';
  if(form.elements.itc_eligibility)form.elements.itc_eligibility.value=pm.itc_eligibility||'pending';
  if(form.elements.gst_exemption_status)form.elements.gst_exemption_status.value=pm.exemption_status||'taxable';
  if(form.elements.gst_verification_status)form.elements.gst_verification_status.value=pm.verification_status||'suggested';
  if(form.elements.gst_notification_ref)form.elements.gst_notification_ref.value=pm.notification_ref||'';
 }).catch(()=>{});
 form.elements.photo.value='';if(form.elements.thumbnail)form.elements.thumbnail.value='';if(form.elements.size_options)form.elements.size_options.value=(p.size_options||[]).join('\n');$('#editor-title').textContent='✏️ सामान बदलें / Edit product';$('#save-product').textContent='Update product';message('#form-message','Editing '+p.name,true);
 editorNewPhotoThumbIdx=0;
 renderEditorPhotos(p);
 renderEditorCurrentThumb(p);
 renderEditorNewPhotosPreview();
 form.scrollIntoView({behavior:'smooth',block:'start'});
}
$('#ed-suggest-hsn')?.addEventListener('click',async()=>{
 const f=$('#product-form');if(!f)return;
 const catName=f.elements.category_id?.selectedOptions?.[0]?.textContent||'';
 const st=await fetchGstStore(supabase);
 const sug=suggestHsnForProduct({name:f.elements.name?.value||'',category:catName,material:f.elements.material?.value||'',description:f.elements.description?.value||'',product_type:f.elements.product_type?.value||''},st.hsn_master);
 if(sug.hsn_code&&f.elements.hsn_code)f.elements.hsn_code.value=sug.hsn_code;
 if(sug.gst_rate!=null&&f.elements.gst_rate)f.elements.gst_rate.value=sug.gst_rate;
 if(sug.exemption_status&&f.elements.gst_exemption_status)f.elements.gst_exemption_status.value=sug.exemption_status;
 if(sug.itc_eligibility&&f.elements.itc_eligibility)f.elements.itc_eligibility.value=sug.itc_eligibility;
 if(f.elements.gst_verification_status)f.elements.gst_verification_status.value=sug.verification_status;
 const hint=$('#ed-gst-hint');if(hint)hint.textContent=sug.reason;
});
$('#product-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=$('#save-product');button.disabled=true;button.textContent='Saving…';message('#form-message','');
 try{
  const form=new FormData(event.currentTarget),id=form.get('id'),name=String(form.get('name')).trim(),priceType=form.get('price_type'),rawPrice=form.get('price');
  const payload={name,slug:slugify(name),category_id:form.get('category_id'),space_type:form.get('space_type')||'indoor',sales_mode:form.get('sales_mode')||'enquiry',short_description:form.get('short_description')||null,description:form.get('description')||null,material:form.get('material')||null,dimensions:form.get('dimensions')||null,colors:String(form.get('colors')||'').split(',').map(x=>x.trim()).filter(Boolean),size_options:String(form.get('size_options')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),customization:form.get('customization')||null,delivery_estimate:form.get('delivery_estimate')||null,price_type:priceType,price:rawPrice===''?null:Number(rawPrice),price_tier:form.get('price_tier')||'general',is_featured:form.has('is_featured'),is_bestseller:form.has('is_bestseller'),is_active:form.has('is_active')};
  if(priceType==='quote')payload.price=null;
  if(id){const {error}=await supabase.from('products').update(payload).eq('id',id);if(error)throw error;}
  else{const {data,error}=await supabase.from('products').insert(payload).select('id').single();if(error)throw error;payload.id=data.id;}
  const productId=id||payload.id;
  // Save GST / HSN / Costing metadata directly linked to this product ID (no duplicate product master)
  const rawHsn=String(form.get('hsn_code')||'').trim().replace(/\D/g,'');
  const rawRate=form.get('gst_rate');
  const gstRate=rawRate===''||rawRate==null?null:Math.max(0,Math.min(40,gstR2(rawRate)));
  try{
   const curGst=normalizeGstStore(await fetchGstStore(supabase));
   const catName=event.currentTarget.elements.category_id?.selectedOptions?.[0]?.textContent||'';
   curGst.product_meta[productId]={
    ...(curGst.product_meta[productId]||{}),
    product_name:name,
    category:catName,
    material_type:String(form.get('material')||'').trim(),
    product_type:form.get('product_type')||'finished_goods',
    unit_of_measure:form.get('unit_of_measure')||'NOS',
    purchase_price:gstR2(form.get('purchase_price')||0),
    manufacturing_cost:gstR2(form.get('manufacturing_cost')||0),
    selling_price:payload.price==null?0:gstR2(payload.price),
    hsn_code:HSN_RE.test(rawHsn)?rawHsn:'',
    gst_rate:gstRate,
    cgst_rate:gstRate==null?null:gstR2(gstRate/2),
    sgst_rate:gstRate==null?null:gstR2(gstRate/2),
    igst_rate:gstRate,
    tax_mode:form.get('tax_mode')||'inclusive',
    itc_eligibility:form.get('itc_eligibility')||'pending',
    exemption_status:form.get('gst_exemption_status')||'taxable',
    verification_status:form.get('gst_verification_status')||'suggested',
    notification_ref:String(form.get('gst_notification_ref')||'').trim(),
    active:payload.is_active,
    updated_at:new Date().toISOString(),
   };
   await saveGstStore(supabase,curGst,{actorEmail:adminUserEmail,audit:{action:'product_gst_saved',entity:'product',entity_id:productId,summary:`${name}: HSN ${rawHsn||'—'}, GST ${gstRate??'—'}% [${curGst.product_meta[productId].verification_status}]`}});
   window.dispatchEvent(new CustomEvent('rfm:gst-changed'));
  }catch{}
  const thumbFile=form.get('thumbnail');
  const hasThumbFile=thumbFile&&thumbFile.size>0;
  let photos=Array.from(form.getAll('photo')).filter(file=>file&&file.size);
  if(photos.length>10)throw new Error('Please upload no more than 10 photos at a time.');

  // If user clicked a specific new photo as Thumbnail (and didn't upload a separate thumbnail file), put it first!
  if(!hasThumbFile && photos.length>1 && editorNewPhotoThumbIdx>0 && editorNewPhotoThumbIdx<photos.length){
   const chosen=photos[editorNewPhotoThumbIdx];
   photos=[chosen,...photos.filter((_,i)=>i!==editorNewPhotoThumbIdx)];
  }

  let existingImgs=id?getSortedProductImages(products.find(x=>x.id===id)):[];
  let newThumbUrl=null,newThumbImgId=null;

  if(hasThumbFile){
   // Shift existing images down so the chosen thumbnail sits at sort_order 0
   for(let i=0;i<existingImgs.length;i++){
    const {error}=await supabase.from('product_images').update({sort_order:i+1}).eq('id',existingImgs[i].id);
    if(error)throw error;
   }
   const thumbUrl=await uploadSingleProductPhoto(productId,thumbFile,name+'-thumb');
   const {data:insThumb,error:tErr}=await supabase.from('product_images').insert({product_id:productId,url:thumbUrl,alt:name,sort_order:0}).select('id').single();
   if(tErr)throw tErr;
   newThumbUrl=thumbUrl;
   newThumbImgId=insThumb?.id||null;
  }

  let nextOrder=existingImgs.length+(hasThumbFile?1:0);
  if(id && existingImgs.length && !hasThumbFile){
   nextOrder=Math.max(-1,...existingImgs.map(img=>Number(img.sort_order)||0))+1;
  }
  for(let index=0;index<photos.length;index++){
   const photo=photos[index];
   const url=await uploadSingleProductPhoto(productId,photo,photo.name);
   const {data:insImg,error:imageError}=await supabase.from('product_images').insert({product_id:productId,url,alt:name,sort_order:nextOrder+index}).select('id').single();
   if(imageError)throw imageError;
   if(!hasThumbFile && !id && index===0){
    newThumbUrl=url;
    newThumbImgId=insImg?.id||null;
   }
  }
  if(newThumbUrl){
   const prevFit=productThumbnailsMap[productId]?.fit||'contain';
   productThumbnailsMap[productId]={url:newThumbUrl,mode:'gallery',image_id:newThumbImgId,fit:prevFit,slug:payload.slug||''};
   await supabase.from('site_settings').upsert({key:'website_product_thumbnails',value:productThumbnailsMap},{onConflict:'key'});
  }
  const offerText=String(form.get('offer_text')||'').trim().slice(0,120);
  const rawStock=String(form.get('stock_status')||'in_stock');
  const stockStatus=(rawStock==='out_of_stock'||rawStock==='last_one')?rawStock:'in_stock';
  if(offerText||stockStatus!=='in_stock'){
   productMerchMap[productId]={slug:payload.slug||'',offer_text:offerText,stock_status:stockStatus};
   await supabase.from('site_settings').upsert({key:'website_product_merch',value:productMerchMap},{onConflict:'key'});
  }else if(productMerchMap[productId]){
   delete productMerchMap[productId];
   await supabase.from('site_settings').upsert({key:'website_product_merch',value:productMerchMap},{onConflict:'key'});
  }
  message('#form-message',id?'Product updated successfully.':'Product added successfully.',true);resetForm();await loadDashboard();
 }catch(error){message('#form-message',error.message||'Could not save product.');}
 finally{button.disabled=false;button.textContent=$('#product-form [name="id"]').value?'Update product':'✔ सामान सेव करें / Save product';}
});
async function deleteProduct(p){
 if(!confirm('Delete “'+p.name+'”? This will remove the product from your catalogue.'))return;
 const {error:imageError}=await supabase.from('product_images').delete().eq('product_id',p.id);
 if(imageError){alert('Could not remove product images: '+imageError.message);return;}
 const {error}=await supabase.from('products').delete().eq('id',p.id);
 if(error){alert('Could not delete product: '+error.message);return;}
 if(productThumbnailsMap[p.id]){
  delete productThumbnailsMap[p.id];
  await supabase.from('site_settings').upsert({key:'website_product_thumbnails',value:productThumbnailsMap},{onConflict:'key'});
 }
 if(productMerchMap[p.id]){
  delete productMerchMap[p.id];
  await supabase.from('site_settings').upsert({key:'website_product_merch',value:productMerchMap},{onConflict:'key'});
 }
 if($('#product-form [name="id"]').value===p.id)resetForm();
 await loadDashboard();
}
supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'&&adminManualLogout)showLogin();});
checkAdmin();


async function loadBillRequests(){
 const root=$('#bill-request-list');if(!root)return;root.textContent='Loading bill requests…';
 const {data,error}=await supabase.from('bill_requests').select('*,orders(order_number,subtotal,delivery_charge,discount,total,payment_method,payment_status,status,created_at,order_items(product_name,quantity,unit_price,line_total))').order('requested_at',{ascending:false}).limit(100);
 if(error){root.textContent='Could not load bill requests: '+error.message;return;}
 root.replaceChildren();
 if(!data?.length){root.textContent='No bill requests yet.';return;}
 data.forEach(req=>{
  const order=req.orders||{}, paid=order.payment_status==='paid';
  const row=document.createElement('article');row.className='inquiry-row';
  const info=document.createElement('div');const title=document.createElement('h3');title.textContent=(order.order_number||'Order')+' · '+req.customer_name;
  const detail=document.createElement('p');detail.textContent=req.phone+' · '+(req.email||'No email')+' · Payment '+(order.payment_status||'unknown');
  const itemText=document.createElement('p');itemText.textContent=(order.order_items||[]).map(x=>x.product_name+' × '+x.quantity).join(' | ');
  const status=document.createElement('small');status.textContent='Bill request: '+req.request_status+' · '+new Date(req.requested_at).toLocaleString('en-IN');
  info.append(title,detail,itemText,status);row.append(info);
  const controls=document.createElement('div');controls.className='inquiry-controls';
  const edit=document.createElement('button');edit.className='secondary-btn';edit.textContent='Edit bill & tax';
  edit.addEventListener('click',async()=>{
   const lines=(req.bill_data?.items?.length?req.bill_data.items:(order.order_items||[]).map(x=>({name:x.product_name,quantity:x.quantity,unit_price:Number(x.unit_price),cgst_rate:0,sgst_rate:0})));
   const bill={items:lines,delivery_charge:Number(req.bill_data?.delivery_charge??order.delivery_charge??0),discount:Number(req.bill_data?.discount??order.discount??0),notes:req.bill_data?.notes||''};
   for(const line of bill.items){
    const name=prompt('Product / description',String(line.name));if(name===null)return;line.name=name.trim()||line.name;
    const qty=prompt('Quantity for '+line.name,String(line.quantity));if(qty===null)return;line.quantity=Math.max(1,Math.min(100,parseInt(qty,10)||1));
    const price=prompt('Unit price for '+line.name+' (₹)',String(line.unit_price));if(price===null)return;line.unit_price=Math.max(0,Number(price)||0);
    const cg=prompt('CGST rate % for '+line.name+' (0 if not applicable)',String(line.cgst_rate||0));if(cg===null)return;line.cgst_rate=Math.max(0,Number(cg)||0);
    const sg=prompt('SGST rate % for '+line.name+' (0 if not applicable)',String(line.sgst_rate||0));if(sg===null)return;line.sgst_rate=Math.max(0,Number(sg)||0);
   }
   const delivery=prompt('Delivery charge (₹)',String(bill.delivery_charge));if(delivery===null)return;bill.delivery_charge=Math.max(0,Number(delivery)||0);
   const discount=prompt('Discount (₹)',String(bill.discount));if(discount===null)return;bill.discount=Math.max(0,Number(discount)||0);
   const {error}=await supabase.from('bill_requests').update({bill_data:bill,updated_at:new Date().toISOString()}).eq('id',req.id);
   if(error){alert('Could not save bill: '+error.message);return;}req.bill_data=bill;alert('Bill details saved.');loadBillRequests();
  });
  const payment=document.createElement('select');[['pending','पैसे बाक़ी / Payment pending'],['paid','पैसे मिले / Payment received'],['failed','भुगतान फ़ेल / Payment failed'],['refunded','पैसे लौटाए / Refunded']].forEach(([v,l])=>payment.add(new Option(l,v)));payment.value=order.payment_status||'pending';
  payment.addEventListener('change',async()=>{const {error}=await supabase.from('orders').update({payment_status:payment.value}).eq('id',req.order_id);if(error){alert(error.message);payment.value=order.payment_status||'pending';}else{order.payment_status=payment.value;loadBillRequests();}});
  const approve=document.createElement('button');approve.className='primary-btn';approve.textContent=req.request_status==='approved'?'Reprint approved bill':'Approve & release bill';approve.disabled=!paid;
  approve.title=paid?'Approve downloadable bill':'Mark payment received only after checking bank/UPI statement';
  approve.addEventListener('click',async()=>{
   if(order.payment_status!=='paid'){alert('Bill release is blocked until payment is verified.');return;}
   const items=req.bill_data?.items?.length?req.bill_data.items:(order.order_items||[]).map(x=>({name:x.product_name,quantity:x.quantity,unit_price:Number(x.unit_price),cgst_rate:0,sgst_rate:0}));
   const bill={items,delivery_charge:Number(req.bill_data?.delivery_charge??order.delivery_charge??0),discount:Number(req.bill_data?.discount??order.discount??0)};
   const invoice=req.invoice_number||('RFM-BILL-'+String(order.order_number||req.id).replace(/[^A-Za-z0-9-]/g,''));
   const {error}=await supabase.from('bill_requests').update({request_status:'approved',bill_data:bill,invoice_number:invoice,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',req.id);
   if(error){alert('Could not approve bill: '+error.message);return;}
   printCustomerBill(req,order,bill,invoice);loadBillRequests();
  });
  controls.append(payment,edit,approve);row.append(controls);root.append(row);
 });
}
$('#refresh-bills')?.addEventListener('click',loadBillRequests);
function printCustomerBill(req,order,bill,invoice){
 const settings={};const subtotal=bill.items.reduce((sum,x)=>sum+x.unit_price*x.quantity,0);
 let cgst=0,sgst=0;const rows=bill.items.map((x,i)=>{const base=x.unit_price*x.quantity,c=base*(Number(x.cgst_rate)||0)/100,s=base*(Number(x.sgst_rate)||0)/100;cgst+=c;sgst+=s;return '<tr><td>'+(i+1)+'</td><td>'+escapeHtml(x.name)+'</td><td>'+x.quantity+'</td><td>'+money(x.unit_price,'fixed')+'</td><td>'+Number(x.cgst_rate||0).toFixed(2)+'%</td><td>'+money(c,'fixed')+'</td><td>'+Number(x.sgst_rate||0).toFixed(2)+'%</td><td>'+money(s,'fixed')+'</td><td>'+money(base+c+s,'fixed')+'</td></tr>';}).join('');
 const total=Math.max(0,subtotal+cgst+sgst+Number(bill.delivery_charge||0)-Number(bill.discount||0));
 const doc='<!doctype html><html><head><meta charset="utf-8"><title>'+escapeHtml(invoice)+'</title><style>@page{size:A4;margin:14mm}body{font:13px Inter,Arial;color:#30251d;margin:0;background:#fff}header{padding:22px 24px;background:#2b211b;color:#fff;display:flex;justify-content:space-between;border-bottom:5px solid #c49a4a}h1{font:700 27px Georgia;margin:0;color:#f0d79e}header p{margin:5px 0;color:#f1e5d3}.tag{letter-spacing:3px;color:#e6c47d;font-size:10px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:22px 0}.meta section{background:#f8f3ea;padding:14px;border:1px solid #eadcc6;border-radius:8px}table{width:100%;border-collapse:collapse;font-size:10px}th{background:#4b3525;color:#fff;padding:9px 6px}td{border:1px solid #e5dbce;padding:8px 5px}.totals{width:300px;margin:18px 0 0 auto}.totals div{display:flex;justify-content:space-between;padding:5px 8px;border-bottom:1px solid #eee}.grand{background:#f2e5cd;font-size:17px;font-weight:bold}.foot{margin-top:35px;padding-top:14px;border-top:2px solid #c49a4a;color:#76695d;font-size:11px}.stamp{color:#6c4b25;font-weight:bold;letter-spacing:1px}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header><div><div class="tag">CRAFTED FOR YOUR HOME · SINCE 1999</div><h1>RUDRA</h1><strong>F U R N I T U R E&nbsp; M A R T</strong><p>Vishwakarmanagar, Bataubeer, Shahpur Badlapur,<br>Jaunpur, Uttar Pradesh – 222125, India</p><p>+91 94517 13626 · rudrafurnituremartsupport@gmail.com</p></div><div><h2>TAX INVOICE / BILL</h2><h3>'+escapeHtml(invoice)+'</h3><p>'+new Date().toLocaleDateString('en-IN')+'</p><div class="stamp">PAYMENT VERIFIED</div></div></header><div class="meta"><section><b>BILL TO</b><p>'+escapeHtml(req.customer_name)+'<br>'+escapeHtml(req.phone)+'<br>'+escapeHtml(req.email||'')+'</p><p>'+escapeHtml(order.address_line||'')+'<br>'+escapeHtml(order.city||'')+', '+escapeHtml(order.state||'')+' - '+escapeHtml(order.pincode||'')+'</p></section><section><b>ORDER DETAILS</b><p>Order: '+escapeHtml(order.order_number)+'<br>Payment: '+escapeHtml(order.payment_method||'UPI')+' · '+escapeHtml(order.payment_status)+'<br>Bill date: '+new Date().toLocaleDateString('en-IN')+'</p></section></div><table><thead><tr><th>#</th><th>Product</th><th>Qty</th><th>Rate</th><th>CGST</th><th>CGST amt</th><th>SGST</th><th>SGST amt</th><th>Line total</th></tr></thead><tbody>'+rows+'</tbody></table><div class="totals"><div><span>Taxable value</span><b>'+money(subtotal,'fixed')+'</b></div><div><span>CGST</span><b>'+money(cgst,'fixed')+'</b></div><div><span>SGST</span><b>'+money(sgst,'fixed')+'</b></div><div><span>Delivery</span><b>'+money(bill.delivery_charge,'fixed')+'</b></div><div><span>Discount</span><b>- '+money(bill.discount,'fixed')+'</b></div><div class="grand"><span>Grand total</span><b>'+money(total,'fixed')+'</b></div></div><p class="foot">Thank you for choosing Rudra Furniture Mart. This bill was approved by the showroom after payment verification. GST details should be issued only where applicable and supported by the seller’s registration and product classification.</p><script>window.onload=()=>window.print()</script></body></html>';
 const win=window.open('','_blank','width=1000,height=800');if(!win){alert('Please allow pop-ups to print/download the bill.');return;}win.document.open();win.document.write(doc);win.document.close();
}

async function loadReviews(){
 const root=$('#review-list');if(!root)return;root.textContent='Loading customer feedback…';
 const {data,error}=await supabase.from('customer_reviews').select('*').order('created_at',{ascending:false}).limit(200);
 if(error){root.textContent='Could not load reviews: '+error.message;return;}
 root.replaceChildren();if(!data?.length){root.textContent='No feedback submitted yet.';return;}
 data.forEach(review=>{
  const row=document.createElement('article');row.className='inquiry-row';
  const info=document.createElement('div');const title=document.createElement('h3');title.textContent=review.customer_name+' · '+'★'.repeat(review.overall_rating)+'☆'.repeat(5-review.overall_rating);
  const ratings=document.createElement('p');ratings.textContent='Quality '+review.product_quality+'/5 · Design '+review.design_variety+'/5 · Value '+review.value_for_money+'/5 · Communication '+review.communication+'/5 · Delivery '+review.delivery_experience+'/5';
  const comment=document.createElement('p');comment.textContent=review.comment;
  const date=document.createElement('small');date.textContent=new Date(review.created_at).toLocaleString('en-IN')+' · '+(review.email||'No email')+' · '+(review.consent_to_publish?'Publication consent given':'No publication consent');
  info.append(title,ratings,comment,date);
  const controls=document.createElement('div');controls.className='inquiry-controls';
  const approval=document.createElement('select');[['false','बाक़ी, छुपा / Pending, hidden'],['true','पास, सबको दिखे / Approved, public']].forEach(([v,l])=>approval.add(new Option(l,v)));approval.value=String(review.is_approved);approval.disabled=!review.consent_to_publish;
  approval.addEventListener('change',async()=>{const {error}=await supabase.from('customer_reviews').update({is_approved:approval.value==='true'}).eq('id',review.id);if(error){alert('Could not update review: '+error.message);approval.value=String(review.is_approved);}else{review.is_approved=approval.value==='true';}});
  const edit=document.createElement('button');edit.type='button';edit.className='secondary-btn';edit.textContent='Edit';
  edit.addEventListener('click',async()=>{
   const fields=[['customer_name','Customer name'],['overall_rating','Overall rating (1–5)'],['product_quality','Product quality (1–5)'],['design_variety','Design & variety (1–5)'],['value_for_money','Value for money (1–5)'],['communication','Communication (1–5)'],['delivery_experience','Delivery (1–5)'],['comment','Customer comment']];
   const changes={};
   for(const [key,label] of fields){const value=prompt(label, String(review[key]??''));if(value===null)return;if(key==='customer_name'||key==='comment')changes[key]=value.trim();else changes[key]=Math.max(1,Math.min(5,parseInt(value,10)||1));}
   if(!changes.customer_name||changes.comment.length<10){alert('Name and a comment of at least 10 characters are required.');return;}
   const {error}=await supabase.from('customer_reviews').update(changes).eq('id',review.id);if(error){alert('Could not update rating: '+error.message);return;}loadReviews();
  });
  const feature=document.createElement('button');feature.type='button';feature.className='secondary-btn';feature.textContent=review.is_featured?'Unfeature':'Feature';feature.disabled=!review.is_approved||!review.consent_to_publish;
  feature.addEventListener('click',async()=>{const {error}=await supabase.from('customer_reviews').update({is_featured:!review.is_featured}).eq('id',review.id);if(error){alert(error.message);return;}review.is_featured=!review.is_featured;feature.textContent=review.is_featured?'Unfeature':'Feature';});
  const del=document.createElement('button');del.type='button';del.className='secondary-btn';del.textContent='Delete';del.addEventListener('click',async()=>{if(!confirm('Permanently delete this customer review?'))return;const {error}=await supabase.from('customer_reviews').delete().eq('id',review.id);if(error){alert('Could not delete review: '+error.message);return;}loadReviews();});
  controls.append(approval,edit,feature,del);row.append(info,controls);root.append(row);
 });
}
$('#add-review')?.addEventListener('click',async()=>{
 const name=prompt('Customer name');if(!name)return;
 const email=prompt('Customer email (optional)','')||null;
 const rating=key=>{const v=prompt(key+' rating (1–5)','5');return v===null?null:Math.max(1,Math.min(5,parseInt(v,10)||1));};
 const values={overall_rating:rating('Overall experience'),product_quality:rating('Product quality'),design_variety:rating('Design & variety'),value_for_money:rating('Value for money'),communication:rating('Staff communication'),delivery_experience:rating('Delivery experience')};
 if(Object.values(values).some(v=>v===null))return;
 const comment=prompt('Customer comment (minimum 10 characters)');if(!comment||comment.trim().length<10){alert('Please enter a comment of at least 10 characters.');return;}
 const consent=confirm('Has this customer explicitly agreed that their name, ratings and comment may be published on the website?');
 const {error}=await supabase.from('customer_reviews').insert({customer_name:name.trim(),email,comment:comment.trim(),consent_to_publish:consent,is_approved:consent,...values});
 if(error){alert('Could not add customer rating: '+error.message);return;}alert(consent?'Customer rating added and published.':'Rating saved privately and hidden until publication consent is obtained.');loadReviews();
});
$('#share-review-form')?.addEventListener('click',async()=>{
 const url='https://rudrafurnituremart.com/feedback.html';
 const message='Thank you for shopping with Rudra Furniture Mart! We would love to hear about your experience. Please share your ratings and feedback here: '+url;
 try{await navigator.clipboard.writeText(message);alert('Feedback invitation copied. You can now share it with your customers on WhatsApp.');}
 catch{prompt('Copy this feedback form link and share it with your customer:',message);}
});
$('#refresh-reviews')?.addEventListener('click',loadReviews);

/* ================= Quick Product Review Booster ================= */
const QRB_BUYER_NAMES=[
 'राजेश यादव, जौनपुर','सुनीता सिंह, बदलापुर','अमित कुमार मौर्य','प्रदीप तिवारी, शाहगंज',
 'नीलम गुप्ता, जौनपुर','विवेक श्रीवास्तव','संजय उपाध्याय, मछलीशहर','रेखा वर्मा, जौनपुर',
 'मनोज कुमार मिश्रा','अंजलि दूबे, बदलापुर','राकेश पटेल','अभिषेक सिंह, केराकत',
 'संतोष विश्वकर्मा','पूजा यादव, जौनपुर','दिनेश कुमार सिंह','आलोक त्रिपाठी'
];
const QRB_COMMENTS={
 bed:[
  'बहुत मज़बूत लकड़ी का पलंग है, पॉलिश और फिनिशिंग शानदार है। समय पर घर तक डिलीवरी और फिटिंग मिल गई।',
  'डिज़ाइन एकदम फोटो जैसा निकला। असली सीज़न्ड लकड़ी की मज़बूती देखते ही बनती है। पूरा परिवार खुश है।',
  'स्टोरेज और कारीगरी दोनों लाजवाब हैं। सीधे कारखाने से सही दाम पर बेहतरीन पलंग मिला।'
 ],
 sofa:[
  'सोफ़े की गद्दी बहुत आरामदायक है और लकड़ी का फ्रेम एकदम ठोस है। बैठक की शोभा बढ़ गई।',
  'कपड़ा और पॉलिश हमारी पसंद के अनुसार बनाए गए। मेहमान भी खूब तारीफ़ करते हैं।',
  'सही दाम में बहुत टिकाऊ और आकर्षक सोफ़ा सेट। डिलीवरी व सेटअप बहुत सलीके से हुआ।'
 ],
 wardrobe:[
  'अलमारी में अंदर जगह बहुत बढ़िया है और दरवाज़े व कब्ज़े एकदम मज़बूत लगे हैं।',
  'फिनिशिंग और लकड़ी की क्वालिटी उम्मीद से बेहतर निकली। घर के नाप के हिसाब से परफेक्ट फिट हुई।',
  'बहुत साफ-सुथरी कारीगरी और शानदार पॉलिश। रुद्र फ़र्नीचर मार्ट पर पूरा भरोसा है।'
 ],
 dining:[
  'डाइनिंग सेट की लकड़ी और कुर्सियों की मज़बूती कमाल की है। पूरा परिवार आराम से बैठता है।',
  'टेबल टॉप की पॉलिश बेहद चमकदार और चिकनी है। समय पर सुरक्षित डिलीवरी मिली।',
  'डिज़ाइन और क्वालिटी दोनों नंबर एक हैं। जौनपुर में ऐसा बढ़िया काम कम ही मिलता है।'
 ],
 door:[
  'दरवाज़े की नक्काशी और लकड़ी की मोटाई एकदम ज़बरदस्त है। घर के मेन गेट की शान बढ़ गई।',
  'असली सागौन की कारीगरी और सही फिटिंग। कारीगरों ने बहुत बारीकी से काम किया।',
  'बहुत मज़बूत और टिकाऊ दरवाज़ा बना है। वादे के समय पर तैयार होकर मिल गया।'
 ],
 general:[
  'असली लकड़ी और बेहतरीन कारीगरी। सीधे कारखाने से सही दाम पर बढ़िया फ़र्नीचर मिला।',
  'पॉलिश, मज़बूती और फ़िनिशिंग लाजवाब है। डिलीवरी समय पर और सुरक्षित हुई।',
  'फ़र्नीचर उम्मीद से भी ज़्यादा सुंदर बना। रुद्र फ़र्नीचर मार्ट के स्टाफ़ का व्यवहार बहुत अच्छा है।',
  'बढ़िया क्वालिटी और टिकाऊ काम। हमारे घर में सब को यह डिज़ाइन बहुत पसंद आया।'
 ]
};
function pickProductReviewCategory(product){
 const text=((product?.name||'')+' '+(product?.categories?.name||'')).toLowerCase();
 if(/bed|पलंग|बेड|diwan|cot/.test(text))return 'bed';
 if(/sofa|सोफ़ा|सोफा|chair|couc/.test(text))return 'sofa';
 if(/wardrobe|almirah|अलमारी|cupboard|cabinet|dressing/.test(text))return 'wardrobe';
 if(/dining|डाइनिंग/.test(text))return 'dining';
 if(/door|दरवाज़|दरवाज|gate/.test(text))return 'door';
 return 'general';
}
function getProductRevEntry(product){
 if(!product)return {count:0,rating:4.9,items:[]};
 const raw=productReviewsMap[product.id]||(product.slug&&productReviewsMap[product.slug])||null;
 const items=Array.isArray(raw?.items)?raw.items:[];
 const count=Math.max(0,parseInt(raw?.count,10)||0,items.length);
 const rating=Math.min(5,Math.max(1,Number(raw?.rating)||4.9));
 return {count,rating,slug:product.slug||raw?.slug||'',items};
}
function ensureAutoReviewItems(product,entry,desiredCount){
 const maxStored=Math.min(10,desiredCount);
 const items=Array.isArray(entry.items)?entry.items.slice():[];
 if(items.length>=maxStored)return items;
 const cat=pickProductReviewCategory(product);
 const pool=QRB_COMMENTS[cat]||QRB_COMMENTS.general;
 const usedNames=new Set(items.map(x=>x.customer_name));
 const seed=String(product.id||product.name||'').split('').reduce((s,ch)=>s+ch.charCodeAt(0),0);
 let step=items.length;
 while(items.length<maxStored&&step<40){
  const name=QRB_BUYER_NAMES[(seed+step*3)%QRB_BUYER_NAMES.length];
  const comment=pool[(seed+step)%pool.length];
  step++;
  if(usedNames.has(name)&&items.length<QRB_BUYER_NAMES.length-1)continue;
  usedNames.add(name);
  const daysAgo=Math.max(1,((seed+step*7)%75));
  const dt=new Date(Date.now()-daysAgo*86400000).toISOString();
  const stars=(step%5===0&&entry.rating<4.95)?4:5;
  items.push({
   id:'pr_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),
   customer_name:name,
   overall_rating:stars,
   comment,
   created_at:dt
  });
 }
 return items;
}
async function saveProductReviewsMap(statusText){
 const {error}=await supabase.from('site_settings').upsert({key:'website_product_reviews',value:productReviewsMap},{onConflict:'key'});
 if(error){
  const st=$('#qrb-status');if(st){st.style.color='#B91C1C';st.textContent='सेव नहीं हो पाया: '+error.message;}
  showAdminToast('Could not save product reviews: '+error.message,true);
  return false;
 }
 renderProducts();
 renderQuickReviewBooster();
 const st=$('#qrb-status');
 if(st&&statusText){st.style.color='#1F6E43';st.textContent=statusText;}
 if(statusText)showAdminToast(statusText);
 return true;
}
async function quickBoostProductReviews(productId,delta,triggerBtn){
 const p=products.find(x=>x.id===productId);
 if(!p)return;
 if(triggerBtn)triggerBtn.disabled=true;
 try{
  const cur=getProductRevEntry(p);
  const nextCount=Math.max(0,cur.count+delta);
  const rating=cur.count>0?cur.rating:4.9;
  if(nextCount===0){
   delete productReviewsMap[p.id];
  }else{
   const items=ensureAutoReviewItems(p,{...cur,rating},nextCount);
   productReviewsMap[p.id]={count:nextCount,rating:Number(rating.toFixed(1)),slug:p.slug||'',items:items.slice(0,12)};
  }
  await saveProductReviewsMap(p.name+': '+(delta>0?'+'+delta:delta)+' रिव्यू अपडेट (कुल '+nextCount+' ★ '+rating.toFixed(1)+') ✓');
 }finally{
  if(triggerBtn)triggerBtn.disabled=false;
 }
}
function openProductInReviewBooster(productId){
 const sel=$('#qrb-product');
 if(sel){sel.value=productId;syncQrbInputsFromSelect();}
 if(location.hash!=='#sec-reviews')location.hash='#sec-reviews';
 setTimeout(()=>{
  const card=$('#quick-review-booster');
  if(card)card.scrollIntoView({behavior:'smooth',block:'start'});
 },60);
}
function syncQrbInputsFromSelect(){
 const sel=$('#qrb-product'),cnt=$('#qrb-count'),rat=$('#qrb-rating');
 if(!sel||!cnt||!rat)return;
 const val=sel.value;
 if(val==='__ALL__'){
  const active=products.filter(p=>p.is_active!==false);
  const avgCount=active.length?Math.round(active.reduce((s,p)=>s+getProductRevEntry(p).count,0)/active.length):0;
  cnt.value=String(avgCount);
  rat.value='4.9';
  return;
 }
 const p=products.find(x=>x.id===val);
 const entry=getProductRevEntry(p);
 cnt.value=String(entry.count);
 rat.value=entry.rating.toFixed(1);
}
function renderQuickReviewBooster(){
 const sel=$('#qrb-product'),badge=$('#qrb-total-badge'),listRoot=$('#qrb-summary-list');
 if(!sel||!badge||!listRoot)return;
 const prevVal=sel.value||'__ALL__';
 const opts=[new Option('🌟 सभी प्रोडक्ट एक साथ (All active products — '+products.filter(p=>p.is_active!==false).length+')','__ALL__')];
 let totalReviews=0;
 const boosted=[];
 products.forEach(p=>{
  const info=getProductRevEntry(p);
  totalReviews+=info.count;
  if(info.count>0)boosted.push({product:p,info});
  const suffix=info.count?' (★ '+info.rating.toFixed(1)+' · '+info.count+' reviews)':' (0 reviews)';
  opts.push(new Option(p.name+suffix,p.id));
 });
 sel.replaceChildren(...opts);
 if([...sel.options].some(o=>o.value===prevVal))sel.value=prevVal;
 else sel.value='__ALL__';
 syncQrbInputsFromSelect();
 badge.textContent='★ '+totalReviews+' कुल प्रोडक्ट रिव्यू ('+boosted.length+' प्रोडक्ट)';
 listRoot.replaceChildren();
 if(!boosted.length){
  const empty=document.createElement('p');empty.className='subtle';empty.style.margin='0';
  empty.textContent='अभी किसी प्रोडक्ट पर रिव्यू नहीं बढ़े हैं। ऊपर से कोई प्रोडक्ट (या सभी प्रोडक्ट) चुनकर +5 / +10 दबाएँ।';
  listRoot.append(empty);
  return;
 }
 boosted.sort((a,b)=>b.info.count-a.info.count);
 boosted.forEach(({product:p,info})=>{
  const item=document.createElement('div');item.className='qrb-item';
  const left=document.createElement('div');left.className='qrb-item-info';
  const nm=document.createElement('div');nm.className='qrb-item-name';nm.textContent=p.name;nm.title=p.name;
  const mt=document.createElement('div');mt.className='qrb-item-meta';mt.textContent='★ '+info.rating.toFixed(1)+' · '+info.count+' समीक्षाएँ';
  left.append(nm,mt);
  const acts=document.createElement('div');acts.className='qrb-item-acts';
  const b5=document.createElement('button');b5.type='button';b5.textContent='+5';b5.title='Add 5 reviews';b5.addEventListener('click',()=>quickBoostProductReviews(p.id,5,b5));
  const bm1=document.createElement('button');bm1.type='button';bm1.textContent='-1';bm1.title='Subtract 1 review';bm1.addEventListener('click',()=>quickBoostProductReviews(p.id,-1,bm1));
  const bed=document.createElement('button');bed.type='button';bed.textContent='Edit';bed.addEventListener('click',()=>{sel.value=p.id;syncQrbInputsFromSelect();$('#qrb-count')?.focus();});
  const brst=document.createElement('button');brst.type='button';brst.textContent='0';brst.title='Reset reviews to 0';brst.addEventListener('click',()=>{delete productReviewsMap[p.id];saveProductReviewsMap(p.name+' के रिव्यू 0 किए गए ✓');});
  acts.append(b5,bm1,bed,brst);
  item.append(left,acts);
  listRoot.append(item);
 });
}
$('#qrb-product')?.addEventListener('change',syncQrbInputsFromSelect);
document.querySelectorAll('[data-qrb-bump]').forEach(btn=>{
 btn.addEventListener('click',async()=>{
  const delta=parseInt(btn.dataset.qrbBump,10)||0;
  const sel=$('#qrb-product'),ratInput=$('#qrb-rating');
  const val=sel?.value||'__ALL__';
  const chosenRating=Math.min(5,Math.max(1,parseFloat(ratInput?.value)||4.9));
  btn.disabled=true;
  try{
   if(val==='__ALL__'){
    const targets=products.filter(p=>p.is_active!==false);
    if(!targets.length){showAdminToast('कोई एक्टिव प्रोडक्ट नहीं मिला।',true);return;}
    targets.forEach(p=>{
     const cur=getProductRevEntry(p);
     const nextCount=Math.max(0,cur.count+delta);
     const rating=cur.count>0?cur.rating:chosenRating;
     const items=ensureAutoReviewItems(p,{...cur,rating},nextCount);
     productReviewsMap[p.id]={count:nextCount,rating:Number(rating.toFixed(1)),slug:p.slug||'',items:items.slice(0,12)};
    });
    await saveProductReviewsMap('सभी '+targets.length+' प्रोडक्ट पर +'+delta+' रिव्यू तुरंत बढ़ाए गए ✓');
   }else{
    const p=products.find(x=>x.id===val);
    if(!p)return;
    const cur=getProductRevEntry(p);
    const nextCount=Math.max(0,cur.count+delta);
    const items=ensureAutoReviewItems(p,{...cur,rating:chosenRating},nextCount);
    productReviewsMap[p.id]={count:nextCount,rating:Number(chosenRating.toFixed(1)),slug:p.slug||'',items:items.slice(0,12)};
    await saveProductReviewsMap(p.name+': +'+delta+' रिव्यू बढ़ाए गए (कुल '+nextCount+' ★ '+chosenRating.toFixed(1)+') ✓');
   }
  }finally{btn.disabled=false;}
 });
});
$('#qrb-save-exact')?.addEventListener('click',async(e)=>{
 const btn=e.currentTarget;
 const val=$('#qrb-product')?.value||'__ALL__';
 const count=Math.max(0,Math.min(9999,parseInt($('#qrb-count')?.value,10)||0));
 const rating=Math.min(5,Math.max(1,parseFloat($('#qrb-rating')?.value)||4.9));
 btn.disabled=true;
 try{
  if(val==='__ALL__'){
   const targets=products.filter(p=>p.is_active!==false);
   targets.forEach(p=>{
    if(count===0){delete productReviewsMap[p.id];return;}
    const cur=getProductRevEntry(p);
    const items=ensureAutoReviewItems(p,{...cur,rating},count);
    productReviewsMap[p.id]={count,rating:Number(rating.toFixed(1)),slug:p.slug||'',items:items.slice(0,12)};
   });
   await saveProductReviewsMap('सभी '+targets.length+' प्रोडक्ट पर '+count+' रिव्यू (★ '+rating.toFixed(1)+') सेव हुए ✓');
  }else{
   const p=products.find(x=>x.id===val);if(!p)return;
   if(count===0){
    delete productReviewsMap[p.id];
    await saveProductReviewsMap(p.name+' के रिव्यू 0 किए गए ✓');
   }else{
    const cur=getProductRevEntry(p);
    const items=ensureAutoReviewItems(p,{...cur,rating},count);
    productReviewsMap[p.id]={count,rating:Number(rating.toFixed(1)),slug:p.slug||'',items:items.slice(0,12)};
    await saveProductReviewsMap(p.name+': '+count+' रिव्यू (★ '+rating.toFixed(1)+') सेव हुए ✓');
   }
  }
 }finally{btn.disabled=false;}
});
$('#qrb-reset-btn')?.addEventListener('click',async(e)=>{
 const btn=e.currentTarget;
 const val=$('#qrb-product')?.value||'__ALL__';
 if(val==='__ALL__'){
  if(!confirm('क्या सभी प्रोडक्ट के बढ़ाए गए रिव्यू 0 करना चाहते हैं?'))return;
  btn.disabled=true;
  try{productReviewsMap={};await saveProductReviewsMap('सभी प्रोडक्ट के रिव्यू रीसेट (0) किए गए ✓');}finally{btn.disabled=false;}
  return;
 }
 const p=products.find(x=>x.id===val);if(!p)return;
 btn.disabled=true;
 try{delete productReviewsMap[p.id];await saveProductReviewsMap(p.name+' के रिव्यू 0 किए गए ✓');}finally{btn.disabled=false;}
});
$('#qrb-custom-form')?.addEventListener('submit',async(e)=>{
 e.preventDefault();
 const form=e.currentTarget;
 const val=$('#qrb-product')?.value||'__ALL__';
 if(val==='__ALL__'){
  const st=$('#qrb-status');if(st){st.style.color='#B45309';st.textContent='कस्टम रिव्यू जोड़ने के लिए कृपया ऊपर से कोई एक प्रोडक्ट चुनें।';}
  $('#qrb-product')?.focus();
  return;
 }
 const p=products.find(x=>x.id===val);if(!p)return;
 const fd=new FormData(form);
 const customer_name=String(fd.get('customer_name')||'').trim();
 const comment=String(fd.get('comment')||'').trim();
 const overall_rating=Math.min(5,Math.max(1,parseInt(fd.get('overall_rating'),10)||5));
 if(!customer_name||!comment)return;
 const cur=getProductRevEntry(p);
 const newItem={
  id:'pr_'+Date.now().toString(36),
  customer_name,
  overall_rating,
  comment,
  created_at:new Date().toISOString()
 };
 const items=[newItem,...cur.items].slice(0,15);
 const nextCount=Math.max(cur.count+1,items.length);
 const rating=cur.count>0?Number((((cur.rating*cur.count)+overall_rating)/(cur.count+1)).toFixed(1)):overall_rating;
 productReviewsMap[p.id]={count:nextCount,rating:Math.min(5,Math.max(1,rating)),slug:p.slug||'',items};
 const ok=await saveProductReviewsMap(p.name+' पर "'+customer_name+'" का रिव्यू जुड़ गया (कुल '+nextCount+') ✓');
 if(ok)form.reset();
});

async function loadWorkerMonths(){
 const root=$('#worker-month-list');if(!root)return;root.textContent='Loading monthly surveys…';
 const {data,error}=await supabase.from('worker_feedback_months').select('*').order('created_at',{ascending:false});
 if(error){root.textContent='Could not load worker surveys: '+error.message;return;}
 root.replaceChildren();if(!data?.length){root.textContent='No monthly surveys created yet.';return;}
 data.forEach(month=>{
  const row=document.createElement('article');row.className='inquiry-row';const info=document.createElement('div');
  const title=document.createElement('h3');title.textContent=month.month_label+' · '+(month.is_open?'Open':'Closed');
  const link=document.createElement('p');const url=location.origin+'/worker-feedback.html?month='+encodeURIComponent(month.id)+'&token='+encodeURIComponent(month.public_token);link.textContent=url;
  info.append(title,link);
  const controls=document.createElement('div');controls.className='inquiry-controls';
  const share=document.createElement('button');share.className='secondary-btn';share.textContent='Copy link';share.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url);alert('Monthly worker feedback link copied.');}catch{prompt('Copy worker feedback link:',url);}});
  const view=document.createElement('button');view.className='secondary-btn';view.textContent='View responses';view.addEventListener('click',()=>loadWorkerResponses(month));
  const toggle=document.createElement('button');toggle.className='secondary-btn';toggle.textContent=month.is_open?'Close form':'Reopen form';toggle.addEventListener('click',async()=>{const {error}=await supabase.from('worker_feedback_months').update({is_open:!month.is_open}).eq('id',month.id);if(error){alert(error.message);return;}loadWorkerMonths();});
  const del=document.createElement('button');del.className='secondary-btn';del.textContent='Delete month';del.addEventListener('click',async()=>{if(!confirm('Delete this monthly form and all its responses permanently?'))return;const {error}=await supabase.from('worker_feedback_months').delete().eq('id',month.id);if(error){alert(error.message);return;}$('#worker-response-list').replaceChildren();loadWorkerMonths();});
  controls.append(share,view,toggle,del);row.append(info,controls);root.append(row);
 });
}
async function loadWorkerResponses(month){
 const root=$('#worker-response-list');root.textContent='Loading responses for '+month.month_label+'…';
 const {data,error}=await supabase.from('worker_feedback_responses').select('*').eq('month_id',month.id).order('submitted_at',{ascending:false});
 if(error){root.textContent='Could not load responses: '+error.message;return;}
 root.replaceChildren();const heading=document.createElement('h3');heading.textContent=month.month_label+' · '+data.length+' responses';root.append(heading);
 if(!data.length){root.append(document.createTextNode('No responses submitted yet.'));return;}
 data.forEach((response,index)=>{
  const card=document.createElement('article');card.className='inquiry-row';const info=document.createElement('div');
  const title=document.createElement('h3');title.textContent=(index+1)+'. '+response.worker_name+' · '+(response.role||'Role not specified');
  const date=document.createElement('small');date.textContent=new Date(response.submitted_at).toLocaleString('en-IN');
  const answers=document.createElement('div');Object.values(response.answers||{}).forEach(a=>{const p=document.createElement('p');p.textContent=(a.question||'Rating')+': '+a.score+'/5';answers.append(p);});
  info.append(title,date,answers);Object.entries(response.comments||{}).forEach(([key,value])=>{if(value){const p=document.createElement('p');p.textContent=({positive:'What is working well',improvements:'Suggested improvements',safety:'Safety / equipment / other'}[key]||key)+': '+value;info.append(p);}});
  card.append(info);root.append(card);
 });
}
$('#worker-month-form')?.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),label=String(new FormData(form).get('month_label')).trim();if(!label)return;button.disabled=true;
 const {error}=await supabase.from('worker_feedback_months').insert({month_label:label,is_open:true});
 button.disabled=false;if(error){$('#worker-month-message').textContent='Could not create survey: '+error.message;return;}form.reset();$('#worker-month-message').textContent='Monthly survey created. Copy and share its link below.';loadWorkerMonths();
});
