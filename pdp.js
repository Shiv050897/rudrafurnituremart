// Rudra Furniture Mart — Full Editorial Product Detail Page (PDP) overlay
// Renders the wide two-column Etsy-style layout: vertical thumbnail rail + main photo stage,
// sticky purchase/inquiry column with collapsible accordions, review prompt, maker card,
// live shop reviews, "More from this shop", and full-width "You may also like" grid.

const FAV_KEY = 'rfm_fav_products_v1';
const FOLLOW_KEY = 'rfm_follow_shop_v1';

function readFavs() {
  try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); }
  catch { return new Set(); }
}
function saveFavs(set) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...set])); } catch {}
  try { window.dispatchEvent(new CustomEvent('rfm-fav-changed')); } catch {}
}
function productKey(p) {
  return String(p.id || p.slug || p.name || '');
}
function isFollowingShop() {
  try { return localStorage.getItem(FOLLOW_KEY) === '1'; } catch { return false; }
}
function setFollowingShop(val) {
  try { localStorage.setItem(FOLLOW_KEY, val ? '1' : '0'); } catch {}
}

function svgEl(markup) {
  const wrap = document.createElement('span');
  wrap.className = 'pdp-ico';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = markup;
  return wrap;
}

const ICONS = {
  heartOutline: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  heartFilled: '<svg width="20" height="20" viewBox="0 0 24 24" fill="#C92A2A" stroke="#C92A2A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  chevLeft: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
  chevRight: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
  chevDown: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  zoom: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>',
  share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
  hand: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
  layers: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  ruler: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>',
  palette: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
  calendar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  box: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  truck: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
  pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  shield: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#2D4A68" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>',
  leaf: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F3B5C" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
  starBig: '<svg width="24" height="24" viewBox="0 0 24 24" fill="#22201E"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>'
};

