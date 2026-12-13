/* LauraTV player bridge. Injected by the Android shell into EVERY frame at document start.
   Runs only inside embedded player frames (never in the app's own top page).
   - sends playback ticks up to the app (continue-watching, up-next, pause state)
   - accepts commands from the app: toggle / seek / seekTo / subs / audio */
(function () {
  try {
    if (window.top === window) return;
    if (window.__ltBridge) return;
    window.__ltBridge = true;

    function bestVideo() {
      var list = document.querySelectorAll('video');
      var best = null, score = -1;
      for (var i = 0; i < list.length; i++) {
        var v = list[i];
        var r = v.getBoundingClientRect();
        var s =
          (v.duration > 0 && isFinite(v.duration) ? 100000 : 0) +
          (r.width * r.height) / 100 +
          (v.currentTime > 0 ? 5000 : 0);
        if (s > score) {
          score = s;
          best = v;
        }
      }
      return best;
    }

    function post(o) {
      o.lt = 1;
      try {
        window.top.postMessage(o, '*');
      } catch (e) {}
    }

    function tick(v, ev) {
      var d = v.duration;
      post({
        k: 'tick',
        t: v.currentTime || 0,
        d: isFinite(d) ? d : 0,
        p: v.paused,
        e: ev || 'time',
        ended: !!v.ended,
      });
    }

    var hooked = [];
    function hook(v) {
      if (hooked.indexOf(v) >= 0) return;
      hooked.push(v);
      ['play', 'pause', 'ended', 'seeked'].forEach(function (name) {
        v.addEventListener(name, function () {
          tick(v, name);
        });
      });
    }

    setInterval(function () {
      var v = bestVideo();
      if (!v) return;
      hook(v);
      tick(v, 'time');
    }, 1000);

    function toast(text) {
      post({ k: 'toast', text: text });
    }

    function subtitleTracks(v) {
      var out = [];
      var tt = v.textTracks || [];
      for (var i = 0; i < tt.length; i++) {
        if (tt[i].kind === 'subtitles' || tt[i].kind === 'captions') out.push(tt[i]);
      }
      return out;
    }

    function cycleSubs(v) {
      var tracks = subtitleTracks(v);
      if (!tracks.length) {
        toast('No subtitle tracks available');
        return;
      }
      var cur = -1, i;
      for (i = 0; i < tracks.length; i++) if (tracks[i].mode === 'showing') cur = i;
      var next = cur + 1;
      for (i = 0; i < tracks.length; i++) tracks[i].mode = 'disabled';
      if (next >= tracks.length) {
        toast('Subtitles off');
        return;
      }
      tracks[next].mode = 'showing';
      toast('Subtitles: ' + (tracks[next].label || tracks[next].language || 'Track ' + (next + 1)));
    }

    function cycleAudio(v) {
      var at = v.audioTracks;
      if (!at || at.length < 2) {
        toast('No alternate audio tracks');
        return;
      }
      var cur = 0, i;
      for (i = 0; i < at.length; i++) if (at[i].enabled) cur = i;
      var next = (cur + 1) % at.length;
      for (i = 0; i < at.length; i++) at[i].enabled = i === next;
      toast('Audio: ' + (at[next].label || at[next].language || 'Track ' + (next + 1)));
    }

    function exec(v, m) {
      switch (m.cmd) {
        case 'toggle':
          if (v.paused) {
            var p = v.play();
            if (p && p.catch) p.catch(function () {});
          } else {
            v.pause();
          }
          break;
        case 'seek': {
          var d = isFinite(v.duration) ? v.duration : 1e9;
          v.currentTime = Math.max(0, Math.min(d - 1, (v.currentTime || 0) + (m.v || 0)));
          break;
        }
        case 'seekTo':
          if (typeof m.v === 'number' && m.v >= 0) v.currentTime = m.v;
          break;
        case 'subs':
          cycleSubs(v);
          break;
        case 'audio':
          cycleAudio(v);
          break;
      }
      tick(v, m.cmd);
    }

    window.addEventListener('message', function (e) {
      var m = e.data;
      if (!m || m.ltc !== 1) return;
      var v = bestVideo();
      if (v) {
        exec(v, m);
        return;
      }
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        try {
          frames[i].contentWindow.postMessage(m, '*');
        } catch (_) {}
      }
    });
  } catch (_) {}
})();
