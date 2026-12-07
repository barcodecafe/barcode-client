// src/utils/marketingTracker.js
// Unified Digital Marketing Pixel, Analytics & UTM Attribution Tracker
// Supports GTM, GA4 (gtag), Meta Pixel (fbq + CAPI eventID deduplication), TikTok Pixel, and Microsoft Clarity.

const ATTR_STORAGE_KEY = 'brg_marketing_attribution';
const PENDING_PURCHASE_PREFIX = 'brg_pending_purchase_';
const FIRED_PURCHASE_PREFIX = 'brg_fired_purchase_';

const initializedIds = {
  gtm: '',
  ga4: '',
  meta: '',
  tiktok: '',
  clarity: '',
  googleVerify: '',
  fbVerify: '',
};

const safeJsonParse = (str) => {
  try {
    return str ? JSON.parse(str) : null;
  } catch {
    return null;
  }
};

const getCookie = (name) => {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : '';
};

/**
 * Captures UTM parameters, click IDs (fbclid, gclid, ttclid), referrer, and landing page
 * from the current URL and persists them across the session (including payment redirects).
 */
export function captureAttributionFromUrl() {
  if (typeof window === 'undefined') return null;

  const params = new URLSearchParams(window.location.search);
  const keys = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'fbclid',
    'gclid',
    'ttclid',
  ];

  const existing =
    safeJsonParse(sessionStorage.getItem(ATTR_STORAGE_KEY)) ||
    safeJsonParse(localStorage.getItem(ATTR_STORAGE_KEY)) ||
    {};

  const next = { ...existing };
  let updated = false;

  for (const key of keys) {
    const val = params.get(key);
    if (val && val.trim()) {
      next[key] = val.trim().slice(0, 300);
      updated = true;
    }
  }

  if (!next.landingPage) {
    next.landingPage = window.location.href.slice(0, 500);
    updated = true;
  }

  if (!next.referrer && document.referrer && !document.referrer.includes(window.location.host)) {
    next.referrer = document.referrer.slice(0, 500);
    updated = true;
  }

  const fbp = getCookie('_fbp');
  const fbc = getCookie('_fbc') || (next.fbclid ? `fb.1.${Date.now()}.${next.fbclid}` : '');
  if (fbp && next.fbp !== fbp) {
    next.fbp = fbp;
    updated = true;
  }
  if (fbc && next.fbc !== fbc) {
    next.fbc = fbc;
    updated = true;
  }

  if (updated || Object.keys(next).length > 0) {
    const serialized = JSON.stringify(next);
    try {
      sessionStorage.setItem(ATTR_STORAGE_KEY, serialized);
      localStorage.setItem(ATTR_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
  }

  return next;
}

export function getAttribution() {
  if (typeof window === 'undefined') return undefined;
  const current = captureAttributionFromUrl();
  if (!current || typeof current !== 'object') return undefined;
  const clean = {};
  for (const [k, v] of Object.entries(current)) {
    if (typeof v === 'string' && v.trim()) clean[k] = v.trim();
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function generateEventId(prefix = 'ord') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const injectMetaTag = (name, content) => {
  if (!content || typeof document === 'undefined') return;
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const ensureDataLayer = () => {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }
};

/**
 * Dynamically initializes configured marketing scripts from Admin Settings or VITE_* env fallbacks.
 * Safe to call repeatedly; each provider initializes only once per ID.
 */
export function initMarketingPixels(settings = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const gtmId = (settings?.gtmId || import.meta.env?.VITE_GTM_ID || '').trim();
  const ga4Id = (settings?.ga4MeasurementId || import.meta.env?.VITE_GA4_MEASUREMENT_ID || '').trim();
  const metaId = (settings?.metaPixelId || import.meta.env?.VITE_META_PIXEL_ID || '').trim();
  const tiktokId = (settings?.tiktokPixelId || import.meta.env?.VITE_TIKTOK_PIXEL_ID || '').trim();
  const clarityId = (settings?.clarityProjectId || import.meta.env?.VITE_CLARITY_PROJECT_ID || '').trim();
  const googleVerify = (settings?.googleSiteVerification || '').trim();
  const fbVerify = (settings?.facebookDomainVerification || '').trim();

  if (googleVerify && initializedIds.googleVerify !== googleVerify) {
    initializedIds.googleVerify = googleVerify;
    injectMetaTag('google-site-verification', googleVerify);
  }
  if (fbVerify && initializedIds.fbVerify !== fbVerify) {
    initializedIds.fbVerify = fbVerify;
    injectMetaTag('facebook-domain-verification', fbVerify);
  }

  // 1. Google Tag Manager
  if (gtmId && initializedIds.gtm !== gtmId) {
    initializedIds.gtm = gtmId;
    ensureDataLayer();
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
    document.head.appendChild(script);
  }

  // 2. Google Analytics 4 (gtag.js)
  if (ga4Id && initializedIds.ga4 !== ga4Id) {
    initializedIds.ga4 = ga4Id;
    ensureDataLayer();
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    document.head.appendChild(script);
    window.gtag('js', new Date());
    window.gtag('config', ga4Id, { send_page_view: false });
  }

  // 3. Meta (Facebook) Pixel
  if (metaId && initializedIds.meta !== metaId) {
    initializedIds.meta = metaId;
    if (!window.fbq) {
      /* eslint-disable */
      (function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () {
          n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
        };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        t = b.createElement(e);
        t.async = true;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      /* eslint-enable */
    }
    window.fbq('init', metaId);
  }

  // 4. TikTok Pixel
  if (tiktokId && initializedIds.tiktok !== tiktokId) {
    initializedIds.tiktok = tiktokId;
    if (!window.ttq) {
      /* eslint-disable */
      (function (w, d, t) {
        w.TiktokAnalyticsObject = t;
        var ttq = (w[t] = w[t] || []);
        ttq.methods = [
          'page',
          'track',
          'identify',
          'instances',
          'debug',
          'on',
          'off',
          'once',
          'ready',
          'alias',
          'group',
          'enableCookie',
          'disableCookie',
        ];
        ttq.setAndDefer = function (tObj, e) {
          tObj[e] = function () {
            tObj.push([e].concat(Array.prototype.slice.call(arguments, 0)));
          };
        };
        for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
        ttq.load = function (e, n) {
          var iUrl = 'https://analytics.tiktok.com/i18n/pixel/events.js';
          var s = d.createElement('script');
          s.type = 'text/javascript';
          s.async = true;
          s.src = iUrl + '?sdkid=' + e + '&lib=' + t;
          var x = d.getElementsByTagName('script')[0];
          x.parentNode.insertBefore(s, x);
        };
      })(window, document, 'ttq');
      /* eslint-enable */
    }
    window.ttq.load(tiktokId);
  }

  // 5. Microsoft Clarity
  if (clarityId && initializedIds.clarity !== clarityId) {
    initializedIds.clarity = clarityId;
    /* eslint-disable */
    (function (c, l, a, r, i, t, y) {
      c[a] =
        c[a] ||
        function () {
          (c[a].q = c[a].q || []).push(arguments);
        };
      t = l.createElement(r);
      t.async = 1;
      t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0];
      y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', clarityId);
    /* eslint-enable */
  }
}

const pushDataLayer = (eventName, payload) => {
  if (typeof window === 'undefined') return;
  ensureDataLayer();
  window.dataLayer.push({ ecommerce: null });
  window.dataLayer.push({ event: eventName, ...payload });
};

export function trackPageView(path, title) {
  if (typeof window === 'undefined') return;
  const pageLocation = window.location.href;
  const pageTitle = title || document.title;

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'page_view', {
      page_path: path,
      page_location: pageLocation,
      page_title: pageTitle,
    });
  }
  pushDataLayer('page_view', {
    page_path: path,
    page_location: pageLocation,
    page_title: pageTitle,
  });
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'PageView');
  }
  if (window.ttq && typeof window.ttq.page === 'function') {
    window.ttq.page();
  }
}

export function trackViewItem(food, effectivePrice) {
  if (!food || typeof window === 'undefined') return;
  const itemId = String(food.id || food._id || '');
  const price = Number(effectivePrice ?? food.price) || 0;
  const item = {
    item_id: itemId,
    item_name: food.name || '',
    item_category: food.category || '',
    price,
    quantity: 1,
  };

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'view_item', {
      currency: 'BDT',
      value: price,
      items: [item],
    });
  }
  pushDataLayer('view_item', { ecommerce: { currency: 'BDT', value: price, items: [item] } });

  if (typeof window.fbq === 'function') {
    window.fbq('track', 'ViewContent', {
      content_ids: [itemId],
      content_name: food.name || '',
      content_category: food.category || '',
      content_type: 'product',
      value: price,
      currency: 'BDT',
    });
  }

  if (window.ttq && typeof window.ttq.track === 'function') {
    window.ttq.track('ViewContent', {
      content_id: itemId,
      content_name: food.name || '',
      content_type: 'product',
      value: price,
      currency: 'BDT',
    });
  }
}

