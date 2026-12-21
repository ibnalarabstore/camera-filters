/* كاميرا برو — محرّر الصور. كل شي محلّي على الجهاز: ما في صورة بتطلع من التلفون. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('cv'), ctx = cv.getContext('2d');
  var stage = $('stage'), wrap = $('canvasWrap');

  var MAXPREV = 1400;           // أقصى حد للمعاينة
  var D = {
    w: 0, h: 0,
    base: null,                 // canvas كامل الدقة للطبقة الأرضية
    basePrev: null,             // نسخة مصغّرة للمعاينة
    prevS: 1,
    adj: { b: 0, c: 0, s: 0, w: 0 },
    layers: [],
    sel: null,
    bg: null,                   // {type:'solid'|'grad'|'image', ...}
    removal: { tol: 0 },        // 0 = ما في إزالة
    erase: [],                  // [{pts:[{x,y}], size}] بإحداثيات الدوكومنت
    frame: { on: false, color: '#f2e2c9', w: 24, shadow: 0 },
    blurBg: 0,
    history: [], hi: -1
  };
  var uid = 0;
  function nid(p) { uid++; return p + uid; }

  /* ================= تحميل الصورة ================= */
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('campro', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function kvGet(k) {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var t = db.transaction('kv', 'readonly').objectStore('kv').get(k);
        t.onsuccess = function () { res(t.result); };
        t.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function kvSet(k, v) {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var t = db.transaction('kv', 'readwrite').objectStore('kv').put(v, k);
        t.onsuccess = function () { res(true); };
        t.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  function loadImage(src) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = rej;
      im.src = src;
    });
  }
  function canvasOf(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  function setBaseFromCanvas(c) {
    D.w = c.width; D.h = c.height;
    D.base = c;
    var s = Math.min(1, MAXPREV / Math.max(D.w, D.h));
    D.prevS = s;
    var p = canvasOf(D.w * s, D.h * s);
    p.getContext('2d').drawImage(c, 0, 0, p.width, p.height);
    D.basePrev = p;
    fitCanvas();
  }

  function fitCanvas() {
    var box = stage.getBoundingClientRect();
    var pad = 12;
    var aw = box.width - pad * 2, ah = box.height - pad * 2;
    var s = Math.min(aw / D.w, ah / D.h);
    cv.width = D.w; cv.height = D.h;
    cv.style.width = Math.round(D.w * s) + 'px';
    cv.style.height = Math.round(D.h * s) + 'px';
    $('dimLbl').textContent = D.w + ' × ' + D.h;
  }

  /* ================= القناع (إزالة الخلفية + الممحاة) ================= */
  function buildMask(w, h) {
    var m = canvasOf(w, h), mx = m.getContext('2d');
    if (D.removal.tol > 0) {
      var src = canvasOf(w, h);
      src.getContext('2d').drawImage(D.base, 0, 0, w, h);
      var fill = autoRemove(src, D.removal.tol);
      mx.fillStyle = '#fff'; mx.fillRect(0, 0, w, h);
      mx.globalCompositeOperation = 'destination-out';
      mx.drawImage(fill, 0, 0);
      mx.globalCompositeOperation = 'source-over';
    }
    if (D.erase.length) {
      var k = w / D.w;
      mx.strokeStyle = '#fff'; mx.lineCap = 'round'; mx.lineJoin = 'round';
      D.erase.forEach(function (st) {
        if (st.pts.length < 2) {
          mx.beginPath(); mx.arc(st.pts[0].x * k, st.pts[0].y * k, Math.max(1, st.size * k / 2), 0, 7); mx.fillStyle = '#fff'; mx.fill();
          return;
        }
        mx.lineWidth = Math.max(1, st.size * k);
        mx.beginPath();
        mx.moveTo(st.pts[0].x * k, st.pts[0].y * k);
        for (var i = 1; i < st.pts.length; i++) mx.lineTo(st.pts[i].x * k, st.pts[i].y * k);
        mx.stroke();
      });
    }
    return m;
  }

  /* flood fill من الحواف: يشيل الخلفية المتشابهة بلونها (region growing) */
  function autoRemove(srcCanvas, tol) {
    var w = srcCanvas.width, h = srcCanvas.height;
    var c2 = canvasOf(w, h), x2 = c2.getContext('2d');
    var sd = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
    var out = x2.createImageData(w, h);
    var d = sd.data, o = out.data;
    for (var q = 3; q < o.length; q += 4) o[q] = 255;
    var seen = new Uint8Array(w * h);
    var stack = [];
    function push(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      var i = y * w + x;
      if (seen[i]) return;
      seen[i] = 1; stack.push(i);
    }
    for (var x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (var y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    var t2 = tol * tol * 3;
    while (stack.length) {
      var i = stack.pop();
      var p = i * 4;
      o[p + 3] = 0;
      var r = d[p], g = d[p + 1], b = d[p + 2];
      var px = i % w, py = (i / w) | 0;
      var nb = [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]];
      for (var k = 0; k < 4; k++) {
        var nx = nb[k][0], ny = nb[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var j = ny * w + nx;
        if (seen[j]) continue;
        var jp = j * 4;
        var dr = d[jp] - r, dg = d[jp + 1] - g, db = d[jp + 2] - b;
        if (dr * dr + dg * dg + db * db <= t2) { seen[j] = 1; stack.push(j); }
      }
    }
    x2.putImageData(out, 0, 0);
    return c2;
  }

  /* ================= الرسم ================= */
  function adjustPixels(canvas, adj) {
    if (!adj.b && !adj.c && !adj.s && !adj.w) return canvas;
    var x = canvas.getContext('2d', { willReadFrequently: true });
    var img = x.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
    var b = adj.b / 100 * 70, c = 1 + adj.c / 100, s = 1 + adj.s / 100, wm = adj.w / 100;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i] + b, g = d[i + 1] + b, bl = d[i + 2] + b;
      r = (r - 128) * c + 128; g = (g - 128) * c + 128; bl = (bl - 128) * c + 128;
      var lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = lum + (r - lum) * s; g = lum + (g - lum) * s; bl = lum + (bl - lum) * s;
      if (wm > 0) { r += 34 * wm; bl -= 26 * wm; }
      else if (wm < 0) { r += 30 * wm; bl -= 26 * wm; }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      d[i + 2] = bl < 0 ? 0 : bl > 255 ? 255 : bl;
    }
    x.putImageData(img, 0, 0);
    return canvas;
  }

  function paintBg(c, w, h) {
    if (!D.bg) return false;
    var x = c.getContext('2d');
    if (D.bg.type === 'solid') { x.fillStyle = D.bg.color; x.fillRect(0, 0, w, h); }
    else if (D.bg.type === 'grad') {
      var g = x.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, D.bg.c1); g.addColorStop(1, D.bg.c2);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    } else if (D.bg.type === 'image' && D.bg.img) {
      var im = D.bg.img, sc = Math.max(w / im.width, h / im.height);
      x.drawImage(im, (w - im.width * sc) / 2, (h - im.height * sc) / 2, im.width * sc, im.height * sc);
    }
    return true;
  }

  function drawBase(c, S, mask) {
    var w = Math.round(D.w * S), h = Math.round(D.h * S);
    var tmp = canvasOf(w, h), t = tmp.getContext('2d');
    t.drawImage(S === 1 ? D.base : D.basePrev, 0, 0, w, h);
    adjustPixels(tmp, D.adj);
    if (mask) { t.globalCompositeOperation = 'destination-out'; t.drawImage(mask, 0, 0, w, h); t.globalCompositeOperation = 'source-over'; }
    // تمويه الخلفية: نسخة مغبّشة تطلع من برّا القناع
    if (D.blurBg > 0 && mask) {
      var bl = canvasOf(w, h), bx = bl.getContext('2d');
      bx.filter = 'blur(' + (D.blurBg / 100 * 22 * S) + 'px)';
      bx.drawImage(S === 1 ? D.base : D.basePrev, 0, 0, w, h);
      bx.filter = 'none';
      bx.globalCompositeOperation = 'destination-out';
      bx.drawImage(mask, 0, 0, w, h);
      c.getContext('2d').drawImage(bl, 0, 0);
    }
    c.getContext('2d').drawImage(tmp, 0, 0);
  }

  function drawLayer(c, L, S) {
    if (!L.visible) return;
    var x = c.getContext('2d');
    x.save();
    x.globalAlpha = L.opacity == null ? 1 : L.opacity;
    var w = D.w * S, h = D.h * S;
    if (L.type === 'text') {
      var size = L.size * S;
      x.translate(L.x * S, L.y * S);
      x.rotate(L.rot * Math.PI / 180);
      x.font = (L.weight || 700) + ' ' + size + 'px ' + (L.font || 'Cairo') + ', system-ui, sans-serif';
      x.textAlign = L.align || 'center';
      x.textBaseline = 'middle';
      var lines = String(L.text || '').split('\n');
      var lh = size * 1.25;
      lines.forEach(function (ln, i) {
        var yy = (i - (lines.length - 1) / 2) * lh;
        if (L.shadow) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = size * 0.18; x.shadowOffsetY = size * 0.05; }
        if (L.outline) {
          x.lineWidth = Math.max(1, size * 0.055); x.strokeStyle = L.outlineColor || '#000';
          x.lineJoin = 'round';
          x.strokeText(ln, 0, yy);
        }
        x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0;
        if (L.shadow) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = size * 0.16; x.shadowOffsetY = size * 0.04; }
        x.fillStyle = L.color || '#fff';
        x.fillText(ln, 0, yy);
        x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0;
      });
    } else if (L.type === 'shape') {
      x.translate(L.x * S, L.y * S);
      x.rotate((L.rot || 0) * Math.PI / 180);
      var ww = L.w * S, hh = L.h * S;
      x.fillStyle = L.fill || '#b4522f';
      x.strokeStyle = L.stroke || 'transparent';
      x.lineWidth = (L.strokeW || 0) * S;
      x.beginPath();
      if (L.kind === 'rect') x.rect(-ww / 2, -hh / 2, ww, hh);
      else if (L.kind === 'ellipse') x.ellipse(0, 0, ww / 2, hh / 2, 0, 0, 7);
      else if (L.kind === 'tri') { x.moveTo(0, -hh / 2); x.lineTo(ww / 2, hh / 2); x.lineTo(-ww / 2, hh / 2); x.closePath(); }
      else if (L.kind === 'star') {
        for (var i = 0; i < 10; i++) {
          var ang = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? ww * 0.22 : ww * 0.5;
          var px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * (hh / ww);
          i ? x.lineTo(px, py) : x.moveTo(px, py);
        }
        x.closePath();
      } else if (L.kind === 'line') { x.moveTo(-ww / 2, 0); x.lineTo(ww / 2, 0); }
      if (L.fill && L.kind !== 'line') x.fill();
      if (L.strokeW) x.stroke();
    } else if (L.type === 'draw') {
      x.lineCap = 'round'; x.lineJoin = 'round';
      L.strokes.forEach(function (st) {
        if (!st.pts.length) return;
        if (st.erase) x.globalCompositeOperation = 'destination-out'; else x.globalCompositeOperation = 'source-over';
        x.strokeStyle = st.color; x.lineWidth = Math.max(1, st.size * S);
        x.beginPath();
        if (st.pts.length === 1) {
          x.arc(st.pts[0].x * S, st.pts[0].y * S, Math.max(1, st.size * S / 2), 0, 7); x.fillStyle = st.color; x.fill();
        } else {
          x.moveTo(st.pts[0].x * S, st.pts[0].y * S);
          for (var i = 1; i < st.pts.length; i++) x.lineTo(st.pts[i].x * S, st.pts[i].y * S);
          x.stroke();
        }
      });
      x.globalCompositeOperation = 'source-over';
    } else if (L.type === 'sticker' || L.type === 'image') {
      var sc = (L.scale || 1) * S;
      x.translate(L.x * S, L.y * S);
      x.rotate((L.rot || 0) * Math.PI / 180);
      if (L.type === 'sticker' && L.emoji) {
        x.font = (L.size || 160) * S + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(L.emoji, 0, 0);
      } else if (L.img) {
        var iw = L.img.width * sc, ih = L.img.height * sc;
        x.drawImage(L.img, -iw / 2, -ih / 2, iw, ih);
      }
    }
    x.restore();
  }

  function render() {
    var w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    var S = w / D.w;
    if (D.frame.on && D.frame.shadow) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = D.frame.shadow * S;
      ctx.fillStyle = 'rgba(0,0,0,.001)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    paintBg(cv, w, h);
    var mask = (D.removal.tol > 0 || D.erase.length) ? buildMask(Math.round(D.w * S), Math.round(D.h * S)) : null;
    drawBase(cv, S, mask);
    D.layers.forEach(function (L) { drawLayer(cv, L, S); });
    if (D.frame.on && D.frame.w > 0) {
      ctx.strokeStyle = D.frame.color;
      ctx.lineWidth = D.frame.w * S * 2;
      ctx.strokeRect(0, 0, w, h);
    }
  }

  /* ================= التراجع/الإعادة ================= */
  var histLock = false;
  function snapshot() {
    return {
      w: D.w, h: D.h,
      base: D.base.toDataURL('image/jpeg', 0.9),
      layers: JSON.parse(JSON.stringify(D.layers.map(function (L) {
        var c = Object.assign({}, L); delete c.img; return c;
      }))),
      images: D.layers.map(function (L) { return L.img ? L.img.src : null; }),
      adj: JSON.parse(JSON.stringify(D.adj)),
      removal: D.removal.tol,
      erase: JSON.parse(JSON.stringify(D.erase)),
      bg: D.bg ? (D.bg.type === 'image' ? { type: 'image', src: D.bg.img.src } : JSON.parse(JSON.stringify(D.bg))) : null,
      frame: JSON.parse(JSON.stringify(D.frame)),
      blurBg: D.blurBg
    };
  }
  function restore(s) {
    return loadImage(s.base).then(function (im) {
      var c = canvasOf(im.width, im.height);
      c.getContext('2d').drawImage(im, 0, 0);
      setBaseFromCanvas(c);
      D.adj = s.adj; D.removal = { tol: s.removal }; D.erase = s.erase;
      D.frame = s.frame; D.blurBg = s.blurBg;
      var imgs = (s.images || []).map(function (src) {
        return src ? loadImage(src) : Promise.resolve(null);
      });
      return Promise.all(imgs).then(function (loaded) {
        D.layers = s.layers.map(function (L, i) { L.img = loaded[i] || null; return L; });
        if (s.bg) {
          if (s.bg.type === 'image') return loadImage(s.bg.src).then(function (im2) { D.bg = { type: 'image', img: im2 }; });
          D.bg = s.bg;
        } else D.bg = null;
        render();
      });
    });
  }
  function commit() {
    if (histLock) return;
    var s = snapshot();
    D.history = D.history.slice(0, D.hi + 1);
    D.history.push(s);
    if (D.history.length > 8) D.history.shift();
    D.hi = D.history.length - 1;
    updHist(); autosave();
  }
  function updHist() {
    $('undoBtn').disabled = D.hi <= 0;
    $('redoBtn').disabled = D.hi >= D.history.length - 1;
  }
  function undo() {
    if (D.hi <= 0) return;
    D.hi--; histLock = true;
    restore(D.history[D.hi]).then(function () { histLock = false; updHist(); autosave(); });
  }
  function redo() {
    if (D.hi >= D.history.length - 1) return;
    D.hi++; histLock = true;
    restore(D.history[D.hi]).then(function () { histLock = false; updHist(); autosave(); });
  }

  /* ================= حفظ تلقائي ================= */
  var asT = 0;
  function autosave() {
    clearTimeout(asT);
    asT = setTimeout(function () {
      try {
        kvSet('edit', {
          base: D.base.toDataURL('image/jpeg', 0.88),
          w: D.w, h: D.h,
          layers: D.layers.map(function (L) { var c = Object.assign({}, L); delete c.img; return c; }),
          images: D.layers.map(function (L) { return L.img ? L.img.src : null; }),
          adj: D.adj, removal: D.removal.tol, erase: D.erase,
          bg: D.bg ? (D.bg.type === 'image' ? { type: 'image', src: D.bg.img.src } : D.bg) : null,
          frame: D.frame, blurBg: D.blurBg, t: Date.now()
        });
      } catch (e) {}
    }, 1200);
  }

  /* ================= تصدير ================= */
  function flatten(scale) {
    var w = Math.round(D.w * scale), h = Math.round(D.h * scale);
    var c = canvasOf(w, h);
    paintBg(c, w, h);
    var mask = (D.removal.tol > 0 || D.erase.length) ? buildMask(w, h) : null;
    drawBase(c, scale, mask);
    D.layers.forEach(function (L) { drawLayer(c, L, scale); });
    if (D.frame.on && D.frame.w > 0) {
      var x = c.getContext('2d');
      x.strokeStyle = D.frame.color; x.lineWidth = D.frame.w * scale * 2;
      x.strokeRect(0, 0, w, h);
    }
    return c;
  }

  window.ED = {
    D: D, $: $, cv: cv, ctx: ctx, stage: stage, wrap: wrap,
    canvasOf: canvasOf, loadImage: loadImage, setBaseFromCanvas: setBaseFromCanvas,
    render: render, commit: commit, undo: undo, redo: redo, autosave: autosave,
    flatten: flatten, kvGet: kvGet, kvSet: kvSet, nid: nid, fitCanvas: fitCanvas,
    buildMask: buildMask, toast: toast, busy: busy, PANELS: {}, TOOLS: []
  };
  function toast(msg) {
    var t = $('toast'), x = $('toastText');
    x.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function busy(on, txt) {
    var b = $('busy');
    if (on) { $('busyTxt').textContent = txt || 'عم نشتغل…'; b.hidden = false; }
    else b.hidden = true;
  }
  window.toast = toast;
})();
