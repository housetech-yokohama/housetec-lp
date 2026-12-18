/* First-party GA4 integration. Never read form fields or send link text/URLs. */
(() => {
  'use strict';
  if (window.housetecAnalytics) return;
  const ID = 'G-3BNE4X3FEK';
  const KEY = 'housetec.analytics.disabled';
  const pages = new Set(['/', '/index.html', '/ValueUp.dc.html', '/Assessment.dc.html', '/Contact.dc.html', '/Reservation.dc.html', '/kanagawa-baikyaku.html', '/hakuraku-baikyaku.html', '/rokkakubashi-baikyaku.html', '/privacy.html', '/rokkakubashi-souzoku-jirei.html', '/oguchi-souzoku-jirei.html', '/nakatehara-baikyaku-jirei.html', '/souzoku-baikyaku.html', '/satei-hikaku.html', '/tamura.html', '/buy.html', '/bukkonishi-garage.html']);
  const isProduction = window.location.hostname === 'housetec-lp.vercel.app';
  let disabled = false;
  try { disabled = window.localStorage.getItem(KEY) === '1'; } catch (_) {}
  let started = false;
  const leads = new Set();
  function safeURL(value) {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol)) return '';
      return url.origin + (url.origin === window.location.origin && pages.has(url.pathname) ? url.pathname : '/');
    } catch (_) { return ''; }
  }
  function start() {
    if (started || disabled || !isProduction || !pages.has(window.location.pathname)) return;
    started = true;
    window['ga-disable-' + ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('js', new Date());
    // Match complete public campaign combinations; never forward query input.
    let campaign = {};
    try {
      const url = new URL(window.location.href);
      const campaigns = [
        { source: 'instagram', medium: 'social', name: 'tamura_bio', path: '/tamura.html' },
        { source: 'youtube', medium: 'social', name: 'tamura_bio', path: '/tamura.html' },
        { source: 'tiktok', medium: 'social', name: 'tamura_bio', path: '/tamura.html' },
        { source: 'x', medium: 'social', name: 'tamura_bio', path: '/tamura.html' },
        { source: 'google', medium: 'organic', name: 'gbp_profile' },
        { source: 'google', medium: 'organic', name: 'souzoku_guide_post', path: '/souzoku-baikyaku.html' },
        { source: 'google', medium: 'organic', name: 'kanagawa_market_post', path: '/kanagawa-baikyaku.html' },
        { source: 'instagram', medium: 'social', name: 'souzoku_guide_story', path: '/souzoku-baikyaku.html' },
        { source: 'line', medium: 'broadcast', name: 'seller_guide_20261128', path: '/kanagawa-baikyaku.html' },
        { source: 'outlook', medium: 'email', name: 'seller_guide_signature', path: '/kanagawa-baikyaku.html' },
        { source: 'outlook', medium: 'email', name: 'relocation_template', path: '/kanagawa-baikyaku.html' },
        { source: 'housetec', medium: 'email', name: 'relocation_guide_followup', path: '/kanagawa-baikyaku.html' },
        { source: 'line', medium: 'chat', name: 'inheritance_guide_reply', path: '/souzoku-baikyaku.html' },
        { source: 'line', medium: 'chat', name: 'relocation_guide_reply', path: '/kanagawa-baikyaku.html' },
        { source: 'youtube', medium: 'referral', name: 'seller_guide_post_20261129', path: '/kanagawa-baikyaku.html' },
        { source: 'rokunavi', medium: 'referral', name: 'seller_guide_article', path: '/kanagawa-baikyaku.html' },
        { source: 'ekiten', medium: 'referral', name: 'seller_guide_notice', path: '/kanagawa-baikyaku.html' },
        { source: 'partner', medium: 'referral', name: 'inheritance_checksheet', path: '/souzoku-baikyaku.html' },
        { source: 'youtube', medium: 'referral', name: 'inheritance_cleanup_video_20261203', path: '/souzoku-baikyaku.html' }
      ];
      const approved = campaigns.find(item =>
        (!item.path || item.path === window.location.pathname) &&
        Object.entries({ utm_source: item.source, utm_medium: item.medium, utm_campaign: item.name }).every(([key, value]) =>
          url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === value));
      if (approved) {
        campaign = { campaign_source: approved.source, campaign_medium: approved.medium, campaign_name: approved.name };
      }
    } catch (_) {}
    const pageLocation = window.location.origin + window.location.pathname;
    const pageReferrer = safeURL(document.referrer);
    // Apply to all events, including events emitted by the Google library.
    window.gtag('set', { page_location: pageLocation, page_referrer: pageReferrer });
    window.gtag('config', ID, {
      ...campaign,
      page_location: pageLocation, page_referrer: pageReferrer,
      allow_google_signals: false, allow_ad_personalization_signals: false
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    script.id = 'housetec-google-tag';
    document.head.appendChild(script);
  }
  function event(name, params) {
    if (!started || disabled || typeof window.gtag !== 'function') return;
    try { window.gtag('event', name, params); } catch (_) {}
  }
  const consultationLocations = new Set(['home_inheritance', 'kanagawa_compare', 'tamura_profile', 'seller_faq', 'oguchi_case', 'oguchi_voice', 'rokkakubashi_case', 'nakatehara_case', 'home_sale_hero', 'home_sale_mobile', 'kanagawa_hero', 'kanagawa_cases', 'home_sale_menu', 'home_sale_bottom', 'home_sale_cases', 'valueup_hero', 'valueup_compare', 'home_topic_inheritance', 'home_topic_sale_review', 'home_topic_relocation', 'home_topic_comparison', 'kanagawa_sale_review', 'souzoku_guide', 'kanagawa_relocation', 'hakuraku_relocation', 'inheritance_demolition', 'kanagawa_assessment_preparation', 'kanagawa_mansion_sale', 'kanagawa_occupied_sale', 'kanagawa_sale_methods', 'kanagawa_land_sale', 'assessment_comparison', 'tamura_buy', 'buyer_hero', 'buyer_bottom', 'garage_guide']);
  const consultationTopics = new Set(['inheritance', 'relocation', 'sale_review', 'comparison', 'occupied_sale', 'demolition_comparison', 'purchase']);
  const consultationForms = { '/Contact.dc.html': 'contact', '/Assessment.dc.html': 'assessment', '/Reservation.dc.html': 'reservation' };
  function trackConsultation(anchor) {
    try {
      const location = anchor.getAttribute('data-consultation-location');
      if (!consultationLocations.has(location)) return;
      const url = new URL(anchor.getAttribute('href') || '', window.location.href);
      const form = consultationForms[url.pathname];
      if (url.origin !== window.location.origin || url.hash || !form) return;
      if (url.search) {
        const topics = url.searchParams.getAll('topic');
        if (form !== 'contact' || topics.length !== 1 || !consultationTopics.has(topics[0]) ||
            [...url.searchParams.keys()].some(key => key !== 'topic')) return;
      }
      event('consultation_click', { cta_location: location, form_type: form, transport_type: 'beacon' });
    } catch (_) {}
  }
  function updatePreference(off) {
    disabled = off;
    window['ga-disable-' + ID] = off;
    try { window.localStorage.setItem(KEY, off ? '1' : '0'); } catch (_) {}
    if (!off) start();
    const status = document.getElementById('analytics-status');
    if (status) status.textContent = disabled ? 'このブラウザのアクセス解析は停止中です。' : 'このブラウザのアクセス解析は有効です。';
  }
  window.housetecAnalytics = {
    trackLead(type) {
      if (!['assessment', 'contact', 'reservation'].includes(type) || leads.has(type)) return;
      leads.add(type);
      event('generate_lead', { form_type: type });
    },
    disable() { updatePreference(true); },
    enable() { updatePreference(false); }
  };
  window['ga-disable-' + ID] = disabled;
  document.addEventListener('click', e => {
    const chain = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const anchor = chain.find(node => node && typeof node.getAttribute === 'function' && node.tagName === 'A');
    if (anchor) {
      trackConsultation(anchor);
      const href = anchor.getAttribute('href') || '';
      if (/^tel:/i.test(href)) event('contact_click', { contact_method: 'phone' });
      else {
        try { const url = new URL(href, window.location.href); if (url.protocol === 'https:' && url.hostname === 'lin.ee' && url.pathname === '/XPO76ZV') event('contact_click', { contact_method: 'line' }); } catch (_) {}
      }
    }
    const control = chain.find(node => node && typeof node.getAttribute === 'function' && node.getAttribute('data-analytics-preference'));
    if (control) updatePreference(control.getAttribute('data-analytics-preference') === 'off');
  });
  start();
  updatePreference(disabled);
})();


