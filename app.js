/* Camera Pro — live camera, adjustments, filters. Capture pipeline lives in capture.js */
(function () {
  'use strict';

  var FILTERS = [
    { id: 'none', name: 'عادي', css: '' },
    { id: 'bw', name: 'أبيض وأسود', css: 'grayscale(1) contrast(1.05)' },
    { id: 'mono', name: 'تباين عالي', css: 'grayscale(1) contrast(1.9) brightness(0.94)' },
    { id: 'sepia', name: 'سيبيا', css: 'sepia(0.85) contrast(1.05) brightness(1.02)' },
    { id: 'vintage', name: 'فينتاج', css: 'sepia(0.45) saturate(1.2) contrast(1.05) brightness(1.03)', overlay: { tint: 'rgba(255,178,102,0.16)', blend: 'soft-light', vignette: 0.4 } },
    { id: 'film', name: 'فيلم بارد', css: 'sepia(0.15) saturate(0.72) contrast(0.84) brightness(1.13) hue-rotate(10deg)', overlay: { tint: 'rgba(190,225,255,0.2)', blend: 'soft-light', vignette: 0.26 } },
    { id: 'cinema', name: 'سينمائي', css: 'contrast(1.28) saturate(0.82) hue-rotate(-12deg) brightness(0.9)', overlay: { tint: 'rgba(0,130,165,0.24)', blend: 'overlay', vignette: 0.46 } },
    { id: 'vivid', name: 'زاهي', css: 'saturate(1.85) contrast(1.22) brightness(1.04)' },
    { id: 'pastel', name: 'باستيل', css: 'saturate(0.72) brightness(1.2) contrast(0.88)', overlay: { tint: 'rgba(255,205,225,0.18)', blend: 'soft-light', vignette: 0 } },
    { id: 'cross', name: 'كروس بروسيس', css: 'contrast(1.35) saturate(1.55) hue-rotate(-22deg) brightness(1.02)', overlay: { tint: 'rgba(0,200,190,0.16)', blend: 'overlay', vignette: 0.2 } },
    { id: 'bleach', name: 'بليتش', css: 'saturate(0.18) contrast(1.95) brightness(1.12)' },
    { id: 'infra', name: 'إنفرا ريد', css: 'hue-rotate(145deg) saturate(2.3) contrast(1.15) brightness(1.05)' },
    { id: 'neon', name: 'نيون', css: 'contrast(1.45) saturate(1.9) hue-rotate(-40deg) brightness(0.92)', overlay: { tint: 'rgba(190,0,255,0.3)', blend: 'overlay', vignette: 0.55 } },
    { id: 'dream', name: 'حلم', css: 'brightness(1.18) saturate(1.25) contrast(0.9)', overlay: { tint: 'rgba(255,225,245,0.24)', blend: 'soft-light', vignette: 0 } },
    { id: 'matte', name: 'مات', css: 'contrast(0.66) saturate(0.78) brightness(1.14)', overlay: { tint: 'rgba(140,140,150,0.28)', blend: 'screen', vignette: 0 } },
    { id: 'duoblue', name: 'دوتون أزرق', css: 'grayscale(1) contrast(1.2)', overlay: { tint: 'rgba(20,90,220,0.55)', blend: 'overlay', vignette: 0.2 } },
    { id: 'duored', name: 'دوتون أحمر', css: 'grayscale(1) contrast(1.2)', overlay: { tint: 'rgba(220,30,60,0.5)', blend: 'overlay', vignette: 0.2 } },
    { id: 'negative', name: 'نيغاتيف', css: 'invert(0.85) hue-rotate(180deg) contrast(1.2) saturate(1.3)' },
    { id: 'cool', name: 'بارد', css: 'hue-rotate(8deg) saturate(0.92) brightness(1.06) contrast(1.12)', overlay: { tint: 'rgba(90,150,255,0.18)', blend: 'soft-light', vignette: 0.16 } },
    { id: 'fun', name: 'مرح', css: 'saturate(2) hue-rotate(26deg) contrast(1.32)', overlay: { tint: 'rgba(255,50,170,0.26)', blend: 'overlay', vignette: 0.3 } }
  ];

  var $ = function (id) { return document.getElementById(id); };
  var appEl = $('app'), video = $('video'), photoEl = $('photo'), grainEl = $('grain'), overlayEl = $('overlay');
  var flashEl = $('flash'), cover = $('cover'), coverTitle = $('coverTitle'), coverText = $('coverText'), startBtn = $('startBtn');
  var flipBtn = $('flip'), adjustBtn = $('adjustBtn'), proBtn = $('proBtn'), shutter = $('shutter');
  var filtersEl = $('filters'), thumbBtn = $('thumb'), thumbImg = $('thumbImg');
  var sheet = $('sheet'), zoomPill = $('zoomPill'), zoomVal = $('zoomVal'), zoomKind = $('zoomKind');
  var toastText = $('toastText'), fileInput = $('fileInput');
  var fmA = $('fmA'), fmB = $('fmB'), fconv = $('fconv'), fblur = $('fblur');

  var probe = document.createElement('canvas').getContext('2d');
  var CANVAS_FILTER = !!(probe && 'filter' in probe && (probe.filter = 'blur(1px)', probe.filter !== 'none'));

  var policyAllows = true;
  try {
    var fp = document.featurePolicy || document.permissionsPolicy;
    if (fp && typeof fp.allowsFeature === 'function') policyAllows = fp.allowsFeature('camera');
  } catch (e) {}
  var forcedPick = !!window.__forcePick || /[?&]mode=pick/.test(location.search);
  var canLive = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && policyAllows && !forcedPick;
  var MODE = canLive ? 'live' : 'pick';

  var ADJ = { zoom: 1, ev: 0, bright: 0, contrast: 0, sat: 0, temp: 0, tint: 0, sharp: 0, enhance: 0, iso: 100, shutter: 0 };
  var state = { stream: null, facing: 'environment', filter: FILTERS[0], busy: false, started: false,
                lastBlob: null, lastUrl: null, swatchTimer: 0, nativeMax: 1, nativeApplied: 1, source: null, enh: null };

  /* ---------------- matrices ---------------- */
  function ident() { return [1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0]; }
  function mul(a, b) {
    var out = new Array(20);
    for (var r = 0; r < 4; r++) for (var c = 0; c < 5; c++) {
      var v = 0;
      for (var k = 0; k < 4; k++) v += a[r * 5 + k] * b[k * 5 + c];
      if (c === 4) v += a[r * 5 + 4];
      out[r * 5 + c] = v;
    }
    return out;
  }
  function saturateM(s) {
    return [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0, 0,
            0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0, 0,
            0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0, 0,
            0, 0, 0, 1, 0];
  }
  function contrastM(v) { var o = (1 - v) * 0.5; return [v,0,0,0,o, 0,v,0,0,o, 0,0,v,0,o, 0,0,0,1,0]; }
  function gainM(r, g, b) { return [r,0,0,0,0, 0,g,0,0,0, 0,0,b,0,0, 0,0,0,1,0]; }
  function levelsM(g, o) { return [g,0,0,0,o, 0,g,0,0,o, 0,0,g,0,o, 0,0,0,1,0]; }

  function adjMatrix(enh) {
    var t = ADJ.temp / 100, ti = ADJ.tint / 100;
    var wb = gainM(1 + 0.35 * t + 0.05 * ti, 1 - 0.18 * ti, 1 - 0.35 * t - 0.05 * ti);
    var gain = Math.pow(2, ADJ.ev) * (1 + ADJ.bright / 100);
    var exp = gainM(gain, gain, gain);
    var con = contrastM(1 + ADJ.contrast / 100);
    var sat = saturateM(Math.max(0, 1 + ADJ.sat / 100));
    var e = enh ? levelsM(enh.gain, enh.offset) : ident();
    return mul(sat, mul(con, mul(exp, mul(e, wb))));
  }

  function matrixAttr(m) {
    return m.map(function (n) { return Math.round(n * 10000) / 10000; }).join(' ');
  }

  /* ---------------- auto levels from a tiny sample ---------------- */
  var enhCanvas = document.createElement('canvas');
  enhCanvas.width = 48; enhCanvas.height = 48;
  var enhCtx = enhCanvas.getContext('2d', { willReadFrequently: true });

  function sampleEnhance(src) {
    if (!ADJ.enhance) return null;
    try {
      enhCtx.drawImage(src, 0, 0, 48, 48);
      var d = enhCtx.getImageData(0, 0, 48, 48).data;
      var hist = new Array(64).fill(0);
      for (var i = 0; i < d.length; i += 4) {
        var y = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 4;
        hist[Math.min(63, y | 0)]++;
      }
      var total = 48 * 48, lo = 0, hi = 63, acc = 0;
      for (var a = 0; a < 64; a++) { acc += hist[a]; if (acc >= total * 0.01) { lo = a; break; } }
      acc = 0;
      for (var b = 63; b >= 0; b--) { acc += hist[b]; if (acc >= total * 0.01) { hi = b; break; } }
      if (hi - lo < 6) return null;
      var span = (hi - lo) / 64;
      var gain = Math.min(1.9, 1 / span);
      var offset = -(lo / 64) * gain;
      var k = ADJ.enhance / 100;
      return { gain: 1 + (gain - 1) * k, offset: offset * k };
    } catch (e) { return null; }
  }

  /* ---------------- grain tile ---------------- */
  function makeGrain() {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var img = x.createImageData(128, 128);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 128 + (Math.random() - 0.5) * 190;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    grainEl.style.backgroundImage = 'url(' + c.toDataURL() + ')';
    grainEl.style.backgroundSize = '128px 128px';
  }

  function grainOpacity() {
    if (ADJ.iso <= 200) return 0;
    return Math.min(0.55, ((ADJ.iso - 200) / 6200) * 0.55);
  }

  /* ---------------- zoom ---------------- */
  function digitalZoom() {
    var nat = Math.min(ADJ.zoom, state.nativeMax || 1);
    return Math.max(1, ADJ.zoom / nat);
  }

  function applyNativeZoom() {
    if (!state.stream) return;
    var track = state.stream.getVideoTracks()[0];
    if (!track || !track.getCapabilities) return;
    var caps = {};
    try { caps = track.getCapabilities(); } catch (e) {}
    if (!caps.zoom) { state.nativeMax = 1; return; }
    state.nativeMax = caps.zoom.max || 1;
    var want = Math.min(ADJ.zoom, state.nativeMax);
    if (Math.abs(want - state.nativeApplied) < 0.05) return;
    try {
      track.applyConstraints({ advanced: [{ zoom: want }] }).then(function () {
        state.nativeApplied = want;
      }).catch(function () { state.nativeMax = 1; state.nativeApplied = 1; updatePreview(); });
    } catch (e) { state.nativeMax = 1; state.nativeApplied = 1; }
  }

  /* ---------------- preview ---------------- */
  function updatePreview() {
    var target = MODE === 'live' ? video : photoEl;
    if (!target) return;
    var enh = state.enh = sampleEnhance(target);
    var m = matrixAttr(adjMatrix(enh));
    fmA.setAttribute('values', m);
    fmB.setAttribute('values', m);

    var parts = [];
    if (ADJ.sharp > 0 || ADJ.shutter > 0) {
      var a = (ADJ.sharp / 100) * 0.85;
      fconv.setAttribute('kernelMatrix', [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0].map(function (n) { return (Math.round(n * 1000) / 1000); }).join(' '));
      fblur.setAttribute('stdDeviation', String(0.2 + (ADJ.shutter / 100) * 4.2));
      parts.push('url(#proFull)');
    } else {
      parts.push('url(#proColor)');
    }
    if (state.filter.css) parts.push(state.filter.css);
    target.style.filter = parts.join(' ');

    var o = state.filter.overlay;
    if (!o) { overlayEl.style.background = 'none'; overlayEl.style.mixBlendMode = ''; }
    else {
      var bg = [];
      if (o.vignette) bg.push('radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,' + o.vignette + ') 100%)');
      if (o.tint) bg.push('linear-gradient(' + o.tint + ',' + o.tint + ')');
      overlayEl.style.background = bg.join(',');
      overlayEl.style.mixBlendMode = o.blend || 'normal';
    }

    grainEl.style.opacity = String(grainOpacity());
    var dz = digitalZoom();
    target.style.transform = dz > 1.001 ? 'scale(' + dz + ')' : 'none';

    zoomVal.textContent = '×' + ADJ.zoom.toFixed(1);
    var native = ADJ.zoom <= (state.nativeMax || 1) + 0.01;
    zoomKind.textContent = native ? 'بصري' : 'ديجيتال';
    zoomPill.classList.add('show');
    var badge = $('zoomBadge');
    if (badge) badge.textContent = '×' + ADJ.zoom.toFixed(1) + (native ? '' : ' ديجيتال');
    var note = $('zoomNote');
    var est = '';
    try {
      var st = $('stage');
      var src = MODE === 'live' ? video : photoEl;
      var vw = src.videoWidth || src.naturalWidth, vh = src.videoHeight || src.naturalHeight;
      if (vw && vh && st.clientWidth) {
        var sc = Math.max(st.clientWidth / vw, st.clientHeight / vh);
        var cw = Math.round((st.clientWidth / sc) / dz), ch = Math.round((st.clientHeight / sc) / dz);
        est = ' حجم الصورة: ' + cw + '×' + ch + '.';
      }
    } catch (e) {}
    if (note) {
      note.textContent = native
        ? (state.nativeMax > 1 ? 'تكبير بصري من الكاميرا لحد ×' + (Math.round(state.nativeMax * 10) / 10) + '.' + est : 'التكبير الرقمي: الصورة بتنقصّ من نفس الإطار بدقة أصلية.' + est)
        : 'فوق ×' + (Math.round(state.nativeMax * 10) / 10) + ' صار تكبير رقمي: الصورة بتنقصّ من نفس الإطار، بلا تكبير مصطنع.' + est;
    }
    applyNativeZoom();
  }

  /* ---------------- filter chips ---------------- */
  FILTERS.forEach(function (f) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'chip';
    b.setAttribute('aria-pressed', f.id === 'none' ? 'true' : 'false');
    b.dataset.id = f.id;
    var sw = document.createElement('span'); sw.className = 'sw';
    var i = document.createElement('i'); i.style.filter = f.css || 'none';
    sw.appendChild(i);
    var lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = f.name;
    b.appendChild(sw); b.appendChild(lbl);
    b.addEventListener('click', function () { selectFilter(f.id); });
    filtersEl.appendChild(b);
  });

  function selectFilter(id) {
    var f = FILTERS.filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    state.filter = f;
    Array.prototype.forEach.call(filtersEl.children, function (el) {
      el.setAttribute('aria-pressed', el.dataset.id === id ? 'true' : 'false');
    });
    updatePreview();
  }

  /* ---------------- swatches ---------------- */
  function paintSwatches(url) {
    Array.prototype.forEach.call(filtersEl.children, function (el) {
      var i = el.querySelector('i');
      if (i) i.style.backgroundImage = 'url(' + url + ')';
    });
  }
  function swatchFrom(el) {
    var c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    var x = c.getContext('2d');
    var vw = el.videoWidth || el.naturalWidth, vh = el.videoHeight || el.naturalHeight;
    if (!vw || !vh) return null;
    var side = Math.min(vw, vh);
    x.drawImage(el, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, 64, 64);
    return c.toDataURL('image/jpeg', 0.6);
  }
  function startSwatches() {
    stopSwatches();
    state.swatchTimer = setInterval(function () {
      if (!video.videoWidth || video.paused || document.hidden) return;
      var url = swatchFrom(video);
      if (url) paintSwatches(url);
    }, 1400);
  }
  function stopSwatches() { if (state.swatchTimer) { clearInterval(state.swatchTimer); state.swatchTimer = 0; } }

  /* ---------------- camera ---------------- */
  function showCover(title, text, label, isErr) {
    cover.classList.remove('hidden');
    coverTitle.textContent = title;
    coverText.textContent = text;
    coverText.className = isErr ? 'err' : '';
    startBtn.textContent = label;
    startBtn.style.display = '';
  }
  function hideCover() { cover.classList.add('hidden'); }

  function stopStream() {
    if (state.stream) { state.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); state.stream = null; }
    video.srcObject = null; video.style.display = 'none';
    shutter.disabled = true; flipBtn.disabled = true;
    stopSwatches();
  }

  function startCamera() {
    if (!canLive) return;
    showCover('عم تشتغل الكاميرا…', 'وافق على طلب الكاميرا لما يطلع.', '…');
    startBtn.style.display = 'none';
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: state.facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }
    }).then(function (stream) {
      state.stream = stream; state.started = true;
      video.srcObject = stream; video.style.display = 'block';
      var p = video.play(); if (p && p.catch) p.catch(function () {});
      hideCover(); shutter.disabled = false; flipBtn.disabled = false;
      filtersEl.classList.remove('empty');
      state.nativeApplied = 1;
      try {
        var track = stream.getVideoTracks()[0];
        var caps = track.getCapabilities ? track.getCapabilities() : {};
        state.nativeMax = caps.zoom ? caps.zoom.max : 1;
      } catch (e) { state.nativeMax = 1; }
      startSwatches();
      updatePreview();
      try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(function () {}); } catch (e) {}
      stream.getVideoTracks().forEach(function (t) {
        t.addEventListener('ended', function () {
          stopStream();
          showCover('الكاميرا انقطعت', 'اضغط لتعيد تشغيلها.', 'شغّل الكاميرا');
        });
      });
    }).catch(function (err) {
      state.started = false; stopStream();
      var name = (err && err.name) || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        showCover('الكاميرا مسكّرة', 'اضغط على أيقونة القفل جنب عنوان الصفحة، فعّل الكاميرا، وبعدها أعد تحميل الصفحة.', 'جرّب مرة تانية', true);
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        showCover('ما لقيت كاميرا', 'الجهاز ما عرّف كاميرا للمتصفح.', 'جرّب مرة تانية', true);
      } else if (name === 'NotReadableError' || name === 'AbortError') {
        showCover('الكاميرا مشغولة', 'تطبيق تاني عم يستعمل الكاميرا. سكّرو وجرّب.', 'جرّب مرة تانية', true);
      } else {
        showCover('ما فتحت الكاميرا', 'صار خطأ: ' + (name || 'مجهول') + '. جرّب مرة تانية.', 'جرّب مرة تانية', true);
      }
    });
  }

  /* ---------------- pick mode ---------------- */
  function startPick() {
    appEl.classList.add('pick');
    flipBtn.classList.add('hidden');
    showCover('كاميرا برو', 'صوّر بتطبيق الكاميرا تبع تلفونك، وبعدها اضبط الفلتر والضبط.', 'التقط صورة');
  }
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      photoEl.src = url; photoEl.style.display = 'block';
      state.source = photoEl;
      hideCover(); filtersEl.classList.remove('empty');
      var sw = swatchFrom(photoEl);
      if (sw) paintSwatches(sw);
      shutter.disabled = false;
      updatePreview();
    };
    img.onerror = function () { toast('ما قدرت أفتح الصورة. جرّب صورة تانية.'); };
    img.src = url;
  });

  /* ---------------- toast ---------------- */
  var toastTimer = 0;
  function toast(msg, ms) {
    toastText.textContent = msg;
    toastText.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastText.classList.remove('show'); }, ms || 3200);
  }

  /* ---------------- sheet + controls ---------------- */
  function openSheet(open) {
    sheet.classList.toggle('hidden', !open);
    adjustBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  adjustBtn.addEventListener('click', function () { openSheet(sheet.classList.contains('hidden')); });
  proBtn.addEventListener('click', function () { openSheet(true); });
  $('closeSheet').addEventListener('click', function () { openSheet(false); });

  function bind(id, out, fmt, key, after) {
    var el = $(id), o = $(out);
    el.addEventListener('input', function () {
      var v = parseFloat(el.value);
      ADJ[key] = v;
      o.textContent = fmt(v);
      if (after) after(v);
      updatePreview();
    });
  }
  bind('rZoom', 'oZoom', function (v) { return '×' + v.toFixed(1); }, 'zoom');
  bind('rEv', 'oEv', function (v) { return v.toFixed(1) + ' EV'; }, 'ev');
  bind('rBright', 'oBright', function (v) { return String(Math.round(v)); }, 'bright');
  bind('rContrast', 'oContrast', function (v) { return String(Math.round(v)); }, 'contrast');
  bind('rSat', 'oSat', function (v) { return String(Math.round(v)); }, 'sat');
  bind('rTemp', 'oTemp', function (v) { return String(Math.round(v)); }, 'temp');
  bind('rTint', 'oTint', function (v) { return String(Math.round(v)); }, 'tint');
  bind('rSharp', 'oSharp', function (v) { return String(Math.round(v)); }, 'sharp');
  bind('rEnhance', 'oEnhance', function (v) { return String(Math.round(v)); }, 'enhance');
  bind('rIso', 'oIso', function (v) { return String(Math.round(v)); }, 'iso');
  bind('rShutter', 'oShutter', function (v) {
    if (v < 1) return '1/500';
    if (v < 35) return '1/' + Math.round(500 - v * 12);
    if (v < 70) return '1/' + Math.round(80 - (v - 35));
    return (v / 100).toFixed(1) + 's';
  }, 'shutter');

  $('resetBtn').addEventListener('click', function () {
    var defaults = { zoom: 1, ev: 0, bright: 0, contrast: 0, sat: 0, temp: 0, tint: 0, sharp: 0, enhance: 0, iso: 100, shutter: 0 };
    Object.keys(defaults).forEach(function (k) { ADJ[k] = defaults[k]; });
    $('rZoom').value = '1'; $('oZoom').textContent = '×1.0';
    $('rEv').value = '0'; $('oEv').textContent = '0.0 EV';
    $('rBright').value = '0'; $('oBright').textContent = '0';
    $('rContrast').value = '0'; $('oContrast').textContent = '0';
    $('rSat').value = '0'; $('oSat').textContent = '0';
    $('rTemp').value = '0'; $('oTemp').textContent = '0';
    $('rTint').value = '0'; $('oTint').textContent = '0';
    $('rSharp').value = '0'; $('oSharp').textContent = '0';
    $('rEnhance').value = '0'; $('oEnhance').textContent = '0';
    $('rIso').value = '100'; $('oIso').textContent = '100';
    $('rShutter').value = '0'; $('oShutter').textContent = '1/500';
    selectFilter('none');
    toast('رجع الضبط لعادي');
  });

  /* pinch to zoom on the stage */
  var pinchStart = 0, pinchZoom = 1;
  $('stage').addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) {
      pinchStart = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinchZoom = ADJ.zoom;
    }
  }, { passive: true });
  $('stage').addEventListener('touchmove', function (e) {
    if (e.touches.length === 2 && pinchStart) {
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      var z = Math.max(1, Math.min(20, pinchZoom * (d / pinchStart)));
      ADJ.zoom = Math.round(z * 10) / 10;
      $('rZoom').value = String(ADJ.zoom);
      $('oZoom').textContent = '×' + ADJ.zoom.toFixed(1);
      updatePreview();
      e.preventDefault();
    }
  }, { passive: false });
  $('stage').addEventListener('touchend', function () { pinchStart = 0; }, { passive: true });

  /* ---------------- lifecycle ---------------- */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopStream();
      if (state.started && MODE === 'live') showCover('الكاميرا وقفت', 'رجعت للصفحة؟ شغّلها من جديد.', 'شغّل الكاميرا');
    } else if (state.started && !state.stream && MODE === 'live') {
      startCamera();
    }
  });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });

  startBtn.addEventListener('click', function () { if (MODE === 'live') startCamera(); else fileInput.click(); });
  flipBtn.addEventListener('click', function () {
    state.facing = state.facing === 'environment' ? 'user' : 'environment';
    stopStream(); startCamera();
  });
  shutter.addEventListener('click', function () { if (window.Cam && window.Cam.capture) window.Cam.capture(); });
  thumbBtn.addEventListener('click', function () { if (state.lastBlob) $('result').classList.add('open'); });

  makeGrain();
  selectFilter('none');
  if (MODE === 'pick') startPick();
  else showCover('كاميرا برو', 'كاميرا بعشرين فلتر، وتكبير لـ20×، وضبط كامل. الصورة بتنحفظ بحجمها الأصلي.', 'شغّل الكاميرا');

  /* exported for capture.js */
  window.Cam = {
    FILTERS: FILTERS,
    ADJ: ADJ,
    state: state,
    MODE: MODE,
    CANVAS_FILTER: CANVAS_FILTER,
    adjMatrix: adjMatrix,
    sampleEnhance: sampleEnhance,
    digitalZoom: digitalZoom,
    updatePreview: updatePreview,
    selectFilter: selectFilter,
    toast: toast,
    video: video,
    photoEl: photoEl,
    flashEl: flashEl,
    shutter: shutter,
    fileInput: fileInput,
    paintSwatches: paintSwatches,
    swatchFrom: swatchFrom
  };
})();