function renderStarsText(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function formatReviewDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

function cardPriceLabel(p, inr) {
  if (p.price != null && Number(p.price) > 0 && p.price_type === 'fixed') {
    return inr(p.price);
  }
  return 'दाम पूछें · Call / WA';
}

function makeAccordion(title, openDefault, bodyNodes, el) {
  const details = el('details', { class: 'pdp-acc' });
  if (openDefault) details.open = true;
  const summary = el('summary', { class: 'pdp-acc__head' }, [
    el('span', { text: title }),
    svgEl(ICONS.chevDown)
  ]);
  const body = el('div', { class: 'pdp-acc__body' }, bodyNodes);
  details.append(summary, body);
  return details;
}

export function renderProductDetailPage({ root, panel, product, allProducts = [], reviews = [], productReviewData = null, productMerchData = null, pageMode = false, catalogue = false, deps }) {
  const {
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
  } = deps;

  root.replaceChildren();

  const photos = (product.images || []).map(x => x.url).filter(Boolean);
  if (!photos.length && product.image) photos.push(product.image);
  const pKey = productKey(product);

  // Catalogue view (showroom link from the Rudra Management app): pictures only — no prices, no cart, no payment.
  const homeHref = catalogue ? '/?view=catalogue' : '/';
  const productsHref = homeHref + '#products';
  const priceLabel = (item) => (catalogue ? null : cardPriceLabel(item, inr));
  const isFixedPrice = !catalogue && Boolean(product.id && product.price != null && Number(product.price) > 0 && product.price_type === 'fixed');
  const roomLabel = ROOM_HI[product.room] || product.room || 'फ़र्नीचर';
  const prodItems = Array.isArray(productReviewData?.items)
    ? productReviewData.items.map((item) => ({ ...item, _forProduct: true }))
    : [];
  const prodCount = Math.max(0, Number(productReviewData?.count) || 0, prodItems.length);
  const prodRating = Math.min(5, Math.max(1, Number(productReviewData?.rating) || 4.9));
  const shopCount = reviews.length;
  const shopSum = reviews.reduce((sum, r) => sum + Number(r.overall_rating || 5), 0);
  const reviewCount = prodCount + shopCount;
  const avgRating = reviewCount
    ? ((prodRating * prodCount) + shopSum) / reviewCount
    : 5.0;
  const combinedReviews = [...prodItems, ...reviews];

  // --- Breadcrumb & Utility Bar ---
  const topbar = el('div', { class: 'pdp-topbar' + (pageMode ? ' pdp-topbar--page' : '') }, [
    pageMode
      ? el('a', { class: 'pdp-topbar__back', href: productsHref }, [svgEl(ICONS.back), el('span', { text: 'सभी फ़र्नीचर · All Furniture' })])
      : el('button', {
          type: 'button',
          class: 'pdp-topbar__back',
          onclick: () => closeLayer('product-modal')
        }, [svgEl(ICONS.back), el('span', { text: 'वापस · Back' })]),
    el('nav', { class: 'pdp-breadcrumb', 'aria-label': 'Breadcrumb' }, [
      pageMode
        ? el('a', { class: 'pdp-crumb-btn', href: homeHref, text: 'होम' })
        : el('button', {
            type: 'button',
            class: 'pdp-crumb-btn',
            text: 'होम',
            onclick: () => closeLayer('product-modal')
          }),
      el('span', { class: 'pdp-crumb-sep', text: '›', 'aria-hidden': 'true' }),
      el('span', { class: 'pdp-crumb-mid', text: roomLabel }),
      el('span', { class: 'pdp-crumb-sep', text: '›', 'aria-hidden': 'true' }),
      el('span', { class: 'pdp-crumb-cur', text: product.name })
    ]),
    el('div', { class: 'pdp-topbar__right' }, [
      el('button', {
        type: 'button',
        class: 'pdp-topbar__share',
        'aria-label': 'शेयर करें (Share product)',
        onclick: () => sharePublicProduct(product)
      }, [svgEl(ICONS.share), el('span', { text: 'शेयर करें' })]),
      pageMode
        ? null
        : el('button', {
            type: 'button',
            class: 'pdp-topbar__close',
            'aria-label': 'बंद करें',
            text: '×',
            onclick: () => closeLayer('product-modal')
          })
    ])
  ]);

  // --- LEFT COLUMN: Gallery + Review Prompt + Shop Card + Shop Reviews + More From Shop ---
  const leftCol = el('div', { class: 'pdp-left' });

  // 1. Gallery (Vertical thumbnail rail + Main stage with heart & prev/next arrows)
  let activeIdx = 0;
  const galleryWrap = el('div', { class: 'pdp-gallery-block' });
  const galleryRow = el('div', { class: 'pdp-gallery' + (photos.length <= 1 ? ' pdp-gallery--single' : '') });

  if (photos.length) {
    const thumbRail = el('div', { class: 'pdp-thumbs', role: 'tablist', 'aria-label': 'Product photos' });
    const stage = el('div', { class: 'pdp-stage pdp-stage--large' });
    const mainImg = el('img', {
      class: 'pdp-stage__img',
      src: photos[0],
      alt: product.name + ' main photograph'
    });
    const syncOrientation = () => {
      if (!mainImg.naturalWidth || !mainImg.naturalHeight) return;
      const ratio = mainImg.naturalWidth / mainImg.naturalHeight;
      stage.classList.toggle('is-portrait', ratio < 0.92);
      stage.classList.toggle('is-landscape', ratio >= 1.15);
    };
    mainImg.addEventListener('load', syncOrientation);
    if (mainImg.complete) syncOrientation();

    const syncActive = (nextIdx) => {
      activeIdx = (nextIdx + photos.length) % photos.length;
      mainImg.src = photos[activeIdx];
      mainImg.alt = product.name + ' photo ' + (activeIdx + 1);
      thumbRail.querySelectorAll('.pdp-thumb').forEach((btn, k) => {
        const isCurrent = k === activeIdx;
        btn.classList.toggle('is-active', isCurrent);
        btn.setAttribute('aria-selected', String(isCurrent));
        if (isCurrent) btn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      });
      if (counterBadge) counterBadge.textContent = (activeIdx + 1) + ' / ' + photos.length;
    };

    const launchZoom = () => openPhotoZoom(photos, activeIdx, product.name, syncActive);

    mainImg.addEventListener('click', launchZoom);

    // Floating Favorite Heart Button
    const favs = readFavs();
    let isFav = favs.has(pKey);
    const heartBtn = el('button', {
      type: 'button',
      class: 'pdp-heart' + (isFav ? ' is-fav' : ''),
      'aria-label': isFav ? 'पसंदीदा से हटाएँ' : 'पसंदीदा में जोड़ें',
      'aria-pressed': String(isFav),
      onclick: (ev) => {
        ev.stopPropagation();
        const cur = readFavs();
        if (cur.has(pKey)) { cur.delete(pKey); isFav = false; }
        else { cur.add(pKey); isFav = true; }
        saveFavs(cur);
        heartBtn.classList.toggle('is-fav', isFav);
        heartBtn.setAttribute('aria-pressed', String(isFav));
        heartBtn.setAttribute('aria-label', isFav ? 'पसंदीदा से हटाएँ' : 'पसंदीदा में जोड़ें');
        heartBtn.replaceChildren(svgEl(isFav ? ICONS.heartFilled : ICONS.heartOutline));
      }
    }, [svgEl(isFav ? ICONS.heartFilled : ICONS.heartOutline)]);

    stage.append(mainImg, heartBtn);

    let counterBadge = null;
    if (photos.length > 1) {
      const prevBtn = el('button', {
        type: 'button',
        class: 'pdp-arrow pdp-arrow--prev',
        'aria-label': 'पिछली फ़ोटो · Previous photo',
        onclick: (ev) => { ev.stopPropagation(); syncActive(activeIdx - 1); }
      }, [svgEl(ICONS.chevLeft)]);
      const nextBtn = el('button', {
        type: 'button',
        class: 'pdp-arrow pdp-arrow--next',
        'aria-label': 'अगली फ़ोटो · Next photo',
        onclick: (ev) => { ev.stopPropagation(); syncActive(activeIdx + 1); }
      }, [svgEl(ICONS.chevRight)]);
      counterBadge = el('span', { class: 'pdp-stage__count', text: '1 / ' + photos.length });
      stage.append(prevBtn, nextBtn, counterBadge);

      photos.forEach((url, i) => {
        const tb = el('button', {
          type: 'button',
          class: 'pdp-thumb' + (i === 0 ? ' is-active' : ''),
          role: 'tab',
          'aria-selected': String(i === 0),
          'aria-label': 'फ़ोटो ' + (i + 1),
          onclick: () => syncActive(i)
        }, [el('img', { src: url, alt: product.name + ' thumbnail ' + (i + 1), loading: 'lazy' })]);
        thumbRail.append(tb);
      });
      galleryRow.append(thumbRail, stage);
    } else {
      galleryRow.append(stage);
    }

    // Subtle right-aligned actions below main photo (matches screenshot 2)
    const stageFoot = el('div', { class: 'pdp-stage-foot' }, [
      el('button', {
        type: 'button',
        class: 'pdp-stage-link',
        onclick: launchZoom
      }, [svgEl(ICONS.zoom), el('span', { text: 'ज़ूम करके देखें · Full screen zoom' })]),
      el('button', {
        type: 'button',
        class: 'pdp-stage-link',
        onclick: () => sharePublicProduct(product)
      }, [svgEl(ICONS.share), el('span', { text: 'शेयर करें · Share this item' })])
    ]);

    galleryWrap.append(galleryRow, stageFoot);
  } else {
    galleryWrap.append(el('div', { class: 'detail-no-photo', text: 'फ़ोटो जल्दी ही जोड़ी जाएँगी · Photos coming soon' }));
  }
  leftCol.append(galleryWrap);

  // 2. Review Callout Box (matches screenshot 2 "Be the first to review this item")
  const reviewsAnchorId = 'pdp-reviews-section';
  const reviewCtaCard = el('section', { class: 'pdp-review-cta' }, [
    el('h3', {
      class: 'pdp-review-cta__title',
      text: prodCount > 0
        ? `इस डिज़ाइन को ${prodCount} ग्राहकों ने सराहा · ★ ${prodRating.toFixed(1)} रेटिंग`
        : 'इस डिज़ाइन पर अपनी राय दें · Review this item'
    }),
    el('div', { class: 'pdp-review-cta__row' }, [
      svgEl(ICONS.starBig),
      el('div', { class: 'pdp-review-cta__copy' }, [
        el('p', {
          text: prodCount > 0
            ? `इस फ़र्नीचर और हमारे शोरूम पर कुल ${reviewCount} ग्राहकों की समीक्षाएँ उपलब्ध हैं। नीचे ग्राहकों के अनुभव पढ़ें या अपनी राय जोड़ें।`
            : 'यह एक ख़ास हैंडमेड फ़र्नीचर डिज़ाइन है। अपने अनुभव साझा करें या नीचे हमारे शोरूम के अन्य ग्राहकों की राय पढ़ें।'
        }),
        el('div', { class: 'pdp-review-cta__links' }, [
          el('a', { class: 'pdp-uline-link', href: '/feedback.html', text: 'अपनी राय लिखें · Write a review' }),
          el('button', {
            type: 'button',
            class: 'pdp-uline-link',
            text: reviewCount > 0
              ? `सभी ${reviewCount} समीक्षाएँ पढ़ें · Read customer reviews`
              : 'अन्य ग्राहकों की राय पढ़ें · Read reviews for other items',
            onclick: () => {
              const target = root.querySelector('#' + reviewsAnchorId);
              if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          })
        ])
      ])
    ])
  ]);

  // 3. Shop / Maker Profile Card (matches screenshot 2 Yasmine / YMSCollections card)
  let following = isFollowingShop();
  const followBtn = el('button', {
    type: 'button',
    class: 'pdp-follow-btn' + (following ? ' is-following' : ''),
    'aria-pressed': String(following),
    onclick: () => {
      following = !following;
      setFollowingShop(following);
      followBtn.classList.toggle('is-following', following);
      followBtn.setAttribute('aria-pressed', String(following));
      followBtn.replaceChildren(
        svgEl(following ? ICONS.heartFilled : ICONS.heartOutline),
        el('span', { text: following ? 'सेव किया गया · Saved' : 'शॉप सेव करें · Follow shop' })
      );
    }
  }, [
    svgEl(following ? ICONS.heartFilled : ICONS.heartOutline),
    el('span', { text: following ? 'सेव किया गया · Saved' : 'शॉप सेव करें · Follow shop' })
  ]);

  const shopCard = el('section', { class: 'pdp-shop-card' }, [
    el('div', { class: 'pdp-shop-card__left' }, [
      el('img', {
        class: 'pdp-shop-card__avatar',
        src: '/icons/rudra-192.png',
        alt: 'रुद्र फ़र्नीचर मार्ट · Rudra Furniture Mart',
        width: '64',
        height: '64'
      }),
      el('div', { class: 'pdp-shop-card__meta' }, [
        el('div', { class: 'pdp-shop-card__title-row' }, [
          el('span', { class: 'pdp-shop-card__name', text: 'रुद्र फ़र्नीचर मार्ट' }),
          el('a', {
            class: 'pdp-shop-card__handle',
            href: '#products',
            text: 'Rudra Furniture Mart',
            onclick: (ev) => {
              ev.preventDefault();
              closeLayer('product-modal');
              document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
            }
          }),
          el('span', { class: 'pdp-shop-card__loc', text: '· Jaunpur, UP' })
        ]),
        el('div', { class: 'pdp-shop-card__stats' }, [
          el('strong', { text: '★ ' + (reviewCount ? avgRating.toFixed(1) : '5.0') }),
          el('span', { text: reviewCount ? `(${reviewCount})` : '(Verified)' }),
          el('span', { class: 'pdp-dot', text: '·' }),
          el('strong', { text: 'Since 1999' }),
          el('span', { class: 'pdp-dot', text: '·' }),
          el('span', { text: '25+ वर्षों का भरोसा' })
        ])
      ])
    ]),
    el('div', { class: 'pdp-shop-card__actions' }, [
      followBtn,
      el('a', {
        class: 'pdp-msg-btn',
        href: waLink(productWaText(product)),
        target: '_blank',
        rel: 'noopener',
        text: 'मैसेज करें · Message seller'
      }),
      el('span', { class: 'pdp-shop-card__reply', text: 'आमतौर पर कुछ ही मिनटों में जवाब · Typically responds quickly' })
    ])
  ]);

  // 4. All Reviews From This Shop (matches screenshot 3)
  let showAllReviews = false;
  const reviewsSection = el('section', { class: 'pdp-reviews', id: reviewsAnchorId });
  const reviewsGrid = el('div', { class: 'pdp-reviews-grid' });
  const showAllBtn = el('button', {
    type: 'button',
    class: 'pdp-pill-outline',
    text: 'सभी देखें · Show all',
    onclick: () => {
      showAllReviews = !showAllReviews;
      renderReviewCards();
      showAllBtn.textContent = showAllReviews ? 'कम दिखाएँ · Show less' : 'सभी देखें · Show all';
    }
  });

  const renderReviewCards = () => {
    reviewsGrid.replaceChildren();
    if (!combinedReviews.length) {
      reviewsGrid.append(el('div', { class: 'pdp-review-empty' }, [
        el('p', { text: 'अभी कोई ग्राहक समीक्षा प्रकाशित नहीं हुई है। पहली राय आप दे सकते हैं।' }),
        el('a', { class: 'pdp-uline-link', href: '/feedback.html', text: 'अपनी राय दें →' })
      ]));
      showAllBtn.hidden = true;
      return;
    }
    showAllBtn.hidden = combinedReviews.length <= 2;
    const subset = showAllReviews ? combinedReviews.slice(0, 12) : combinedReviews.slice(0, 2);
    subset.forEach((r) => {
      reviewsGrid.append(el('article', { class: 'pdp-review-card' }, [
        el('div', { class: 'pdp-review-card__top' }, [
          el('div', { class: 'pdp-review-card__stars', 'aria-label': r.overall_rating + ' out of 5 stars', text: renderStarsText(r.overall_rating) }),
          r._forProduct ? el('span', { class: 'pdp-review-card__tag', text: 'इस प्रोडक्ट के लिए' }) : null
        ]),
        el('p', { class: 'pdp-review-card__body', text: r.comment || 'बेहतरीन लकड़ी और समय पर डिलीवरी।' }),
        el('div', { class: 'pdp-review-card__foot' }, [
          el('strong', { text: r.customer_name || 'ग्राहक' }),
          el('span', { class: 'pdp-review-card__sep', text: '|' }),
          el('span', { text: formatReviewDate(r.created_at) })
        ])
      ]));
    });
  };
  renderReviewCards();

  const revSummaryBar = reviewCount > 0
    ? el('div', { class: 'pdp-rev-summary' }, [
        el('strong', { class: 'pdp-rev-summary__score', text: avgRating.toFixed(1) }),
        el('span', { class: 'pdp-rev-summary__stars', 'aria-hidden': 'true', text: renderStarsText(avgRating) }),
        el('span', { class: 'pdp-rev-summary__meta', text: `${reviewCount} सत्यापित समीक्षाएँ · Verified ratings` })
      ])
    : null;

  reviewsSection.append(
    el('div', { class: 'pdp-sec-head' }, [
      el('h3', { class: 'pdp-sec-title', text: `ग्राहकों की राय · Customer reviews (${reviewCount})` }),
      showAllBtn
    ]),
    revSummaryBar,
    reviewsGrid,
    el('p', { class: 'pdp-reviews-note', text: 'सत्यापित ग्राहकों की वास्तविक राय · Verified reviews from Rudra Furniture Mart customers' })
  );

  // 5. More From This Shop (4-card visual row, same room prioritized — matches screenshot 3)
  const others = allProducts.filter(p => productKey(p) !== pKey);
  const sameRoom = others.filter(p => p.room && p.room === product.room);
  const diffRoom = others.filter(p => !p.room || p.room !== product.room);
  const moreList = [...sameRoom, ...diffRoom].slice(0, 4);
  const usedMoreKeys = new Set(moreList.map(productKey));

  const openRelated = (item) => {
    openProductDetail(item);
    if (panel) panel.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const makeRelatedCard = (item, cardClass, imgClass, children) => {
    if (pageMode && typeof productPageHref === 'function') {
      return el('a', { class: cardClass, href: productPageHref(item) }, children);
    }
    return el('button', { type: 'button', class: cardClass, onclick: () => openRelated(item) }, children);
  };

  const moreSection = el('section', { class: 'pdp-more-shop' }, [
    el('div', { class: 'pdp-sec-head' }, [
      el('h3', { class: 'pdp-sec-title', text: 'शोरूम से और डिज़ाइन · More from this shop' }),
      pageMode
        ? el('a', { class: 'pdp-text-btn', href: productsHref, text: 'शोरूम देखें · Visit shop' })
        : el('button', {
            type: 'button',
            class: 'pdp-text-btn',
            text: 'शोरूम देखें · Visit shop',
            onclick: () => {
              closeLayer('product-modal');
              document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
            }
          })
    ]),
    el('div', { class: 'pdp-more-grid' }, moreList.map((item) =>
      makeRelatedCard(item, 'pdp-mini-card', 'pdp-mini-card__img', [
        el('div', { class: 'pdp-mini-card__img' }, [
          item.image
            ? el('img', { src: item.image, alt: item.name, loading: 'lazy' })
            : el('span', { class: 'pdp-mini-card__ph', text: 'R' })
        ]),
        priceLabel(item) ? el('span', { class: 'pdp-mini-card__price', text: priceLabel(item) }) : null,
        el('span', { class: 'pdp-mini-card__name', text: item.name })
      ])
    ))
  ]);

  // --- RIGHT COLUMN: Stylish Colorful Title, Price, Rating, Size Picker, Dark Pill CTA, Accordions ---
  const rightCol = el('aside', { class: 'pdp-right' });

  const badgeText = product.badge
    ? (BADGE_HI[product.badge] || product.badge) + ' · ' + product.badge
    : 'ऑर्डर पर हाथ से तैयार · Handcrafted in Jaunpur';

  const eyebrowNode = el('div', { class: 'pdp-eyebrow' }, [
    el('span', { class: 'pdp-eyebrow__star', text: '✦', 'aria-hidden': 'true' }),
    el('span', { text: `${hindiType(product)} · ${roomLabel}` })
  ]);
  const titleTag = pageMode ? 'h1' : 'h2';
  const titleNode = el(titleTag, { id: 'detail-title', class: 'pdp-title pdp-title--stylish', lang: 'en', text: product.name });
  const titleAccent = el('div', { class: 'pdp-title-accent', 'aria-hidden': 'true' });
  const kickerNode = el('p', { class: 'pdp-kicker', text: badgeText });

  const merch = productMerchData || {};
  const offerText = String(merch.offer_text || '').trim();
  const stockStatus = (merch.stock_status === 'out_of_stock' || merch.stock_status === 'last_one') ? merch.stock_status : 'in_stock';
  const isOutOfStock = stockStatus === 'out_of_stock';
  const isLastOne = stockStatus === 'last_one';

  const offerBannerNode = (offerText && !catalogue)
    ? el('div', { class: 'pdp-offer-banner' }, [
        el('span', { class: 'pdp-offer-banner__kicker', text: '🎁 विशेष ऑफ़र · Special Offer' }),
        el('strong', { class: 'pdp-offer-banner__text', text: offerText })
      ])
    : null;

  const stockCalloutNode = isOutOfStock
    ? el('div', { class: 'pdp-stock-callout pdp-stock-callout--oos', role: 'status' }, [
        el('strong', { text: '🚫 स्टॉक समाप्त · Currently Out of Stock' }),
        el('span', { text: 'यह डिज़ाइन अभी स्टॉक में नहीं है। नया स्टॉक आते ही जानने या ऑर्डर पर बनवाने के लिए नीचे बटन दबाएँ।' })
      ])
    : isLastOne
      ? el('div', { class: 'pdp-stock-callout pdp-stock-callout--last', role: 'status' }, [
          el('strong', { text: '⚡ सिर्फ़ 1 पीस बचा है — अभी बुक करें! · Only 1 Left — Book Now!' }),
          el('span', { text: 'जल्दी करें — आखिरी पीस उपलब्ध है। तुरंत बुकिंग या कॉल बैक के लिए नीचे टैप करें।' })
        ])
      : null;

  const priceBlock = catalogue ? null : el('div', { class: 'pdp-price-block' }, [
    el('div', {
      class: 'pdp-price' + (isFixedPrice ? '' : ' pdp-price--quote'),
      text: isFixedPrice ? inr(product.price) : displayProductPrice(product)
    }),
    el('p', {
      class: 'pdp-tax-note',
      text: isFixedPrice
        ? 'स्थानीय कर शामिल (जहाँ लागू हो) · Local taxes included (where applicable)'
        : 'सीधे कारखाने का दाम — कॉल या WhatsApp पर तुरंत जानकारी'
    })
  ]);

  const makerRow = el('div', { class: 'pdp-maker-row' }, [
    el('span', { class: 'pdp-maker-name', text: 'Rudra Furniture Mart' }),
    el('button', {
      type: 'button',
      class: 'pdp-maker-stars',
      'aria-label': 'ग्राहकों की राय देखें',
      onclick: () => {
        const target = root.querySelector('#' + reviewsAnchorId);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, [
      el('span', { class: 'pdp-stars-inline', text: renderStarsText(avgRating) }),
      reviewCount ? el('span', { class: 'pdp-maker-score', text: avgRating.toFixed(1) }) : null,
      reviewCount ? el('span', { class: 'pdp-maker-count', text: `(${reviewCount} समीक्षाएँ)` }) : null
    ])
  ]);

  // Size / Custom Dimensions Selector (auto-preselect first size so checkout never fails with missing size)
  const sizeOptions = Array.isArray(product.size_options) ? product.size_options.filter(Boolean) : [];
  const sizeSelect = el('select', { class: 'pdp-select' });
  sizeSelect.append(new Option('— साइज़ चुनें (Choose size) —', ''));
  sizeOptions.forEach(sz => sizeSelect.append(new Option(sz, sz)));
  if (sizeOptions.length) {
    sizeSelect.value = sizeOptions[0];
  } else {
    sizeSelect.append(new Option('सामान्य साइज़ (Standard)', 'Standard size'));
  }
  const customInput = el('input', {
    type: 'text',
    class: 'pdp-input',
    maxlength: 120,
    placeholder: 'अपना नाप लिखें (जैसे: 6 फ़ुट × 6.5 फ़ुट)'
  });
  const sizeErr = el('span', { class: 'pdp-field-err', text: 'कृपया पहले साइज़ चुनें या अपना नाप लिखें।', hidden: '' });
  sizeSelect.addEventListener('change', () => {
    sizeSelect.classList.remove('is-need');
    sizeErr.hidden = true;
  });
  customInput.addEventListener('input', () => {
    if (customInput.value.trim()) {
      sizeSelect.classList.remove('is-need');
      sizeErr.hidden = true;
    }
  });
  const ensureSizeChosen = () => {
    if (sizeOptions.length && !sizeSelect.value && !customInput.value.trim()) {
      sizeSelect.classList.add('is-need');
      sizeErr.hidden = false;
      sizeSelect.focus();
      sizeSelect.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };
  const sizeBox = el('div', { class: 'pdp-size-box' }, [
    el('label', { class: 'pdp-field' }, [
      el('span', { text: 'साइज़ चुनें · Size' }),
      sizeSelect,
      sizeErr
    ]),
    el('label', { class: 'pdp-field' }, [
      el('span', { text: 'मनचाहा नाप (ज़रूरी नहीं) · Custom dimensions' }),
      customInput
    ])
  ]);

  const buildWaHref = () => {
    const chosen = sizeSelect.value;
    const custom = customInput.value.trim();
    return waLink(
      productWaText(product) +
      (chosen ? '\nसाइज़: ' + chosen : '') +
      (custom ? '\nमेरा नाप: ' + custom : '')
    );
  };

  // Primary Full-Width CTA (Pay Now & Book Order default for fixed-price items!)
  let primaryCta;
  let buyNowHandler = null;
  if (isOutOfStock) {
    buyNowHandler = () => {
      const chosen = sizeSelect.value;
      const custom = customInput.value.trim();
      if (!pageMode) closeLayer('product-modal', { skipHistory: true });
      productEnquiry(product, chosen, custom, { mode: 'notify' });
    };
    primaryCta = el('button', {
      type: 'button',
      class: 'pdp-cta-primary pdp-cta-primary--oos',
      text: '🔔 स्टॉक आने पर बताएँ · Notify Me (Call Back)',
      onclick: buyNowHandler
    });
  } else if (isLastOne) {
    buyNowHandler = () => {
      const chosen = sizeSelect.value;
      const custom = customInput.value.trim();
      if (!pageMode) closeLayer('product-modal', { skipHistory: true });
      productEnquiry(product, chosen, custom, { mode: 'book_now' });
    };
    primaryCta = el('button', {
      type: 'button',
      class: 'pdp-cta-primary pdp-cta-primary--urgent',
      text: '⚡ अभी बुक करें (सिर्फ़ 1 बचा) · Book Now — 1 Left!',
      onclick: buyNowHandler
    });
  } else if (isFixedPrice) {
    buyNowHandler = () => {
      if (!ensureSizeChosen()) return;
      addToCart(product, sizeSelect.value, customInput.value.trim(), true);
    };
    primaryCta = el('button', {
      type: 'button',
      class: 'pdp-cta-primary pdp-cta-primary--pay',
      text: '💳 अभी खरीदें व भुगतान करें · Pay Now ' + inr(product.price),
      onclick: buyNowHandler
    });
  } else {
    primaryCta = el('a', {
      class: 'pdp-cta-primary',
      href: buildWaHref(),
      target: '_blank',
      rel: 'noopener',
      text: catalogue ? 'WhatsApp पर पूछें · Ask on WhatsApp' : 'WhatsApp पर दाम पूछें · Ask price on WhatsApp'
    });
    primaryCta.addEventListener('click', () => { primaryCta.href = buildWaHref(); });
  }

  // Secondary Compact Action Row
  const secondaryActions = el('div', { class: 'pdp-cta-secondary' }, [
    (!isOutOfStock && isFixedPrice)
      ? el('button', {
          type: 'button',
          class: 'pdp-sec-btn pdp-sec-btn--cart',
          text: '🛒 कार्ट में जोड़ें',
          onclick: () => {
            if (!ensureSizeChosen()) return;
            addToCart(product, sizeSelect.value, customInput.value.trim(), false);
          }
        })
      : null,
    el('a', {
      class: 'pdp-sec-btn pdp-sec-btn--call',
      href: 'tel:' + SHOP_PHONE,
      text: '📞 कॉल करें'
    }),
    (isFixedPrice || isLastOne || isOutOfStock)
      ? (() => {
          const wa = el('a', {
            class: 'pdp-sec-btn',
            href: buildWaHref(),
            target: '_blank',
            rel: 'noopener',
            text: isLastOne ? '💬 WhatsApp बुक करें' : '💬 WhatsApp'
          });
          wa.addEventListener('click', () => { wa.href = buildWaHref(); });
          return wa;
        })()
      : null,
    (!isOutOfStock && !catalogue)
      ? el('button', {
          type: 'button',
          class: 'pdp-sec-btn',
          text: '💳 जल्दी भुगतान',
          onclick: () => { if (!pageMode) closeLayer('product-modal', { skipHistory: true }); openQuickPay(product.name); }
        })
      : null,
    el('button', {
      type: 'button',
      class: 'pdp-sec-btn',
      text: '📝 कॉल बैक फ़ॉर्म',
      onclick: () => {
        const chosen = sizeSelect.value;
        const custom = customInput.value.trim();
        if (!pageMode) closeLayer('product-modal', { skipHistory: true });
        productEnquiry(product, chosen, custom, { mode: isLastOne ? 'book_now' : isOutOfStock ? 'notify' : 'callback' });
      }
    })
  ]);

  // --- Collapsible Accordions (exact right-column stack from screenshots 1, 2, 3) ---
  const descText = product.description || product.detail || 'मज़बूत सीज़न्ड लकड़ी से अनुभवी कारीगरों द्वारा तैयार। अपनी पसंद के साइज़, रंग और पॉलिश में उपलब्ध।';
  const descNeedsExpand = descText.length > 150;
  let descExpanded = !descNeedsExpand;
  const descPara = el('p', {
    class: 'pdp-desc' + (descExpanded ? '' : ' is-clamped'),
    text: descText
  });
  const learnMoreBtn = descNeedsExpand
    ? el('button', {
        type: 'button',
        class: 'pdp-learn-more',
        text: 'पूरा विवरण पढ़ें · Learn more about this item',
        onclick: () => {
          descExpanded = !descExpanded;
          descPara.classList.toggle('is-clamped', !descExpanded);
          learnMoreBtn.textContent = descExpanded ? 'कम दिखाएँ · Show less' : 'पूरा विवरण पढ़ें · Learn more about this item';
        }
      })
    : null;

  const colorsText = Array.isArray(product.colors) && product.colors.length
    ? product.colors.join(', ')
    : 'नेचुरल टीक, वॉलनट या आपकी पसंद की पॉलिश';

  const accDetails = makeAccordion('सामान का विवरण · Item details', true, [
    el('div', { class: 'pdp-sublabel', text: 'Highlights' }),
    el('ul', { class: 'pdp-icon-list' }, [
      el('li', {}, [svgEl(ICONS.hand), el('span', {}, ['Made by ', el('strong', { text: 'Rudra Furniture Mart' }), ' (Since 1999)'])]),
      el('li', {}, [svgEl(ICONS.layers), el('span', {}, [el('strong', { text: 'Materials: ' }), product.material || 'मज़बूत सीज़न्ड लकड़ी · Solid wood'])]),
      el('li', {}, [svgEl(ICONS.ruler), el('span', {}, [el('strong', { text: 'Dimensions: ' }), product.dimensions || 'आपके कमरे के हिसाब से तैयार'])]),
      el('li', {}, [svgEl(ICONS.palette), el('span', {}, [el('strong', { text: 'Finish & Colors: ' }), colorsText])]),
      product.customization
        ? el('li', {}, [svgEl(ICONS.hand), el('span', {}, [el('strong', { text: 'Customization: ' }), product.customization])])
        : null
    ]),
    descPara,
    learnMoreBtn
  ], el);

  const accDelivery = makeAccordion('डिलीवरी और शर्तें · Delivery and return policies', true, [
    el('ul', { class: 'pdp-icon-list' }, [
      el('li', {}, [svgEl(ICONS.calendar), el('span', {}, ['डिलीवरी अनुमान · Estimated delivery: ', el('strong', { class: 'pdp-dashed', text: product.delivery_estimate || '7–18 दिन (ऑर्डर कन्फ़र्म होने के बाद)' })])]),
      el('li', {}, [svgEl(ICONS.box), el('span', { class: 'pdp-dashed', text: 'ऑर्डर पर बने सामान में वापसी नहीं · Custom orders non-returnable' })]),
      el('li', {}, [svgEl(ICONS.truck), el('span', { text: 'जौनपुर व आसपास होम डिलीवरी व फ़िटिंग उपलब्ध · Delivery & fitting available' })]),
      el('li', {}, [svgEl(ICONS.pin), el('span', {}, ['वर्कशॉप · Sent from: ', el('strong', { text: 'Shahpur Badlapur, Jaunpur (UP – 222125)' })])])
    ]),
    el('p', { class: 'pdp-deliver-to', text: 'Deliver to Jaunpur & nearby UP, 222125' })
  ], el);

  const accFaqs = makeAccordion('अक्सर पूछे जाने वाले सवाल · FAQs', false, [
    el('div', { class: 'pdp-faq-item' }, [
      el('strong', { text: 'क्या मेरे कमरे के नाप के अनुसार बन सकता है?' }),
      el('p', { text: 'जी हाँ, ऊपर "मनचाहा नाप" में साइज़ लिखें या WhatsApp पर भेजें — हमारे कारीगर आपके नाप में तैयार करेंगे।' })
    ]),
    el('div', { class: 'pdp-faq-item' }, [
      el('strong', { text: 'भुगतान और बिल कैसे मिलेगा?' }),
      el('p', { text: 'नकद (COD) और UPI दोनों उपलब्ध हैं। भुगतान सत्यापित होने पर आप वेबसाइट से पक्का डाउनलोड बिल प्राप्त कर सकते हैं।' })
    ]),
    el('div', { class: 'pdp-faq-item' }, [
      el('strong', { text: 'लकड़ी की क्वालिटी क्या होगी?' }),
      el('p', { text: 'हम सीज़न्ड सागौन (Teak), शीशम व मज़बूत हार्डवुड का उपयोग करते हैं। आप शोरूम आकर लकड़ी व पॉलिश ख़ुद देख सकते हैं।' })
    ])
  ], el);

  const accDidYouKnow = makeAccordion('क्या आप जानते हैं? · Did you know?', true, [
    el('div', { class: 'pdp-protect' }, [
      svgEl(ICONS.shield),
      el('div', {}, [
        el('strong', { text: 'Rudra Quality & Billing Promise' }),
        el('p', { text: 'सीधे जौनपुर वर्कशॉप से भरोसेमंद ख़रीदारी — असली लकड़ी, पारदर्शी दाम और सत्यापित बिल। ' })
      ])
    ]),
    el('div', { class: 'pdp-callout' }, [
      svgEl(ICONS.leaf),
      el('p', { text: '1999 से अपने वर्कशॉप में कुशल कारीगरों द्वारा तैयार — बिना किसी बिचौलिए के सीधे कारखाने के दाम पर।' })
    ]),
    el('button', {
      type: 'button',
      class: 'pdp-policies-btn',
      text: 'अतिरिक्त शर्तें और सवाल देखें · View additional shop policies',
      onclick: () => {
        accFaqs.open = true;
        accFaqs.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    })
  ], el);

  const accMakers = makeAccordion('कारीगर से मिलें · Meet your makers', false, [
    el('p', { class: 'pdp-maker-bio', text: 'रुद्र फ़र्नीचर मार्ट (स्थापित 1999) — विश्वकर्मा नगर, बताऊबीर, शाहपुर बदलापुर, जौनपुर (उ.प्र. – 222125)।' }),
    el('p', { class: 'pdp-maker-bio' }, [
      'फ़ोन: ',
      el('a', { class: 'pdp-uline-link', href: 'tel:' + SHOP_PHONE, text: '+91 94517 13626' }),
      ' · ईमेल: ',
      el('a', { class: 'pdp-uline-link', href: 'mailto:rudrafurnituremartsupport@gmail.com', text: 'rudrafurnituremartsupport@gmail.com' })
    ])
  ], el);

  rightCol.append(
    eyebrowNode,
    titleNode,
    titleAccent,
    kickerNode,
    offerBannerNode,
    stockCalloutNode,
    priceBlock,
    makerRow,
    sizeBox,
    primaryCta,
    secondaryActions,
    el('div', { class: 'pdp-accordions' }, [
      accDetails,
      accDelivery,
      accDidYouKnow,
      accFaqs,
      accMakers
    ])
  );

  // Assemble desktop 2-column grid (left column flows gallery -> reviews -> shop -> more from shop)
  leftCol.append(reviewCtaCard, shopCard, reviewsSection, moreSection);

  const mainGrid = el('div', { class: 'pdp-layout' + (pageMode ? ' pdp-layout--page' : '') }, [leftCol, rightCol]);

  // --- FULL-WIDTH BOTTOM SECTION: "You may also like" (6-col desktop grid — matches screenshot 4) ---
  const remaining = others.filter(p => !usedMoreKeys.has(productKey(p)));
  const alsoList = (remaining.length >= 6 ? remaining : others).slice(0, 12);

  const alsoSection = alsoList.length
    ? el('section', { class: 'pdp-also-like' }, [
        el('div', { class: 'pdp-also-head' }, [
          el('h3', { class: 'pdp-also-title', text: 'आपको यह भी पसंद आ सकता है · You may also like' }),
          pageMode
            ? el('a', { class: 'pdp-pill-outline', href: productsHref, text: 'और देखें · See more' })
            : el('button', {
                type: 'button',
                class: 'pdp-pill-outline',
                text: 'और देखें · See more',
                onclick: () => {
                  closeLayer('product-modal');
                  document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
                }
              })
        ]),
        el('div', { class: 'pdp-also-grid' }, alsoList.map((item) =>
          makeRelatedCard(item, 'pdp-also-card', 'pdp-also-card__img', [
            el('div', { class: 'pdp-also-card__img' }, [
              item.image
                ? el('img', { src: item.image, alt: item.name, loading: 'lazy' })
                : el('span', { class: 'pdp-mini-card__ph', text: 'R' })
            ]),
            el('span', { class: 'pdp-also-card__name', text: item.name }),
            priceLabel(item) ? el('span', { class: 'pdp-also-card__price', text: priceLabel(item) }) : null
          ])
        ))
      ])
    : null;

  // Sticky Mobile Bottom Action Bar (always reachable under the thumb inside PDP popup & page!)
  const mobileBar = el('div', { class: 'pdp-mobile-bar', role: 'region', 'aria-label': 'तुरंत ऑर्डर' }, [
    el('div', { class: 'pdp-mobile-bar__price' }, [
      el('small', { text: isFixedPrice ? 'कुल मूल्य' : 'सीधे कारख़ाने का दाम' }),
      el('strong', { text: catalogue ? 'फ़ोटो कैटलॉग' : isFixedPrice ? inr(product.price) : displayProductPrice(product) })
    ]),
    isOutOfStock
      ? el('button', { type: 'button', class: 'pdp-mobile-bar__cta is-oos', text: '🔔 आने पर बताएँ', onclick: buyNowHandler })
      : isLastOne
        ? el('button', { type: 'button', class: 'pdp-mobile-bar__cta is-urgent', text: '⚡ अभी बुक करें', onclick: buyNowHandler })
        : isFixedPrice
          ? el('button', { type: 'button', class: 'pdp-mobile-bar__cta is-pay', text: '💳 Pay Now · खरीदें', onclick: buyNowHandler })
          : el('a', { class: 'pdp-mobile-bar__cta is-wa', href: buildWaHref(), target: '_blank', rel: 'noopener', text: '💬 WhatsApp दाम' })
  ]);

  root.append(topbar, el('div', { class: 'pdp-body' + (pageMode ? ' pdp-body--page' : '') }, [mainGrid, alsoSection]), mobileBar);
}