export function trackAddToCart(food, quantity = 1, unitPrice) {
  if (!food || typeof window === 'undefined') return;
  const itemId = String(food.id || food._id || '');
  const price = Number(unitPrice ?? food.price) || 0;
  const qty = Number(quantity) || 1;
  const value = price * qty;
  const item = {
    item_id: itemId,
    item_name: food.name || '',
    item_category: food.category || '',
    price,
    quantity: qty,
  };

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'add_to_cart', {
      currency: 'BDT',
      value,
      items: [item],
    });
  }
  pushDataLayer('add_to_cart', { ecommerce: { currency: 'BDT', value, items: [item] } });

  if (typeof window.fbq === 'function') {
    window.fbq('track', 'AddToCart', {
      content_ids: [itemId],
      content_name: food.name || '',
      content_type: 'product',
      value,
      currency: 'BDT',
    });
  }

  if (window.ttq && typeof window.ttq.track === 'function') {
    window.ttq.track('AddToCart', {
      content_id: itemId,
      content_name: food.name || '',
      content_type: 'product',
      quantity: qty,
      price,
      value,
      currency: 'BDT',
    });
  }
}

export function trackBeginCheckout(items = [], totalValue = 0, couponCode = '') {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) return;
  const gaItems = items.map((i) => ({
    item_id: String(i.id || i._id || ''),
    item_name: i.name || '',
    item_category: i.category || '',
    price: Number(i.price) || 0,
    quantity: Number(i.quantity) || 1,
  }));
  const value = Number(totalValue) || 0;

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'begin_checkout', {
      currency: 'BDT',
      value,
      coupon: couponCode || undefined,
      items: gaItems,
    });
  }
  pushDataLayer('begin_checkout', {
    ecommerce: { currency: 'BDT', value, coupon: couponCode || undefined, items: gaItems },
  });

  if (typeof window.fbq === 'function') {
    window.fbq('track', 'InitiateCheckout', {
      content_ids: gaItems.map((i) => i.item_id),
      content_type: 'product',
      num_items: gaItems.reduce((s, i) => s + i.quantity, 0),
      value,
      currency: 'BDT',
    });
  }

  if (window.ttq && typeof window.ttq.track === 'function') {
    window.ttq.track('InitiateCheckout', {
      value,
      currency: 'BDT',
    });
  }
}

