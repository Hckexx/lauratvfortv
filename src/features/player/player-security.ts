/** Navigation allow-list and the injected script that blocks ad redirects inside player WebViews. */
const BLOCKED_EXTERNAL_SCHEMES = [
  'intent:',
  'market:',
  'mailto:',
  'tel:',
  'sms:',
  'whatsapp:',
  'tg:',
  'viber:',
  'fb:',
];

const getHostname = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};

const normalizeDomain = (value: string): string =>
  value
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '');

const isSameOrSubdomain = (hostname: string, domain: string): boolean => {
  const normalizedHostname = hostname.toLowerCase().replace(/^www\./, '');
  const normalizedDomain = normalizeDomain(domain);

  return (
    normalizedHostname === normalizedDomain ||
    normalizedHostname.endsWith(`.${normalizedDomain}`)
  );
};

export const shouldAllowPlayerNavigation = (
  url: string,
  providerDomain: string,
  adapterOrigin?: string,
): boolean => {
  if (!url) return false;

  const lowerUrl = url.toLowerCase();

  if (BLOCKED_EXTERNAL_SCHEMES.some((scheme) => lowerUrl.startsWith(scheme))) {
    return false;
  }

  if (!lowerUrl.startsWith('https://') && !lowerUrl.startsWith('http://')) {
    return false;
  }

  const hostname = getHostname(url);
  if (!hostname) return false;

  if (isSameOrSubdomain(hostname, providerDomain)) return true;

  if (adapterOrigin && isSameOrSubdomain(hostname, adapterOrigin)) return true;

  return false;
};

