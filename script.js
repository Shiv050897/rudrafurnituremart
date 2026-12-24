import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
import { renderProductDetailPage } from './pdp.js?v=8';
const supabase = createClient('https://txueuktoagvcidwdxjxe.supabase.co','sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI',{auth:{storageKey:'rfm-auth-customer',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
function safeUrl(raw,fallback='#'){
 const s=String(raw??'').trim();
 if(!s)return fallback;
 if(s.startsWith('#')||s.startsWith('/')&&!s.startsWith('//'))return s;
 if(/^(https?:\/\/|tel:|mailto:)/i.test(s))return s;
 return fallback;
}
let SHOP_REVIEWS=[];let shopReviewsLoaded=false;let PRODUCT_REVIEWS={};let PRODUCT_MERCH={};
// Rudra Furniture Mart — Phase 1 product catalogue
// Replace temporary photo URLs with your own uploaded files when ready.
// Prices are not shown on the website; every product offers Call (दाम पूछें) and WhatsApp.
// Labels are Hindi-first for customers who don't read English.

const DEFAULT_ROOMS = [
 {key:'Living',name:'Living room',hi:'बैठक / ड्राइंग रूम',tab_hi:'बैठक',hiItems:'सोफ़ा, सेंटर टेबल, टीवी यूनिट',items:'Sofas, centre tables, TV units',image:'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=900&auto=format&fit=crop&q=80'},
 {key:'Bedroom',name:'Bedroom',hi:'बेडरूम',tab_hi:'बेडरूम',hiItems:'पलंग, अलमारी, ड्रेसिंग टेबल',items:'Beds, wardrobes, dressers',image:'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80'},
 {key:'Dining',name:'Dining',hi:'डाइनिंग',tab_hi:'डाइनिंग',hiItems:'4, 6 और 8 कुर्सी वाले सेट',items:'4, 6 and 8-seater sets',image:'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=900&auto=format&fit=crop&q=80'},
 {key:'Office',name:'Office',hi:'ऑफिस',tab_hi:'ऑफिस',hiItems:'मेज़, कुर्सी, रैक',items:'Desks, chairs, storage',image:'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80'},
 {key:'Kids',name:'Kids room',hi:'बच्चों का कमरा',tab_hi:'बच्चों का',hiItems:'सिंगल बेड, पढ़ाई की टेबल, अलमारी',items:'Single beds, study tables, almirahs',image:'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80'},
 {key:'Doors',name:'Doors & woodwork',hi:'दरवाज़े व लकड़ी का काम',tab_hi:'दरवाज़े',hiItems:'मेन गेट, कमरों के दरवाज़े, नक्काशी',items:'Main doors, room doors, custom work',image:'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=900&auto=format&fit=crop&q=80'}
];
let ROOMS = DEFAULT_ROOMS.map(r=>({...r}));

// Temporary professional photos are used initially. Replace image URLs with
// real shop photos from images/products when those photographs are uploaded.
// price: null displays a quote request; a confirmed number displays INR pricing.
const PRODUCTS = [
 {name:'L-shape corner sofa',room:'Living',detail:'Customisable fabric, size and finish',material:'Wood frame · upholstery options',price:null,image:'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=1000&auto=format&fit=crop&q=85',badge:'Customisable'},
 {name:'Classic 3+1+1 sofa set',room:'Living',detail:'A welcoming set for family living spaces',material:'Wood frame · fabric options',price:null,image:'https://images.unsplash.com/photo-1550254478-ead40cc54513?w=1000&auto=format&fit=crop&q=85',badge:'Popular'},
 {name:'Wooden centre table',room:'Living',detail:'A practical centrepiece for your living room',material:'Wood · finish options',price:null,image:'https://images.unsplash.com/photo-1499933374294-4584851497cc?w=1000&auto=format&fit=crop&q=85'},
 {name:'King size wooden bed',room:'Bedroom',detail:'Made to suit your room and preferred finish',material:'Wood · size options',price:null,image:'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85',badge:'Made to order'},
 {name:'Bed with storage',room:'Bedroom',detail:'Storage configuration can be discussed',material:'Wood · storage options',price:null,image:'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1000&auto=format&fit=crop&q=85'},
 {name:'Wooden wardrobe',room:'Bedroom',detail:'Choose dimensions and internal layout',material:'Wood · custom dimensions',price:null,image:'https://images.unsplash.com/photo-1631679706909-1844bbd07221?w=1000&auto=format&fit=crop&q=85'},
 {name:'6-seater dining set',room:'Dining',detail:'Dining table with matching chairs',material:'Wood · finish options',price:null,image:'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=1000&auto=format&fit=crop&q=85',badge:'Family favourite'},
 {name:'Wooden dining table',room:'Dining',detail:'Ask about 4, 6 and 8-seater sizes',material:'Wood · made to measure',price:null,image:'https://images.unsplash.com/photo-1604578762246-41134e37f9cc?w=1000&auto=format&fit=crop&q=85'},
 {name:'Office desk',room:'Office',detail:'Work desk with practical storage options',material:'Wood · size options',price:null,image:'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=85'},
 {name:'Office chair',room:'Office',detail:'Ask us about available styles and finishes',material:'Multiple styles',price:null,image:'https://images.unsplash.com/photo-1503602642458-232111445657?w=1000&auto=format&fit=crop&q=85'},
 {name:'Kids single bed',room:'Kids',detail:'Made to fit your child’s room',material:'Wood · custom dimensions',price:null,image:'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85'},
 {name:'Custom wooden door',room:'Doors',detail:'Discuss design, dimensions and carving',material:'Wood · design to order',price:null,image:'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=1000&auto=format&fit=crop&q=85',badge:'Custom work'}
];


const DEMO_PRODUCT_IMAGES = {
 'l-shape-corner-sofa':'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=1000&auto=format&fit=crop&q=85',
 'classic-3-1-1-sofa-set':'https://images.unsplash.com/photo-1550254478-ead40cc54513?w=1000&auto=format&fit=crop&q=85',
 'wooden-centre-table':'https://images.unsplash.com/photo-1499933374294-4584851497cc?w=1000&auto=format&fit=crop&q=85',
 'king-size-wooden-bed':'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85',
 'bed-with-storage':'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1000&auto=format&fit=crop&q=85',
 'wooden-wardrobe':'https://images.unsplash.com/photo-1631679706909-1844bbd07221?w=1000&auto=format&fit=crop&q=85',
 '6-seater-dining-set':'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=1000&auto=format&fit=crop&q=85',
 'wooden-dining-table':'https://images.unsplash.com/photo-1604578762246-41134e37f9cc?w=1000&auto=format&fit=crop&q=85',
 'office-desk':'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=85',
 'office-chair':'https://images.unsplash.com/photo-1503602642458-232111445657?w=1000&auto=format&fit=crop&q=85',
 'kids-single-bed':'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85',
 'custom-wooden-door':'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=1000&auto=format&fit=crop&q=85',
 'outdoor-4-seater-patio-set':'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1000&auto=format&fit=crop&q=85',
 'garden-bench':'https://images.unsplash.com/photo-1598300056393-4aac492f4344?w=1000&auto=format&fit=crop&q=85',
 'outdoor-lounge-chair':'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1000&auto=format&fit=crop&q=85',
 'balcony-bistro-set':'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?w=1000&auto=format&fit=crop&q=85',
 'wooden-garden-swing':'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1000&auto=format&fit=crop&q=85',
 'outdoor-coffee-table':'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1000&auto=format&fit=crop&q=85',
 'kids-bunk-bed':'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85',
 'kids-study-table-chair':'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=85',
 'kids-wardrobe':'https://images.unsplash.com/photo-1631679706909-1844bbd07221?w=1000&auto=format&fit=crop&q=85',
 'kids-bookshelf':'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=1000&auto=format&fit=crop&q=85',
 'toy-storage-cabinet':'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1000&auto=format&fit=crop&q=85'
};

let TABS=['All',...ROOMS.map(room=>room.key)];
let activeRoom='All',activeSpace='all',searchTerm='',sortMode='featured';
let PRODUCT_ORDER=[];
let PRODUCT_THUMBNAILS={};

// ---- Hindi labels ----
const SHOP_PHONE='+919451713626',SHOP_WA='919451713626';
// Two ways to use the same site (admin sets them in the admin portal → Shop & catalogue):
//  shop      — online customers: price + add to cart (products set to "Add to cart" with a fixed price)
//  catalogue — /catalogue/ link for showing designs in the showroom: pictures only, no prices, no cart
const STORE={home_mode:'shop',show_prices:true,cart_enabled:true,catalogue_enabled:true};
const VIEW_CATALOGUE=new URLSearchParams(location.search).get('view')==='catalogue';
const isCatalogue=()=>(VIEW_CATALOGUE&&STORE.catalogue_enabled!==false)||STORE.home_mode==='catalogue';
const showPrices=()=>!isCatalogue()&&STORE.show_prices!==false;
const cartOn=()=>!isCatalogue()&&STORE.cart_enabled!==false;
async function loadStorefront(){
 try{const {data}=await supabase.from('site_settings').select('value').eq('key','storefront').maybeSingle();
  let v=data?.value;if(typeof v==='string'){try{v=JSON.parse(v);}catch{v=null;}}if(v&&typeof v==='object')Object.assign(STORE,v);}catch(e){}
 document.documentElement.classList.toggle('is-catalogue',isCatalogue());
 const po=document.getElementById('pay-online-opt');if(po)po.hidden=!cartOn();
}
const ROOM_HI={All:'सभी',Living:'बैठक',Bedroom:'बेडरूम',Dining:'डाइनिंग',Office:'ऑफिस',Kids:'बच्चों का',Doors:'दरवाज़े'};
const ROOM_EN={All:'All',Living:'Living',Bedroom:'Bedroom',Dining:'Dining',Office:'Office',Kids:'Kids',Doors:'Doors'};
// Hindi name for a product type, picked from words in its English name.
const TYPE_HI=[[/bunk/,'बंक बेड (दो मंज़िला पलंग)'],[/sofa|couch/,'सोफ़ा'],[/mattress/,'गद्दा'],[/bed|cot|palang/,'पलंग / बेड'],[/wardrobe|almirah|almari/,'अलमारी'],[/dining/,'डाइनिंग सेट'],[/dressing|dresser/,'ड्रेसिंग टेबल'],[/study/,'पढ़ाई की टेबल'],[/desk/,'ऑफिस मेज़'],[/centre table|center table|coffee table/,'सेंटर टेबल'],[/tv/,'टीवी यूनिट'],[/table/,'मेज़ / टेबल'],[/chair/,'कुर्सी'],[/door/,'लकड़ी का दरवाज़ा'],[/swing|jhula/,'झूला'],[/bench/,'बेंच'],[/book|shelf|rack/,'रैक / शेल्फ़'],[/cabinet|storage/,'कैबिनेट'],[/patio|bistro|garden|outdoor/,'बगीचे का फ़र्नीचर']];
function hindiType(product){const n=(product.name+' '+(product.category||'')).toLowerCase();for(const [re,hi] of TYPE_HI)if(re.test(n))return hi;return 'फ़र्नीचर';}
const BADGE_HI={Bestseller:'सबसे ज़्यादा बिका',Featured:'ख़ास पसंद',Customisable:'मनचाहा साइज़',Popular:'लोकप्रिय','Made to order':'ऑर्डर पर बनता है','Family favourite':'परिवार की पसंद','Custom work':'कस्टम काम'};
function waLink(text){return 'https://wa.me/'+SHOP_WA+'?text='+encodeURIComponent(text);}
function productPageHref(product){return '/product.html?product='+encodeURIComponent(product.slug||product.id||product.name)+(isCatalogue()?'&view=catalogue':'');}
function productUrl(product){return 'https://rudrafurnituremart.com'+productPageHref(product);}
function productWaText(product){return 'नमस्ते Rudra Furniture Mart 🙏\nमुझे इस सामान का दाम और जानकारी चाहिए:\n'+hindiType(product)+' — '+product.name+(product.slug||product.id?'\n'+productUrl(product):'');}
const DEFAULT_WA_TEXT='नमस्ते Rudra Furniture Mart 🙏 मुझे फ़र्नीचर के बारे में जानकारी चाहिए।';
function initWhatsAppLinks(){document.querySelectorAll('[data-wa]').forEach(a=>{a.href=waLink(a.dataset.waText||DEFAULT_WA_TEXT);});}

function el(tag,attrs={},children=[]){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
  if(key==='class')node.className=value;
  else if(key==='text')node.textContent=value;
  else if(key.startsWith('on'))node.addEventListener(key.slice(2),value);
  else node.setAttribute(key,value);
 }
 for(const child of [].concat(children))if(child)node.append(child);
 return node;
}
function photo(image,alt,className=''){
 const wrap=el('div',{class:className});
 const fallback=()=>{wrap.replaceChildren();wrap.classList.add('photo-fallback');wrap.append(el('span',{class:'photo-fallback__mark',text:'R'}),el('span',{class:'photo-fallback__text',text:'Rudra Furniture Mart'}));};
 if(image){const img=el('img',{src:image,alt,loading:'lazy'});img.addEventListener('error',fallback,{once:true});wrap.append(img);}
 else fallback();
 return wrap;
}
let bannerActive=0,bannerTimer=null,bannerControlsBound=false;
function parseSiteSetting(val){
 if(val==null)return null;
 if(typeof val==='string'){try{const parsed=JSON.parse(val);return parsed;}catch{return val;}}
 return val;
}
function detectBannerMediaType(s){
 if(s?.media_type==='video'||s?.media_type==='gif'||s?.media_type==='image')return s.media_type;
 const u=String(s?.image||'').trim();
 if(/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(u))return 'video';
 if(/\.gif(\?|#|$)/i.test(u))return 'gif';
 return 'image';
}
function initLaunchBanner(){
 const slides=[...document.querySelectorAll('.launch-slide')],dots=[...document.querySelectorAll('#launch-dots button')];
 if(!slides.length)return;
 if(bannerTimer){clearInterval(bannerTimer);bannerTimer=null;}
 bannerActive=0;
 const show=index=>{
  const curSlides=[...document.querySelectorAll('.launch-slide')],curDots=[...document.querySelectorAll('#launch-dots button')];
  if(!curSlides.length)return;
  bannerActive=(index+curSlides.length)%curSlides.length;
  curSlides.forEach((slide,i)=>{
   const on=i===bannerActive;
   slide.classList.toggle('is-active',on);
   slide.setAttribute('aria-hidden',String(!on));
   const vid=slide.querySelector('video');
   if(vid){
    if(on){vid.play().catch(()=>{});}
    else{vid.pause();}
   }
  });
  curDots.forEach((dot,i)=>{dot.classList.toggle('is-active',i===bannerActive);dot.setAttribute('aria-pressed',String(i===bannerActive));});
  const counter=document.getElementById('launch-counter');
  if(counter)counter.textContent=String(bannerActive+1).padStart(2,'0')+' / '+String(curSlides.length).padStart(2,'0');
 };
 const restart=()=>{if(bannerTimer)clearInterval(bannerTimer);if(document.querySelectorAll('.launch-slide').length>1)bannerTimer=setInterval(()=>show(bannerActive+1),7500);};
 if(!bannerControlsBound){
  bannerControlsBound=true;
  document.getElementById('launch-prev')?.addEventListener('click',()=>{show(bannerActive-1);restart();});
  document.getElementById('launch-next')?.addEventListener('click',()=>{show(bannerActive+1);restart();});
  const banner=document.querySelector('.launch-banner');
  banner?.addEventListener('mouseenter',()=>{if(bannerTimer)clearInterval(bannerTimer);});
  banner?.addEventListener('mouseleave',restart);
 }
 dots.forEach((dot,i)=>dot.addEventListener('click',()=>{show(i);restart();}));
 document.querySelectorAll('#launch-slides [data-room-link]').forEach(link=>link.addEventListener('click',()=>{const room=link.dataset.roomLink;if(room==='All'||ROOMS.some(x=>x.key===room))setRoom(room);}));
 const controls=document.querySelector('.launch-banner__controls');
 if(controls)controls.hidden=slides.length<=1;
 show(0);restart();
}
function renderLaunchBanner(list){
 const slidesRoot=document.getElementById('launch-slides'),dotsRoot=document.getElementById('launch-dots');
 if(!slidesRoot||!dotsRoot||!Array.isArray(list)||!list.length)return;
 const clean=list.filter(s=>s&&typeof s.image==='string'&&s.image.trim());
 if(!clean.length)return;
 slidesRoot.replaceChildren(...clean.map((s,i)=>{
  const mType=detectBannerMediaType(s);
  const children=[];
  if(mType==='video'){
   const vid=document.createElement('video');
   vid.className='launch-slide__video';
   vid.src=s.image.trim();
   vid.autoplay=i===0;
   vid.muted=true;
   vid.defaultMuted=true;
   vid.loop=true;
   vid.playsInline=true;
   vid.setAttribute('muted','');
   vid.setAttribute('playsinline','');
   vid.setAttribute('preload',i===0?'auto':'metadata');
   if(s.alt||s.title)vid.setAttribute('aria-label',s.alt||s.title);
   const muteBtn=el('button',{class:'launch-slide__mute',type:'button','aria-label':'आवाज़ चालू/बंद करें',text:'🔇'});
   muteBtn.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    vid.muted=!vid.muted;
    muteBtn.textContent=vid.muted?'🔇':'🔊';
    if(!vid.muted){vid.play().catch(()=>{});if(bannerTimer){clearInterval(bannerTimer);bannerTimer=null;}}
   });
   children.push(vid,muteBtn);
  }else{
   const img=el('img',{src:s.image.trim(),alt:s.alt||s.title||'Rudra Furniture Mart'});
   if(i===0)img.setAttribute('fetchpriority','high');else img.setAttribute('loading','lazy');
   children.push(img);
  }
  const copyChildren=[];
  if(s.tag)copyChildren.push(el('span',{class:'tag',text:s.tag}));
  if(s.title)copyChildren.push(el('h2',{text:s.title}));
  if(s.subtitle)copyChildren.push(el('p',{class:'wf-slide-sub',text:s.subtitle}));
  if(s.link_text!==''&&s.room!==false){
   const roomKey=s.room||'All';
   copyChildren.push(el('a',{class:'launch-slide__link wf-slide-btn',href:'#products','data-room-link':roomKey,text:s.link_text||'फ़र्नीचर देखें →'}));
  }
  children.push(el('div',{class:'launch-slide__shade wf-slide-shade'}),el('div',{class:'launch-slide__copy wf-slide-copy'},copyChildren));
  const cls='launch-slide'+(i===0?' is-active':'')+(mType==='gif'?' is-gif':'')+(mType==='video'?' is-video':'');
  return el('article',{class:cls,'data-slide':String(i)},children);
 }));
 dotsRoot.replaceChildren(...clean.map((_,i)=>el('button',{class:i===0?'is-active':'',type:'button','aria-label':'स्लाइड '+(i+1)})));
 initLaunchBanner();
 const og=document.querySelector('meta[property="og:image"]');
 const firstImg=clean.find(s=>detectBannerMediaType(s)!=='video');
 if(og&&firstImg?.image)og.setAttribute('content',firstImg.image);
}
function rebuildRoomsState(rawRooms){
 let next=[];
 if(Array.isArray(rawRooms)&&rawRooms.length){
  next=rawRooms.filter(r=>r&&r.visible!==false&&(r.key||r.hi||r.en)).map(r=>{
   const def=DEFAULT_ROOMS.find(d=>d.key===r.key);
   const key=String(r.key||r.en||r.hi).trim();
   return {
    key,
    name:String(r.en||def?.name||key).trim(),
    hi:String(r.hi||def?.hi||key).trim(),
    tab_hi:String(r.tab_hi||def?.tab_hi||r.hi||key).trim(),
    hiItems:String(r.hiItems??def?.hiItems??'').trim(),
    image:String(r.image||def?.image||DEFAULT_ROOMS[0].image).trim(),
    category_id:r.category_id||null
   };
  });
 }else if(rawRooms&&typeof rawRooms==='object'&&!Array.isArray(rawRooms)){
  next=DEFAULT_ROOMS.map(d=>{
   const ov=rawRooms[d.key]||{};
   if(ov.visible===false)return null;
   return {
    ...d,
    image:(typeof ov.image==='string'&&ov.image.trim())?ov.image.trim():d.image,
    hi:(typeof ov.hi==='string'&&ov.hi.trim())?ov.hi.trim():d.hi,
    tab_hi:(typeof ov.tab_hi==='string'&&ov.tab_hi.trim())?ov.tab_hi.trim():d.tab_hi,
    hiItems:(typeof ov.hiItems==='string'&&ov.hiItems.trim())?ov.hiItems.trim():d.hiItems
   };
  }).filter(Boolean);
 }
 if(!next.length)return;
 ROOMS=next;
 TABS=['All',...ROOMS.map(r=>r.key)];
 Object.keys(ROOM_HI).forEach(k=>{if(k!=='All')delete ROOM_HI[k];});
 Object.keys(ROOM_EN).forEach(k=>{if(k!=='All')delete ROOM_EN[k];});
 ROOMS.forEach(r=>{ROOM_HI[r.key]=r.tab_hi||r.hi||r.key;ROOM_EN[r.key]=r.name||r.key;});
 if(activeRoom!=='All'&&!ROOMS.some(r=>r.key===activeRoom))activeRoom='All';
 remapProductRooms();
 renderRooms();
 renderTabs();
 renderProducts();
}
function applyNavMenu(list){
 if(!Array.isArray(list)||!list.length)return;
 const normalized=list.filter(x=>x&&x.label&&x.href&&String(x.href).trim().toLowerCase()!=='#customer-reviews');
 const hasOrderBill=normalized.some(x=>/order-bill\.html/i.test(String(x.href||'')));
 const hasRefer=normalized.some(x=>/\/refer\.html/i.test(String(x.href||'')));
 const visible=normalized.filter(x=>x.visible!==false);
 if(!hasOrderBill)visible.push({label:'मेरा ऑर्डर / बिल',href:'/order-bill.html#phone-search',visible:true,new_tab:false});
 if(!hasRefer)visible.push({label:'🤝 रेफ़र करें',href:'/refer.html',visible:true,new_tab:false});
 if(!visible.length)return;
 const nav=document.getElementById('primary-navigation');
 if(nav){
  const mobileExtras=[...nav.querySelectorAll('.nav__mobile-only, .wf-nav-account')];
  const links=visible.map(item=>{
   const a=el('a',{href:safeUrl(item.href,'#products'),text:item.label});
   if(item.new_tab){a.target='_blank';a.rel='noopener';}
   a.addEventListener('click',()=>{
    nav.classList.remove('is-open');
    const tg=document.getElementById('mobile-menu-toggle');
    if(tg){tg.setAttribute('aria-expanded','false');const ic=tg.querySelector('.mobile-menu-icon'),lb=tg.querySelector('.mobile-menu-label');if(ic)ic.textContent='☰';if(lb)lb.textContent='मेनू';}
   });
   return a;
  });
  nav.replaceChildren(...links,...mobileExtras);
 }
 const footerNav=document.querySelector('.footer__nav');
 if(footerNav){
  const visibleHrefs=new Set(visible.map(x=>String(x.href||'').trim().toLowerCase()));
  const keep=[...footerNav.querySelectorAll('a')].filter(a=>{
   const h=String(a.getAttribute('href')||'').trim();
   if(visibleHrefs.has(h.toLowerCase()))return false;
   return a.hasAttribute('data-quick-pay')||a.hasAttribute('data-open-account')||/^\/(order-bill|refer|feedback)/.test(h);
  });
  const links=visible.map(item=>{
   const a=el('a',{href:safeUrl(item.href,'#products'),text:item.label});
   if(item.new_tab){a.target='_blank';a.rel='noopener';}
   return a;
  });
  footerNav.replaceChildren(...links,...keep);
 }
}
function buildCustomSectionElement(sec){
 const theme=['cream','warm','dark','highlight'].includes(sec.theme)?sec.theme:'warm';
 const hasMedia=Boolean(sec.media_url&&sec.media_url.trim());
 const layout=hasMedia&&['media-right','media-left'].includes(sec.layout)?sec.layout:'center';
 const mType=detectBannerMediaType({image:sec.media_url,media_type:sec.media_type});
 const copyChildren=[];
 if(sec.kicker)copyChildren.push(el('span',{class:'cms-sec__kicker',text:sec.kicker}));
 if(sec.title)copyChildren.push(el('h2',{class:'cms-sec__title',text:sec.title}));
 if(sec.body){
  String(sec.body).split(/\r?\n+/).map(l=>l.trim()).filter(Boolean).forEach(line=>{
   copyChildren.push(el('p',{class:'cms-sec__body',text:line}));
  });
 }
 if(sec.cta_text&&sec.cta_href){
  const safeHref=safeUrl(sec.cta_href,'#products');
  const isExt=/^https?:\/\//i.test(safeHref);
  const btnCls=theme==='dark'?'btn btn--gold btn--lg':'btn btn--royal btn--lg';
  const attrs={class:btnCls,href:safeHref,text:sec.cta_text};
  if(isExt){attrs.target='_blank';attrs.rel='noopener';}
  copyChildren.push(el('div',{class:'cms-sec__cta'},[el('a',attrs)]));
 }
 const innerChildren=[el('div',{class:'cms-sec__copy'},copyChildren)];
 if(hasMedia){
  let mediaNode;
  if(mType==='video'){
   mediaNode=document.createElement('video');
   mediaNode.src=sec.media_url.trim();
   mediaNode.autoplay=true;mediaNode.muted=true;mediaNode.defaultMuted=true;mediaNode.loop=true;mediaNode.playsInline=true;mediaNode.controls=true;
   mediaNode.setAttribute('muted','');mediaNode.setAttribute('playsinline','');
  }else{
   mediaNode=el('img',{src:sec.media_url.trim(),alt:sec.title||'Rudra Furniture Mart',loading:'lazy'});
  }
  const mediaBox=el('div',{class:'cms-sec__media'},[mediaNode]);
  if(layout==='media-left')innerChildren.unshift(mediaBox);
  else innerChildren.push(mediaBox);
 }
 const card=el('div',{class:'container cms-sec__inner cms-sec__inner--'+layout},innerChildren);
 return el('section',{id:sec.id,'data-section-id':sec.id,'data-custom-section':'1',class:'cms-sec cms-sec--'+theme},[card]);
}
function applyWebsiteSections(list){
 if(!Array.isArray(list)||!list.length)return;
 const main=document.getElementById('site-main')||document.querySelector('main');
 if(!main)return;
 main.querySelectorAll('[data-custom-section="1"]').forEach(n=>n.remove());
 const builtins=new Map([...main.querySelectorAll(':scope > [data-section-id]')].map(node=>[node.dataset.sectionId,node]));
 const appended=new Set();
 list.forEach(sec=>{
  if(!sec||!sec.id)return;
  if(sec.type==='builtin'){
   const node=builtins.get(sec.id);
   if(!node)return;
   appended.add(sec.id);
   node.hidden=sec.visible===false;
   if(sec.custom_kicker){
    const k=node.querySelector('.section__kicker, .eyebrow');
    if(k)k.textContent=sec.custom_kicker;
   }
   if(sec.custom_title){
    const h=node.querySelector('.section__title-styled, h2');
    if(h)h.textContent=sec.custom_title;
   }
   main.append(node);
  }else if(sec.type==='custom'&&sec.visible!==false){
   main.append(buildCustomSectionElement(sec));
  }
 });
 builtins.forEach((node,id)=>{if(!appended.has(id))main.append(node);});
}
function resolveProductRoom(categoryName,categoryId){
 if(categoryId){
  const byId=ROOMS.find(r=>r.category_id&&r.category_id===categoryId);
  if(byId)return byId.key;
 }
 const n=(categoryName||'').trim().toLowerCase();
 if(n){
  const direct=ROOMS.find(r=>[r.key,r.name,r.hi,r.tab_hi].some(v=>v&&v.toLowerCase()===n));
  if(direct)return direct.key;
  const partial=ROOMS.find(r=>[r.key,r.name].some(v=>v&&v.length>=3&&n.includes(v.toLowerCase())));
  if(partial)return partial.key;
 }
 if(/kid|child/.test(n))return 'Kids';
 if(/sofa|chair|living/.test(n))return 'Living';
 if(/bed|wardrobe/.test(n))return 'Bedroom';
 if(/dining|table/.test(n))return 'Dining';
 if(/office/.test(n))return 'Office';
 if(/door/.test(n))return 'Doors';
 if(/outdoor|garden|patio|balcony/.test(n))return 'Living';
 return 'All';
}
function remapProductRooms(){
 PRODUCTS.forEach(p=>{
  if(p.category||p.category_id)p.room=resolveProductRoom(p.category,p.category_id);
 });
}
function applyProductOrder(){
 if(!Array.isArray(PRODUCT_ORDER)||!PRODUCT_ORDER.length)return;
 const rank=new Map(PRODUCT_ORDER.map((id,i)=>[id,i]));
 PRODUCTS.sort((a,b)=>(rank.has(a.id)?rank.get(a.id):999999)-(rank.has(b.id)?rank.get(b.id):999999));
}
function getProductReviewData(product){
 if(!product||!PRODUCT_REVIEWS||typeof PRODUCT_REVIEWS!=='object')return null;
 return (product.id&&PRODUCT_REVIEWS[product.id])
  ||(product.slug&&PRODUCT_REVIEWS[product.slug])
  ||Object.values(PRODUCT_REVIEWS).find(entry=>entry&&product.slug&&entry.slug===product.slug)
  ||null;
}
function getProductThumbData(product){
 if(!product||!PRODUCT_THUMBNAILS||typeof PRODUCT_THUMBNAILS!=='object')return null;
 return (product.id&&PRODUCT_THUMBNAILS[product.id])
  ||(product.slug&&PRODUCT_THUMBNAILS[product.slug])
  ||Object.values(PRODUCT_THUMBNAILS).find(entry=>entry&&product.slug&&entry.slug===product.slug)
  ||null;
}
// Showroom stock (manager app → Inventory → Showroom) decides Out of stock / Last one automatically.
function stockFromQty(product){if(!product||product.stock_qty==null)return null;return product.stock_qty<=0?'out_of_stock':product.stock_qty===1?'last_one':'in_stock';}
function getProductMerchData(product){
 const auto=stockFromQty(product);
 if(!product||!PRODUCT_MERCH||typeof PRODUCT_MERCH!=='object')return {offer_text:'',stock_status:auto||'in_stock'};
 const raw=(product.id&&PRODUCT_MERCH[product.id])
  ||(product.slug&&PRODUCT_MERCH[product.slug])
  ||Object.values(PRODUCT_MERCH).find(entry=>entry&&product.slug&&entry.slug===product.slug)
  ||null;
 const st=raw?.stock_status;
 return {
  offer_text:String(raw?.offer_text||'').trim(),
  stock_status:auto||((st==='out_of_stock'||st==='last_one')?st:'in_stock')
 };
}
async function loadWebsiteMedia(){
 try{
  const {data,error}=await supabase.from('site_settings').select('key,value').in('key',['website_banners','website_rooms','website_nav_menu','website_product_order','website_sections','website_product_reviews','website_product_thumbnails','website_product_merch','website_announcement','website_promo_strip']);
  if(error||!data?.length)return;
  const map=Object.fromEntries(data.map(x=>[x.key,parseSiteSetting(x.value)]));
  if(map.website_announcement&&typeof map.website_announcement==='object'){
   applyAnnouncementBar(map.website_announcement);
  }
  if(map.website_promo_strip&&typeof map.website_promo_strip==='object'){
   applyPromoStrip(map.website_promo_strip);
  }
  if(Array.isArray(map.website_banners)&&map.website_banners.length){
   renderLaunchBanner(map.website_banners);
  }
  if(map.website_rooms){
   rebuildRoomsState(map.website_rooms);
  }
  if(Array.isArray(map.website_nav_menu)&&map.website_nav_menu.length){
   applyNavMenu(map.website_nav_menu);
  }
  if(map.website_product_thumbnails&&typeof map.website_product_thumbnails==='object'&&!Array.isArray(map.website_product_thumbnails)){
   PRODUCT_THUMBNAILS=map.website_product_thumbnails;
   renderProducts();
  }
  if(map.website_product_merch&&typeof map.website_product_merch==='object'&&!Array.isArray(map.website_product_merch)){
   PRODUCT_MERCH=map.website_product_merch;
   renderProducts();
  }
  if(map.website_product_reviews&&typeof map.website_product_reviews==='object'&&!Array.isArray(map.website_product_reviews)){
   PRODUCT_REVIEWS=map.website_product_reviews;
   renderProducts();
   renderHomepageReviewsDisplay();
  }
  if(Array.isArray(map.website_product_order)&&map.website_product_order.length){
   PRODUCT_ORDER=map.website_product_order;
   applyProductOrder();
   renderProducts();
  }
  if(Array.isArray(map.website_sections)&&map.website_sections.length){
   applyWebsiteSections(map.website_sections);
  }
 }catch(err){console.warn('Could not load custom website settings; using defaults.',err);}
}
function arrow(){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('aria-hidden','true');svg.setAttribute('width','22');svg.setAttribute('height','22');svg.setAttribute('viewBox','0 0 24 24');
 svg.innerHTML='<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="#2F5D46" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
 return svg;
}
function renderCategoryBar(){
 const bar=document.getElementById('wf-cat-links');
 if(!bar)return;
 const items=[{key:'All',label:'सभी'},...ROOMS.map(room=>({key:room.key,label:room.tab_hi||room.hi||room.name}))];
 bar.replaceChildren(...items.map(item=>el('button',{
  type:'button',
  class:'wf-cat-link'+(activeRoom===item.key?' is-active':''),
  text:item.label,
  onclick:()=>{
   setRoom(item.key);
   document.getElementById('products')?.scrollIntoView({behavior:'smooth'});
  }
 })));
}
function renderRooms(){
 const root=document.getElementById('rooms');
 root.replaceChildren(...ROOMS.map(room=>el('button',{type:'button',class:'room','aria-label':room.hi+' ('+room.name+') का फ़र्नीचर देखें',onclick:()=>{
  setRoom(room.key);document.getElementById('products').scrollIntoView({behavior:'smooth'});
 }},[photo(room.image,room.hi,'room__photo'),el('span',{class:'room__shade','aria-hidden':'true'}),el('span',{class:'room__body'},[
  el('span',{class:'room__meta'},[el('span',{class:'room__name',text:room.hi}),el('span',{class:'room__items',text:room.hiItems})]),el('span',{class:'room__go','aria-hidden':'true',text:'→'})
 ])])));
 renderCategoryBar();
}
function renderTabs(){
 // Keep only ONE category filter bar (in the header); show active chip near products only when filtered.
 const chipWrap=document.getElementById('active-room-chip-wrap');
 const chip=document.getElementById('active-room-chip');
 if(chipWrap&&chip){
  if(activeRoom&&activeRoom!=='All'){
   chipWrap.hidden=false;
   chip.textContent='श्रेणी: '+(ROOM_HI[activeRoom]||activeRoom);
  }else{
   chipWrap.hidden=true;
   chip.textContent='';
  }
 }
 const root=document.getElementById('tabs');
 if(root)root.replaceChildren(...TABS.map(key=>el('button',{type:'button',class:'tab','aria-pressed':String(key===activeRoom),onclick:()=>setRoom(key)},[ROOM_HI[key]||key])));
 renderCategoryBar();
}
function formatPrice(price){
 if(price==null)return 'Request a quote';
 return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(price);
}
// Prices are never shown on the website: customers call or WhatsApp to ask.
function displayProductPrice(){return 'दाम के लिए कॉल या WhatsApp करें';}
function callButton(extraClass){return el('a',{class:'btn btn--call'+(extraClass?' '+extraClass:''),href:'tel:'+SHOP_PHONE,text:'दाम पूछें','aria-label':'दाम पूछने के लिए कॉल करें (Call for price)'});}
function waButton(product,extraClass){return el('a',{class:'btn btn--wa'+(extraClass?' '+extraClass:''),href:waLink(productWaText(product)),target:'_blank',rel:'noopener',text:'WhatsApp','aria-label':product.name+' के बारे में WhatsApp पर पूछें'});}
function openCallbackModal({product=null,chosenSize='',customDim='',mode='callback'}={}){
 const modal=document.getElementById('callback-modal');
 const form=document.getElementById('quote-form');
 const thanks=document.getElementById('thanks');
 const errEl=document.getElementById('quote-form-error');
 const kicker=document.getElementById('callback-modal-kicker');
 const title=document.getElementById('callback-modal-title');
 const sub=document.getElementById('callback-modal-sub');
 const banner=document.getElementById('callback-product-banner');
 const submitBtn=document.getElementById('quote-submit-btn');
 if(!modal||!form)return;
 form.hidden=false;
 if(thanks)thanks.hidden=true;
 if(errEl){errEl.hidden=true;errEl.textContent='';}
 const select=form.querySelector('select[name="interest"]');
 const details=form.querySelector('textarea[name="details"]');
 if(mode==='book_now'){
  if(kicker)kicker.innerHTML='⚡ अंतिम 1 पीस बुकिंग · <span lang="en">Instant Booking</span>';
  if(title)title.textContent='अभी बुक करें — सिर्फ़ 1 पीस बचा है!';
  if(sub)sub.textContent='अपना नाम और मोबाइल नंबर दें — हमारी टीम तुरंत कॉल करके यह आखिरी पीस आपके नाम से बुक कर देगी।';
  if(submitBtn)submitBtn.textContent='⚡ अभी बुक करें · Book Now';
 }else if(mode==='notify'){
  if(kicker)kicker.innerHTML='🔔 स्टॉक सूचना · <span lang="en">Back in Stock Alert</span>';
  if(title)title.textContent='स्टॉक आने पर सूचना पाएँ';
  if(sub)sub.textContent='नाम और नंबर लिखें — नया स्टॉक आते ही या ऑर्डर पर बनवाने के लिए हम तुरंत कॉल करेंगे।';
  if(submitBtn)submitBtn.textContent='🔔 आने पर कॉल करें';
 }else{
  if(kicker)kicker.innerHTML='📞 मुफ़्त कॉल बैक · <span lang="en">Request a callback</span>';
  if(title)title.textContent='कॉल बैक मँगवाएँ';
  if(sub)sub.textContent='नाम और मोबाइल नंबर लिखें — हम आपको तुरंत कॉल कर लेंगे।';
  if(submitBtn)submitBtn.textContent='मुझे कॉल करें';
 }
 if(product){
  if(select){const t=hindiType(product);const v=/सोफ़ा/.test(t)?'Sofa':/पलंग|बेड/.test(t)?'Bed':/अलमारी/.test(t)?'Wardrobe':/डाइनिंग/.test(t)?'Dining set':/दरवाज़ा/.test(t)?'Door':product.room==='Office'?'Office furniture':'Something else';select.value=v;}
  const prefix=mode==='book_now'?'⚡ अभी बुक करें (सिर्फ़ 1 पीस बचा): ':mode==='notify'?'🔔 स्टॉक आने पर बताएँ (Out of Stock): ':'सामान (Product): ';
  if(details){
   details.value=prefix+product.name+(chosenSize?'\nसाइज़ (Size): '+chosenSize:'')+(customDim?'\nनाप (Custom): '+customDim:'')+(mode==='callback'?'\nकृपया दाम और उपलब्धता बताएँ।':'');
  }
  if(banner){
   banner.hidden=false;
   banner.textContent=(mode==='book_now'?'⚡ बुकिंग के लिए चुना गया: ':mode==='notify'?'🔔 स्टॉक अलर्ट के लिए: ':'🛋️ चुना गया सामान: ')+product.name;
   banner.className='callback-product-banner'+(mode==='book_now'?' is-urgent':mode==='notify'?' is-oos':'');
  }
 }else{
  if(banner){banner.hidden=true;banner.textContent='';}
 }
 openLayer('callback-modal');
 setTimeout(()=>form.querySelector('input[name="name"]')?.focus(),60);
}
function productEnquiry(product,chosenSize='',customDim='',opts={}){
 openCallbackModal({product,chosenSize,customDim,mode:opts?.mode||'callback'});
}
// ---- Customer Personalization Engine (View History, Interests, Cross-Sell & Cloud Sync) ----
const PERSONAL_PREFIX='rfm_personal_v1_';
let currentCustomerUser=null;
let personalCloudTimer=null;
let personalSearchTimer=null;
let isSyncingPrefs=false;
let autoSortedForUserId=null;
let personalState={viewed:[],rooms:{},interests:[],searches:[],updatedAt:0};

function personalStorageKey(user){
 return PERSONAL_PREFIX+(user?.id||'guest');
}
function normalizePersonalState(raw){
 const s=(raw&&typeof raw==='object')?raw:{};
 const viewed=Array.isArray(s.viewed)?s.viewed.filter(x=>typeof x==='string'&&x.trim()).slice(0,24):[];
 const rooms={};
 if(s.rooms&&typeof s.rooms==='object'){
  Object.entries(s.rooms).forEach(([k,v])=>{
   const num=Number(v);
   if(k&&Number.isFinite(num)&&num>0)rooms[k]=Math.min(500,num);
  });
 }
 const interests=Array.isArray(s.interests)?[...new Set(s.interests.filter(x=>typeof x==='string'&&x.trim()))].slice(0,10):[];
 const searches=Array.isArray(s.searches)?[...new Set(s.searches.filter(x=>typeof x==='string'&&x.trim().length>=2))].slice(0,8):[];
 return {viewed,rooms,interests,searches,updatedAt:Number(s.updatedAt)||0};
}
function readPersonalLocal(key){
 try{return normalizePersonalState(JSON.parse(localStorage.getItem(key)||'{}'));}
 catch{return normalizePersonalState({});}
}
function writePersonalLocal(key,state){
 try{localStorage.setItem(key,JSON.stringify(state));}catch{}
}
function mergePersonalStates(primary,secondary){
 const a=normalizePersonalState(primary);
 const b=normalizePersonalState(secondary);
 const viewed=[...new Set([...a.viewed,...b.viewed])].slice(0,24);
 const interests=[...new Set([...a.interests,...b.interests])].slice(0,10);
 const searches=[...new Set([...a.searches,...b.searches])].slice(0,8);
 const rooms={...a.rooms};
 Object.entries(b.rooms).forEach(([k,v])=>{rooms[k]=Math.max(rooms[k]||0,v);});
 return {viewed,rooms,interests,searches,updatedAt:Date.now()};
}
function getProductKeyId(product){
 return String(product?.id||product?.slug||product?.name||'').trim();
}
function findProductByAnyKey(k){
 if(!k)return null;
 return PRODUCTS.find(p=>p.id===k||p.slug===k||p.name===k)||null;
}
function scheduleCloudPrefsSync(){
 if(!currentCustomerUser||isSyncingPrefs)return;
 clearTimeout(personalCloudTimer);
 personalCloudTimer=setTimeout(async()=>{
  if(!currentCustomerUser||isSyncingPrefs)return;
  const topRooms=Object.entries(personalState.rooms||{}).sort((a,b)=>b[1]-a[1]).slice(0,4).map(x=>x[0]);
  const compact={
   v:(personalState.viewed||[]).slice(0,12).map(x=>String(x).slice(0,64)),
   i:(personalState.interests||[]).slice(0,8).map(x=>String(x).slice(0,32)),
   r:topRooms.map(x=>String(x).slice(0,32)),
   q:(personalState.searches||[]).slice(0,5).map(x=>String(x).slice(0,28))
  };
  isSyncingPrefs=true;
  try{
   const {error}=await supabase.auth.updateUser({data:{rfm_prefs:compact}});
   if(!error&&currentCustomerUser){
    currentCustomerUser={...currentCustomerUser,user_metadata:{...(currentCustomerUser.user_metadata||{}),rfm_prefs:compact}};
   }
  }catch{}
  finally{isSyncingPrefs=false;}
 },3000);
}
function persistPersonal(syncCloud=true){
 personalState.updatedAt=Date.now();
 writePersonalLocal(personalStorageKey(currentCustomerUser),personalState);
 if(currentCustomerUser&&syncCloud)scheduleCloudPrefsSync();
}
function loadPersonalForUser(user){
 const prevUserId=currentCustomerUser?.id||null;
 const nextUserId=user?.id||null;
 currentCustomerUser=user||null;
 if(!nextUserId){
  personalState=readPersonalLocal(PERSONAL_PREFIX+'guest');
  autoSortedForUserId=null;
  return;
 }
 const userLocal=readPersonalLocal(personalStorageKey(user));
 const rawMeta=user.user_metadata?.rfm_prefs;
 const metaState=rawMeta&&typeof rawMeta==='object'?normalizePersonalState({
  viewed:Array.isArray(rawMeta.v)?rawMeta.v:[],
  interests:Array.isArray(rawMeta.i)?rawMeta.i:[],
  searches:Array.isArray(rawMeta.q)?rawMeta.q:[],
  rooms:Array.isArray(rawMeta.r)?Object.fromEntries(rawMeta.r.map((rk,idx)=>[rk,Math.max(2,8-idx*2)])):{}
 }):normalizePersonalState({});
 let merged=mergePersonalStates(userLocal,metaState);
 // Merge any anonymous browsing done right before logging in
 if(!prevUserId){
  const guest=readPersonalLocal(PERSONAL_PREFIX+'guest');
  if(guest.viewed.length||guest.interests.length||guest.searches.length||Object.keys(guest.rooms).length){
   merged=mergePersonalStates(guest,merged);
  }
 }
 personalState=merged;
 writePersonalLocal(personalStorageKey(user),personalState);
 if(autoSortedForUserId!==nextUserId){
  autoSortedForUserId=nextUserId;
  const sortEl=document.getElementById('product-sort');
  if(sortEl&&sortMode==='featured'){
   sortMode='personalized';
   sortEl.value='personalized';
  }
 }
}
function trackProductView(product){
 const key=getProductKeyId(product);
 if(!key)return;
 personalState.viewed=[key,...personalState.viewed.filter(x=>x!==key)].slice(0,24);
 if(product.room&&product.room!=='All'){
  personalState.rooms[product.room]=Math.min(500,(personalState.rooms[product.room]||0)+3);
 }
 persistPersonal(true);
 renderPersonalHub();
 renderAccountPersonalCard();
}
function trackRoomInterest(roomKey,weight=1){
 if(!roomKey||roomKey==='All')return;
 personalState.rooms[roomKey]=Math.min(500,(personalState.rooms[roomKey]||0)+weight);
 persistPersonal(true);
 renderPersonalHub();
}
function trackSearchQuery(raw){
 const q=String(raw||'').trim().toLowerCase();
 if(q.length<2)return;
 clearTimeout(personalSearchTimer);
 personalSearchTimer=setTimeout(()=>{
  personalState.searches=[q,...personalState.searches.filter(x=>x!==q)].slice(0,8);
  const matchingRooms=new Set();
  PRODUCTS.forEach(p=>{
   const hay=(p.name+' '+(ROOM_HI[p.room]||'')+' '+hindiType(p)+' '+(p.category||'')).toLowerCase();
   if(hay.includes(q)&&p.room)matchingRooms.add(p.room);
  });
  matchingRooms.forEach(r=>{
   personalState.rooms[r]=Math.min(500,(personalState.rooms[r]||0)+2);
  });
  persistPersonal(true);
  renderPersonalHub();
 },900);
}
function trackCartAdd(product){
 if(!product)return;
 if(product.room&&product.room!=='All'){
  personalState.rooms[product.room]=Math.min(500,(personalState.rooms[product.room]||0)+5);
 }
 const key=getProductKeyId(product);
 if(key)personalState.viewed=[key,...personalState.viewed.filter(x=>x!==key)].slice(0,24);
 persistPersonal(true);
 renderPersonalHub();
}
function toggleInterestRoom(roomKey){
 if(!roomKey||roomKey==='All')return;
 const has=personalState.interests.includes(roomKey);
 personalState.interests=has
  ? personalState.interests.filter(x=>x!==roomKey)
  : [roomKey,...personalState.interests].slice(0,10);
 if(!has){
  personalState.rooms[roomKey]=Math.min(500,(personalState.rooms[roomKey]||0)+6);
 }
 persistPersonal(true);
 renderProducts();
 renderAccountPersonalCard();
}
function clearViewHistory(){
 personalState.viewed=[];
 personalState.searches=[];
 persistPersonal(true);
 renderProducts();
 renderAccountPersonalCard();
}
function getRoomAffinityMap(){
 const scores={};
 Object.entries(personalState.rooms||{}).forEach(([k,v])=>{scores[k]=(scores[k]||0)+Number(v||0);});
 (personalState.interests||[]).forEach(k=>{scores[k]=(scores[k]||0)+12;});
 const wishIds=typeof readWishlist==='function'?readWishlist():[];
 wishIds.forEach(id=>{
  const p=findProductByAnyKey(id);
  if(p?.room)scores[p.room]=(scores[p.room]||0)+5;
 });
 if(typeof cart!=='undefined'&&Array.isArray(cart)){
  cart.forEach(it=>{
   const p=findProductByAnyKey(it.id);
   if(p?.room)scores[p.room]=(scores[p.room]||0)+6;
  });
 }
 return scores;
}
function getTopAffinityRooms(limit=3){
 const map=getRoomAffinityMap();
 return Object.entries(map).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,limit).map(x=>x[0]);
}
function scoreProductForUser(product,opts={}){
 const affinity=getRoomAffinityMap();
 const wishSet=new Set(typeof readWishlist==='function'?readWishlist():[]);
 const viewedSet=new Set(personalState.viewed||[]);
 const pKey=getProductKeyId(product);
 const isViewed=viewedSet.has(product.id)||viewedSet.has(product.slug)||viewedSet.has(product.name);
 const isWish=wishSet.has(product.id)||wishSet.has(product.slug)||wishSet.has(product.name);
 const merch=getProductMerchData(product);
 const isOos=merch.stock_status==='out_of_stock';
 let score=0;
 const roomScore=affinity[product.room]||0;
 if(opts.crossSell){
  // Boost rooms the customer hasn't browsed heavily yet so they buy full-home combos
  if(!isViewed)score+=18;
  score+=(roomScore===0?14:Math.max(0,8-roomScore*0.4));
 }else{
  score+=Math.min(40,roomScore*2.2);
  if((personalState.interests||[]).includes(product.room))score+=16;
  if(isWish)score+=10;
  if(opts.preferUnseen&&!isViewed)score+=9;
 }
 const hay=(product.name+' '+product.room+' '+(ROOM_HI[product.room]||'')+' '+hindiType(product)+' '+(product.category||'')+' '+(product.detail||'')).toLowerCase();
 (personalState.searches||[]).forEach((q,idx)=>{
  if(q&&hay.includes(q))score+=Math.max(3,10-idx*1.5);
 });
 if(product.badge==='Bestseller')score+=7;
 else if(product.badge==='Featured')score+=4;
 if(merch.offer_text)score+=8;
 if(merch.stock_status==='last_one')score+=6;
 if(isOos)score-=35;
 // Deterministic subtle tie-break by key length/char so order stays stable
 let reason='';
 let reasonKind='';
 if(merch.offer_text){reason='🏷️ ऑफ़र';reasonKind='is-offer';}
 else if(merch.stock_status==='last_one'){reason='⚡ 1 पीस बचा';reasonKind='is-recent';}
 else if(opts.isRecent){reason='आपने देखा';reasonKind='is-recent';}
 else if(opts.crossSell){reason='पूरा सेट बनाएँ';reasonKind='';}
 else if(isWish){reason='♥ पसंदीदा';reasonKind='is-recent';}
 else if((personalState.interests||[]).includes(product.room)){reason='आपकी पसंद · '+(ROOM_HI[product.room]||product.room);reasonKind='';}
 else if(roomScore>=3){reason=(ROOM_HI[product.room]||product.room)+' सुझाव';reasonKind='';}
 else if(product.badge==='Bestseller'){reason='🔥 सबसे लोकप्रिय';reasonKind='';}
 else if(product.badge==='Featured'){reason='✦ ख़ास डिज़ाइन';reasonKind='';}
 else{reason='आपके लिए';reasonKind='';}
 return {product,score,reason,reasonKind,isViewed,pKey};
}
function getCustomerFirstName(user){
 if(!user)return '';
 const meta=user.user_metadata||{};
 const name=String(meta.full_name||meta.name||user.email||'ग्राहक').trim();
 return name.split(/\s+/)[0]||name;
}
function buildPersonalizedCard(item){
 const {product,reason,reasonKind}=item;
 const thumbData=getProductThumbData(product);
 const thumbUrl=(thumbData&&typeof thumbData.url==='string'&&thumbData.url.trim())?thumbData.url.trim():product.image;
 const merch=getProductMerchData(product);
 const isOos=merch.stock_status==='out_of_stock';
 const hasFixedPrice=showPrices()&&product.price_type==='fixed'&&product.price!=null;
 const canCart=!isOos&&cartOn()&&hasFixedPrice;
 const priceNode=hasFixedPrice
  ? el('div',{class:'wf-pcard__price'},[
     document.createTextNode(inr(product.price)),
     product.mrp&&product.mrp>product.price?el('s',{text:inr(product.mrp)}):null
    ].filter(Boolean))
  : el('div',{class:'wf-pcard__price',text:'दाम व फ़ोटो देखें'});
 const ctaBtn=canCart
  ? el('button',{type:'button',class:'wf-pcard__cta is-cart',text:'💳 अभी खरीदें',onclick:()=>addToCart(product,(product.size_options&&product.size_options[0])||'','',true)})
  : el('button',{type:'button',class:'wf-pcard__cta',text:isOos?'आने पर बताएँ':'विवरण देखें',onclick:()=>isOos?openCallbackModal({product,mode:'notify'}):openProductDetail(product)});
 return el('article',{class:'wf-pcard'},[
  el('button',{type:'button',class:'wf-pcard__media','aria-label':product.name+' देखें',onclick:()=>openProductDetail(product)},[
   thumbUrl?el('img',{src:thumbUrl,alt:product.name,loading:'lazy'}):null,
   reason?el('span',{class:'wf-pcard__reason'+(reasonKind?' '+reasonKind:''),text:reason}):null,
   el('span',{class:'card-qv-cue','aria-hidden':'true',text:'🔍 देखें'})
  ].filter(Boolean)),
  el('div',{class:'wf-pcard__body'},[
   el('span',{class:'wf-pcard__type',text:hindiType(product)}),
   el('button',{type:'button',class:'wf-pcard__title',text:product.name,onclick:()=>openProductDetail(product)}),
   priceNode,
   el('div',{class:'wf-pcard__actions'},[
    ctaBtn,
    el('a',{class:'wf-pcard__wa',href:waLink(productWaText(product)),target:'_blank',rel:'noopener','aria-label':product.name+' WhatsApp पर पूछें',text:'💬'})
   ])
  ])
 ]);
}
function renderInterestChipsInto(container){
 if(!container)return;
 const rooms=ROOMS.filter(r=>r&&r.key&&r.key!=='All');
 container.replaceChildren(...rooms.map(r=>{
  const on=(personalState.interests||[]).includes(r.key);
  return el('button',{
   type:'button',
   class:'wf-interest-chip'+(on?' is-selected':''),
   'aria-pressed':String(on),
   text:(on?'✓ ':'')+String(r.tab_hi||r.hi||r.name),
   onclick:()=>toggleInterestRoom(r.key)
  });
 }));
}
function renderAccountPersonalCard(){
 const chipsBox=document.getElementById('acct-interest-chips');
 const recentWrap=document.getElementById('acct-recent-wrap');
 const recentRow=document.getElementById('acct-recent-row');
 renderInterestChipsInto(chipsBox);
 if(!recentWrap||!recentRow)return;
 const recentProducts=(personalState.viewed||[]).map(findProductByAnyKey).filter(Boolean).slice(0,6);
 if(!recentProducts.length){
  recentWrap.hidden=true;
  recentRow.replaceChildren();
  return;
 }
 recentWrap.hidden=false;
 recentRow.replaceChildren(...recentProducts.map(p=>{
  const thumbData=getProductThumbData(p);
  const thumbUrl=(thumbData&&typeof thumbData.url==='string'&&thumbData.url.trim())?thumbData.url.trim():(p.image||'');
  return el('button',{
   type:'button',
   class:'wf-acct-recent-item',
   onclick:()=>{closeLayer('account-modal',{skipHistory:true});openProductDetail(p);}
  },[
   thumbUrl?el('img',{src:thumbUrl,alt:p.name,loading:'lazy'}):null,
   el('span',{text:p.name})
  ].filter(Boolean));
 }));
}
function renderPersonalHub(){
 const hub=document.getElementById('wf-personal-hub');
 if(!hub)return;
 if(!currentCustomerUser||!PRODUCTS.length){
  hub.hidden=true;
  return;
 }
 hub.hidden=false;
 const firstName=getCustomerFirstName(currentCustomerUser);
 const topRooms=getTopAffinityRooms(2);
 const topRoomsHi=topRooms.map(k=>ROOM_HI[k]||k).join(' व ');
 const titleEl=document.getElementById('wf-personal-title');
 const subEl=document.getElementById('wf-personal-sub');
 const statsEl=document.getElementById('wf-personal-stats');
 const recentProducts=(personalState.viewed||[]).map(findProductByAnyKey).filter(Boolean);
 const wishCount=typeof readWishlist==='function'?readWishlist().length:0;
 const cartCount=typeof cart!=='undefined'&&Array.isArray(cart)?cart.reduce((s,x)=>s+(Number(x.quantity)||0),0):0;

 if(titleEl)titleEl.textContent=`नमस्ते, ${firstName}! आपके लिए ख़ास सुझाव`;
 if(subEl){
  subEl.textContent=topRoomsHi
   ? `आपकी रुचि (${topRoomsHi}) व देखे गए फ़र्नीचर के आधार पर — और भी पसंदीदा डिज़ाइन नीचे देखें`
   : 'अपनी पसंदीदा श्रेणियाँ चुनें और तुरंत बेहतरीन फ़र्नीचर देखें';
 }
 if(statsEl){
  statsEl.replaceChildren(
   el('span',{class:'wf-pstat'},[document.createTextNode('👁️ '),el('strong',{text:String(recentProducts.length)}),document.createTextNode(' देखे गए')]),
   el('button',{type:'button',class:'wf-pstat',onclick:()=>{renderWishlistModal();openLayer('wishlist-modal');}},[document.createTextNode('♡ '),el('strong',{text:String(wishCount)}),document.createTextNode(' पसंदीदा')]),
   el('button',{type:'button',class:'wf-pstat',onclick:()=>{renderCart();openLayer('cart-modal');}},[document.createTextNode('🛒 '),el('strong',{text:String(cartCount)}),document.createTextNode(' कार्ट')]),
   el('a',{class:'wf-pstat',href:'/order-bill.html#phone-search',text:'📦 मेरे ऑर्डर'})
  );
 }

 renderInterestChipsInto(document.getElementById('wf-interest-chips'));

 // 1. Recommended For You
 const recRow=document.getElementById('wf-rec-row');
 const recSub=document.getElementById('wf-rec-sub');
 const recScored=PRODUCTS.map(p=>scoreProductForUser(p,{preferUnseen:true})).sort((a,b)=>b.score-a.score).slice(0,10);
 if(recSub){
  recSub.textContent=topRoomsHi
   ? `${topRoomsHi} के अलावा आपके लिए चुने गए ख़ास व नए डिज़ाइन`
   : 'आपकी पसंद व सबसे ज़्यादा बिकने वाले डिज़ाइनों से चुना गया';
 }
 if(recRow)recRow.replaceChildren(...recScored.map(buildPersonalizedCard));

 // 2. Recently Viewed
 const recentBlock=document.getElementById('wf-recent-block');
 const recentRow=document.getElementById('wf-recent-row');
 if(recentBlock&&recentRow){
  if(recentProducts.length){
   recentBlock.hidden=false;
   recentRow.replaceChildren(...recentProducts.slice(0,10).map(p=>buildPersonalizedCard({
    product:p,score:100,reason:'आपने देखा',reasonKind:'is-recent'
   })));
  }else{
   recentBlock.hidden=true;
   recentRow.replaceChildren();
  }
 }

 // 3. Complete Your Home (Cross-Sell from other rooms they haven't viewed)
 const crossBlock=document.getElementById('wf-cross-block');
 const crossRow=document.getElementById('wf-cross-row');
 const crossSub=document.getElementById('wf-cross-sub');
 if(crossBlock&&crossRow){
  const primaryRoom=topRooms[0]||'';
  const crossCandidates=PRODUCTS.filter(p=>!primaryRoom||p.room!==primaryRoom);
  const crossPool=(crossCandidates.length>=3?crossCandidates:PRODUCTS)
   .map(p=>scoreProductForUser(p,{crossSell:true}))
   .sort((a,b)=>b.score-a.score)
   .slice(0,10);
  if(crossPool.length){
   crossBlock.hidden=false;
   if(crossSub){
    crossSub.textContent=primaryRoom
     ? `${ROOM_HI[primaryRoom]||primaryRoom} के साथ घर के बाक़ी कमरों के लिए ख़ास सुझाव`
     : 'इन लोकप्रिय डिज़ाइनों पर ख़ास नज़र डालें जो आपने अभी तक नहीं देखे';
   }
   crossRow.replaceChildren(...crossPool.map(buildPersonalizedCard));
  }else{
   crossBlock.hidden=true;
   crossRow.replaceChildren();
  }
 }
}
function visibleProducts(){
 let list=PRODUCTS.filter(product=>{
  const roomMatch=activeRoom==='All'||product.room===activeRoom;
  const text=(product.name+' '+product.room+' '+(ROOM_HI[product.room]||'')+' '+hindiType(product)+' '+product.detail+' '+product.material+' '+(product.category||'')+' '+getProductMerchData(product).offer_text).toLowerCase();
  const spaceMatch=activeSpace==='all'||activeSpace===product.space_type||product.space_type==='both';
  return roomMatch&&spaceMatch&&text.includes(searchTerm);
 });
 if(sortMode==='name')list.sort((a,b)=>a.name.localeCompare(b.name));
 else if(sortMode==='personalized')list.sort((a,b)=>scoreProductForUser(b,{preferUnseen:true}).score-scoreProductForUser(a,{preferUnseen:true}).score);
 return list;
}
async function sharePublicProduct(product){
 const url=productUrl(product);
 const payload={title:product.name,text:'रुद्र फ़र्नीचर मार्ट पर देखें: '+hindiType(product)+' — '+product.name,url};
 try{
  if(navigator.share){await navigator.share(payload);return;}
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);alert('लिंक कॉपी हो गया। अब इसे किसी को भी भेजें।');return;}
  window.prompt('यह लिंक कॉपी करें:',url);
 }catch(error){if(error.name!=='AbortError')window.prompt('यह लिंक कॉपी करें:',url);}
}
function renderQuickPicks(){
 const row=document.getElementById('wf-quick-row');
 const allBtn=document.getElementById('wf-quick-all-btn');
 const qTitle=document.querySelector('#wf-quick-picks .wf-quick-title');
 if(!row)return;
 let list=PRODUCTS.slice();
 if(currentCustomerUser&&(personalState.viewed.length||personalState.interests.length||Object.keys(personalState.rooms||{}).length)){
  const fn=getCustomerFirstName(currentCustomerUser);
  if(qTitle)qTitle.textContent=`${fn} की पसंद के अनुसार लोकप्रिय फ़र्नीचर`;
  list=list.sort((a,b)=>scoreProductForUser(b,{preferUnseen:true}).score-scoreProductForUser(a,{preferUnseen:true}).score);
 }else if(qTitle){
  qTitle.textContent='तुरंत देखें · लोकप्रिय फ़र्नीचर';
 }
 list=list.slice(0,12);
 if(allBtn)allBtn.textContent='सभी '+PRODUCTS.length+' डिज़ाइन देखें →';
 if(!list.length){
  row.replaceChildren();
  const sec=document.getElementById('wf-quick-picks');
  if(sec)sec.hidden=true;
  return;
 }
 const sec=document.getElementById('wf-quick-picks');
 if(sec)sec.hidden=false;
 row.replaceChildren(...list.map(product=>{
  const thumbData=getProductThumbData(product);
  const thumbUrl=(thumbData&&typeof thumbData.url==='string'&&thumbData.url.trim())?thumbData.url.trim():product.image;
  const merch=getProductMerchData(product);
  const badge=merch.stock_status==='out_of_stock'?'स्टॉक समाप्त':merch.stock_status==='last_one'?'1 पीस बचा':product.badge?(BADGE_HI[product.badge]||product.badge):'';
  const meta=showPrices()&&product.price!=null&&product.price_type==='fixed'?inr(product.price):'दाम व फ़ोटो देखें →';
  return el('button',{
   type:'button',
   class:'wf-quick-card',
   'aria-label':product.name+' तुरंत देखें',
   onclick:()=>openProductDetail(product)
  },[
   el('div',{class:'wf-quick-card__img'},[
    thumbUrl?el('img',{src:thumbUrl,alt:product.name,loading:'lazy'}):null,
    badge?el('span',{class:'wf-quick-card__badge',text:badge}):null,
    el('span',{class:'card-qv-cue','aria-hidden':'true',text:'🔍'})
   ].filter(Boolean)),
   el('div',{class:'wf-quick-card__body'},[
    el('span',{class:'wf-quick-card__type',text:hindiType(product)}),
    el('strong',{class:'wf-quick-card__name',text:product.name}),
    el('span',{class:'wf-quick-card__meta',text:meta})
   ])
  ]);
 }));
}
function renderProducts(){
 renderPersonalHub();
 renderQuickPicks();
 const root=document.getElementById('product-grid'),list=visibleProducts(),count=document.getElementById('product-count');
 if(count)count.textContent=list.length+' डिज़ाइन';
 if(!list.length){root.replaceChildren(el('div',{class:'product-empty'},['कोई डिज़ाइन नहीं मिला। दूसरा शब्द खोजें या ',el('a',{href:'tel:'+SHOP_PHONE,text:'94517 13626 पर कॉल करें'}),'।']));return;}
 root.replaceChildren(...list.map(product=>{
  const href=productPageHref(product);
  const thumbData=getProductThumbData(product);
  const merch=getProductMerchData(product);
  const isOos=merch.stock_status==='out_of_stock';
  const isLastOne=merch.stock_status==='last_one';
  const thumbUrl=(thumbData&&typeof thumbData.url==='string'&&thumbData.url.trim())?thumbData.url.trim():product.image;
  const fitCls=thumbData?.fit==='cover-top'?' is-fit-cover-top':thumbData?.fit==='cover-center'?' is-fit-cover-center':'';
  const image=photo(thumbUrl,product.name,'product__photo'+fitCls+(isOos?' is-oos':''));
  if(isOos){
   image.append(el('span',{class:'product__oos-tag',text:'🚫 स्टॉक समाप्त · Out of Stock'}));
  }else if(isLastOne){
   image.append(el('span',{class:'product__last-tag',text:'⚡ सिर्फ़ 1 बचा · 1 Left'}));
  }else if(product.badge){
   image.append(el('span',{class:'product__badge',text:BADGE_HI[product.badge]||product.badge}));
  }
  image.append(el('span',{class:'card-qv-cue card-qv-cue--main','aria-hidden':'true',text:'🔍 पूरा विवरण देखें'}));
  const openDetailClick=(e)=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();openProductDetail(product);};
  const photoLink=el('a',{class:'product__photo-link',href,'aria-label':product.name+' की फ़ोटो और जानकारी देखें',onclick:openDetailClick},[image]);
  const title=el('h3',{class:'product__title',lang:'en'},[el('a',{class:'product__title-link',href,text:product.name,onclick:openDetailClick})]);
  const offerNode=merch.offer_text
   ? el('div',{class:'product__offer'},[
      el('span',{class:'product__offer-ic','aria-hidden':'true',text:'🏷️'}),
      el('span',{text:merch.offer_text})
     ])
   : null;
  const revData=getProductReviewData(product);
  const revCount=Math.max(0,Number(revData?.count)||0,Array.isArray(revData?.items)?revData.items.length:0);
  const revRating=Math.min(5,Math.max(1,Number(revData?.rating)||4.9));
  const ratingNode=revCount>0
   ? el('a',{class:'product__rating',href,'aria-label':revRating.toFixed(1)+' स्टार · '+revCount+' ग्राहकों की समीक्षाएँ',onclick:openDetailClick},[
      el('span',{class:'product__rating-star','aria-hidden':'true',text:'★'}),
      el('strong',{class:'product__rating-score',text:revRating.toFixed(1)}),
      el('span',{class:'product__rating-sep','aria-hidden':'true',text:'·'}),
      el('span',{class:'product__rating-count',text:revCount+' समीक्षाएँ'})
     ])
   : null;
  let actionsChildren;
  if(isOos){
   actionsChildren=[
    el('button',{type:'button',class:'product__oos-btn',onclick:()=>openCallbackModal({product,mode:'notify'}),text:'🔔 आने पर बताएँ'}),
    el('a',{class:'product__detail-btn',href,text:'विवरण देखें',onclick:openDetailClick})
   ];
  }else if(isLastOne&&product.stock_qty==null){
   actionsChildren=[
    el('button',{type:'button',class:'product__book-btn',onclick:()=>openCallbackModal({product,mode:'book_now'}),text:'⚡ अभी बुक करें'}),
    el('a',{class:'product__wa-btn',href:waLink(productWaText(product)+'\n⚡ आखिरी 1 पीस बुक करना है।'),target:'_blank',rel:'noopener',text:'WhatsApp','aria-label':product.name+' बुक करने के लिए WhatsApp करें'})
   ];
  }else if(cartOn()&&product.price_type==='fixed'&&product.price!=null){
   const sizes=product.size_options||[];
   const sel=sizes.length?el('select',{class:'product__size','aria-label':'साइज़ चुनें / Choose size'},[el('option',{value:'',text:'साइज़ चुनें'}),...sizes.map(z=>el('option',{value:z,text:z}))]):null;
   const size=sel?(product._pickSize||''):'';if(sel&&size)sel.value=size;
   if(sel)sel.addEventListener('change',()=>{product._pickSize=sel.value;renderProducts();});
   const q=sel?(size?cartQtyOf(product.id,size):0):cartQtyOf(product.id,'');
   const cartCtl=q>0
    ?el('div',{class:'product__qty','aria-label':'कार्ट में संख्या'},[
      el('button',{type:'button','aria-label':'एक कम करें',text:'−',onclick:()=>changeCartQty(product,size,-1)}),
      el('b',{text:q+' कार्ट में'}),
      el('button',{type:'button','aria-label':'एक और जोड़ें',text:'+',onclick:()=>changeCartQty(product,size,1)})])
    :el('button',{type:'button',class:'product__cart-btn',text:'💳 अभी खरीदें · Pay',onclick:()=>{if(sel&&!sel.value){sel.focus();sel.classList.add('is-need');cartToast('कृपया पहले साइज़ चुनें');return;}addToCart(product,sel?sel.value:'','',true);}});
   actionsChildren=[sel,cartCtl,
    el('a',{class:'product__detail-btn',href,text:'विवरण',onclick:openDetailClick})
   ].filter(Boolean);
  }else if(cartOn()){
   actionsChildren=[
    el('a',{class:'product__detail-btn',href,text:'विवरण देखें',onclick:openDetailClick}),
    callButton('product__ask-btn'),
    el('a',{class:'product__wa-btn',href:waLink(productWaText(product)),target:'_blank',rel:'noopener',text:'WhatsApp','aria-label':product.name+' के बारे में WhatsApp पर पूछें'})
   ];
  }else{
   actionsChildren=[
    el('a',{class:'product__detail-btn',href,text:'विवरण देखें',onclick:openDetailClick}),
    el('a',{class:'product__wa-btn',href:waLink(productWaText(product)),target:'_blank',rel:'noopener',text:'WhatsApp','aria-label':product.name+' के बारे में WhatsApp पर पूछें'})
   ];
  }
  return el('article',{class:'product'+(isOos?' product--oos':isLastOne?' product--last-one':'')},[photoLink,el('div',{class:'product__body'},[
   offerNode,
   el('span',{class:'product__hi',text:hindiType(product)+(product.space_type==='outdoor'?' · बाहर':'')}),
   title,
   ratingNode,
   showPrices()&&product.price_type==='fixed'&&product.price!=null?el('div',{class:'product__price'},[el('strong',{text:formatPrice(product.price)}),product.mrp&&product.mrp>product.price?el('s',{text:formatPrice(product.mrp)}):null].filter(Boolean)):null,
   el('div',{class:'product__actions'},actionsChildren)
  ])]);
 }));
}
function setRoom(key){activeRoom=key;renderTabs();if(key&&key!=='All')trackRoomInterest(key,1);renderProducts();}
function initCatalogueControls(){
 const search=document.getElementById('product-search'),sort=document.getElementById('product-sort');
 document.getElementById('active-room-reset')?.addEventListener('click',()=>setRoom('All'));
 document.querySelectorAll('#space-tabs [data-space]').forEach(button=>button.addEventListener('click',()=>{activeSpace=button.dataset.space;document.querySelectorAll('#space-tabs [data-space]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));renderProducts();}));
 if(search)search.addEventListener('input',event=>{searchTerm=event.target.value.trim().toLowerCase();trackSearchQuery(searchTerm);renderProducts();});
 if(sort)sort.addEventListener('change',event=>{sortMode=event.target.value;renderProducts();});
}
async function loadStoreProducts(){
 try{
  await loadStorefront();
  const {data,error}=await supabase.from('products').select('id,category_id,name,slug,short_description,description,material,dimensions,colors,customization,delivery_estimate,price,price_type,price_tier,sales_mode,size_options,space_type,is_featured,is_bestseller,stock_qty,categories(name),product_images(url,alt,sort_order)').eq('is_active',true).order('is_featured',{ascending:false}).order('created_at',{ascending:false});
  if(error)throw error;
  if(!data?.length){PRODUCTS.splice(0,PRODUCTS.length);renderProducts();return;}
  const live=data.map(p=>({id:p.id,category_id:p.category_id,name:p.name,slug:p.slug,room:resolveProductRoom(p.categories?.name,p.category_id),category:p.categories?.name||'Furniture',space_type:p.space_type||'indoor',detail:p.short_description||p.description||'Contact us for product details',description:p.description||p.short_description||'Contact our showroom for complete product details.',material:p.material||'Please enquire',dimensions:p.dimensions||'Made to suit your space',colors:Array.isArray(p.colors)?p.colors:[],customization:p.customization||'Please enquire about customisation.',delivery_estimate:p.delivery_estimate||'To be confirmed by showroom',price_type:p.price_type,price:p.price_type==='quote'?null:p.price,sales_mode:p.sales_mode||'enquiry',size_options:Array.isArray(p.size_options)?p.size_options:[],stock_qty:p.stock_qty==null?null:Number(p.stock_qty),image:p.product_images?.sort((a,b)=>(a.sort_order||0)-(b.sort_order||0))[0]?.url||DEMO_PRODUCT_IMAGES[p.slug]||null,images:p.product_images?.sort((a,b)=>(a.sort_order||0)-(b.sort_order||0))||[],badge:p.is_bestseller?'Bestseller':p.is_featured?'Featured':''}));
  PRODUCTS.splice(0,PRODUCTS.length,...live);
  applyProductOrder();
  renderProducts();
  const params=new URLSearchParams(window.location.search);
  const sharedSlug=params.get('product');
  if(sharedSlug){location.replace('/product.html?product='+encodeURIComponent(sharedSlug));return;}
  const enqName=params.get('enquire');
  if(enqName){
   const matched=PRODUCTS.find(item=>item.name===enqName)||{name:enqName,room:'All'};
   openCallbackModal({product:matched,chosenSize:params.get('size')||'',customDim:params.get('custom')||'',mode:'callback'});
  }
  if(params.get('open_cart')==='1'){if(cartProducts().length)startCheckout();else{renderCart();openLayer('cart-modal');}}
 }catch(error){console.warn('Could not load live catalogue; showing starter catalogue.',error);}
}
function initForm(){
 const form=document.getElementById('quote-form'),thanks=document.getElementById('thanks'),submit=form?.querySelector('button[type="submit"]'),errEl=document.getElementById('quote-form-error');
 if(!form)return;
 document.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-open-callback], a[href="#contact"]');
  if(!trigger)return;
  event.preventDefault();
  openCallbackModal();
 });
 document.addEventListener('keydown',event=>{
  if((event.key==='Enter'||event.key===' ')&&event.target?.matches?.('[data-open-callback][role="button"]')){
   event.preventDefault();
   openCallbackModal();
  }
 });
 if(location.hash==='#contact'){openCallbackModal();}
 window.addEventListener('hashchange',()=>{if(location.hash==='#contact')openCallbackModal();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(errEl){errEl.hidden=true;errEl.textContent='';}
  const values=new FormData(form),name=String(values.get('name')||'').trim(),phone=String(values.get('phone')||'').trim();
  const phoneDigits=phone.replace(/\D/g,'');
  if(phoneDigits.length<10||phoneDigits.length>15){
   if(errEl){errEl.textContent='कृपया सही मोबाइल नंबर लिखें (10 अंक)। Please enter a valid 10-digit mobile number.';errEl.hidden=false;}
   form.querySelector('input[name="phone"]')?.focus();
   return;
  }
  const submitHtml=submit.innerHTML;submit.disabled=true;submit.textContent='भेजा जा रहा है… (Sending)';
  const {error}=await supabase.from('custom_inquiries').insert({name,phone,furniture_type:String(values.get('interest')||'Other'),requirements:String(values.get('details')||'').trim()||null,status:'new'});
  submit.disabled=false;submit.innerHTML=submitHtml;
  if(error){
   if(errEl){errEl.textContent='माफ़ कीजिए, अभी जानकारी नहीं भेज पाए। कृपया दोबारा कोशिश करें या 94517 13626 पर कॉल करें।';errEl.hidden=false;}
   console.error(error);
   return;
  }
  form.hidden=true;if(thanks)thanks.hidden=false;form.reset();
 });
 document.getElementById('send-another')?.addEventListener('click',()=>{if(thanks)thanks.hidden=true;form.hidden=false;form.querySelector('input[name="name"]')?.focus();});
}
const CART_KEY='rudra_furniture_cart_v1';
let cart=[];
// upi_is_merchant: keep 'false' unless the UPI ID belongs to a full merchant account that is allowed to
// receive website/intent payments (e.g. via a payment gateway). Personal UPI IDs AND PhonePe Business
// small-merchant QRs (mc=0000, like Q937022434@ybl) are scan/UPI-ID only: apps reject pay links to them
// ('as per UPI guidelines payment through link is not allowed'). Only then is the one-tap button shown.
// upi_mc: merchant category code from the business QR (e.g. 0000 for PhonePe Business); added to pay links.
let storePayment={upi_id:'',upi_name:'Rudra Furniture Mart',upi_qr_url:'',upi_is_merchant:'',upi_mc:''};



// Hide the full mobile header while browsing down; reveal it on upward scroll.
let lastScrollY=window.scrollY||0,scrollFrame=false;
function updateMobileHeaderScroll(){
 const header=document.querySelector('.header');if(!header)return;
 const mobile=window.matchMedia('(max-width: 680px)').matches;
 if(!mobile){header.classList.remove('header--scroll-hidden');return;}
 const y=window.scrollY||0,delta=y-lastScrollY;
 if(y<70||delta<-7)header.classList.remove('header--scroll-hidden');
 else if(delta>7)header.classList.add('header--scroll-hidden');
 lastScrollY=y;scrollFrame=false;
}
window.addEventListener('scroll',()=>{if(!scrollFrame){scrollFrame=true;requestAnimationFrame(updateMobileHeaderScroll);}},{passive:true});
window.addEventListener('resize',updateMobileHeaderScroll);

// Accessible collapsible navigation for mobile screens
const mobileMenuToggle=document.getElementById('mobile-menu-toggle');
const primaryNavigation=document.getElementById('primary-navigation');
if(mobileMenuToggle&&primaryNavigation){
 mobileMenuToggle.addEventListener('click',()=>{
  const expanded=mobileMenuToggle.getAttribute('aria-expanded')==='true';
  mobileMenuToggle.setAttribute('aria-expanded',String(!expanded));
  primaryNavigation.classList.toggle('is-open',!expanded);
  mobileMenuToggle.querySelector('.mobile-menu-icon').textContent=expanded?'☰':'✕';
  mobileMenuToggle.querySelector('.mobile-menu-label').textContent=expanded?'मेनू':'बंद करें';
 });
 primaryNavigation.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{
  primaryNavigation.classList.remove('is-open');
  mobileMenuToggle.setAttribute('aria-expanded','false');
  mobileMenuToggle.querySelector('.mobile-menu-icon').textContent='☰';
  mobileMenuToggle.querySelector('.mobile-menu-label').textContent='मेनू';
 }));
}

