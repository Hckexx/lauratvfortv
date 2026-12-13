/**
 * Injected into the player page so the TV remote can drive whatever player the server uses.
 * Finds the real <video> (also inside same-origin frames), and exposes toggle / seek / click helpers
 * that the app calls with injectJavaScript. It also reports position once a second, so Continue watching
 * works even for players that never announce their progress.
 */
export const TV_PLAYER_SCRIPT = `
(function () {
  if (window.__ltTv) return true;
  function docs() {
    var out = [document];
    try {
      var fr = document.querySelectorAll('iframe');
      for (var i = 0; i < fr.length; i++) { try { if (fr[i].contentDocument) out.push(fr[i].contentDocument); } catch (e) {} }
    } catch (e) {}
    return out;
  }
  function best() {
    var top = null, score = -1;
    docs().forEach(function (d) {
      var l = d.querySelectorAll('video');
      for (var i = 0; i < l.length; i++) {
        var v = l[i], r = v.getBoundingClientRect();
        var sc = (r.width || 0) * (r.height || 0) + (v.paused ? 0 : 1e7) + (v.duration ? 1e5 : 0);
        if (sc > score) { score = sc; top = v; }
      }
    });
    return top;
  }
  function post(o) { try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
  function info() {
    var v = best();
    if (!v) return;
    post({ kind: 'lt-video', t: v.currentTime || 0, d: isFinite(v.duration) ? v.duration : 0, paused: !!v.paused, ended: !!v.ended });
  }
  function key(k) {
    var t = document.activeElement || document.body;
    ['keydown', 'keyup'].forEach(function (type) {
      try { t.dispatchEvent(new KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true })); } catch (e) {}
    });
  }
  function findElementAt(doc, x, y, depth) {
    if (depth > 5) return null;
    try {
      var frames = doc.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        var frame = frames[i], rect = frame.getBoundingClientRect();
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          try {
            if (frame.contentDocument) {
              var nested = findElementAt(frame.contentDocument, x - rect.left, y - rect.top, depth + 1);
              if (nested) return nested;
            }
          } catch (e) { /* cross-origin frame: browser security prevents access */ }
        }
      }
      var el = doc.elementFromPoint(x, y);
      if (!el) return null;
      try { el = el.closest('button,a,[role=button],input,select,textarea,[tabindex]') || el; } catch (e) {}
      return { el: el, x: x, y: y, win: doc.defaultView || window };
    } catch (e) { return null; }
  }
  function clickAt(xf, yf) {
    var x = Math.round(xf * window.innerWidth), y = Math.round(yf * window.innerHeight);
    var found = findElementAt(document, x, y, 0);
    if (!found || !found.el) return false;
    var el = found.el, targetWindow = found.win;
    var mouse = { bubbles: true, cancelable: true, clientX: found.x, clientY: found.y, view: targetWindow };
    var pointer = Object.assign({}, mouse, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 });
    try {
      if (targetWindow.PointerEvent) el.dispatchEvent(new targetWindow.PointerEvent('pointerdown', pointer));
      el.dispatchEvent(new targetWindow.MouseEvent('mousedown', mouse));
      if (targetWindow.PointerEvent) el.dispatchEvent(new targetWindow.PointerEvent('pointerup', Object.assign({}, pointer, { buttons: 0 })));
      el.dispatchEvent(new targetWindow.MouseEvent('mouseup', mouse));
      el.dispatchEvent(new targetWindow.MouseEvent('click', mouse));
    } catch (e) {}
    try { if (el.focus) el.focus(); } catch (e) {}
    return true;
  }
  function cycleSubtitles() {
    var v = best(), tracks = v && v.textTracks;
    if (!tracks || !tracks.length) { post({ kind: 'lt-control', message: 'No selectable subtitle tracks on this player.' }); return; }
    var current = -1;
    for (var i = 0; i < tracks.length; i++) if (tracks[i].mode === 'showing') current = i;
    for (var j = 0; j < tracks.length; j++) tracks[j].mode = 'disabled';
    var next = current + 1;
    if (next < tracks.length) {
      tracks[next].mode = 'showing';
      post({ kind: 'lt-control', message: 'Subtitles: ' + (tracks[next].label || tracks[next].language || ('Track ' + (next + 1))) });
    } else {
      post({ kind: 'lt-control', message: 'Subtitles: Off' });
    }
  }
  function cycleAudio() {
    var v = best(), tracks = v && v.audioTracks;
    if (!tracks || tracks.length < 2) { post({ kind: 'lt-control', message: 'Audio track switching is not exposed by this player.' }); return; }
    var current = 0;
    for (var i = 0; i < tracks.length; i++) if (tracks[i].enabled) current = i;
    for (var j = 0; j < tracks.length; j++) tracks[j].enabled = false;
    var next = (current + 1) % tracks.length;
    tracks[next].enabled = true;
    post({ kind: 'lt-control', message: 'Audio: ' + (tracks[next].label || tracks[next].language || ('Track ' + (next + 1))) });
  }
  function toggle() {
    var v = best();
    if (v) {
      if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else { v.pause(); }
      setTimeout(info, 80);
      return;
    }
    clickAt(0.5, 0.5);
  }
  function seek(d) {
    var v = best();
    if (v && isFinite(v.duration) && v.duration > 0) {
      v.currentTime = Math.max(0, Math.min(v.duration - 1, (v.currentTime || 0) + d));
      setTimeout(info, 120);
      return;
    }
    key(d < 0 ? 'ArrowLeft' : 'ArrowRight');
  }
  function seekTo(t) {
    var v = best();
    if (v && isFinite(v.duration) && v.duration > 0) {
      v.currentTime = Math.max(0, Math.min(v.duration - 1, t));
      setTimeout(info, 120);
    }
  }
  window.__ltTv = { seekTo: seekTo, toggle: toggle, seek: seek, click: clickAt, info: info, cycleSubtitles: cycleSubtitles, cycleAudio: cycleAudio };
  // Physical media keys, for when the page itself has the focus.
  window.addEventListener('keydown', function (e) {
    if (e.key === 'MediaPlayPause' || e.key === 'MediaPlay' || e.key === 'MediaPause') { toggle(); e.preventDefault(); }
    else if (e.key === 'MediaRewind') { seek(-10); e.preventDefault(); }
    else if (e.key === 'MediaFastForward') { seek(10); e.preventDefault(); }
  }, true);
  setInterval(info, 1000);
  true;
})();
`;

export const fmtTime = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
};
