/* Camera Pro — capture pipeline, saving, self test */
(function () {
  'use strict';
  var Cam = window.Cam;
  var ADJ = Cam.ADJ, state = Cam.state, video = Cam.video, photoEl = Cam.photoEl;

  function stageBox() {
    var st = document.getElementById('stage');
    return { w: st.clientWidth, h: st.clientHeight };
  }
  function coverRect(vw, vh, dw, dh) {
    var scale = Math.max(dw / vw, dh / vh);
    var sw = dw / scale, sh = dh / scale;
    return { sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw: sw, sh: sh };
  }

  function blurCopy(canvas, px) {
    var c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    var x = c.getContext('2d');
    x.filter = 'blur(' + px + 'px)';
    x.drawImage(canvas, 0, 0);
    x.filter = 'none';
    return c;
  }

  /* the whole render: crop (zoom) -> shutter blur -> colour matrix + sharpen + grain -> creative filter */
  function renderShot(src) {
    var box = stageBox();
    var vw = src.videoWidth || src.naturalWidth || src.width;
    var vh = src.videoHeight || src.naturalHeight || src.height;
    if (!vw || !vh || !box.w || !box.h) return null;

    var r = coverRect(vw, vh, box.w, box.h);
    var dz = Cam.digitalZoom();
    var sw = r.sw / dz, sh = r.sh / dz;
    var sx = r.sx + (r.sw - sw) / 2, sy = r.sy + (r.sh - sh) / 2;

    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw));
    canvas.height = Math.max(1, Math.round(sh));
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    if (ADJ.shutter > 0) {
      var b = blurCopy(canvas, 0.4 + (ADJ.shutter / 100) * 6.5);
      canvas = b;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }

    var enh = Cam.sampleEnhance(src);
    var m = Cam.adjMatrix(enh);
    var sharpAmt = (ADJ.sharp / 100) * 1.5;
    var grain = ADJ.iso > 200 ? ((ADJ.iso - 200) / 6200) * 78 : 0;

    var w = canvas.width, h = canvas.height;
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;

    var blurData = null;
    if (sharpAmt > 0) {
      var bc = blurCopy(canvas, 1.3);
      blurData = bc.getContext('2d').getImageData(0, 0, w, h).data;
    }

    for (var i = 0; i < d.length; i += 4) {
      var rr = d[i], gg = d[i + 1], bb = d[i + 2];
      if (blurData) {
        rr += (rr - blurData[i]) * sharpAmt;
        gg += (gg - blurData[i + 1]) * sharpAmt;
        bb += (bb - blurData[i + 2]) * sharpAmt;
      }
      var nr = m[0] * rr + m[1] * gg + m[2] * bb + m[4] * 255;
      var ng = m[5] * rr + m[6] * gg + m[7] * bb + m[9] * 255;
      var nb = m[10] * rr + m[11] * gg + m[12] * bb + m[14] * 255;
      if (grain) {
        var n = (Math.random() - 0.5) * grain;
        nr += n; ng += n; nb += n;
      }
      d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
    }
    ctx.putImageData(img, 0, 0);

    var f = state.filter;
    if (f.css) {
      var c2 = document.createElement('canvas');
      c2.width = w; c2.height = h;
      var x2 = c2.getContext('2d');
      if (Cam.CANVAS_FILTER) {
        x2.filter = f.css;
        x2.drawImage(canvas, 0, 0);
        x2.filter = 'none';
      } else {
        x2.drawImage(canvas, 0, 0);
        applyCssMatrix(x2, w, h, cssToMatrix(f.css));
      }
      canvas = c2;
      ctx = x2;
    }
    var o = f.overlay;
    if (o) {
      if (o.tint) {
        ctx.save();
        ctx.globalCompositeOperation = o.blend || 'source-over';
        ctx.fillStyle = o.tint;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if (o.vignette) {
        var g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,' + o.vignette + ')');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }
    return canvas;
  }

  /* ------- colour-matrix fallback for browsers without canvas 2d filters ------- */
  function saturateM(s) {
    return [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0, 0,
            0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0, 0,
            0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0, 0,
            0, 0, 0, 1, 0];
  }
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
  function sepiaM(a) {
    var b = 1 - a;
    return [0.393*a+0.769*b, 0.769*a+0.686*b, 0.189*a+0.168*b, 0, 0,
            0.349*a+0.686*b, 0.686*a+0.534*b, 0.168*a+0.131*b, 0, 0,
            0.272*a+0.534*b, 0.534*a+0.168*b, 0.131*a+0.979*b, 0, 0,
            0, 0, 0, 1, 0];
  }
  function hueM(deg) {
    var rad = deg * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
    return [0.213+c*0.787-s*0.213, 0.715-c*0.715-s*0.715, 0.072-c*0.072+s*0.928, 0, 0,
            0.213-c*0.213+s*0.143, 0.715+c*0.285+s*0.140, 0.072-c*0.072-s*0.283, 0, 0,
            0.213-c*0.213-s*0.787, 0.715-c*0.715+s*0.715, 0.072+c*0.928+s*0.072, 0, 0,
            0, 0, 0, 1, 0];
  }
  function cssToMatrix(css) {
    var m = [1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0];
    var re = /([a-z-]+)\(([^)]+)\)/g, match;
    while ((match = re.exec(css))) {
      var fn = match[1], a = parseFloat(match[2]), step = null;
      if (fn === 'grayscale') step = saturateM(1 - a);
      else if (fn === 'sepia') step = sepiaM(a);
      else if (fn === 'saturate') step = saturateM(a);
      else if (fn === 'hue-rotate') step = hueM(a);
      else if (fn === 'brightness') step = [a,0,0,0,0, 0,a,0,0,0, 0,0,a,0,0, 0,0,0,1,0];
      else if (fn === 'contrast') { var o = (1 - a) * 0.5; step = [a,0,0,0,o, 0,a,0,0,o, 0,0,a,0,o, 0,0,0,1,0]; }
      else if (fn === 'invert') { var s = 1 - 2 * a; step = [s,0,0,0,a, 0,s,0,0,a, 0,0,s,0,a, 0,0,0,1,0]; }
      if (step) m = mul(step, m);
    }
    return m;
  }
  function applyCssMatrix(ctx, w, h, m) {
    var img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      d[i] = m[0] * r + m[1] * g + m[2] * b + m[4] * 255;
      d[i + 1] = m[5] * r + m[6] * g + m[7] * b + m[9] * 255;
      d[i + 2] = m[10] * r + m[11] * g + m[12] * b + m[14] * 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------------- capture from the UI ---------------- */
  function fileName() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'camera-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.jpg';
  }

  function waitForFrame(ms) {
    return new Promise(function (resolve) {
      if (video.videoWidth > 0 && video.readyState >= 2) { resolve(true); return; }
      var done = false;
      function finish(ok) { if (done) return; done = true; cleanup(); resolve(ok); }
      function onReady() { if (video.videoWidth > 0) finish(true); }
      function cleanup() {
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('resize', onReady);
      }
      var timer = setTimeout(function () { finish(video.videoWidth > 0); }, ms);
      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('resize', onReady);
    });
  }

  function showResult(blob) {
    if (state.lastUrl) URL.revokeObjectURL(state.lastUrl);
    state.lastBlob = blob;
    state.lastUrl = URL.createObjectURL(blob);
    document.getElementById('shotImg').src = state.lastUrl;
    document.getElementById('thumbImg').src = state.lastUrl;
    document.getElementById('thumb').style.visibility = 'visible';
    document.getElementById('result').classList.add('open');
  }

  function capture() {
    if (state.busy) return;
    var src = Cam.MODE === 'live' ? video : photoEl;
    if (Cam.MODE === 'live' && !video.videoWidth) {
      Cam.toast('الكاميرا بعدها عم تجهّز. جرّب بعد ثانية.');
      return;
    }
    if (!src || (Cam.MODE === 'pick' && !photoEl.naturalWidth)) { Cam.toast('ما في صورة بعد.'); return; }
    state.busy = true;
    Cam.shutter.disabled = true;
    var t0 = performance.now();
    Promise.resolve(Cam.MODE === 'live' ? waitForFrame(2500) : true).then(function () {
      return new Promise(function (r) { requestAnimationFrame(function () { r(); }); });
    }).then(function () {
      var canvas = renderShot(src);
      if (!canvas) throw new Error('no canvas');
      Cam.flashEl.classList.remove('on'); void Cam.flashEl.offsetWidth; Cam.flashEl.classList.add('on');
      return new Promise(function (resolve) {
        canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', 0.95);
      });
    }).then(function (blob) {
      if (!blob) throw new Error('no blob');
      showResult(blob);
      var ms = Math.round(performance.now() - t0);
      if (ms > 900) Cam.toast('جهّزت الصورة بـ' + (ms / 1000).toFixed(1) + ' ثانية');
    }).catch(function () {
      Cam.toast('ما زبطت الصورة. جرّب مرة تانية.');
    }).then(function () {
      state.busy = false;
      Cam.shutter.disabled = !(Cam.MODE === 'live' ? state.started : true);
    });
  }

  /* ---------------- save / share ---------------- */
  function saveViaDownload(fromPick) {
    if (!state.lastBlob) return;
    var hint = document.getElementById('saveHint');
    try {
      var url = URL.createObjectURL(state.lastBlob);
      var a = document.createElement('a');
      a.href = url; a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
      hint.textContent = 'إذا ما نزلت، اضغط على الصورة مطولاً واحفظها بالمعرض.';
      if (!fromPick) Cam.toast('الصورة نزلت على تلفونك');
    } catch (e) {
      hint.textContent = 'اضغط على الصورة مطولاً واحفظها بالمعرض.';
    }
  }

  document.getElementById('saveBtn').addEventListener('click', function () { saveViaDownload(); });
  document.getElementById('shareBtn').addEventListener('click', function () {
    if (!state.lastBlob) return;
    var file = new File([state.lastBlob], fileName(), { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file] }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        saveViaDownload();
      });
    } else saveViaDownload();
  });
  document.getElementById('openBtn').addEventListener('click', function () {
    if (!state.lastUrl) return;
    var w = window.open(state.lastUrl, '_blank');
    document.getElementById('saveHint').textContent = w
      ? 'بعد ما تفتح الصورة، اضغط عليها مطولاً واختار حفظ بالصور.'
      : 'المتصفح منع التبويب. اضغط على الصورة مطولاً واحفظها.';
  });
  document.getElementById('againBtn').addEventListener('click', function () {
    document.getElementById('result').classList.remove('open');
    if (Cam.MODE === 'pick') Cam.fileInput.click();
  });

  window.Cam.capture = capture;
  window.Cam.renderShot = renderShot;

  /* ---------------- self test ---------------- */
  if (/[?&]selftest=1/.test(location.search)) {
    var out = document.createElement('pre');
    out.id = 'selfout';
    out.style.cssText = 'position:fixed;inset:0;z-index:99;background:#fff;color:#000;font:11px/1.35 monospace;padding:8px;margin:0;overflow:auto;white-space:pre-wrap;direction:ltr';
    document.body.appendChild(out);
    var log = [];
    function say(s) { log.push(s); out.textContent = log.join('\n'); }

    function stats(canvas) {
      var ctx = canvas.getContext('2d');
      var w = canvas.width, h = canvas.height;
      var d = ctx.getImageData(0, 0, w, h).data;
      var r = 0, g = 0, b = 0, n = 0, sharp = 0, sn = 0;
      for (var i = 0; i < d.length; i += 4 * 13) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      for (var j = 0; j + 4 < d.length; j += 4 * 7) { sharp += Math.abs(d[j + 1] - d[j + 5]); sn++; }
      return { w: w, h: h, r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n), sharp: +(sharp / sn).toFixed(2) };
    }

    function buildTestSource(w, h) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var x = c.getContext('2d');
      var gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#1b3b6f'); gr.addColorStop(0.5, '#e8a33d'); gr.addColorStop(1, '#7a1f3d');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      for (var i = 0; i < 12; i++) {
        x.fillStyle = i % 2 ? '#f2e9dc' : '#101014';
        x.fillRect(40 + i * 90, 120, 40, h - 300);
      }
      x.fillStyle = '#fff'; x.font = '90px sans-serif'; x.fillText('PRO', 60, h - 90);
      return c;
    }

    function run(label, source, done) {
      var c = renderShot(source);
      if (!c) { say(label + ': NO CANVAS stage=' + JSON.stringify(stageBox()) + ' src=' + (source.videoWidth || source.naturalWidth || source.width) + 'x' + (source.videoHeight || source.naturalHeight || source.height) + ' zoom=' + ADJ.zoom + ' dz=' + Cam.digitalZoom()); done(); return; }
      var s = stats(c);
      say(label + ' | ' + s.w + 'x' + s.h + ' | rgb ' + s.r + ',' + s.g + ',' + s.b + ' | sharp ' + s.sharp);
      done();
    }

    function reset() {
      Object.keys(ADJ).forEach(function (k) {
        ADJ[k] = { zoom: 1, ev: 0, bright: 0, contrast: 0, sat: 0, temp: 0, tint: 0, sharp: 0, enhance: 0, iso: 100, shutter: 0 }[k];
      });
      Cam.selectFilter('none');
    }

    if (Cam.MODE === 'live') {
      var sb = document.getElementById('startBtn');
      if (sb && sb.style.display !== 'none') sb.click();
    }
    var waited = 0;
    var poll = setInterval(function () {
      waited += 300;
      if ((Cam.MODE === 'live' && video.videoWidth) || waited > 7000) {
        clearInterval(poll);
        start();
      }
    }, 300);

    function start() {
      say('MODE=' + Cam.MODE + ' canvasFilter=' + Cam.CANVAS_FILTER + ' stage=' + JSON.stringify(stageBox()));
      var src;
      if (Cam.MODE === 'live') {
        if (!video.videoWidth) { say('no video frame'); document.title = 'SELFTEST-DONE'; return; }
        src = video;
        say('video ' + video.videoWidth + 'x' + video.videoHeight + ' nativeMax=' + state.nativeMax);
      } else {
        src = buildTestSource(1200, 1600);
        say('test source 1200x1600');
      }
      reset(); run('base', src, function () {
        ADJ.zoom = 4; run('zoom4', src, function () {
          ADJ.zoom = 20; run('zoom20', src, function () {
            reset(); ADJ.sharp = 100; run('sharp100', src, function () {
              reset(); ADJ.temp = 100; run('temp+100', src, function () {
                reset(); ADJ.temp = -100; run('temp-100', src, function () {
                  reset(); ADJ.ev = 1; run('ev+1', src, function () {
                    reset(); ADJ.enhance = 100; run('enhance100', src, function () {
                      reset(); ADJ.iso = 6400;
                      var a = stats(renderShot(src));
                      var b = stats(renderShot(src));
                      say('iso6400 two shots: rgb ' + a.r + ',' + a.g + ',' + a.b + ' vs ' + b.r + ',' + b.g + ',' + b.b + ' (different means grain is live)');
                      reset(); ADJ.iso = 100;
                      var c1 = stats(renderShot(src));
                      var c2 = stats(renderShot(src));
                      say('iso100 two shots: ' + c1.r + ',' + c1.g + ',' + c1.b + ' vs ' + c2.r + ',' + c2.g + ',' + c2.b + ' (identical means no grain)');
                      reset(); ADJ.shutter = 100; run('shutter100', src, function () {
                        reset();
                        var names = [];
                        Cam.FILTERS.forEach(function (f) {
                          Cam.selectFilter(f.id);
                          var s = stats(renderShot(src));
                          names.push(f.id + ':' + s.r + ',' + s.g + ',' + s.b);
                        });
                        say('filters ' + names.length + ' -> ' + names.join(' | '));
                        reset();
                        say('DONE');
                        document.title = 'SELFTEST-DONE';
                      });
                    });
                  });
                });
              });
            });
          });
        });
      });
    }
  }
})();