document.getElementById('year').textContent=new Date().getFullYear();

// ---- Quick pay (जल्दी भुगतान): name + mobile + product → UPI ----
// Each request is saved as an enquiry (furniture_type "Quick payment — …") so the
// shop sees it in the admin panel, then the customer pays with any UPI app.
let quickPay=null;
function getQuickPayShareUrl(){
 return 'https://razorpay.me/@mysmath';
}
function getQuickPayShareMessage(productName){
 const url=getQuickPayShareUrl();
 const note=String(productName||'').trim().slice(0,80);
 return [
  'नमस्ते 🙏',
  'Rudra Furniture Mart की तरफ़ से भुगतान अनुरोध:',
  note?('विवरण: '+note):'',
  'रक़म भरकर सुरक्षित Razorpay भुगतान करने के लिए इस लिंक का उपयोग करें:',
  url,
  'आप UPI, PhonePe, Google Pay, Paytm, Card या NetBanking से भुगतान कर सकते हैं।'
 ].filter(Boolean).join('\n');
}
function refreshQuickPayShareControls(productName){
 const waHref='https://wa.me/?text='+encodeURIComponent(getQuickPayShareMessage(productName));
 document.querySelectorAll('[data-share-pay-wa]').forEach(a=>{a.href=waHref;});
}
function showPayShareStatus(triggerEl,msg){
 const scope=triggerEl?.closest('.quick-pay-card, .qp-rzp-box')||document;
 const elStatus=scope.querySelector('[data-pay-share-status]');
 if(!elStatus)return;
 elStatus.textContent=msg;
 elStatus.hidden=false;
 clearTimeout(elStatus._t);
 elStatus._t=setTimeout(()=>{elStatus.hidden=true;},3500);
}
async function copyQuickPayLink(triggerEl,productName){
 const url=getQuickPayShareUrl(productName);
 try{
  await navigator.clipboard.writeText(url);
  showPayShareStatus(triggerEl,'भुगतान लिंक कॉपी हो गया — अब कहीं भी पेस्ट करके शेयर करें।');
 }catch{
  const ta=document.createElement('textarea');
  ta.value=url;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');}catch{}
  document.body.removeChild(ta);
  showPayShareStatus(triggerEl,'भुगतान लिंक कॉपी हो गया।');
 }
}
function qpStep(n){[1,2,3].forEach(i=>document.getElementById('qp-step-'+i)?.classList.toggle('is-active',i<=n));}
function qpFormError(msg){
 const errEl=document.getElementById('qp-form-err');
 if(!errEl)return;
 errEl.textContent=msg||'';
 errEl.hidden=!msg;
}
function openQuickPay(productName){
 const form=document.getElementById('quick-pay-form');if(!form)return;
 document.getElementById('quick-pay-step2').hidden=true;document.getElementById('quick-pay-off').hidden=true;form.hidden=false;qpStep(1);qpFormError('');
 const altUpi=document.getElementById('qp-alt-upi');
 if(altUpi)altUpi.open=false;
 if(productName)form.querySelector('input[name="product"]').value=productName;
 refreshQuickPayShareControls(productName||'');
 openLayer('quick-pay-modal');
}
function qpUpiUri(){
 if(!storePayment.upi_id||!quickPay)return '';
 const amount=quickPay.amount?'&am='+encodeURIComponent(quickPay.amount.toFixed(2)):'';
 return 'upi://pay?pa='+encodeURIComponent(storePayment.upi_id)+'&pn='+encodeURIComponent(storePayment.upi_name||'Rudra Furniture Mart')+(storePayment.upi_mc?'&mc='+encodeURIComponent(storePayment.upi_mc):'')+amount+'&cu=INR&tn='+encodeURIComponent('Rudra Furniture Mart payment');
}
function qpRefreshConfirm(){
 if(!quickPay)return;
 const ref=document.getElementById('qp-ref').value.trim();
 const text='नमस्ते Rudra Furniture Mart 🙏\nमैंने UPI से भुगतान कर दिया है।\nनाम: '+quickPay.name+'\nमोबाइल: '+quickPay.phone+'\nसामान: '+quickPay.product+(quickPay.amount?'\nरक़म: ₹'+quickPay.amount.toLocaleString('en-IN'):'')+(ref?'\nUPI ट्रांज़ैक्शन नंबर: '+ref:'')+'\nकृपया भुगतान पक्का करें।';
 document.getElementById('qp-confirm').href=waLink(text);
}
function initQuickPay(){
 refreshQuickPayShareControls('');
 document.querySelectorAll('[data-copy-pay-link]').forEach(btn=>{
  btn.addEventListener('click',()=>{
   const prod=document.querySelector('#quick-pay-form input[name="product"]')?.value||'';
   const inModal=Boolean(btn.closest('#quick-pay-modal'));
   copyQuickPayLink(btn,inModal?prod:'');
  });
 });
 const canShare=typeof navigator.share==='function';
 document.querySelectorAll('[data-native-share-pay]').forEach(btn=>{
  btn.hidden=!canShare;
  if(!canShare)return;
  btn.addEventListener('click',async()=>{
   const prod=btn.closest('#quick-pay-modal')?(document.querySelector('#quick-pay-form input[name="product"]')?.value||''):'';
   const url=getQuickPayShareUrl(prod);
   try{
    await navigator.share({
     title:'जल्दी भुगतान · रुद्र फ़र्नीचर मार्ट',
     text:'रुद्र फ़र्नीचर मार्ट (Rudra Furniture Mart) को ऑनलाइन भुगतान करने के लिए लिंक खोलें:',
     url
    });
   }catch(err){
    if(err&&err.name!=='AbortError')copyQuickPayLink(btn,prod);
   }
  });
 });

 const form=document.getElementById('quick-pay-form');if(!form)return;
 document.querySelectorAll('[data-quick-pay]').forEach(a=>a.addEventListener('click',event=>{event.preventDefault();
  openQuickPay();}));
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  qpFormError('');
  const v=new FormData(form),submit=form.querySelector('button[type="submit"]');
  const name=String(v.get('name')||'').trim(),product=String(v.get('product')||'').trim();
  let phone=String(v.get('phone')||'').replace(/\D/g,'');if(phone.length===12&&phone.startsWith('91'))phone=phone.slice(2);
  const amount=Number(v.get('amount'))||0;
  if(!name){qpFormError('कृपया अपना नाम लिखें।');form.querySelector('input[name="name"]')?.focus();return;}
  if(!/^[6-9][0-9]{9}$/.test(phone)){qpFormError('कृपया सही 10 अंकों का मोबाइल नंबर लिखें।');form.querySelector('input[name="phone"]')?.focus();return;}
  if(!product){qpFormError('कृपया सामान का नाम लिखें।');form.querySelector('input[name="product"]')?.focus();return;}
  if(!storePayment.upi_id){form.hidden=true;document.getElementById('quick-pay-off').hidden=false;return;}
  const html=submit.innerHTML;submit.disabled=true;submit.textContent='एक पल रुकें… (Please wait)';
  quickPay={name,phone,product,amount:amount>0?Math.round(amount):0};
  const {error}=await supabase.from('custom_inquiries').insert({name,phone,furniture_type:('Quick payment — '+product).slice(0,120),budget:quickPay.amount?('₹'+quickPay.amount.toLocaleString('en-IN')).slice(0,80):null,requirements:'जल्दी भुगतान (Quick pay) शुरू किया। UPI से भुगतान की जाँच करें।\nProduct: '+product+(quickPay.amount?'\nAmount: ₹'+quickPay.amount:'\nAmount: customer will enter in UPI app'),status:'new'});
  submit.disabled=false;submit.innerHTML=html;
  if(error)console.error('Quick pay record failed',error);
  const uri=qpUpiUri();
  document.getElementById('qp-summary').replaceChildren(
   el('div',{},[el('span',{text:'नाम'}),el('b',{text:name})]),
   el('div',{},[el('span',{text:'मोबाइल'}),el('b',{text:phone})]),
   el('div',{},[el('span',{text:'सामान'}),el('b',{text:product})]),
   el('div',{},[el('span',{text:'रक़म'}),el('b',{text:quickPay.amount?'₹'+quickPay.amount.toLocaleString('en-IN'):'UPI ऐप में भरें'})])
  );
  document.getElementById('qp-upi-link').href=uri;
  document.getElementById('qp-upi-id').textContent=storePayment.upi_id;
  document.getElementById('qp-payee').textContent=storePayment.upi_name||'Rudra Furniture Mart';
  const qrSrc=storePayment.upi_qr_url||('https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=12&data='+encodeURIComponent('upi://pay?pa='+storePayment.upi_id+'&pn='+(storePayment.upi_name||'Rudra Furniture Mart')+'&cu=INR'));
  document.getElementById('qp-qr').src=qrSrc;document.getElementById('qp-qr-save').href=qrSrc;
  document.getElementById('qp-copy').textContent='कॉपी करें';
  document.getElementById('qp-way-app').hidden=String(storePayment.upi_is_merchant).toLowerCase()!=='true';
  const note=document.getElementById('qp-amount-note');note.hidden=!quickPay.amount;if(quickPay.amount)note.textContent='UPI ऐप में रक़म ₹'+quickPay.amount.toLocaleString('en-IN')+' भरें।';
  document.getElementById('qp-ref').value='';qpRefreshConfirm();
  form.hidden=true;document.getElementById('quick-pay-step2').hidden=false;qpStep(2);
  document.querySelector('.quick-pay-panel').scrollTop=0;
 });
 document.getElementById('qp-ref').addEventListener('input',qpRefreshConfirm);
 document.getElementById('qp-confirm').addEventListener('click',()=>{qpRefreshConfirm();qpStep(3);});
 document.getElementById('qp-back').addEventListener('click',()=>{document.getElementById('quick-pay-step2').hidden=true;form.hidden=false;qpStep(1);});
 document.getElementById('qp-copy').addEventListener('click',async()=>{const b=document.getElementById('qp-copy');try{await navigator.clipboard.writeText(storePayment.upi_id);b.textContent='कॉपी हो गया ✓';}catch{b.textContent=storePayment.upi_id;}});
 if(location.hash==='#pay'){const name=new URLSearchParams(location.search).get('pay_for');openQuickPay(name||'');}
 window.addEventListener('hashchange',()=>{if(location.hash==='#pay')openQuickPay();});
}

