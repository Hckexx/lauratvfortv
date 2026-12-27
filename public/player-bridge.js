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

    var aspectMode = 'fit';

    function applyAspect(v, mode) {
      if (!v) return;
      aspectMode = mode === 'fill' || mode === 'zoom' ? mode : 'fit';
      if (aspectMode === 'fill') {
        v.style.objectFit = 'cover';
        v.style.transform = '';
      } else if (aspectMode === 'zoom') {
        v.style.objectFit = 'contain';
        v.style.transform = 'scale(1.33)';
        v.style.transformOrigin = 'center center';
        if (v.parentElement) v.parentElement.style.overflow = 'hidden';
      } else {
        v.style.objectFit = 'contain';
        v.style.transform = '';
      }
    }

    function tick(v, ev) {
      var d = v.duration;
      post({
        k: 'tick',
        t: v.currentTime || 0,
        d: isFinite(d) ? d : 0,
        p: v.paused,
        m: !!v.muted,
        r: v.playbackRate || 1,
        f: aspectMode,
        e: ev || 'time',
        ended: !!v.ended,
      });
    }

    var hooked = [];
    function hook(v) {
      if (hooked.indexOf(v) >= 0) return;
      hooked.push(v);
      ['play', 'pause', 'ended', 'seeked', 'ratechange', 'volumechange'].forEach(function (name) {
        v.addEventListener(name, function () {
          tick(v, name);
        });
      });
      if (aspectMode !== 'fit') applyAspect(v, aspectMode);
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
        case 'restart': {
          v.currentTime = 0;
          var rp = v.play();
          if (rp && rp.catch) rp.catch(function () {});
          toast('Restarted');
          break;
        }
        case 'mute':
          if (m.v === 1) v.muted = true;
          else if (m.v === 0) v.muted = false;
          else v.muted = !v.muted;
          toast(v.muted ? 'Muted' : 'Unmuted');
          break;
        case 'rate': {
          var rate = typeof m.v === 'number' ? Math.max(0.5, Math.min(2.5, m.v)) : 1;
          v.playbackRate = rate;
          toast('Speed ' + rate + '×');
          break;
        }
        case 'aspect': {
          var mode = m.v === 'fill' || m.v === 1 ? 'fill' : m.v === 'zoom' || m.v === 2 ? 'zoom' : 'fit';
          applyAspect(v, mode);
          toast(mode === 'fill' ? 'Aspect: Fill' : mode === 'zoom' ? 'Aspect: Zoom' : 'Aspect: Fit');
          break;
        }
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