export function trackPurchase({ orderId, total = 0, shipping = 0, couponCode = '', items = [], eventId }) {
  if (!orderId || typeof window === 'undefined') return;
  const firedKey = `${FIRED_PURCHASE_PREFIX}${orderId}`;
  try {
    if (sessionStorage.getItem(firedKey)) return;
    sessionStorage.setItem(firedKey, '1');
  } catch {
    // ignore storage errors
  }

  const value = Number(total) || 0;
  const gaItems = (Array.isArray(items) ? items : []).map((i) => ({
    item_id: String(i.id || i._id || ''),
    item_name: i.name || '',
    item_category: i.category || '',
    price: Number(i.price) || 0,
    quantity: Number(i.quantity) || 1,
  }));

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'purchase', {
      transaction_id: String(orderId),
      currency: 'BDT',
      value,
      shipping: Number(shipping) || 0,
      coupon: couponCode || undefined,
      items: gaItems,
    });
  }
  pushDataLayer('purchase', {
    ecommerce: {
      transaction_id: String(orderId),
      currency: 'BDT',
      value,
      shipping: Number(shipping) || 0,
      coupon: couponCode || undefined,
      items: gaItems,
    },
  });

  if (typeof window.fbq === 'function') {
    const fbPayload = {
      content_ids: gaItems.map((i) => i.item_id),
      content_type: 'product',
      num_items: gaItems.reduce((s, i) => s + i.quantity, 0),
      value,
      currency: 'BDT',
      order_id: String(orderId),
    };
    if (eventId) {
      window.fbq('track', 'Purchase', fbPayload, { eventID: String(eventId) });
    } else {
      window.fbq('track', 'Purchase', fbPayload);
    }
  }

  if (window.ttq && typeof window.ttq.track === 'function') {
    window.ttq.track('CompletePayment', {
      value,
      currency: 'BDT',
      content_type: 'product',
    });
  }
}

export function trackSearch(searchTerm) {
  const q = String(searchTerm || '').trim();
  if (!q || typeof window === 'undefined') return;
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'search', { search_term: q });
  }
  pushDataLayer('search', { search_term: q });
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'Search', { search_string: q });
  }
}

export function trackSignUp(method = 'phone_or_email') {
  if (typeof window === 'undefined') return;
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'sign_up', { method });
  }
  pushDataLayer('sign_up', { method });
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'CompleteRegistration', { status: true });
  }
  if (window.ttq && typeof window.ttq.track === 'function') {
    window.ttq.track('CompleteRegistration');
  }
}

export function savePendingOnlinePurchase(orderId, payload) {
  if (!orderId || typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(`${PENDING_PURCHASE_PREFIX}${orderId}`, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumePendingOnlinePurchase(orderId) {
  if (!orderId || typeof window === 'undefined') return null;
  try {
    const key = `${PENDING_PURCHASE_PREFIX}${orderId}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    return safeJsonParse(raw);
  } catch {
    return null;
  }
}
