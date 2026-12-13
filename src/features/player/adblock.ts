/**
 * Extra ad shield for player WebViews.
 *
 * Works only on the player page itself (Android WebView injects into the main frame, not into nested
 * cross-origin iframes), so it targets what we can actually reach:
 *  - scripts / iframes / requests aimed at well-known ad domains are dropped,
 *  - invisible full-screen "click traps" are made click-through (never removed, so the player keeps working),
 *  - cosmetic ad containers are hidden with CSS,
 *  - extra hosts and CSS selectors can come from LauraAdmin without a new app build.
 * It never touches <video>, <canvas>, or an iframe from the provider itself.
 */

export const BUILTIN_AD_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adnxs.com', 'adsterra.com',
  'popads.net', 'popcash.net', 'propellerads.com', 'exoclick.com', 'exosrv.com', 'juicyads.com',
  'trafficjunky.com', 'clickadu.com', 'hilltopads.net', 'adcash.com', 'onclkds.com',
  'highperformanceformat.com', 'profitableratecpm.com', 'effectivegatecpm.com', 'adsco.re',
  'a-ads.com', 'mgid.com', 'taboola.com', 'outbrain.com', 'revcontent.com', 'pubfuture.com',
  'tsyndicate.com', 'realsrv.com', 'ad-maven.com', 'admaven.com', 'bidgear.com', 'clickaine.com',
  'acscdn.com', 'monetag.com', 'ntvpforever.com', 'adspyglass.com', 'popunderjs.com',
];

export const BUILTIN_AD_SELECTORS = [
  'ins.adsbygoogle', '[id^="google_ads"]', '[id*="popunder" i]', '[class*="popunder" i]',
  '[class*="adsterra" i]', '[id*="adsterra" i]', 'iframe[src*="doubleclick"]', 'a[href*="doubleclick.net"]',
  '[class*="ad-overlay" i]', '[id*="ad-overlay" i]', '[class*="adblock-" i]',
];

export type AdShieldConfig = { enabled: boolean; hosts: string[]; selectors: string[] };
export const DEFAULT_AD_SHIELD: AdShieldConfig = { enabled: true, hosts: [], selectors: [] };

const clean = (list: string[], max: number) =>
  list.map((x) => x.trim()).filter((x) => x && x.length <= 200 && !/[<>]/.test(x)).slice(0, max);

/** Returns the script to inject, or an empty string when the shield is switched off. */
export function buildAdShield(config: AdShieldConfig = DEFAULT_AD_SHIELD): string {
  if (!config.enabled) return '';
  const hosts = JSON.stringify([...BUILTIN_AD_HOSTS, ...clean(config.hosts, 200).map((h) => h.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))]);
  const selectors = JSON.stringify([...BUILTIN_AD_SELECTORS, ...clean(config.selectors, 100)]);
  return `
(function() {
  if (window.__lauratv_adshield_v1) return true;
  window.__lauratv_adshield_v1 = true;
  var HOSTS = ${hosts};
  var SELECTORS = ${selectors};

  function hostOf(u) {
    try { return new URL(String(u), location.href).hostname.toLowerCase().replace(/^www\\./, ''); } catch (e) { return ''; }
  }
  function isAdUrl(u) {
    var h = hostOf(u);
    if (!h) return false;
    for (var i = 0; i < HOSTS.length; i += 1) {
      if (h === HOSTS[i] || h.slice(-(HOSTS[i].length + 1)) === '.' + HOSTS[i]) return true;
    }
    return false;
  }

  // 1. Drop ad scripts / frames / images before they are attached.
  function blockedNode(n) {
    try {
      if (!n || n.nodeType !== 1) return false;
      var t = (n.tagName || '').toLowerCase();
      if (t === 'script' || t === 'iframe' || t === 'img' || t === 'link' || t === 'embed') return isAdUrl(n.src || n.href || '');
    } catch (e) {}
    return false;
  }
  try {
    var ac = Element.prototype.appendChild;
    Element.prototype.appendChild = function(n) { if (blockedNode(n)) return n; return ac.call(this, n); };
    var ib = Element.prototype.insertBefore;
    Element.prototype.insertBefore = function(n, r) { if (blockedNode(n)) return n; return ib.call(this, n, r); };
  } catch (e) {}

  // 2. Drop ad network requests.
  try {
    var of = window.fetch;
    if (of) window.fetch = function(input) {
      var u = input && input.url ? input.url : input;
      if (isAdUrl(u)) return Promise.reject(new TypeError('blocked'));
      return of.apply(this, arguments);
    };
    var xo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(m, u) {
      if (isAdUrl(u)) { this.__blocked = true; arguments[1] = 'about:blank'; }
      return xo.apply(this, arguments);
    };
    if (navigator.sendBeacon) {
      var sb = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function(u, d) { return isAdUrl(u) ? true : sb(u, d); };
    }
  } catch (e) {}

  // 3. Cosmetic rules.
  try {
    var style = document.createElement('style');
    style.setAttribute('data-lauratv', 'adshield');
    var css = '';
    for (var s = 0; s < SELECTORS.length; s += 1) {
      try { document.querySelector(SELECTORS[s]); css += SELECTORS[s] + '{display:none!important;visibility:hidden!important;pointer-events:none!important}\\n'; } catch (e) {}
    }
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  } catch (e) {}

  function hasPlayerContent(node) {
    try {
      if (node.querySelector('video,canvas,audio')) return true;
      var frames = node.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) if (!isAdUrl(frames[i].src || '')) return true;
    } catch (e) {}
    return false;
  }

  // 4. Remove ad iframes that are already in the page.
  function sweepFrames() {
    try {
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        if (isAdUrl(frames[i].src || frames[i].getAttribute('data-src') || '')) {
          frames[i].parentNode && frames[i].parentNode.removeChild(frames[i]);
        }
      }
    } catch (e) {}
  }

  // 5. Invisible full-screen click traps become click-through. They are never removed, so layout and player stay intact.
  function neutraliseTraps() {
    try {
      var vw = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
      var vh = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0);
      if (!vw || !vh || !document.body) return;
      var kids = document.body.children;
      for (var i = 0; i < kids.length; i += 1) {
        var n = kids[i];
        if (n.__laura_checked === (n.className + '|' + n.children.length)) continue;
        var st = window.getComputedStyle(n);
        if (!(st.position === 'fixed' || st.position === 'absolute')) continue;
        if (st.pointerEvents === 'none' || st.display === 'none') continue;
        var r = n.getBoundingClientRect();
        if (r.width < vw * 0.8 || r.height < vh * 0.6) continue;
        if (hasPlayerContent(n)) continue;
        var text = (n.textContent || '').replace(/\\s+/g, '');
        var z = parseInt(st.zIndex || '0', 10) || 0;
        var op = parseFloat(st.opacity || '1');
        var bg = st.backgroundColor || '';
        var clear = bg === 'transparent' || /rgba\\(.*,\\s*0(\\.0+)?\\)$/.test(bg);
        if (text.length < 3 && (z >= 1000 || op < 0.1 || clear)) {
          n.style.setProperty('pointer-events', 'none', 'important');
          n.__laura_checked = n.className + '|' + n.children.length;
        }
      }
    } catch (e) {}
  }

  function run() { sweepFrames(); neutraliseTraps(); }
  try {
    new MutationObserver(function() { run(); }).observe(document.documentElement || document, { childList: true, subtree: true });
    setInterval(run, 900);
    run();
  } catch (e) {}
})();
true;
`;
}