initWhatsAppLinks();
initQuickPay();
loadHomepageReviews();
renderRooms();renderTabs();initCatalogueControls();initLaunchBanner();renderProducts();initForm();initCommerce();loadWebsiteMedia();loadStoreProducts();


const inr=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Number(value)||0);
function readCart(){try{cart=JSON.parse(localStorage.getItem(CART_KEY)||'[]').filter(x=>x&&x.id&&Number.isInteger(x.quantity)&&x.quantity>0);}catch{cart=[];}saveCart();}
function saveCart(){localStorage.setItem(CART_KEY,JSON.stringify(cart));const count=cart.reduce((n,x)=>n+x.quantity,0);const badge=document.getElementById('cart-count');if(badge)badge.textContent=count;const floatingCount=document.getElementById('floating-cart-count');if(floatingCount)floatingCount.textContent=count;}
let storeOverlayDepth=0;
let suppressPopCount=0;
function openLayer(id){
 const elNode=document.getElementById(id);if(!elNode)return;
 const wasHidden=elNode.hidden;
 elNode.hidden=false;document.body.classList.add('modal-open');
 if(wasHidden){try{history.pushState({rfmStoreOverlay:id},'');storeOverlayDepth++;}catch{}}
}
function closeLayer(id,{fromPop=false,skipHistory=false}={}){
 const elNode=document.getElementById(id);if(!elNode)return;
 const wasOpen=!elNode.hidden;
 elNode.hidden=true;
 if(!document.querySelector('.commerce-overlay:not([hidden])'))document.body.classList.remove('modal-open');
 if(wasOpen&&!fromPop&&!skipHistory&&storeOverlayDepth>0&&history.state?.rfmStoreOverlay){
  storeOverlayDepth--;
  suppressPopCount++;
  try{history.back();}catch{suppressPopCount=Math.max(0,suppressPopCount-1);}
 }
}
window.addEventListener('popstate',()=>{
 if(suppressPopCount>0){suppressPopCount--;return;}
 const lb=document.querySelector('.product-photo-lightbox');
 if(lb){lb.querySelector('.product-photo-lightbox__close')?.click();return;}
 const openLayers=[...document.querySelectorAll('.commerce-overlay:not([hidden])')];
 if(openLayers.length){
  storeOverlayDepth=Math.max(0,storeOverlayDepth-1);
  closeLayer(openLayers[openLayers.length-1].id,{fromPop:true});
 }
});
function initCommerce(){
 readCart();
 supabase.from('site_settings').select('key,value').in('key',['upi_id','upi_name','upi_qr_url','upi_is_merchant','upi_mc','advance_percent']).then(({data})=>{(data||[]).forEach(x=>storePayment[x.key]=String(x.value||'').replace(/^\"|\"$/g,''));refreshUpiDisplay();});
 document.querySelectorAll('input[name="payment_method"]').forEach(r=>r.addEventListener('change',refreshUpiDisplay));
 const showCart=()=>{renderCart();openLayer('cart-modal');};document.getElementById('open-cart')?.addEventListener('click',showCart);document.getElementById('floating-cart')?.addEventListener('click',showCart);
 document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeLayer(b.dataset.close)));
 document.querySelectorAll('.commerce-overlay').forEach(layer=>layer.addEventListener('click',e=>{if(e.target===layer)closeLayer(layer.id);}));
 document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.commerce-overlay:not([hidden])').forEach(layer=>closeLayer(layer.id));});
 document.getElementById('checkout-start')?.addEventListener('click',startCheckout);
 document.getElementById('checkout-form')?.addEventListener('submit',placeCodOrder);
}
// Purchase popup: payment choice → amounts shown and the confirm button text.
function advancePct(){const n=Number(storePayment.advance_percent);return Number.isFinite(n)&&n>=1&&n<=100?n:10;}
function cartSubtotal(){return cartProducts().reduce((n,x)=>n+x.product.price*x.quantity,0);}
function payChoice(){return document.querySelector('input[name="payment_method"]:checked')?.value||'online';}
function refreshUpiDisplay(){
 const total=cartSubtotal(),pct=advancePct(),adv=Math.ceil(total*pct/100),choice=payChoice();
 document.querySelectorAll('[data-adv-pct]').forEach(n=>n.textContent=String(pct));
 const set=(id,t)=>{const n=document.getElementById(id);if(n)n.textContent=t;};
 set('pay-online-note','UPI, PhonePe, Google Pay, Card या NetBanking से '+inr(total)+' अभी दें · Pay '+inr(total)+' online now');
 set('pay-cod-note','डिलीवरी पर '+inr(total)+' देना है · Pay '+inr(total)+' at delivery');
 set('pay-adv-note','अभी '+inr(adv)+', बाक़ी '+inr(total-adv)+' डिलीवरी पर · '+inr(adv)+' now, '+inr(total-adv)+' on delivery');
 set('pay-full-note','अभी '+inr(total)+' UPI से · '+inr(total)+' now by UPI');
 const upiOff=!storePayment.upi_id;
 document.querySelectorAll('input[value="upi_full"],input[value="upi_advance"]').forEach(r=>{r.disabled=upiOff;if(upiOff&&r.checked){const onlineRadio=document.querySelector('input[value="online"]');if(onlineRadio)onlineRadio.checked=true;else document.querySelector('input[value="cod"]').checked=true;}});
 const now=choice==='upi_advance'?adv:choice==='cod'?0:total;
 const box=document.getElementById('checkout-total');
 if(box){box.replaceChildren(
  el('div',{class:'cart-total-row'},[el('span',{text:'कुल रक़म · Order total'}),el('strong',{text:inr(total)})]),
  el('div',{class:'cart-total-row'},[el('span',{text:'अभी देना · Pay now'}),el('strong',{text:inr(now)})]),
  el('div',{class:'cart-total-row'},[el('span',{text:'डिलीवरी पर · On delivery'}),el('strong',{text:inr(total-now)})]),
  el('small',{text:'डिलीवरी चार्ज (अगर हो) दुकान फ़ोन पर बताएगी · Delivery charges, if any, are confirmed by the shop.'}));}
 const btn=document.getElementById('checkout-submit');
 if(btn&&!btn.disabled){
  if(choice==='cod')btn.textContent='✅ ऑर्डर बुक करें (COD)';
  else if(choice==='online')btn.textContent='💳 Pay Now व बुक करें · '+inr(now);
  else btn.textContent='⚡ अभी Pay व बुक करें · '+inr(now);
 }
 // Keep mini summary bar in sync
 const miniCnt=document.getElementById('co-mini-count');
 const miniTot=document.getElementById('co-mini-total');
 const itemCount=cartProducts().reduce((s,x)=>s+(Number(x.quantity)||0),0);
 if(miniCnt)miniCnt.textContent='🛒 '+itemCount+' सामान';
 if(miniTot)miniTot.textContent=inr(total);
}
function renderCheckoutItems(){
 const root=document.getElementById('checkout-items');if(!root)return;const items=cartProducts();
 root.replaceChildren(...items.map(({id,quantity,product,selected_size,custom_dimensions})=>el('article',{class:'cart-line'},[
  photo(product.image,product.name,'cart-line__image'),el('div',{class:'cart-line__info'},[
   el('strong',{text:product.name}),(selected_size||custom_dimensions)?el('span',{class:'muted',text:(selected_size?'साइज़: '+selected_size:'')+(custom_dimensions?' · नाप: '+custom_dimensions:'')}):null,
   el('span',{class:'muted',text:inr(product.price)+' / पीस'}),
   el('div',{class:'quantity-control'},[
    el('button',{type:'button','aria-label':'एक कम करें',text:'−',onclick:()=>{changeQuantity(id,quantity-1);if(!cartProducts().length){closeLayer('checkout-modal');return;}renderCheckoutItems();refreshUpiDisplay();}}),el('span',{text:String(quantity)}),
    el('button',{type:'button','aria-label':'एक और जोड़ें',text:'+',onclick:()=>{changeQuantity(id,quantity+1);renderCheckoutItems();refreshUpiDisplay();}}),
    el('button',{type:'button',class:'remove-item',text:'हटाएँ · Remove',onclick:()=>{changeQuantity(id,0);if(!cartProducts().length){closeLayer('checkout-modal');return;}renderCheckoutItems();refreshUpiDisplay();}})
   ])
  ].filter(Boolean)),el('strong',{text:inr(product.price*quantity)})
 ])));
}
// Quantity of a product already in the cart (all sizes), and a stepper to change it from the product card.
function cartQtyOf(id,size){return cart.filter(x=>x.id===id&&(size===undefined||x.selected_size===size)).reduce((n,x)=>n+x.quantity,0);}
function changeCartQty(product,size,delta){
 const it=cart.find(x=>x.id===product.id&&x.selected_size===size&&!x.custom_dimensions);
 if(!it){if(delta>0)addToCart(product,size,'',false);return;}
 if(delta>0&&product.stock_qty!=null&&cartQtyOf(product.id)+delta>product.stock_qty){cartToast(`⚡ सिर्फ़ ${Math.max(product.stock_qty,0)} बचे हैं · Only ${Math.max(product.stock_qty,0)} left`);return;}
 it.quantity=Math.min(100,it.quantity+delta);if(it.quantity<=0)cart.splice(cart.indexOf(it),1);
 saveCart();renderCart();renderProducts();
}
function cartToast(msg){let t=document.getElementById('cart-toast');if(!t){t=el('div',{id:'cart-toast',class:'cart-toast',role:'status'});document.body.append(t);}t.textContent=msg;t.classList.add('show');clearTimeout(cartToast.t);cartToast.t=setTimeout(()=>t.classList.remove('show'),1800);}
function addToCart(product,selectedSize='',customDimensions='',openCart=true){
 if(!cartOn()){productEnquiry(product);return;}
 if(!product.id||product.price==null||product.price_type!=='fixed'){productEnquiry(product);return;}
 if(product.stock_qty!=null&&cartQtyOf(product.id)+1>product.stock_qty){cartToast(product.stock_qty<=0?'🚫 यह अभी स्टॉक में नहीं है · Out of stock':`⚡ सिर्फ़ ${product.stock_qty} बचे हैं · Only ${product.stock_qty} left`);if(product.stock_qty<=0){productEnquiry(product,selectedSize,customDimensions,{mode:'notify'});}return;}
 const found=cart.find(x=>x.id===product.id&&x.selected_size===selectedSize&&x.custom_dimensions===customDimensions);if(found)found.quantity=Math.min(100,found.quantity+1);else cart.push({id:product.id,quantity:1,selected_size:selectedSize,custom_dimensions:customDimensions});
 saveCart();renderCart();trackCartAdd(product);
 if(openCart){renderProducts();startCheckout();}else{cartToast('✓ कार्ट में जुड़ा · Added to cart');renderProducts();}
}
function cartProducts(){return cart.map(item=>({...item,product:PRODUCTS.find(p=>p.id===item.id)})).filter(x=>x.product&&x.product.price!=null&&x.product.price_type==='fixed');}
function renderCart(){
 const root=document.getElementById('cart-items'),summary=document.getElementById('cart-summary'),items=cartProducts();root.replaceChildren();summary.replaceChildren();
 if(!items.length){root.append(el('p',{class:'muted',text:'आपका कार्ट अभी ख़ाली है। ऑर्डर करने के लिए कोई फ़र्नीचर जोड़ें।'}));document.getElementById('checkout-start').disabled=true;document.getElementById('checkout-start').textContent='कार्ट ख़ाली है · Cart Empty';return;}
 document.getElementById('checkout-start').disabled=false;document.getElementById('checkout-start').textContent='💳 आगे बढ़ें — नाम, पता व Pay Now →';
 items.forEach(({id,quantity,product,selected_size,custom_dimensions})=>root.append(el('article',{class:'cart-line'},[
  photo(product.image,product.name,'cart-line__image'),el('div',{class:'cart-line__info'},[
   el('strong',{text:product.name}),el('span',{class:'muted',text:(selected_size?'Size: '+selected_size:'')+(custom_dimensions?' · Custom: '+custom_dimensions:'')}),el('span',{class:'muted',text:inr(product.price)+' each'}),
   el('div',{class:'quantity-control'},[
    el('button',{type:'button',text:'−',onclick:()=>changeQuantity(id,quantity-1)}),el('span',{text:String(quantity)}),
    el('button',{type:'button',text:'+',onclick:()=>changeQuantity(id,quantity+1)}),
    el('button',{type:'button',class:'remove-item',text:'Remove',onclick:()=>changeQuantity(id,0)})
   ])
  ]),el('strong',{text:inr(product.price*quantity)})
 ])));
 const subtotal=items.reduce((n,x)=>n+x.product.price*x.quantity,0);
 summary.append(el('div',{class:'cart-total-row'},[el('span',{text:'Subtotal'}),el('strong',{text:inr(subtotal)})]),el('p',{class:'muted',text:'Delivery charges, if any, will be confirmed by the showroom before dispatch.'}));
}
function changeQuantity(id,quantity){const sp=PRODUCTS.find(p=>p.id===id);if(sp&&sp.stock_qty!=null&&quantity>cartQtyOf(id)&&quantity>sp.stock_qty){cartToast(`⚡ सिर्फ़ ${Math.max(sp.stock_qty,0)} बचे हैं · Only ${Math.max(sp.stock_qty,0)} left`);return;}if(quantity<=0)cart=cart.filter(x=>x.id!==id);else{const item=cart.find(x=>x.id===id);if(item)item.quantity=Math.min(100,quantity);}saveCart();renderCart();}
// ---- 3-Step Checkout Wizard Controller ----
const LAST_ADDR_KEY='rfm_last_checkout_addr_v1';
let checkoutStep=1;
let coWizardBound=false;
function readSavedCheckoutAddr(){
 try{const o=JSON.parse(localStorage.getItem(LAST_ADDR_KEY)||'{}');return (o&&typeof o==='object')?o:{};}catch{return {};}
}
function saveCheckoutAddr(customer){
 try{
  localStorage.setItem(LAST_ADDR_KEY,JSON.stringify({
   full_name:customer.full_name||'',
   phone:customer.phone||'',
   email:customer.email||'',
   address_line:customer.address_line||'',
   city:customer.city||'Jaunpur',
   state:customer.state||'Uttar Pradesh',
   pincode:customer.pincode||''
  }));
 }catch{}
}
function clearCheckoutStepErrors(){
 document.querySelectorAll('#checkout-form .is-invalid').forEach(n=>n.classList.remove('is-invalid'));
 document.querySelectorAll('#checkout-form [data-co-msg]').forEach(n=>{n.textContent='';n.hidden=true;});
 const msg=document.getElementById('checkout-message');
 if(msg){msg.textContent='';msg.hidden=true;}
}
function showCheckoutError(step,text,fieldEl){
 const stepMsg=document.querySelector('#checkout-form [data-co-msg="'+step+'"]');
 const fallbackMsg=document.getElementById('checkout-message');
 const target=stepMsg||fallbackMsg;
 if(target){
  target.textContent=text;
  target.hidden=false;
  target.scrollIntoView({behavior:'smooth',block:'nearest'});
 }
 if(fieldEl){
  fieldEl.classList.add('is-invalid');
  fieldEl.focus({preventScroll:true});
  fieldEl.scrollIntoView({behavior:'smooth',block:'center'});
 }
}
function validateCheckoutStep(step){
 const form=document.getElementById('checkout-form');
 if(!form)return false;
 clearCheckoutStepErrors();
 const nameEl=form.elements.full_name;
 const phoneEl=form.elements.phone;
 const emailEl=form.elements.email;
 const addrEl=form.elements.address_line;
 const cityEl=form.elements.city;
 const pinEl=form.elements.pincode;
 const name=String(nameEl?.value||'').trim();
 const phoneDigits=String(phoneEl?.value||'').replace(/\D/g,'');
 const phone=phoneDigits.length>=10?phoneDigits.slice(-10):phoneDigits;
 const email=String(emailEl?.value||'').trim().replace(/\s+/g,'');
 if(phoneEl&&phoneDigits.length>10)phoneEl.value=phone;
 if(emailEl&&email!==emailEl.value)emailEl.value=email;
 const addr=String(addrEl?.value||'').trim();
 const city=String(cityEl?.value||'').trim();
 const pin=String(pinEl?.value||'').replace(/\D/g,'');
 if(pinEl&&pin!==pinEl.value)pinEl.value=pin;
 if(step===1){
  if(name.length<2){showCheckoutError(1,'कृपया अपना पूरा नाम लिखें (कम से कम 2 अक्षर)।',nameEl);return false;}
  if(phone.length!==10||!/^[6-9]/.test(phone)){showCheckoutError(1,'सही 10 अंकों का मोबाइल नंबर लिखें (जैसे 9876543210)।',phoneEl);return false;}
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){showCheckoutError(1,'सही ईमेल लिखें — ऑर्डर की पुष्टि व बिल इसी पर आएगा।',emailEl);return false;}
  return true;
 }
 if(step===2){
  if(addr.length<5){showCheckoutError(2,'कृपया पूरा डिलीवरी पता लिखें (मकान नं., गली, गाँव / मोहल्ला)।',addrEl);return false;}
  if(!city){showCheckoutError(2,'कृपया अपने शहर का नाम लिखें।',cityEl);return false;}
  if(!/^[1-9][0-9]{5}$/.test(pin)){showCheckoutError(2,'कृपया सही 6 अंकों का पिन कोड लिखें (जैसे 222125)।',pinEl);return false;}
  return true;
 }
 return true;
}
function updateCheckoutReviewChip(){
 const chip=document.getElementById('co-review-chip');
 const form=document.getElementById('checkout-form');
 if(!chip||!form)return;
 const name=String(form.elements.full_name?.value||'').trim();
 const phone=String(form.elements.phone?.value||'').replace(/\D/g,'').slice(-10);
 const addr=String(form.elements.address_line?.value||'').trim();
 const city=String(form.elements.city?.value||'').trim();
 const pin=String(form.elements.pincode?.value||'').trim();
 chip.replaceChildren(
  el('strong',{text:'📍 '+name+' · '+phone}),
  el('div',{text:addr+(city?', '+city:'')+(pin?' - '+pin:'')})
 );
}
function setCheckoutStep(step){
 const clamped=Math.max(1,Math.min(3,Number(step)||1));
 checkoutStep=clamped;
 document.querySelectorAll('#checkout-form .co-pane').forEach(p=>{
  p.hidden=Number(p.dataset.coPane)!==clamped;
 });
 const stepBtns=[...document.querySelectorAll('#co-stepper .co-step')];
 const stepLines=[...document.querySelectorAll('#co-stepper .co-step__line')];
 stepBtns.forEach(b=>{
  const n=Number(b.dataset.coGoto);
  b.classList.toggle('is-active',n===clamped);
  b.classList.toggle('is-done',n<clamped);
  b.setAttribute('aria-selected',String(n===clamped));
 });
 stepLines.forEach((ln,i)=>ln.classList.toggle('is-done',i+1<clamped));
 const savedHint=document.getElementById('co-saved-hint');
 if(savedHint&&clamped!==1)savedHint.hidden=true;
 clearCheckoutStepErrors();
 if(clamped===3){updateCheckoutReviewChip();refreshUpiDisplay();}
 const panel=document.querySelector('#checkout-modal .checkout-panel');
 if(panel)panel.scrollTop=0;
}
function initCheckoutWizard(){
 if(coWizardBound)return;
 coWizardBound=true;
 const form=document.getElementById('checkout-form');
 form?.addEventListener('input',e=>{
  if(e.target?.classList?.contains('is-invalid'))e.target.classList.remove('is-invalid');
  document.querySelectorAll('#checkout-form [data-co-msg]').forEach(n=>{n.hidden=true;});
 });
 form?.addEventListener('keydown',e=>{
  if(e.key!=='Enter')return;
  if(e.target?.tagName==='TEXTAREA')return;
  if(checkoutStep===1){
   e.preventDefault();
   if(validateCheckoutStep(1))setCheckoutStep(2);
  }else if(checkoutStep===2){
   e.preventDefault();
   if(validateCheckoutStep(2))setCheckoutStep(3);
  }
 });
 document.getElementById('co-toggle-items')?.addEventListener('click',e=>{
  const drawer=document.getElementById('checkout-items');
  if(!drawer)return;
  const open=drawer.hidden;
  drawer.hidden=!open;
  e.currentTarget.setAttribute('aria-expanded',String(open));
  e.currentTarget.textContent=open?'सामान छुपाएँ ▴':'सामान देखें / बदलें ▾';
 });
 document.querySelectorAll('[data-co-next]').forEach(btn=>btn.addEventListener('click',()=>{
  const target=Number(btn.dataset.coNext);
  if(validateCheckoutStep(checkoutStep))setCheckoutStep(target);
 }));
 document.querySelectorAll('[data-co-back]').forEach(btn=>btn.addEventListener('click',()=>{
  setCheckoutStep(Number(btn.dataset.coBack));
 }));
 document.querySelectorAll('#co-stepper [data-co-goto]').forEach(btn=>btn.addEventListener('click',()=>{
  const target=Number(btn.dataset.coGoto);
  if(target<=checkoutStep){setCheckoutStep(target);return;}
  if(target===2&&validateCheckoutStep(1))setCheckoutStep(2);
  else if(target===3&&validateCheckoutStep(1)&&validateCheckoutStep(2))setCheckoutStep(3);
 }));
 document.getElementById('co-jump-pay')?.addEventListener('click',()=>{
  if(validateCheckoutStep(1)&&validateCheckoutStep(2))setCheckoutStep(3);
 });
}
function startCheckout(){
 if(!cartProducts().length){cartToast('कार्ट ख़ाली है — पहले कोई फ़र्नीचर जोड़ें');return;}
 // Close Cart & Product Detail overlays WITHOUT firing async history.back() (prevents race that slams Checkout shut!)
 const cartModal=document.getElementById('cart-modal');
 if(cartModal&&!cartModal.hidden)closeLayer('cart-modal',{skipHistory:true});
 const prodModal=document.getElementById('product-modal');
 if(prodModal&&!prodModal.hidden)closeLayer('product-modal',{skipHistory:true});
 initCheckoutWizard();
 const form=document.getElementById('checkout-form');
 const stepper=document.getElementById('co-stepper');
 const mini=document.getElementById('co-mini-summary');
 const drawer=document.getElementById('checkout-items');
 const togBtn=document.getElementById('co-toggle-items');
 if(form)form.hidden=false;
 if(stepper)stepper.hidden=false;
 if(mini)mini.hidden=false;
 if(drawer)drawer.hidden=true;
 if(togBtn){togBtn.setAttribute('aria-expanded','false');togBtn.textContent='सामान देखें / बदलें ▾';}
 document.getElementById('order-success').hidden=true;
 clearCheckoutStepErrors();
 // Default Pay Now (online) checked so customer books & pays smoothly right away
 const onlineRadio=document.querySelector('input[name="payment_method"][value="online"]');
 if(onlineRadio&&!onlineRadio.disabled)onlineRadio.checked=true;
 // Auto-prefill from last order address (keeps blank fields filled without overwriting edits)
 const saved=readSavedCheckoutAddr();
 if(form){
  ['full_name','phone','email','address_line','city','state','pincode'].forEach(k=>{
   const elIn=form.elements[k];
   if(elIn&&!elIn.value&&saved[k])elIn.value=saved[k];
  });
  const ready=String(form.elements.full_name?.value||'').trim().length>=2
   && String(form.elements.phone?.value||'').replace(/\D/g,'').length>=10
   && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(form.elements.email?.value||'').trim())
   && String(form.elements.address_line?.value||'').trim().length>=5
   && /^[1-9][0-9]{5}$/.test(String(form.elements.pincode?.value||'').replace(/\D/g,''));
  const hint=document.getElementById('co-saved-hint');
  if(hint)hint.hidden=!ready;
 }
 renderCheckoutItems();refreshUpiDisplay();
 setCheckoutStep(1);
 const coModal=document.getElementById('checkout-modal');
 if(coModal&&coModal.hidden)openLayer('checkout-modal');
}
async function placeCodOrder(event){
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type=submit]');
 if(checkoutStep===1){if(validateCheckoutStep(1))setCheckoutStep(2);return;}
 if(checkoutStep===2){if(validateCheckoutStep(2))setCheckoutStep(3);return;}
 if(!validateCheckoutStep(1)){setCheckoutStep(1);return;}
 if(!validateCheckoutStep(2)){setCheckoutStep(2);return;}
 const values=new FormData(form),phone=String(values.get('phone')||'').replace(/\D/g,'').slice(-10);
 const email=String(values.get('email')||'').trim().replace(/\s+/g,'');
 const items=cartProducts();if(!items.length){showCheckoutError(3,'कार्ट ख़ाली है · Your cart is empty.');return;}
 const choice=payChoice();
 const method=choice==='cod'?'cod':choice==='online'?'online':'upi',plan=choice==='upi_advance'?'advance':'full';
 if(method==='upi'&&!storePayment.upi_id){showCheckoutError(3,'UPI अभी चालू नहीं है, अभी भुगतान करें (Pay Now) या कैश ऑन डिलीवरी चुनें।');return;}
 button.disabled=true;button.textContent='ऑर्डर बुक हो रहा है…';clearCheckoutStepErrors();
 const customer={full_name:String(values.get('full_name')).trim(),phone,email,address_line:String(values.get('address_line')).trim(),city:String(values.get('city')).trim(),state:String(values.get('state')||'Uttar Pradesh').trim(),pincode:String(values.get('pincode')).trim(),notes:String(values.get('notes')||'').trim()||null,payment_plan:plan};
 saveCheckoutAddr(customer);
 const orderItems=items.map(x=>({product_id:x.id,quantity:x.quantity,selected_size:x.selected_size||null,custom_dimensions:x.custom_dimensions||null}));
 let data=null,error=null;
 try{
  ({data,error}=await supabase.rpc('place_order',{p_customer:customer,p_items:orderItems,p_payment_method:method,p_coupon:null}));
  if(error&&method==='online'&&/not available/i.test(String(error.message||''))){
   ({data,error}=await supabase.rpc('place_order',{p_customer:customer,p_items:orderItems,p_payment_method:'upi',p_coupon:null}));
  }
 }catch(netErr){
  error=netErr||{message:'इंटरनेट कनेक्शन जाँचकर दोबारा प्रयास करें।'};
 }finally{
  button.disabled=false;refreshUpiDisplay();
 }
 if(error||!data){showCheckoutError(3,error?.message||'ऑर्डर नहीं हो पाया, जानकारी जाँचकर दोबारा कोशिश करें।');return;}
 flushEmailAlerts();
 cart=[];saveCart();renderProducts();
 form.hidden=true;
 document.getElementById('checkout-items').hidden=true;
 const stepper=document.getElementById('co-stepper');if(stepper)stepper.hidden=true;
 const mini=document.getElementById('co-mini-summary');if(mini)mini.hidden=true;
 const hint=document.getElementById('co-saved-hint');if(hint)hint.hidden=true;
 if(method==='online'){payOnline(data,customer);return;}
 orderConfirmed(data,customer,method,items);
}
// Confirmation screen after the order: what was ordered, what to pay now, UPI details + UTR box.
function orderConfirmed(data,customer,method,items){
 const success=document.getElementById('order-success');success.hidden=false;
 const payNow=Number(data.pay_now)||0,total=Number(data.total)||0,isAdv=data.payment_plan==='advance';
 const kids=[
  el('div',{class:'order-success__mark',text:'✓'}),el('h3',{text:'आपका ऑर्डर बुक हो गया! · Order booked!'}),
  el('p',{text:'ऑर्डर नंबर · Order no.: '+data.order_number}),el('p',{text:'सामान · Items: '+items.map(x=>x.product.name+' × '+x.quantity).join(', ')}),
  el('p',{text:'कुल रक़म · Total: '+inr(total)}),
  el('p',{text:method==='cod'?'💵 कैश ऑन डिलीवरी — डिलीवरी पर '+inr(total)+' देना है। · Pay '+inr(total)+' at delivery.':isAdv?'📱 एडवांस: अभी '+inr(payNow)+' भुगतान करें, बाक़ी '+inr(total-payNow)+' डिलीवरी पर। · Advance '+inr(payNow)+' now, '+inr(total-payNow)+' on delivery.':'📱 पूरा भुगतान: अभी '+inr(payNow)+' भुगतान करें। · Pay '+inr(payNow)+' now.'}),
  el('p',{class:'order-mail-note',text:'📧 ऑर्डर की सूचना '+customer.email+' तथा एडमिन/मैनेजर को ईमेल से भेज दी गई है। · Booking confirmation emailed to you, Admin & Manager.'})
 ];
 if(method==='upi'&&storePayment.upi_id){
  const upiUri='upi://pay?pa='+encodeURIComponent(storePayment.upi_id)+'&pn='+encodeURIComponent(storePayment.upi_name||'Rudra Furniture Mart')+(storePayment.upi_mc?'&mc='+encodeURIComponent(storePayment.upi_mc):'')+'&am='+encodeURIComponent(payNow.toFixed(2))+'&cu=INR&tn='+encodeURIComponent('Order '+data.order_number);
  const merchant=String(storePayment.upi_is_merchant).toLowerCase()==='true';
  const utr=el('input',{name:'utr',required:'',minlength:6,maxlength:100,placeholder:'भुगतान के बाद UPI नंबर / UTR'});
  const st=el('p',{class:'message',role:'status'});
  const payStateBox=el('div');
  const proof=el('form',{class:'form',onsubmit:async(e)=>{e.preventDefault();const b=e.currentTarget.querySelector('button[type=submit]');b.disabled=true;st.textContent='भेज रहे हैं… · Verifying…';payStateBox.replaceChildren();
   const {data:r,error:er}=await supabase.rpc('submit_customer_upi_payment',{p_order_number:data.order_number,p_phone:customer.phone,p_amount:payNow,p_transaction_reference:utr.value.trim(),p_email:customer.email});
   b.disabled=false;
   if(er||!r?.ok){
    st.textContent='';
    payStateBox.replaceChildren(el('div',{class:'pay-result-box is-failed'},[
     el('span',{class:'pay-result-badge is-failed',text:'❌ भुगतान विफल · Payment Failed'}),
     el('p',{text:er?.message||r?.message||'भुगतान की पुष्टि नहीं हो सकी। कृपया UTR जाँचकर दोबारा प्रयास करें। · Payment confirmation failed. Please check UTR and retry.'})
    ]));
    return;
   }
   flushEmailAlerts();
   st.textContent='';
   b.hidden=true;
   payStateBox.replaceChildren(el('div',{class:'pay-result-box is-paid'},[
    el('span',{class:'pay-result-badge is-paid',text:'✅ भुगतान सफल / सबमिट · Payment Submitted'}),
    el('p',{text:'भुगतान विवरण (UTR: '+utr.value.trim()+') सफलतापूर्वक भेज दिया गया है। एडमिन और मैनेजर को ईमेल चला गया है — वे जाँच के बाद और पूरा भुगतान होते ही पक्का बिल (PDF) जारी करेंगे।'})
   ]));
  }},[
   el('label',{},[el('span',{text:'भुगतान के बाद UPI नंबर (UTR) लिखें · Enter UTR after paying'}),utr]),
   el('button',{class:'btn btn--green',type:'submit',text:'✅ मैंने भुगतान कर दिया · I have paid'}),st,payStateBox]);
  kids.push(el('div',{class:'upi-payment-info'},[
   el('strong',{text:'📱 '+inr(payNow)+' अभी भुगतान करें · Pay '+inr(payNow)+' now'}),
   el('p',{text:storePayment.upi_id+' · '+(storePayment.upi_name||'Rudra Furniture Mart')}),
   el('img',{src:storePayment.upi_qr_url||('https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=12&data='+encodeURIComponent(upiUri)),alt:'UPI QR',style:'width:190px;max-width:100%;height:auto;border:1px solid #e4d5bd;border-radius:12px;padding:8px;background:#fff'}),
   storePayment.upi_qr_url?el('p',{class:'muted',text:'QR स्कैन करके '+inr(payNow)+' डालें · Scan and enter '+inr(payNow)}):null,
   el('div',{class:'pay-result-actions'},[
    el('button',{type:'button',class:'btn btn--green',text:'💳 अभी भुगतान करें (Razorpay) · Pay Now',onclick:()=>payOnline(data,customer)}),
    el('button',{type:'button',class:'btn btn--outline',text:'UPI ID कॉपी करें · Copy UPI ID',onclick:async(e)=>{try{await navigator.clipboard.writeText(storePayment.upi_id);e.currentTarget.textContent='कॉपी हो गई ✓';}catch{prompt('UPI ID',storePayment.upi_id);}}}),
    merchant?el('a',{class:'btn btn--outline',href:upiUri,rel:'nofollow',text:'UPI ऐप खोलें · Open UPI app'}):null
   ].filter(Boolean)),
   proof
  ].filter(Boolean)));
 }
 if(method==='cod'){
  kids.push(el('button',{type:'button',class:'btn btn--green btn--lg',text:'💳 अभी ऑनलाइन भुगतान करें · Pay Now Online ('+inr(total)+')',onclick:()=>payOnline(data,customer)}));
 }
 kids.push(
  el('a',{class:'btn btn--royal',href:'/order-bill.html?order='+encodeURIComponent(data.order_number),text:'📦 मेरा ऑर्डर ट्रैक करें व बिल देखें'}),
  el('a',{class:'btn btn--outline',href:'https://wa.me/919451713626?text='+encodeURIComponent('नमस्ते Rudra Furniture Mart, मैंने ऑर्डर '+data.order_number+' बुक किया है।'),target:'_blank',rel:'noopener',text:'💬 WhatsApp पर बात करें'}),
  el('button',{class:'btn btn--outline',type:'button',text:'✨ नए फ़र्नीचर देखें · Shop More',onclick:()=>{closeLayer('checkout-modal');document.getElementById('products')?.scrollIntoView({behavior:'smooth'});}}));
 success.replaceChildren(el('div',{class:'order-success'},kids));
 success.scrollIntoView({behavior:'smooth',block:'start'});
}
// ---- Razorpay online payment + Alert Flush ----
const PAY_FN='https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/razorpay';
const ALERT_FN='https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/send-alert';
function flushEmailAlerts(){
 try{fetch(ALERT_FN,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({flush:true})}).catch(()=>{});}catch{}
}
async function payFn(body){
 const r=await fetch(PAY_FN,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const j=await r.json().catch(()=>({}));
 return {...j,ok:r.ok&&j?.ok!==false,status:r.status,message:j?.message||(r.ok?'':'HTTP '+r.status)};
}
function loadRzp(){return window.Razorpay?Promise.resolve():new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://checkout.razorpay.com/v1/checkout.js';sc.onload=ok;sc.onerror=()=>no(new Error('Could not load Razorpay'));document.head.append(sc);});}
function payScreen(order,customer,state,text,meta={}){
 const box=document.getElementById('order-success');box.hidden=false;
 const ok=state==='paid',failed=state==='failed',wait=state==='wait';
 const cls='order-success '+(ok?'order-success--paid':failed?'order-success--failed':'order-success--wait');
 const mark=ok?'✓':failed?'✕':wait?'⏳':'!';
 const heading=ok?'भुगतान सफल! · Payment Successful':failed?'भुगतान विफल · Payment Failed':wait?'भुगतान खुल रहा है… · Opening payment…':'ऑर्डर बुक — भुगतान बाक़ी · Payment Pending';
 const badgeText=ok?'✅ भुगतान सफल · PAYMENT SUCCESSFUL':failed?'❌ भुगतान विफल · PAYMENT FAILED':wait?'⏳ भुगतान प्रक्रिया चल रही है…':'⏳ भुगतान बाक़ी';
 const badgeCls=ok?'is-paid':failed?'is-failed':'is-wait';
 const paidAmt=meta.paidAmount!=null?meta.paidAmount:order.total;
 const detailsBox=el('div',{class:'pay-result-box '+badgeCls},[
  el('div',{class:'pay-result-row'},[el('span',{text:'ऑर्डर नंबर · Order No.'}),el('strong',{text:order.order_number})]),
  el('div',{class:'pay-result-row'},[el('span',{text:'कुल रक़म · Order Total'}),el('strong',{text:inr(order.total)})]),
  ok?el('div',{class:'pay-result-row'},[el('span',{text:'मिला भुगतान · Amount Paid'}),el('strong',{text:inr(paidAmt)})]):null,
  meta.paymentId?el('div',{class:'pay-result-row'},[el('span',{text:'लेन-देन आईडी · Payment ID'}),el('strong',{text:meta.paymentId})]):null
 ].filter(Boolean));
 const actions=[
  !ok&&!wait?el('button',{class:'btn btn--green btn--lg',type:'button',text:'💳 फिर से अभी भुगतान करें · Retry Pay Now',onclick:()=>payOnline(order,customer)}):null,
  failed&&meta.showQuickLink?el('a',{class:'btn btn--royal',href:'https://razorpay.me/@mysmath',target:'_blank',rel:'noopener',text:'🔗 Razorpay लिंक से भुगतान करें · Pay via Razorpay Link'}):null,
  ok?el('a',{class:'btn btn--green',href:'/order-bill.html?order='+encodeURIComponent(order.order_number),text:'🧾 मेरा ऑर्डर व बिल देखें · View Order & Bill'}):null,
  el('a',{class:'btn btn--outline',href:'https://wa.me/919451713626?text='+encodeURIComponent('नमस्ते Rudra Furniture Mart, मेरा ऑर्डर '+order.order_number+(ok?' का ऑनलाइन भुगतान सफल हो गया है ('+(meta.paymentId||'')+').':' का भुगतान पूरा नहीं हो पाया, कृपया सहायता करें।')),target:'_blank',rel:'noopener',text:'💬 WhatsApp'}),
  el('button',{class:'btn btn--outline',type:'button',text:'और सामान देखें · Continue shopping',onclick:()=>closeLayer('checkout-modal')})
 ].filter(Boolean);
 box.replaceChildren(el('div',{class:cls},[
  el('div',{class:'order-success__mark',text:mark}),
  el('span',{class:'pay-result-badge '+badgeCls,text:badgeText}),
  el('h3',{text:heading}),
  detailsBox,
  text?el('p',{text}):null,
  ok?el('p',{class:'order-mail-note',text:'📧 भुगतान और ऑर्डर की सूचना '+(customer.email?customer.email+' तथा ':'')+'एडमिन और मैनेजर को ईमेल कर दी गई है। वे जाँचकर आपका पक्का बिल (PDF) जारी करेंगे। · Payment confirmation sent to Admin & Manager to verify and generate your bill.'}):null,
  failed?el('p',{class:'order-mail-note',text:'आपका ऑर्डर ('+order.order_number+') सुरक्षित है। कृपया फिर से भुगतान करें या सहायता के लिए कॉल/WhatsApp करें। · Your order booking is saved; retry payment anytime.'}):null,
  el('div',{class:'pay-result-actions'},actions)
 ].filter(Boolean)));
 box.scrollIntoView({behavior:'smooth',block:'start'});
}
function showPayNowPortal(order,customer){
 const box=document.getElementById('order-success');box.hidden=false;
 const payAmt=Number(order.pay_now??order.total)||Number(order.total)||0;
 const refInput=el('input',{name:'payment_ref',required:'',minlength:6,maxlength:100,placeholder:'जैसे: pay_... या 12 अंकों का UPI UTR नंबर'});
 const statusEl=el('p',{class:'message',role:'status'});
 const upiIdVal=String(storePayment.upi_id||'').trim();
 const upiUri=upiIdVal?'upi://pay?pa='+encodeURIComponent(upiIdVal)+'&pn='+encodeURIComponent(storePayment.upi_name||'Rudra Furniture Mart')+(storePayment.upi_mc?'&mc='+encodeURIComponent(storePayment.upi_mc):'')+'&am='+encodeURIComponent(payAmt.toFixed(2))+'&cu=INR&tn='+encodeURIComponent('Order '+order.order_number):'';
 const merchant=String(storePayment.upi_is_merchant).toLowerCase()==='true';
 const confirmForm=el('form',{class:'form',onsubmit:async(e)=>{
  e.preventDefault();
  const ref=refInput.value.trim();
  const submitBtn=e.currentTarget.querySelector('button[type="submit"]');
  if(ref.length<6){statusEl.textContent='कृपया सही Payment ID या UPI UTR नंबर (कम से कम 6 अक्षर) लिखें।';return;}
  submitBtn.disabled=true;statusEl.textContent='भुगतान की पुष्टि हो रही है… · Confirming payment…';
  const {data:r,error:er}=await supabase.rpc('submit_customer_upi_payment',{p_order_number:order.order_number,p_phone:customer.phone,p_amount:payAmt,p_transaction_reference:ref,p_email:customer.email});
  submitBtn.disabled=false;
  if(er||!r?.ok){
   payScreen(order,customer,'failed',(er?.message||r?.message||'भुगतान की पुष्टि नहीं हो सकी। कृपया Payment ID / UTR जाँचकर दोबारा प्रयास करें।')+' · Payment verification failed.',{paymentId:ref,showQuickLink:true});
   return;
  }
  flushEmailAlerts();
  payScreen(order,customer,'paid','आपका भुगतान विवरण सफलतापूर्वक दर्ज हो गया है! एडमिन और मैनेजर इसकी जाँच करके आपका पक्का बिल (PDF) जारी करेंगे। · Payment received! Admin & Manager will verify and generate your bill.',{paymentId:ref,paidAmount:payAmt});
 }},[
  el('label',{},[
   el('span',{text:'भुगतान के बाद Razorpay Payment ID या UPI UTR नंबर लिखें · Enter Payment ID / UTR after paying'}),
   refInput
  ]),
  el('div',{class:'pay-result-actions'},[
   el('button',{type:'submit',class:'btn btn--green btn--lg',text:'✅ भुगतान पूरा हो गया — पुष्टि करें · Confirm Payment Successful'}),
   el('button',{type:'button',class:'btn btn--outline',text:'❌ भुगतान पूरा नहीं हुआ / विफल · Payment Failed / Cancelled',onclick:()=>payScreen(order,customer,'failed','भुगतान पूरा नहीं हुआ या रद्द किया गया। आपका ऑर्डर ('+order.order_number+') सुरक्षित है — आप नीचे से फिर से भुगतान कर सकते हैं। · Payment not completed or cancelled.',{showQuickLink:true})})
  ]),
  statusEl
 ]);
 const upiBlock=upiIdVal?el('details',{class:'upi-payment-info'},[
  el('summary',{style:'cursor:pointer;font-weight:700',text:'📱 या सीधे दुकान के UPI QR / UPI ID ('+upiIdVal+') से भुगतान करें'}),
  el('p',{style:'margin:8px 0 4px',text:upiIdVal+' · '+(storePayment.upi_name||'Rudra Furniture Mart')}),
  el('img',{src:storePayment.upi_qr_url||('https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=12&data='+encodeURIComponent(upiUri)),alt:'UPI QR',style:'width:180px;max-width:100%;height:auto;border:1px solid #e4d5bd;border-radius:12px;padding:8px;background:#fff'}),
  el('div',{class:'pay-result-actions',style:'margin-top:8px'},[
   el('button',{type:'button',class:'btn btn--outline',text:'UPI ID कॉपी करें · Copy UPI ID',onclick:async(e)=>{try{await navigator.clipboard.writeText(upiIdVal);e.currentTarget.textContent='कॉपी हो गई ✓';}catch{prompt('UPI ID',upiIdVal);}}}),
   merchant?el('a',{class:'btn btn--outline',href:upiUri,rel:'nofollow',text:'UPI ऐप खोलें · Open UPI app'}):null
  ].filter(Boolean))
 ]):null;
 box.replaceChildren(el('div',{class:'order-success'},[
  el('div',{class:'order-success__mark',text:'✓'}),
  el('span',{class:'pay-result-badge is-wait',text:'🛒 ऑर्डर बुक — अब भुगतान करें · ORDER BOOKED — PAY NOW'}),
  el('h3',{text:'💳 अभी भुगतान करें · Pay Now ('+inr(payAmt)+')'}),
  el('div',{class:'pay-result-box is-wait'},[
   el('div',{class:'pay-result-row'},[el('span',{text:'ऑर्डर नंबर · Order No.'}),el('strong',{text:order.order_number})]),
   el('div',{class:'pay-result-row'},[el('span',{text:'भुगतान रक़म · Amount to Pay'}),el('strong',{text:inr(payAmt)})])
  ]),
  el('p',{text:'1) नीचे “Razorpay से भुगतान करें” बटन दबाएँ और '+inr(payAmt)+' भरकर भुगतान पूरा करें (UPI, PhonePe, Google Pay, Card या NetBanking)।'}),
  el('p',{text:'2) भुगतान होने के बाद Payment ID / UTR नीचे लिखकर पुष्टि करें ताकि भुगतान सफल दिखे और एडमिन जाँचकर बिल जारी कर सकें।'}),
  el('div',{class:'pay-result-actions'},[
   el('a',{class:'btn btn--green btn--lg',href:'https://razorpay.me/@mysmath',target:'_blank',rel:'noopener',text:'💳 Razorpay से भुगतान करें · Pay via Razorpay ('+inr(payAmt)+') ↗'})
  ]),
  upiBlock,
  confirmForm,
  el('p',{class:'order-mail-note',text:'📧 ऑर्डर की सूचना '+(customer.email?customer.email+' तथा ':'')+'एडमिन और मैनेजर को ईमेल से भेज दी गई है। · Booking details emailed to you, Admin & Manager.'})
 ].filter(Boolean)));
 box.scrollIntoView({behavior:'smooth',block:'start'});
}
async function payOnline(order,customer){
 payScreen(order,customer,'wait','सुरक्षित Razorpay पेमेंट खुल रहा है… · Opening Razorpay checkout…');
 let c;
 try{
  c=await payFn({action:'create',order_id:order.order_id,phone:customer.phone});
 }catch{
  showPayNowPortal(order,customer);
  return;
 }
 if(c.paid){flushEmailAlerts();payScreen(order,customer,'paid','आपका भुगतान पहले ही पूरा हो चुका है। · Payment already completed.',{paidAmount:order.total});return;}
 if(!c.ok){
  if(c.status===404||c.status===503||/not found|not set up|network error/i.test(String(c.message||''))){
   showPayNowPortal(order,customer);
   return;
  }
  payScreen(order,customer,'failed',(c.message||'ऑनलाइन भुगतान शुरू नहीं हो सका।')+' · Online payment could not start.',{showQuickLink:true});
  return;
 }
 try{
  await loadRzp();
  const rz=new window.Razorpay({key:c.key_id,order_id:c.razorpay_order_id,amount:c.amount,currency:'INR',name:'Rudra Furniture Mart',description:'Order '+c.order_number,prefill:c.prefill,theme:{color:'#2B1B12'},
   handler:async(resp)=>{
    payScreen(order,customer,'wait','भुगतान की जाँच हो रही है… कृपया प्रतीक्षा करें · Verifying payment…');
    const v=await payFn({action:'verify',order_id:order.order_id,...resp});
    flushEmailAlerts();
    if(v.ok){
     payScreen(order,customer,'paid','आपका ऑनलाइन भुगतान सफलतापूर्वक पूरा हो गया है! · Your online payment is complete.',{paymentId:resp.razorpay_payment_id,paidAmount:v.paid||order.total,balance:v.balance??0});
    }else{
     payScreen(order,customer,'failed',(v.message||'भुगतान की पुष्टि नहीं हो सकी।')+' — अगर पैसे कट गए हैं तो चिंता न करें, एडमिन जाँचकर पुष्टि करेंगे। · Verification failed; please retry or contact support.',{paymentId:resp.razorpay_payment_id,showQuickLink:true});
    }
   },
   modal:{ondismiss:()=>{
    payScreen(order,customer,'failed','भुगतान पूरा नहीं हुआ — पेमेंट विंडो बंद कर दी गई। · Payment failed (window closed before finishing).',{showQuickLink:true});
   }}
  });
  rz.on('payment.failed',(r)=>{
   const desc=r?.error?.description||r?.error?.reason||'Transaction failed';
   payScreen(order,customer,'failed','भुगतान विफल रहा: '+desc+' · Payment failed: '+desc,{paymentId:r?.error?.metadata?.payment_id||'',showQuickLink:true});
  });
  rz.open();
 }catch(e){
  payScreen(order,customer,'failed','भुगतान लोड नहीं हो पाया: '+(e?.message||'Network error'),{showQuickLink:true});
 }
}
function openPhotoZoom(photos,startIndex,productName,onIndexChange){
 if(!photos||!photos.length)return;
 let zoomIndex=Math.max(0,Math.min(photos.length-1,startIndex||0)),scale=1,tx=0,ty=0;
 const MIN_Z=1,MAX_Z=4;
 let dragging=false,dragMoved=false,dragStartX=0,dragStartY=0,startTx=0,startTy=0;
 let pinchStartDist=0,pinchStartScale=1,lastTap=0,swipeStartX=0,swipeStartY=0,wasPinch=false;
 const prevOverflow=document.body.style.overflow;
 document.body.style.overflow='hidden';

 const overlay=el('div',{class:'product-photo-lightbox',role:'dialog','aria-modal':'true','aria-label':'Product photo full view with zoom'});
 const stage=el('div',{class:'product-photo-lightbox__stage'});
 const close=el('button',{type:'button',class:'product-photo-lightbox__close',text:'×','aria-label':'बंद करें'});
 const hint=el('span',{class:'product-photo-lightbox__hint',text:'🔍 ज़ूम करें: पिंच / क्लिक / + −'});
 const enlarged=el('img',{src:photos[zoomIndex],alt:productName+' enlarged photo '+(zoomIndex+1)});
 const previous=el('button',{type:'button',class:'product-photo-lightbox__nav product-photo-lightbox__prev',text:'‹','aria-label':'Previous photo'});
 const next=el('button',{type:'button',class:'product-photo-lightbox__nav product-photo-lightbox__next',text:'›','aria-label':'Next photo'});
 const zOut=el('button',{type:'button',class:'product-photo-lightbox__zbtn',text:'−','aria-label':'Zoom out'});
 const zPct=el('button',{type:'button',class:'product-photo-lightbox__zbtn product-photo-lightbox__zbtn--pct',text:'100%','aria-label':'Reset zoom'});
 const zIn=el('button',{type:'button',class:'product-photo-lightbox__zbtn',text:'+','aria-label':'Zoom in'});
 const counter=el('span',{class:'product-photo-lightbox__counter',text:(zoomIndex+1)+' / '+photos.length});
 const bar=el('div',{class:'product-photo-lightbox__bar'},[zOut,zPct,zIn,counter]);

 const clampPan=()=>{
  if(scale<=1.01){tx=0;ty=0;return;}
  const bw=enlarged.offsetWidth||window.innerWidth*0.8,bh=enlarged.offsetHeight||window.innerHeight*0.7;
  const maxX=Math.max(0,(bw*scale-Math.min(window.innerWidth,bw*scale))/2+(bw*(scale-1))/2);
  const maxY=Math.max(0,(bh*scale-Math.min(window.innerHeight,bh*scale))/2+(bh*(scale-1))/2);
  const limX=Math.max(0,(bw*scale-window.innerWidth+40)/2)+bw*0.18*(scale-1);
  const limY=Math.max(0,(bh*scale-window.innerHeight+100)/2)+bh*0.18*(scale-1);
  const capX=Math.min(maxX,limX),capY=Math.min(maxY,limY);
  tx=Math.max(-capX,Math.min(capX,tx));
  ty=Math.max(-capY,Math.min(capY,ty));
 };
 const applyTransform=(instant)=>{
  if(instant)enlarged.classList.add('is-dragging');
  else enlarged.classList.remove('is-dragging');
  clampPan();
  enlarged.style.transform=`translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
  enlarged.classList.toggle('is-zoomed',scale>1.02);
  zPct.textContent=Math.round(scale*100)+'%';
  zOut.disabled=scale<=MIN_Z+0.01;
  zIn.disabled=scale>=MAX_Z-0.01;
 };
 const setZoom=(nextScale,cx,cy,instant)=>{
  const prev=scale;
  scale=Math.max(MIN_Z,Math.min(MAX_Z,nextScale));
  if(scale<=1.02){scale=1;tx=0;ty=0;}
  else if(cx!=null&&cy!=null&&prev!==scale){
   const rect=stage.getBoundingClientRect();
   const ox=cx-(rect.left+rect.width/2)-tx;
   const oy=cy-(rect.top+rect.height/2)-ty;
   const ratio=scale/prev;
   tx-=ox*(ratio-1);
   ty-=oy*(ratio-1);
  }
  applyTransform(instant);
 };
 const resetZoom=()=>setZoom(1);

 const updateZoom=index=>{
  zoomIndex=(index+photos.length)%photos.length;
  resetZoom();
  enlarged.src=photos[zoomIndex];
  enlarged.alt=productName+' enlarged photo '+(zoomIndex+1);
  counter.textContent=(zoomIndex+1)+' / '+photos.length;
  if(typeof onIndexChange==='function')onIndexChange(zoomIndex);
 };
 const closeZoom=()=>{
  document.body.style.overflow=prevOverflow;
  overlay.remove();
  document.removeEventListener('keydown',onKey);
  window.removeEventListener('mousemove',onMouseMove);
  window.removeEventListener('mouseup',onMouseUp);
 };
 const onKey=event=>{
  if(event.key==='Escape')closeZoom();
  else if(event.key==='ArrowLeft')updateZoom(zoomIndex-1);
  else if(event.key==='ArrowRight')updateZoom(zoomIndex+1);
  else if(event.key==='+'||event.key==='='){event.preventDefault();setZoom(scale+0.6);}
  else if(event.key==='-'){event.preventDefault();setZoom(scale-0.6);}
  else if(event.key==='0'){event.preventDefault();resetZoom();}
 };

 zIn.addEventListener('click',()=>setZoom(scale+0.6));
 zOut.addEventListener('click',()=>setZoom(scale-0.6));
 zPct.addEventListener('click',()=>scale>1.02?resetZoom():setZoom(2.2));
 previous.addEventListener('click',()=>updateZoom(zoomIndex-1));
 next.addEventListener('click',()=>updateZoom(zoomIndex+1));

 stage.addEventListener('wheel',event=>{
  event.preventDefault();
  const factor=event.deltaY<0?1.18:1/1.18;
  setZoom(scale*factor,event.clientX,event.clientY,true);
 },{passive:false});

 enlarged.addEventListener('mousedown',event=>{
  if(event.button!==0)return;
  event.preventDefault();
  dragging=true;dragMoved=false;
  dragStartX=event.clientX;dragStartY=event.clientY;
  startTx=tx;startTy=ty;
 });
 const onMouseMove=event=>{
  if(!dragging)return;
  const dx=event.clientX-dragStartX,dy=event.clientY-dragStartY;
  if(Math.abs(dx)>4||Math.abs(dy)>4)dragMoved=true;
  if(scale>1.02){tx=startTx+dx;ty=startTy+dy;applyTransform(true);}
 };
 const onMouseUp=event=>{
  if(!dragging)return;
  dragging=false;
  enlarged.classList.remove('is-dragging');
  if(!dragMoved){
   if(scale>1.02)resetZoom();
   else setZoom(2.2,event.clientX,event.clientY,false);
  }
 };
 window.addEventListener('mousemove',onMouseMove);
 window.addEventListener('mouseup',onMouseUp);

 const touchDist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
 stage.addEventListener('touchstart',event=>{
  if(event.touches.length===2){
   wasPinch=true;
   pinchStartDist=touchDist(event.touches)||1;
   pinchStartScale=scale;
  }else if(event.touches.length===1){
   wasPinch=false;
   const t=event.touches[0];
   swipeStartX=t.clientX;swipeStartY=t.clientY;
   dragStartX=t.clientX;dragStartY=t.clientY;
   startTx=tx;startTy=ty;dragMoved=false;
  }
 },{passive:true});
 stage.addEventListener('touchmove',event=>{
  if(event.touches.length===2){
   event.preventDefault();
   const d=touchDist(event.touches);
   const cx=(event.touches[0].clientX+event.touches[1].clientX)/2;
   const cy=(event.touches[0].clientY+event.touches[1].clientY)/2;
   setZoom(pinchStartScale*(d/pinchStartDist),cx,cy,true);
  }else if(event.touches.length===1&&scale>1.02){
   event.preventDefault();
   const t=event.touches[0];
   const dx=t.clientX-dragStartX,dy=t.clientY-dragStartY;
   if(Math.abs(dx)>4||Math.abs(dy)>4)dragMoved=true;
   tx=startTx+dx;ty=startTy+dy;
   applyTransform(true);
  }
 },{passive:false});
 stage.addEventListener('touchend',event=>{
  enlarged.classList.remove('is-dragging');
  if(wasPinch){
   if(event.touches.length===0)wasPinch=false;
   return;
  }
  const t=event.changedTouches[0];
  if(!t)return;
  const dx=t.clientX-swipeStartX,dy=t.clientY-swipeStartY;
  if(scale<=1.02&&photos.length>1&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)){
   updateZoom(zoomIndex+(dx<0?1:-1));
   return;
  }
  if(Math.abs(dx)<12&&Math.abs(dy)<12&&event.target===enlarged){
   const now=Date.now();
   if(now-lastTap<300){
    lastTap=0;
    if(scale>1.02)resetZoom();
    else setZoom(2.2,t.clientX,t.clientY,false);
   }else lastTap=now;
  }
 },{passive:true});

 close.addEventListener('click',closeZoom);
 stage.addEventListener('click',event=>{if(event.target===stage)closeZoom();});
 stage.append(enlarged);
 overlay.append(stage,hint,close,previous,next,bar);
 document.body.append(overlay);
 document.addEventListener('keydown',onKey);
 if(photos.length<2){previous.hidden=true;next.hidden=true;counter.hidden=true;}
 applyTransform(true);
}

let activePdpProduct=null;
function openProductDetail(product){
 activePdpProduct=product;
 trackProductView(product);
 const thumbData=getProductThumbData(product);
 const thumbUrl=(thumbData&&typeof thumbData.url==='string'&&thumbData.url.trim())?thumbData.url.trim():'';
 const baseImages=Array.isArray(product.images)?product.images.filter(x=>x&&x.url):[];
 const detailImages=thumbUrl&&!baseImages.some(x=>x.url===thumbUrl)?[{url:thumbUrl,alt:product.name},...baseImages]:baseImages;
 const detailProduct={...product,image:thumbUrl||product.image,images:detailImages};
 const root=document.getElementById('product-detail-content');
 const modal=document.getElementById('product-modal');
 const panel=modal?.querySelector('.product-detail-panel');
 renderProductDetailPage({
  root,
  panel,
  product:detailProduct,
  allProducts:PRODUCTS,
  reviews:SHOP_REVIEWS,
  productReviewData:getProductReviewData(product),
  productMerchData:getProductMerchData(product),
  catalogue:isCatalogue(),
  deps:{
   el,
   hindiType,
   ROOM_HI,
   BADGE_HI,
   SHOP_PHONE,
   waLink,
   productWaText,
   sharePublicProduct,
   openProductDetail,
   productPageHref,
   openPhotoZoom,
   addToCart,
   openQuickPay,
   productEnquiry,
   closeLayer,
   inr,
   displayProductPrice
  }
 });
 openLayer('product-modal');
 if(panel)panel.scrollTop=0;
 if(modal)modal.scrollTop=0;
 if(!shopReviewsLoaded){
  loadHomepageReviews().then(()=>{
   const stillOpen=modal&&!modal.hidden&&activePdpProduct===product;
   if(stillOpen&&SHOP_REVIEWS.length){
    renderProductDetailPage({
     root,
     panel,
     product:detailProduct,
     allProducts:PRODUCTS,
     reviews:SHOP_REVIEWS,
     productReviewData:getProductReviewData(product),
     productMerchData:getProductMerchData(product),
     catalogue:isCatalogue(),
     deps:{
      el,hindiType,ROOM_HI,BADGE_HI,SHOP_PHONE,waLink,productWaText,
      sharePublicProduct,openProductDetail,productPageHref,openPhotoZoom,addToCart,
      openQuickPay,productEnquiry,closeLayer,inr,displayProductPrice
     }
    });
   }
  });
 }
}

async function renderApprovedBill(payload){
 const req=payload,ord=payload.order,bill=payload.bill_data||{},items=bill.items||[];
 const subtotal=items.reduce((sum,x)=>sum+Number(x.unit_price||0)*Number(x.quantity||0),0);
 let cgst=0,sgst=0;
 const rows=items.map((x,i)=>{const base=Number(x.unit_price||0)*Number(x.quantity||0),c=base*Number(x.cgst_rate||0)/100,s=base*Number(x.sgst_rate||0)/100;cgst+=c;sgst+=s;return '<tr><td>'+(i+1)+'</td><td>'+escapeBill(x.name)+'</td><td>'+x.quantity+'</td><td>'+inr(x.unit_price)+'</td><td>'+Number(x.cgst_rate||0)+'%</td><td>'+inr(c)+'</td><td>'+Number(x.sgst_rate||0)+'%</td><td>'+inr(s)+'</td><td>'+inr(base+c+s)+'</td></tr>';}).join('');
 const total=subtotal+cgst+sgst+Number(bill.delivery_charge||0)-Number(bill.discount||0);
 const doc='<!doctype html><html><head><meta charset="utf-8"><title>'+escapeBill(req.invoice_number)+'</title><style>@page{size:A4;margin:14mm}body{font:13px Arial;color:#30251d}header{padding:22px;background:#2b211b;color:white;border-bottom:5px solid #c49a4a;display:flex;justify-content:space-between}h1{color:#f0d79e;margin:0;font:700 28px Georgia}.meta{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:22px 0}.meta section{background:#f8f3ea;padding:14px}table{width:100%;border-collapse:collapse;font-size:10px}th{background:#4b3525;color:white;padding:8px}td{border:1px solid #ddd;padding:7px}.totals{width:280px;margin:20px 0 0 auto}.totals div{display:flex;justify-content:space-between;padding:6px}.grand{background:#f2e5cd;font-weight:bold;font-size:17px}.foot{margin-top:35px;border-top:2px solid #c49a4a;padding-top:12px;color:#76695d}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header><div><h1>RUDRA</h1><b>F U R N I T U R E M A R T</b><p>Vishwakarmanagar, Bataubeer, Shahpur Badlapur,<br>Jaunpur, Uttar Pradesh – 222125</p><p>+91 94517 13626 · rudrafurnituremartsupport@gmail.com</p>'+(req.business_gstin?'<p>GSTIN: '+escapeBill(req.business_gstin)+'</p>':'')+'</div><div><h2>TAX INVOICE / BILL</h2><b>'+escapeBill(req.invoice_number)+'</b><p>'+new Date().toLocaleDateString('en-IN')+'</p><b>PAYMENT VERIFIED</b></div></header><div class="meta"><section><b>BILL TO</b><p>'+escapeBill(req.customer_name)+'<br>'+escapeBill(req.phone)+'<br>'+escapeBill(req.email||'')+'</p><p>'+escapeBill(ord.address_line)+'<br>'+escapeBill(ord.city)+', '+escapeBill(ord.state)+' - '+escapeBill(ord.pincode)+'</p></section><section><b>ORDER DETAILS</b><p>'+escapeBill(ord.order_number)+'<br>Payment: '+escapeBill(ord.payment_method)+' · Paid</p></section></div><table><thead><tr><th>#</th><th>Product</th><th>Qty</th><th>Rate</th><th>CGST</th><th>CGST amt</th><th>SGST</th><th>SGST amt</th><th>Total</th></tr></thead><tbody>'+rows+'</tbody></table><div class="totals"><div><span>Taxable value</span><b>'+inr(subtotal)+'</b></div><div><span>CGST</span><b>'+inr(cgst)+'</b></div><div><span>SGST</span><b>'+inr(sgst)+'</b></div><div><span>Delivery</span><b>'+inr(bill.delivery_charge)+'</b></div><div><span>Discount</span><b>- '+inr(bill.discount)+'</b></div><div class="grand"><span>Grand total</span><b>'+inr(total)+'</b></div></div><p class="foot">Thank you for choosing Rudra Furniture Mart. This bill has been approved after payment verification. GST particulars apply only where legally applicable.</p><script>window.onload=()=>window.print();window.onafterprint=()=>{document.getElementById(\"rate-after-bill\").hidden=false;}</script><div id="rate-after-bill" hidden style="text-align:center;margin:28px auto;padding:22px;background:#f8f1e5;border:1px solid #c49a4a;border-radius:12px;max-width:650px"><h2>How was your experience with Rudra?</h2><p>Your bill is ready. We would appreciate your feedback.</p><a href="https://rudrafurnituremart.com/feedback.html" style="display:inline-block;padding:13px 24px;background:#3b2b20;color:#fff;text-decoration:none;border-radius:24px;font-weight:bold">Rate your experience</a></div><style>@media print{#rate-after-bill{display:none!important}}</style></body></html>';
 const win=window.open('','_blank','width=1000,height=800');if(!win){alert('Allow pop-ups to download/print the approved bill.');return;}win.document.write(doc);win.document.close();
}
function escapeBill(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.getElementById('bill-lookup-form')?.addEventListener('submit',async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget),msg=document.getElementById('bill-lookup-message'),area=document.getElementById('bill-download-area');msg.textContent='Checking…';area.replaceChildren();
 const {data,error}=await supabase.rpc('get_approved_customer_bill',{p_order_number:String(f.get('order_number')).trim(),p_phone:String(f.get('phone')).trim()});
 if(error){msg.textContent='Could not check bill status. Please contact the showroom.';return;}
 if(!data||data.request_status==='not_available'){msg.textContent='No approved bill found yet. If you requested one, please wait for payment verification and admin approval.';return;}
 msg.textContent='Your bill is approved and ready.';
 area.append(el('button',{type:'button',class:'btn btn--green',text:'Download / Print approved bill',onclick:()=>renderApprovedBill(data)}));
});

function renderHomepageReviewsDisplay(){
 const average=document.getElementById('home-review-average');
 if(!average)return;
 const rows=SHOP_REVIEWS||[];
 const prodEntries=Object.values(PRODUCT_REVIEWS||{}).filter(e=>e&&Number(e.count)>0);
 const prodCount=prodEntries.reduce((s,e)=>s+Math.max(0,Number(e.count)||0),0);
 const prodWeightedSum=prodEntries.reduce((s,e)=>s+(Math.min(5,Math.max(1,Number(e.rating)||4.9))*Math.max(0,Number(e.count)||0)),0);
 const prodCards=prodEntries.flatMap(e=>Array.isArray(e.items)?e.items:[]);
 const totalCount=rows.length+prodCount;
 const shopSum=rows.reduce((n,r)=>n+Number(r.overall_rating||5),0);
 const avg=totalCount?(shopSum+prodWeightedSum)/totalCount:0;
 average.textContent=totalCount?avg.toFixed(1)+'/5':'—';
 document.getElementById('home-review-stars').textContent=totalCount?'★'.repeat(Math.round(avg))+'☆'.repeat(5-Math.round(avg)):'☆☆☆☆☆';
 document.getElementById('home-review-count').textContent=totalCount?totalCount+' ग्राहकों की राय':'अभी कोई रेटिंग नहीं';
 const params=[['सामान की क्वालिटी','product_quality'],['डिज़ाइन व वैरायटी','design_variety'],['दाम के हिसाब से','value_for_money'],['स्टाफ़ का व्यवहार','communication'],['डिलीवरी','delivery_experience']];
 const grid=document.getElementById('home-review-parameters');grid.replaceChildren();
 params.forEach(([label,key])=>{
  const score=rows.length?rows.reduce((n,r)=>n+r[key],0)/rows.length:(totalCount?avg:0);
  const card=document.createElement('div');card.className='review-parameter';
  const title=document.createElement('strong');title.textContent=label;
  const value=document.createElement('b');value.textContent=totalCount?score.toFixed(1)+'/5':'—';
  card.append(title,value);grid.append(card);
 });
 const cards=document.getElementById('home-review-cards');cards.replaceChildren();
 const combinedCards=[...rows,...prodCards];
 if(!combinedCards.length){const p=document.createElement('p');p.className='muted';p.textContent='ग्राहकों की राय जाँच के बाद यहाँ दिखेगी। आप भी अपनी राय दे सकते हैं।';cards.append(p);return;}
 combinedCards.slice(0,3).forEach(r=>{
  const card=document.createElement('article');card.className='home-review-card';
  const top=document.createElement('div');top.className='home-review-card__top';
  const name=document.createElement('strong');name.textContent=r.customer_name||'ग्राहक';
  const stars=document.createElement('span');stars.className='home-stars';
  const st=Math.min(5,Math.max(1,Math.round(Number(r.overall_rating)||5)));
  stars.textContent='★'.repeat(st)+'☆'.repeat(5-st);
  top.append(name,stars);
  const comment=document.createElement('p');comment.textContent=r.comment;
  const date=document.createElement('small');date.textContent=r.created_at?new Date(r.created_at).toLocaleDateString('en-IN'):'';
  card.append(top,comment,date);cards.append(card);
 });
}
async function loadHomepageReviews(){
 const average=document.getElementById('home-review-average');
 const {data,error}=await supabase.from('customer_reviews').select('customer_name,overall_rating,product_quality,design_variety,value_for_money,communication,delivery_experience,comment,created_at').eq('is_approved',true).eq('consent_to_publish',true).order('created_at',{ascending:false}).limit(60);
 shopReviewsLoaded=true;
 if(error){if(average&&!Object.keys(PRODUCT_REVIEWS||{}).length)document.getElementById('home-review-cards').textContent='ग्राहकों की राय अभी नहीं दिख रही।';return;}
 SHOP_REVIEWS=data||[];
 renderHomepageReviewsDisplay();
}

// ---- Admin-Customizable Announcement Bar, Promo Countdown & Why Rudra Strip ----
const WHY_ICON_PATHS={
 award:'<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
 tag:'<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
 truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
 tools:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
 star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
 home:'<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
 check:'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
 sparkles:'<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
 phone:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>'
};
function makeWhyIconSvg(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('width','22');svg.setAttribute('height','22');svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.85');
 svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
 svg.innerHTML=WHY_ICON_PATHS[name]||WHY_ICON_PATHS.shield;
 return svg;
}

function applyAnnouncementBar(cfg){
 const bar=document.getElementById('top-announcement');
 if(!bar||!cfg)return;
 if(cfg.enabled===false){bar.hidden=true;return;}
 bar.hidden=false;
 const link=document.getElementById('announce-link');
 const prefix=document.getElementById('announce-prefix');
 const code=document.getElementById('announce-code');
 const suffix=document.getElementById('announce-suffix');
 if(link)link.href=safeUrl(cfg.href,'/refer.html');
 if(prefix)prefix.textContent=String(cfg.text_prefix??'').trim();
 if(code){
  const c=String(cfg.code??'').trim();
  code.textContent=c;
  code.hidden=!c;
 }
 if(suffix)suffix.textContent=String(cfg.text_suffix??'').trim();
}

let promoCdTimer=null;
function startPromoCountdown(endAtIso){
 if(promoCdTimer){clearInterval(promoCdTimer);promoCdTimer=null;}
 const dEl=document.getElementById('wf-cd-d'),hEl=document.getElementById('wf-cd-h'),mEl=document.getElementById('wf-cd-m'),sEl=document.getElementById('wf-cd-s');
 if(!dEl||!hEl||!mEl||!sEl)return;
 let targetMs=endAtIso?Date.parse(endAtIso):NaN;
 if(!Number.isFinite(targetMs)||targetMs<=Date.now()){
  // Default rolling 5-day offer end when admin leaves date empty or past
  targetMs=Date.now()+5*86400000+12*3600000;
 }
 const tick=()=>{
  const diff=Math.max(0,targetMs-Date.now());
  const d=Math.floor(diff/86400000);
  const h=Math.floor((diff%86400000)/3600000);
  const m=Math.floor((diff%3600000)/60000);
  const s=Math.floor((diff%60000)/1000);
  dEl.textContent=String(d).padStart(2,'0');
  hEl.textContent=String(h).padStart(2,'0');
  mEl.textContent=String(m).padStart(2,'0');
  sEl.textContent=String(s).padStart(2,'0');
 };
 tick();
 promoCdTimer=setInterval(tick,1000);
}

function applyPromoStrip(cfg){
 if(!cfg||typeof cfg!=='object')return;
 const grid=document.getElementById('wf-info-strip-grid');
 const cdCard=document.getElementById('wf-countdown-card');
 const whyCard=document.getElementById('wf-why-card');
 const cd=cfg.countdown||{};
 const cdOn=cd.enabled!==false;
 if(cdCard){
  cdCard.hidden=!cdOn;
  if(cdOn){
   cdCard.href=safeUrl(cd.href,'#products');
   const b=document.getElementById('wf-cd-badge');if(b&&cd.badge!=null)b.textContent=String(cd.badge).trim()||'रुद्र ऑफ़र';
   const hd=document.getElementById('wf-cd-heading');if(hd&&cd.heading!=null)hd.textContent=String(cd.heading).trim()||'ऑफ़र समाप्त होने में:';
   const ol=document.getElementById('wf-cd-offer-label');if(ol&&cd.offer_label!=null)ol.textContent=String(cd.offer_label).trim();
   const ot=document.getElementById('wf-cd-offer-text');if(ot&&cd.offer_text!=null)ot.textContent=String(cd.offer_text).trim();
   startPromoCountdown(cd.end_at);
  }
 }
 const whyOn=cfg.why_enabled!==false;
 const items=Array.isArray(cfg.why_items)?cfg.why_items.filter(x=>x&&x.visible!==false&&(x.title||x.subtitle)):null;
 if(whyCard){
  whyCard.hidden=!whyOn||(items&&items.length===0);
  if(cfg.why_title!=null){
   const wt=document.getElementById('wf-why-title');
   const rawTitle=String(cfg.why_title).trim();
   if(wt)wt.textContent=(!rawTitle||rawTitle==='क्यों रुद्र?'||rawTitle==='क्यों रुद्र')?'क्यों रुद्र फ़र्नीचर मार्ट?':rawTitle;
  }
  const listRoot=document.getElementById('wf-why-items');
  if(listRoot&&items&&items.length){
   listRoot.replaceChildren(...items.slice(0,6).map(item=>{
    const wrap=el('div',{class:'wf-why-item'},[
     el('span',{class:'wf-why-icon','aria-hidden':'true'},[makeWhyIconSvg(item.icon)]),
     el('strong',{text:String(item.title||'')}),
     item.subtitle?el('small',{text:String(item.subtitle)}):null
    ].filter(Boolean));
    return wrap;
   }));
  }
 }
 if(grid){
  const visibleCount=(cdCard&&!cdCard.hidden?1:0)+(whyCard&&!whyCard.hidden?1:0);
  grid.classList.toggle('is-single',visibleCount===1);
  const stripSec=grid.closest('.wf-info-strip');
  if(stripSec&&visibleCount===0)stripSec.hidden=true;
 }
}
startPromoCountdown('');

// ---- Header Search Icon Popover Sync ----
(function initHeaderSearch(){
 const hOpen=document.getElementById('open-search');
 const hClose=document.getElementById('close-search');
 const hPop=document.getElementById('wf-search-popover');
 const hSearch=document.getElementById('header-search');
 const hForm=document.getElementById('header-search-form');
 const pSearch=document.getElementById('product-search');
 if(!hSearch)return;

 const setSearchOpen=(open)=>{
  if(!hPop||!hOpen)return;
  hPop.hidden=!open;
  hOpen.setAttribute('aria-expanded',open?'true':'false');
  hOpen.classList.toggle('is-active',open);
  if(open){setTimeout(()=>hSearch.focus(),30);}
 };

 hOpen?.addEventListener('click',e=>{
  e.stopPropagation();
  setSearchOpen(hPop?.hidden??true);
 });
 hClose?.addEventListener('click',()=>setSearchOpen(false));
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&hPop&&!hPop.hidden)setSearchOpen(false);
 });
 document.addEventListener('click',e=>{
  if(!hPop||hPop.hidden)return;
  if(hPop.contains(e.target)||hOpen?.contains(e.target))return;
  setSearchOpen(false);
 });

 hSearch.addEventListener('input',()=>{
  searchTerm=hSearch.value.trim().toLowerCase();
  if(pSearch&&pSearch.value!==hSearch.value)pSearch.value=hSearch.value;
  renderProducts();
 });
 pSearch?.addEventListener('input',()=>{
  if(hSearch.value!==pSearch.value)hSearch.value=pSearch.value;
 });
 hForm?.addEventListener('submit',e=>{
  e.preventDefault();
  searchTerm=hSearch.value.trim().toLowerCase();
  if(pSearch)pSearch.value=hSearch.value;
  renderProducts();
  setSearchOpen(false);
  document.getElementById('products')?.scrollIntoView({behavior:'smooth'});
 });
})();

// ---- Wishlist Modal (uses existing pdp.js localStorage key rfm_fav_products_v1) ----
const WISH_KEY='rfm_fav_products_v1';
function readWishlist(){
 try{const raw=JSON.parse(localStorage.getItem(WISH_KEY)||'[]');return Array.isArray(raw)?raw.filter(Boolean):[];}catch{return [];}
}
function saveWishlist(list){
 try{localStorage.setItem(WISH_KEY,JSON.stringify(list));}catch{}
 updateWishlistBadge();
}
function updateWishlistBadge(){
 const b=document.getElementById('wishlist-count');
 if(!b)return;
 const n=readWishlist().length;
 b.textContent=String(n);
 b.hidden=n===0;
}
function renderWishlistModal(){
 const box=document.getElementById('wishlist-items');
 if(!box)return;
 const ids=readWishlist();
 if(!ids.length){
  box.replaceChildren(el('p',{class:'muted',text:'अभी कोई पसंदीदा फ़र्नीचर नहीं जोड़ा गया है। किसी भी सामान को खोलकर दिल (♡) दबाएँ।'}));
  return;
 }
 const matched=ids.map(id=>PRODUCTS.find(p=>p.id===id||p.slug===id||p.name===id)).filter(Boolean);
 if(!matched.length){
  box.replaceChildren(el('p',{class:'muted',text:'आपकी पसंदीदा सूची खाली है।'}));
  return;
 }
 box.replaceChildren(...matched.map(product=>el('div',{class:'wf-wish-row'},[
  el('img',{src:product.image||'',alt:product.name,loading:'lazy'}),
  el('div',{class:'wf-wish-info'},[
   el('button',{type:'button',text:product.name,onclick:()=>{closeLayer('wishlist-modal');openProductDetail(product);}}),
   el('small',{text:hindiType(product)+(product.price!=null?' · '+inr(product.price):'')})
  ]),
  el('button',{type:'button',class:'wf-wish-rm',text:'हटाएँ',onclick:()=>{
   const next=readWishlist().filter(x=>x!==product.id&&x!==product.slug&&x!==product.name);
   saveWishlist(next);
   renderWishlistModal();
  }})
 ])));
}
document.getElementById('open-wishlist')?.addEventListener('click',()=>{
 renderWishlistModal();
 openLayer('wishlist-modal');
});
window.addEventListener('storage',e=>{if(e.key===WISH_KEY){updateWishlistBadge();renderPersonalHub();}});
window.addEventListener('rfm-fav-changed',()=>{updateWishlistBadge();renderPersonalHub();});
updateWishlistBadge();

// ---- Customer Account / Create Account Menu (isolated rfm-auth-customer) ----
(function initCustomerAccount(){
 const openTriggers=document.querySelectorAll('#open-account, [data-open-account]');
 const authWrap=document.getElementById('acct-auth-wrap');
 const profWrap=document.getElementById('acct-profile-wrap');
 const dot=document.getElementById('account-dot');
 const msgEl=document.getElementById('acct-msg');
 const profMsg=document.getElementById('acct-profile-msg');
 const tabs=document.querySelectorAll('[data-acct-tab]');
 const forms={
  signup:document.getElementById('acct-signup-form'),
  login:document.getElementById('acct-login-form'),
  reset:document.getElementById('acct-reset-form')
 };
 const updForm=document.getElementById('acct-update-form');
 if(!authWrap||!profWrap)return;

 const setAcctMsg=(node,txt,isErr=false)=>{
  if(!node)return;
  node.textContent=txt||'';
  node.classList.toggle('is-err',isErr);
  node.hidden=!txt;
 };
 const switchAcctTab=name=>{
  tabs.forEach(t=>{
   const on=t.dataset.acctTab===name;
   t.classList.toggle('is-on',on);
   t.setAttribute('aria-selected',String(on));
  });
  Object.entries(forms).forEach(([k,f])=>{if(f)f.hidden=k!==name;});
  setAcctMsg(msgEl,'');
 };
 tabs.forEach(t=>t.addEventListener('click',()=>switchAcctTab(t.dataset.acctTab)));

 const renderUser=(user,isMetaSync=false)=>{
  if(dot)dot.hidden=!user;
  const midDot=document.getElementById('wf-mid-account-dot');
  const midLbl=document.getElementById('wf-mid-account-label');
  const bnavDot=document.getElementById('bnav-account-dot');
  const bnavLbl=document.getElementById('bnav-account-label');
  const acctTitle=document.getElementById('account-title');
  if(midDot)midDot.hidden=!user;
  if(bnavDot)bnavDot.hidden=!user;
  if(!isMetaSync)loadPersonalForUser(user);
  if(!user){
   if(midLbl)midLbl.textContent='खाता बनाएँ / लॉग इन';
   if(bnavLbl)bnavLbl.textContent='खाता';
   if(acctTitle)acctTitle.textContent='खाता बनाएँ या लॉग इन करें';
   authWrap.hidden=false;
   profWrap.hidden=true;
   renderProducts();
   return;
  }
  const meta=user.user_metadata||{};
  const name=String(meta.full_name||meta.name||user.email||'ग्राहक').trim();
  const firstName=name.split(/\s+/)[0]||name;
  const phone=String(meta.phone||'').trim();
  if(midLbl)midLbl.textContent='मेरा खाता · '+firstName;
  if(bnavLbl)bnavLbl.textContent=firstName.slice(0,10);
  if(acctTitle)acctTitle.textContent='नमस्ते, '+firstName+'!';
  authWrap.hidden=true;
  profWrap.hidden=false;
  const av=document.getElementById('acct-avatar');if(av)av.textContent=(name[0]||'R').toUpperCase();
  const dn=document.getElementById('acct-display-name');if(dn)dn.textContent=name;
  const de=document.getElementById('acct-display-email');if(de)de.textContent=user.email||'';
  const dp=document.getElementById('acct-display-phone');if(dp)dp.textContent=phone?('मोबाइल: '+phone):'';
  if(updForm){
   updForm.elements.full_name.value=meta.full_name||'';
   updForm.elements.phone.value=phone;
  }
  renderAccountPersonalCard();
  renderProducts();
  // Auto-prefill checkout details when signed in
  const coForm=document.getElementById('checkout-form');
  if(coForm){
   if(!coForm.elements.full_name.value&&meta.full_name)coForm.elements.full_name.value=meta.full_name;
   if(!coForm.elements.phone.value&&phone)coForm.elements.phone.value=phone;
   if(!coForm.elements.email.value&&user.email)coForm.elements.email.value=user.email;
  }
 };

 document.getElementById('acct-jump-personal')?.addEventListener('click',()=>{
  closeLayer('account-modal');
  const hub=document.getElementById('wf-personal-hub');
  if(hub&&!hub.hidden)hub.scrollIntoView({behavior:'smooth',block:'start'});
  else document.getElementById('products')?.scrollIntoView({behavior:'smooth'});
 });
 document.getElementById('wf-recent-clear')?.addEventListener('click',()=>{
  clearViewHistory();
 });

 openTriggers.forEach(btn=>btn.addEventListener('click',e=>{
  e.preventDefault();
  const nav=document.getElementById('primary-navigation');
  if(nav)nav.classList.remove('is-open');
  openLayer('account-modal');
  supabase.auth.getUser().then(({data})=>renderUser(data?.user||null));
 }));

 document.getElementById('acct-open-wish')?.addEventListener('click',()=>{
  closeLayer('account-modal',{skipHistory:true});
  renderWishlistModal();
  openLayer('wishlist-modal');
 });

 forms.signup?.addEventListener('submit',async e=>{
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const fullName=String(fd.get('full_name')||'').trim();
  const phone=String(fd.get('phone')||'').replace(/\D/g,'').slice(-10);
  const email=String(fd.get('email')||'').trim();
  const password=String(fd.get('password')||'');
  if(phone.length!==10){setAcctMsg(msgEl,'कृपया सही 10 अंकों का मोबाइल नंबर डालें।',true);return;}
  if(password.length<6){setAcctMsg(msgEl,'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।',true);return;}
  const btn=e.currentTarget.querySelector('button[type="submit"]');
  if(btn)btn.disabled=true;
  setAcctMsg(msgEl,'खाता बन रहा है…');
  try{
   const {data,error}=await supabase.auth.signUp({
    email,
    password,
    options:{data:{full_name:fullName,phone,role:'customer'}}
   });
   if(error){setAcctMsg(msgEl,'खाता नहीं बन सका: '+error.message,true);return;}
   if(data?.session?.user){
    setAcctMsg(msgEl,'✔ आपका खाता बन गया और आप लॉग इन हो गए!');
    renderUser(data.session.user);
   }else{
    setAcctMsg(msgEl,'✔ खाता बन गया! कृपया अपना ईमेल ('+email+') खोलकर लिंक की पुष्टि करें, फिर लॉग इन करें।');
    switchAcctTab('login');
   }
  }catch(err){
   setAcctMsg(msgEl,'त्रुटि: '+(err?.message||err),true);
  }finally{
   if(btn)btn.disabled=false;
  }
 });

 forms.login?.addEventListener('submit',async e=>{
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const email=String(fd.get('email')||'').trim();
  const password=String(fd.get('password')||'');
  const btn=e.currentTarget.querySelector('button[type="submit"]');
  if(btn)btn.disabled=true;
  setAcctMsg(msgEl,'लॉग इन हो रहा है…');
  try{
   const {data,error}=await supabase.auth.signInWithPassword({email,password});
   if(error){setAcctMsg(msgEl,'लॉग इन नहीं हो सका: '+error.message,true);return;}
   setAcctMsg(msgEl,'');
   renderUser(data?.user||null);
  }catch(err){
   setAcctMsg(msgEl,'त्रुटि: '+(err?.message||err),true);
  }finally{
   if(btn)btn.disabled=false;
  }
 });

 forms.reset?.addEventListener('submit',async e=>{
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const email=String(fd.get('email')||'').trim();
  const btn=e.currentTarget.querySelector('button[type="submit"]');
  if(btn)btn.disabled=true;
  try{
   const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'});
   if(error){setAcctMsg(msgEl,'लिंक नहीं भेजा जा सका: '+error.message,true);return;}
   setAcctMsg(msgEl,'✔ पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है।');
  }finally{
   if(btn)btn.disabled=false;
  }
 });

 updForm?.addEventListener('submit',async e=>{
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const fullName=String(fd.get('full_name')||'').trim();
  const phone=String(fd.get('phone')||'').replace(/\D/g,'').slice(-10);
  if(phone&&phone.length!==10){setAcctMsg(profMsg,'कृपया 10 अंकों का सही मोबाइल नंबर डालें।',true);return;}
  const {data,error}=await supabase.auth.updateUser({data:{full_name:fullName,phone}});
  if(error){setAcctMsg(profMsg,'सेव नहीं हुआ: '+error.message,true);return;}
  renderUser(data?.user||null);
  setAcctMsg(profMsg,'✔ प्रोफ़ाइल अपडेट हो गई।');
 });

 document.getElementById('acct-logout')?.addEventListener('click',async()=>{
  await supabase.auth.signOut();
  renderUser(null);
  switchAcctTab('login');
  setAcctMsg(msgEl,'✔ आप सफलतापूर्वक लॉग आउट हो गए।');
 });

 supabase.auth.getUser().then(({data})=>renderUser(data?.user||null)).catch(()=>{});
 supabase.auth.onAuthStateChange((ev,session)=>{
  if(ev==='USER_UPDATED'&&isSyncingPrefs)return;
  renderUser(session?.user||null,ev==='USER_UPDATED');
 });
})();