export const PLAYER_SECURITY_BRIDGE = `
(function() {
  if (window.__lauratv_security_bridge_v3_installed) return true;
  window.__lauratv_security_bridge_v3_installed = true;

  function textOf(value) {
    try { return String(value || '').toLowerCase(); } catch (e) { return ''; }
  }

  function isBlockedExternalUrl(value) {
    var text = textOf(value);
    return /(^|[\s"'(])intent:|(^|[\s"'(])(market|mailto|tel|sms|whatsapp|tg|viber|fb):|pyppo\\.com|com\\.android\\.chrome/.test(text);
  }

  function isVideoOrControl(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = (node.tagName || '').toLowerCase();
    if (tag === 'video' || tag === 'audio' || tag === 'button') return true;
    if (node.getAttribute && node.getAttribute('role') === 'button') return true;
    var cls = textOf(node.className) + ' ' + textOf(node.id);
    return /(^|[\\s_-])(control|controls|play|pause|seek|progress|volume|fullscreen|player-control)([\\s_-]|$)/.test(cls);
  }

  function rectFor(node) {
    try { return node.getBoundingClientRect(); } catch (e) { return null; }
  }

  function coversMostPlayer(node) {
    var rect = rectFor(node);
    if (!rect) return false;
    var width = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
    var height = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0);
    if (!width || !height) return false;
    return rect.width >= width * 0.55 && rect.height >= height * 0.35;
  }

  function isOverlayCandidate(node) {
    if (!node || node.nodeType !== 1 || isVideoOrControl(node)) return false;
    var style;
    try { style = window.getComputedStyle(node); } catch (e) { return false; }
    var position = style.position || '';
    var z = parseInt(style.zIndex || '0', 10);
    var pointer = style.pointerEvents || '';
    if (pointer === 'none') return false;
    if (!(position === 'fixed' || position === 'absolute' || z >= 100)) return false;
    return coversMostPlayer(node);
  }

  function hideNode(node) {
    if (!node || node.nodeType !== 1 || isVideoOrControl(node)) return;
    try {
      node.style.setProperty('display', 'none', 'important');
      node.style.setProperty('visibility', 'hidden', 'important');
      node.style.setProperty('opacity', '0', 'important');
      node.style.setProperty('pointer-events', 'none', 'important');
    } catch (e) {}
  }

  function hideBlockedTarget(node) {
    if (!node || node.nodeType !== 1) return;
    var current = node;
    for (var i = 0; i < 8 && current; i += 1) {
      var value = '';
      try {
        value = current.href || current.src || current.action ||
          current.getAttribute('href') || current.getAttribute('src') ||
          current.getAttribute('onclick') || current.getAttribute('data-url') ||
          current.getAttribute('data-href') || '';
      } catch (e) {}
      if (isBlockedExternalUrl(value) || isOverlayCandidate(current)) {
        hideNode(current);
        return;
      }
      current = current.parentElement;
    }
  }

  function scrubKnownAdNodes(root) {
    if (!root || root.nodeType !== 1) return;
    var list = [];
    try {
      if (root.matches && root.matches('a,iframe,object,embed,[onclick],[onpointerdown],[ontouchstart]')) list.push(root);
      var found = root.querySelectorAll ? root.querySelectorAll('a,iframe,object,embed,[onclick],[onpointerdown],[ontouchstart]') : [];
      for (var i = 0; i < found.length; i += 1) list.push(found[i]);
    } catch (e) {}

    for (var j = 0; j < list.length; j += 1) {
      var node = list[j];
      var value = '';
      try {
        value = node.href || node.src || node.getAttribute('href') || node.getAttribute('src') ||
          node.getAttribute('onclick') || node.getAttribute('data-url') || node.getAttribute('data-href') || '';
      } catch (e) {}
      if (isBlockedExternalUrl(value)) hideBlockedTarget(node);
    }
  }

  function scrubLargeAdOverlays() {
    var all;
    try { all = document.querySelectorAll('*'); } catch (e) { return; }
    var video = null;
    try { video = document.querySelector('video'); } catch (e) {}

    for (var i = 0; i < all.length; i += 1) {
      var node = all[i];
      if (!isOverlayCandidate(node)) continue;
      if (video && node.contains && node.contains(video)) continue;

      var html = '';
      try { html = textOf(node.outerHTML).slice(0, 12000); } catch (e) {}
      if (isBlockedExternalUrl(html) || /(^|[\\s_-])(ad|ads|advert|advertisement|popup|popunder)([\\s_-]|$)/.test(html)) {
        hideNode(node);
      }
    }
  }

  try {
    window.open = function() { return null; };
  } catch (e) {}

  try {
    document.addEventListener('click', function(event) {
      var node = event.target;
      while (node && node !== document.body) {
        var value = '';
        try {
          value = node.href || node.src || node.getAttribute('href') || node.getAttribute('src') ||
            node.getAttribute('onclick') || node.getAttribute('data-url') || node.getAttribute('data-href') || '';
        } catch (e) {}
        if (isBlockedExternalUrl(value)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.stopImmediatePropagation) event.stopImmediatePropagation();
          hideBlockedTarget(node);
          return;
        }
        if (node.tagName === 'A' && (node.target === '_blank' || node.target === '_new')) {
          event.preventDefault();
          event.stopPropagation();
          if (event.stopImmediatePropagation) event.stopImmediatePropagation();
          return;
        }
        node = node.parentElement;
      }
    }, true);
  } catch (e) {}

  function blockAdTouch(event) {
    var node = event.target;
    var blocked = false;
    while (node && node !== document.body) {
      var value = '';
      try {
        value = node.href || node.src || node.getAttribute('href') || node.getAttribute('src') ||
          node.getAttribute('onclick') || node.getAttribute('data-url') || node.getAttribute('data-href') || '';
      } catch (e) {}
      if (isBlockedExternalUrl(value)) {
        blocked = true;
        hideBlockedTarget(node);
        break;
      }
      node = node.parentElement;
    }

    if (blocked) {
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    }
  }

  try {
    document.addEventListener('pointerdown', blockAdTouch, true);
    document.addEventListener('touchstart', blockAdTouch, true);
    document.addEventListener('mousedown', blockAdTouch, true);
  } catch (e) {}

  try {
    scrubKnownAdNodes(document.documentElement);
    scrubLargeAdOverlays();

    var observer = new MutationObserver(function(mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i];
        for (var j = 0; j < mutation.addedNodes.length; j += 1) {
          var added = mutation.addedNodes[j];
          if (added && added.nodeType === 1) scrubKnownAdNodes(added);
        }
      }
      scrubLargeAdOverlays();
    });
    observer.observe(document.documentElement || document, { childList: true, subtree: true });

    setInterval(scrubLargeAdOverlays, 750);
  } catch (e) {}
})();
true;
`
