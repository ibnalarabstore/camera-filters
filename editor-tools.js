/* أدوات المحرّر: اللوحات، اللمس، الحفظ، والتشغيل */
(function () {
  'use strict';
  var ED = window.ED, D = ED.D, $ = ED.$, cv = ED.cv, ctx = ED.ctx;
  var toast = ED.toast, busy = ED.busy, commit = ED.commit, render = ED.render;

  var FONTS = [
    { id: 'Cairo', name: 'القاهرة' },
    { id: 'Tajawal', name: 'تجوّل' },
    { id: 'Amiri', name: 'أميري (نسخ)' },
    { id: 'Lalezar', name: 'لاله زار (عريض)' },
    { id: 'Noto Kufi Arabic', name: 'كوفي' },
    { id: 'Poppins', name: 'Poppins' },
    { id: 'Playfair Display', name: 'Playfair' },
    { id: 'Bebas Neue', name: 'Bebas' }
  ];
  var PALETTE = ['#ffffff', '#0b0b0d', '#b4522f', '#d4693f', '#f2e2c9', '#e8c07a', '#2f7d6b', '#2b4f9e', '#7d2f6b', '#e04b4b'];

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) e.appendChild(k); });
    return e;
  }
  function slider(label, min, max, val, fmt, onInput) {
    var o = el('output', { text: fmt ? fmt(val) : String(val) });
    var inp = el('input', { type: 'range', min: min, max: max, step: 1, value: val });
    inp.addEventListener('input', function () {
      var v = parseFloat(inp.value);
      o.textContent = fmt ? fmt(v) : String(v);
      onInput(v);
    });
    inp.addEventListener('change', function () { commit(); });
    return el('div', { class: 'ctl' }, [el('label', { text: label }), inp, o]);
  }
  function swatches(cur, onPick) {
    var wrap = el('div', { class: 'swatches' });
    PALETTE.forEach(function (c) {
      var b = el('button', { type: 'button', 'aria-label': c });
      b.style.background = c;
      if (c === cur) b.classList.add('on');
      b.addEventListener('click', function () {
        wrap.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); onPick(c);
      });
      wrap.appendChild(b);
    });
    return wrap;
  }
  function chips(items, cur, onPick) {
    var w = el('div', { class: 'chips' });
    items.forEach(function (it) {
      var b = el('button', { type: 'button', text: it.label });
      if (it.id === cur) b.classList.add('on');
      b.addEventListener('click', function () {
        w.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); onPick(it.id);
      });
      w.appendChild(b);
    });
    return w;
  }

  /* ============ لوحات ============ */
  var P = ED.PANELS;

  P.adjust = function () {
    var f = el('div');
    f.appendChild(slider('السطوع', -100, 100, D.adj.b, null, function (v) { D.adj.b = v; render(); }));
    f.appendChild(slider('التباين', -100, 100, D.adj.c, null, function (v) { D.adj.c = v; render(); }));
    f.appendChild(slider('التشبّع', -100, 100, D.adj.s, null, function (v) { D.adj.s = v; render(); }));
    f.appendChild(slider('الدفء', -100, 100, D.adj.w, null, function (v) { D.adj.w = v; render(); }));
    f.appendChild(el('p', { class: 'note', text: 'تعديل حقيقي على بكسلات الصورة، بينطبّق وقت الحفظ بالدقة الكاملة.' }));
    return f;
  };

  P.text = function () {
    var f = el('div');
    var ta = el('textarea', { placeholder: 'اكتب النص… (عربي أو إنجليزي)' });
    var L = null;
    var add = el('button', { class: 'mini on', type: 'button', text: 'أضف النص' });
    add.addEventListener('click', function () {
      var t = ta.value.trim();
      if (!t) { toast('اكتب شي أول'); return; }
      L = {
        id: ED.nid('t'), type: 'text', name: t.slice(0, 14), visible: true, opacity: 1,
        text: t, font: 'Cairo', size: Math.round(D.w * 0.075), color: '#ffffff',
        outline: true, outlineColor: '#000000', shadow: true, rot: 0,
        x: D.w / 2, y: D.h / 2, align: 'center'
      };
      D.layers.push(L); D.sel = L.id; render(); commit(); toast('تحرّك النص بإصبعك');
    });
    f.appendChild(ta);
    f.appendChild(el('div', { class: 'rowline' }, [add]));
    var sel = el('select');
    FONTS.forEach(function (ft) { sel.appendChild(el('option', { value: ft.id, text: ft.name })); });
    sel.addEventListener('change', function () { withSel('text', function (l) { l.font = sel.value; render(); commit(); }); });
    f.appendChild(el('div', { class: 'rowline' }, [el('span', { class: 'note', text: 'الخط' }), sel]));
    f.appendChild(swatches('#ffffff', function (c) { withSel('text', function (l) { l.color = c; render(); commit(); }); }));
    f.appendChild(slider('الحجم', 20, 400, 120, null, function (v) { withSel('text', function (l) { l.size = v * D.w / 1000; render(); }); }));
    f.appendChild(slider('الميل', -45, 45, 0, null, function (v) { withSel('text', function (l) { l.rot = v; render(); }); }));
    var row = el('div', { class: 'rowline' });
    var ob = el('button', { class: 'mini on', type: 'button', text: 'حدود' });
    ob.addEventListener('click', function () { ob.classList.toggle('on'); withSel('text', function (l) { l.outline = ob.classList.contains('on'); render(); commit(); }); });
    var sb = el('button', { class: 'mini on', type: 'button', text: 'ظل' });
    sb.addEventListener('click', function () { sb.classList.toggle('on'); withSel('text', function (l) { l.shadow = sb.classList.contains('on'); render(); commit(); }); });
    row.appendChild(ob); row.appendChild(sb);
    f.appendChild(row);
    f.appendChild(el('p', { class: 'note', text: 'اسحب النص على الصورة لتحرّكه. كل نص طبقة لحالها.' }));
    return f;
  };

  function withSel(type, fn) {
    var l = D.layers.filter(function (x) { return x.id === D.sel && (!type || x.type === type); })[0];
    if (!l) l = D.layers.filter(function (x) { return !type || x.type === type; }).pop();
    if (l) fn(l);
  }

  P.draw = function () {
    var f = el('div');
    D.draw = D.draw || { color: '#b4522f', size: 18, erase: false };
    f.appendChild(swatches(D.draw.color, function (c) { D.draw.color = c; D.draw.erase = false; sync(); }));
    f.appendChild(slider('الحجم', 2, 120, D.draw.size, null, function (v) { D.draw.size = v; }));
    var er = el('button', { class: 'mini' + (D.draw.erase ? ' on' : ''), type: 'button', text: 'ممحاة' });
    er.addEventListener('click', function () { D.draw.erase = !D.draw.erase; er.classList.toggle('on'); sync(); });
    function sync() { TOOLMODE = 'draw'; }
    var row = el('div', { class: 'rowline' });
    row.appendChild(er);
    var clr = el('button', { class: 'mini', type: 'button', text: 'امسح الرسم' });
    clr.addEventListener('click', function () {
      D.layers = D.layers.filter(function (l) { return l.type !== 'draw'; });
      D.sel = null; render(); commit();
    });
    row.appendChild(clr);
    f.appendChild(row);
    f.appendChild(el('p', { class: 'note', text: 'ارسم بإصبعك على الصورة. الممحاة بتمسح الرسم والطبقات، مش الصورة نفسها.' }));
    return f;
  };

  P.shapes = function () {
    var f = el('div');
    var kinds = [{ id: 'rect', label: 'مستطيل' }, { id: 'ellipse', label: 'دائرة' }, { id: 'tri', label: 'مثلث' }, { id: 'star', label: 'نجمة' }, { id: 'line', label: 'خط' }];
    f.appendChild(chips(kinds, 'rect', function (k) {
      D.layers.push({
        id: ED.nid('s'), type: 'shape', name: kinds.filter(function (x) { return x.id === k; })[0].label,
        visible: true, opacity: 1, kind: k, x: D.w / 2, y: D.h / 2,
        w: D.w * 0.4, h: D.h * 0.25, fill: '#b4522f', stroke: '#ffffff', strokeW: 0, rot: 0
      });
      D.sel = D.layers[D.layers.length - 1].id; render(); commit();
    }));
    f.appendChild(swatches('#b4522f', function (c) { withSel('shape', function (l) { l.fill = c; render(); commit(); }); }));
    f.appendChild(slider('العرض', 5, 100, 40, null, function (v) { withSel('shape', function (l) { l.w = D.w * v / 100; render(); }); }));
    f.appendChild(slider('الطول', 5, 100, 25, null, function (v) { withSel('shape', function (l) { l.h = D.h * v / 100; render(); }); }));
    f.appendChild(slider('الميل', -180, 180, 0, null, function (v) { withSel('shape', function (l) { l.rot = v; render(); }); }));
    f.appendChild(el('p', { class: 'note', text: 'اسحب الشكل على الصورة لتحرّكه، وبدّل شفافيته من الطبقات.' }));
    return f;
  };

  P.stickers = function () {
    var f = el('div');
    var EM = ['😀', '😍', '🔥', '✨', '❤️', '👍', '🎉', '☀️', '🌙', '⭐', '🌸', '🍀', '☕', '📷', '💬', '➡️', '✅', '🎯', '😂', '😎'];
    var w = el('div', { class: 'chips' });
    EM.forEach(function (e) {
      var b = el('button', { type: 'button', text: e });
      b.style.fontSize = '22px';
      b.addEventListener('click', function () {
        D.layers.push({ id: ED.nid('k'), type: 'sticker', name: e, visible: true, opacity: 1, emoji: e, x: D.w / 2, y: D.h / 2, size: D.w * 0.22, rot: 0 });
        D.sel = D.layers[D.layers.length - 1].id; render(); commit();
      });
      w.appendChild(b);
    });
    f.appendChild(w);
    var up = el('button', { class: 'mini', type: 'button', text: 'صورة من الجهاز' });
    up.addEventListener('click', function () { $('stkFile').click(); });
    f.appendChild(el('div', { class: 'rowline' }, [up]));
    f.appendChild(slider('الحجم', 20, 200, 100, null, function (v) { withSel('sticker', function (l) { l.size = D.w * 0.22 * v / 100; render(); }); }));
    f.appendChild(slider('الميل', -180, 180, 0, null, function (v) { withSel('sticker', function (l) { l.rot = v; render(); }); }));
    return f;
  };

  P.bg = function () {
    var f = el('div');
    var mode = el('div', { class: 'seg' });
    var bAuto = el('button', { class: 'on', type: 'button', text: 'إزالة ذكية' });
    var bErase = el('button', { type: 'button', text: 'ممحاة' });
    mode.appendChild(bAuto); mode.appendChild(bErase);
    f.appendChild(mode);
    var box = el('div');
    f.appendChild(box);
    function autoUI() {
      box.innerHTML = '';
      box.appendChild(slider('الحساسية', 6, 90, D.removal.tol || 32, null, function (v) { D.removal.tol = v; render(); }));
      var b = el('button', { class: 'mini on', type: 'button', text: 'طبّق الإزالة' });
      b.addEventListener('click', function () {
        busy(true, 'عم نشيل الخلفية…');
        setTimeout(function () { render(); busy(false); commit(); toast('إذا ضل شي، كمّل بالممحاة'); }, 30);
      });
      box.appendChild(el('div', { class: 'rowline' }, [b]));
      box.appendChild(el('p', { class: 'note', text: 'إزالة فورية على الجهاز: بتشيل اللون المتشابه اللي بيوصل للحواف. مش نموذج ذكاء اصطناعي، فبتزبط مع الخلفيات السادة والسماء، وبتنقص مع الخلفيات المعقّدة. ما بتنزّل ولا ميغا، وما بتطلع الصورة من التلفون.' }));
      box.appendChild(el('p', { class: 'note warn', text: 'إذا الخلفية معقّدة، استعمل الممحاة وامسح بإصبعك.' }));
    }
    function eraseUI() {
      box.innerHTML = '';
      D.eraseMode = true; TOOLMODE = 'erase';
      box.appendChild(slider('حجم الممحاة', 4, 200, D.eraseSize || 60, null, function (v) { D.eraseSize = v; }));
      var b = el('button', { class: 'mini', type: 'button', text: 'رجّع كل شي' });
      b.addEventListener('click', function () { D.erase = []; D.removal.tol = 0; render(); commit(); });
      box.appendChild(el('div', { class: 'rowline' }, [b]));
      box.appendChild(el('p', { class: 'note', text: 'امسح بإصبعك على الخلفية. الشفافية بتطلع شفافة، وبتشوف الشكل تحتها.' }));
    }
    bAuto.addEventListener('click', function () { bAuto.classList.add('on'); bErase.classList.remove('on'); D.eraseMode = false; TOOLMODE = null; autoUI(); });
    bErase.addEventListener('click', function () { bErase.classList.add('on'); bAuto.classList.remove('on'); eraseUI(); });
    autoUI();

    // الخلفية الجديدة
    f.appendChild(el('h4', { class: 'note', text: 'حطّ خلفية جديدة:' }));
    var seg = el('div', { class: 'seg' });
    var mSolid = el('button', { type: 'button', text: 'لون' });
    var mGrad = el('button', { type: 'button', text: 'تدرّج' });
    var mImg = el('button', { type: 'button', text: 'صورة' });
    [mSolid, mGrad, mImg].forEach(function (b) { seg.appendChild(b); });
    f.appendChild(seg);
    mSolid.addEventListener('click', function () { D.bg = { type: 'solid', color: '#f2e2c9' }; render(); commit(); });
    mGrad.addEventListener('click', function () { D.bg = { type: 'grad', c1: '#b4522f', c2: '#f2e2c9' }; render(); commit(); });
    mImg.addEventListener('click', function () { $('bgFile').click(); });
    f.appendChild(swatches('#f2e2c9', function (c) {
      if (D.bg && D.bg.type === 'grad') D.bg.c2 = c; else D.bg = { type: 'solid', color: c };
      render(); commit();
    }));
    f.appendChild(slider('تمويه الخلفية', 0, 100, D.blurBg, null, function (v) { D.blurBg = v; render(); }));
    var rm = el('button', { class: 'mini', type: 'button', text: 'شيل الخلفية الجديدة' });
    rm.addEventListener('click', function () { D.bg = null; D.blurBg = 0; render(); commit(); });
    f.appendChild(el('div', { class: 'rowline' }, [rm]));
    return f;
  };

  P.crop = function () {
    var f = el('div');
    var ratios = [{ id: 'free', label: 'حر' }, { id: '1:1', label: '1:1' }, { id: '4:5', label: '4:5' }, { id: '9:16', label: '9:16' }, { id: '16:9', label: '16:9' }, { id: '4:3', label: '4:3' }];
    f.appendChild(chips(ratios, 'free', function (r) { doCrop(r); }));
    f.appendChild(slider('تعديل الميل', -20, 20, 0, function (v) { return v + '°'; }, function (v) { D._straight = v; }));
    var b = el('button', { class: 'mini on', type: 'button', text: 'طبّق الميل' });
    b.addEventListener('click', function () { straighten(D._straight || 0); });
    f.appendChild(el('div', { class: 'rowline' }, [b]));
    f.appendChild(el('p', { class: 'note', text: 'القص بينطبّق على الصورة كاملة (طبقات كمان). فيك ترجع بتراجع.' }));
    return f;
  };

  function doCrop(r) {
    if (r === 'free') return;
    var parts = r.split(':'), ar = parseFloat(parts[0]) / parseFloat(parts[1]);
    var w = D.w, h = D.h, nw = w, nh = Math.round(w / ar);
    if (nh > h) { nh = h; nw = Math.round(h * ar); }
    var flat = ED.flatten(1);
    var c = ED.canvasOf(nw, nh);
    c.getContext('2d').drawImage(flat, Math.round((w - nw) / 2), Math.round((h - nh) / 2), nw, nh, 0, 0, nw, nh);
    bake(c); toast('انقصّت الصورة ' + r);
  }

  function straighten(deg) {
    if (!deg) { toast('حرّك الميل أول'); return; }
    var flat = ED.flatten(1);
    var rad = deg * Math.PI / 180;
    var w = flat.width, h = flat.height;
    var nw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
    var nh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    var c = ED.canvasOf(nw, nh), x = c.getContext('2d');
    x.translate(nw / 2, nh / 2); x.rotate(rad); x.drawImage(flat, -w / 2, -h / 2);
    bake(c); toast('تعدّل الميل ' + deg + '°');
  }

  function bake(canvas) {
    ED.setBaseFromCanvas(canvas);
    D.layers = []; D.sel = null; D.erase = []; D.removal.tol = 0; D.bg = null; D.blurBg = 0;
    D.adj = { b: 0, c: 0, s: 0, w: 0 }; D.frame.on = false;
    render(); commit();
  }

  P.rotate = function () {
    var f = el('div');
    var row = el('div', { class: 'rowline' });
    var b1 = el('button', { class: 'mini', type: 'button', text: '↻ 90°' });
    b1.addEventListener('click', function () { rot90(1); });
    var b2 = el('button', { class: 'mini', type: 'button', text: '↺ 90°' });
    b2.addEventListener('click', function () { rot90(-1); });
    var b3 = el('button', { class: 'mini', type: 'button', text: 'قلب أفقي' });
    b3.addEventListener('click', function () { flip('h'); });
    var b4 = el('button', { class: 'mini', type: 'button', text: 'قلب عمودي' });
    b4.addEventListener('click', function () { flip('v'); });
    [b1, b2, b3, b4].forEach(function (b) { row.appendChild(b); });
    f.appendChild(row);
    f.appendChild(el('h4', { class: 'note', text: 'منظور (تصحيح الميلان):' }));
    D.quad = D.quad || { x: 0, y: 0 };
    f.appendChild(slider('أفقي', -40, 40, 0, null, function (v) { D.quad.x = v; }));
    f.appendChild(slider('عمودي', -40, 40, 0, null, function (v) { D.quad.y = v; }));
    var ap = el('button', { class: 'mini on', type: 'button', text: 'طبّق المنظور' });
    ap.addEventListener('click', function () { perspective(D.quad.x || 0, D.quad.y || 0); });
    f.appendChild(el('div', { class: 'rowline' }, [ap]));
    f.appendChild(el('p', { class: 'note', text: 'المنظور بيعمل تشويه هندسي حقيقي (warp) على البكسلات.' }));
    return f;
  };

  function rot90(dir) {
    var flat = ED.flatten(1);
    var c = ED.canvasOf(flat.height, flat.width), x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2); x.rotate(dir * Math.PI / 2);
    x.drawImage(flat, -flat.width / 2, -flat.height / 2);
    bake(c);
  }
  function flip(kind) {
    var flat = ED.flatten(1);
    var c = ED.canvasOf(flat.width, flat.height), x = c.getContext('2d');
    x.translate(kind === 'h' ? flat.width : 0, kind === 'v' ? flat.height : 0);
    x.scale(kind === 'h' ? -1 : 1, kind === 'v' ? -1 : 1);
    x.drawImage(flat, 0, 0);
    bake(c);
  }
  function perspective(px, py) {
    if (!px && !py) { toast('حرّك السلايدر أول'); return; }
    var flat = ED.flatten(1);
    var w = flat.width, h = flat.height;
    var src = flat.getContext('2d').getImageData(0, 0, w, h).data;
    var out = ED.canvasOf(w, h), ox = out.getContext('2d');
    var od = ox.createImageData(w, h), o = od.data;
    var kx = px / 100, ky = py / 100;
    for (var y = 0; y < h; y++) {
      var fy = y / h;
      var sx0 = (0 + kx * (fy - 0.5)) * w, sx1 = (1 + kx * (fy - 0.5)) * w;
      for (var x = 0; x < w; x++) {
        var fx = x / w;
        var sx = sx0 + (sx1 - sx0) * fx;
        var sy = (0 + ky * (fx - 0.5) * h * 0.0) + fy * h; // عمودي: انحراف بسيط
        sy = (fy + ky * (fx - 0.5) * 0.35) * h;
        var ix = sx | 0, iy = sy | 0;
        if (ix < 0 || iy < 0 || ix >= w || iy >= h) continue;
        var si = (iy * w + ix) * 4, di = (y * w + x) * 4;
        o[di] = src[si]; o[di + 1] = src[si + 1]; o[di + 2] = src[si + 2]; o[di + 3] = src[si + 3];
      }
    }
    ox.putImageData(od, 0, 0);
    bake(out); toast('انطبّق المنظور');
  }

  P.frame = function () {
    var f = el('div');
    var on = el('button', { class: 'mini' + (D.frame.on ? ' on' : ''), type: 'button', text: 'إطار' });
    on.addEventListener('click', function () { D.frame.on = !D.frame.on; on.classList.toggle('on'); render(); commit(); });
    f.appendChild(el('div', { class: 'rowline' }, [on]));
    f.appendChild(swatches(D.frame.color, function (c) { D.frame.color = c; render(); commit(); }));
    f.appendChild(slider('العرض', 2, 120, D.frame.w, null, function (v) { D.frame.w = v; render(); }));
    f.appendChild(slider('الظل', 0, 100, D.frame.shadow, null, function (v) { D.frame.shadow = v; render(); }));
    return f;
  };

  P.size = function () {
    var f = el('div');
    var pre = [
      { id: 'sq', label: 'مربّع 1:1', ar: 1, w: 1080 },
      { id: '45', label: '4:5', ar: 4 / 5, w: 1080 },
      { id: '916', label: 'ستوري 9:16', ar: 9 / 16, w: 1080 },
      { id: '169', label: '16:9', ar: 16 / 9, w: 1920 },
      { id: 'orig', label: 'الأصلي', ar: 0 }
    ];
    f.appendChild(chips(pre, 'orig', function (id) {
      var p = pre.filter(function (x) { return x.id === id; })[0];
      if (!p.ar) { D.exportW = null; toast('بيرجع للحجم الأصلي'); return; }
      D.exportW = p.w; doCrop(arLabel(p.ar)); toast('مقاس ' + p.label);
    }));
    f.appendChild(el('p', { class: 'note', text: 'المقاس بيعمل قص للنسبة المطلوبة، والحفظ بيطلع بعرض ' + '1080–1920' + ' بكسل حسب الاختيار.' }));
    return f;
  };
  function arLabel(ar) {
    var pairs = [[1, '1:1'], [4 / 5, '4:5'], [9 / 16, '9:16'], [16 / 9, '16:9'], [4 / 3, '4:3']];
    for (var i = 0; i < pairs.length; i++) if (Math.abs(pairs[i][0] - ar) < 0.01) return pairs[i][1];
    return 'free';
  }

  P.layers = function () {
    var f = el('div');
    var list = el('div', { class: 'layerlist' });
    function draw() {
      list.innerHTML = '';
      if (!D.layers.length) list.appendChild(el('p', { class: 'note', text: 'ما في طبقات بعد. ضيف نص أو شكل أو رسم.' }));
      D.layers.slice().reverse().forEach(function (L) {
        var row = el('div', { class: 'layer' });
        var nm = el('span', { class: 'nm', text: L.name || L.type });
        nm.addEventListener('click', function () { D.sel = L.id; toast('مختار: ' + (L.name || L.type)); });
        var eye = el('button', { type: 'button', 'aria-label': 'إظهار', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>' });
        if (L.visible) eye.classList.add('on');
        eye.addEventListener('click', function () { L.visible = !L.visible; render(); commit(); draw(); });
        var up = el('button', { type: 'button', text: '▲' });
        up.addEventListener('click', function () {
          var i = D.layers.indexOf(L);
          if (i < D.layers.length - 1) { D.layers.splice(i, 1); D.layers.splice(i + 1, 0, L); render(); commit(); draw(); }
        });
        var dn = el('button', { type: 'button', text: '▼' });
        dn.addEventListener('click', function () {
          var i = D.layers.indexOf(L);
          if (i > 0) { D.layers.splice(i, 1); D.layers.splice(i - 1, 0, L); render(); commit(); draw(); }
        });
        var del = el('button', { type: 'button', text: '✕' });
        del.addEventListener('click', function () {
          D.layers = D.layers.filter(function (x) { return x !== L; }); render(); commit(); draw();
        });
        row.appendChild(nm); row.appendChild(eye); row.appendChild(up); row.appendChild(dn); row.appendChild(del);
        list.appendChild(row);
      });
    }
    draw();
    f.appendChild(list);
    f.appendChild(slider('الشفافية', 10, 100, 100, null, function (v) { withSel(null, function (l) { l.opacity = v / 100; render(); }); }));
    return f;
  };

  P.watermark = function () {
    var f = el('div');
    var inp = el('input', { type: 'text', placeholder: 'توقيعك أو اسمك', value: '' });
    f.appendChild(inp);
    var add = el('button', { class: 'mini on', type: 'button', text: 'حطّ التوقيع' });
    add.addEventListener('click', function () {
      var t = inp.value.trim() || '© كاميرا برو';
      D.layers.push({
        id: ED.nid('w'), type: 'text', name: 'توقيع', visible: true, opacity: 0.62,
        text: t, font: 'Cairo', size: Math.round(D.w * 0.032), color: '#ffffff',
        outline: false, shadow: true, rot: 0, x: D.w * 0.5, y: D.h * 0.94, align: 'center'
      });
      render(); commit(); toast('انحطّ التوقيع تحت');
    });
    f.appendChild(el('div', { class: 'rowline' }, [add]));
    f.appendChild(el('p', { class: 'note', text: 'توقيع نصّي شفاف تحت الصورة. بيمشي كطبقة، فيك تحرّكه أو تشيله.' }));
    return f;
  };

  /* ============ شريط الأدوات ============ */
  var TOOLS = [
    { id: 'adjust', label: 'تعديل', panel: 'تعديل الصورة' },
    { id: 'text', label: 'نص', panel: 'نص' },
    { id: 'draw', label: 'رسم', panel: 'رسم' },
    { id: 'shapes', label: 'أشكال', panel: 'أشكال' },
    { id: 'stickers', label: 'ملصقات', panel: 'ملصقات' },
    { id: 'bg', label: 'خلفية', panel: 'الخلفية' },
    { id: 'crop', label: 'قص', panel: 'قص' },
    { id: 'rotate', label: 'تدوير', panel: 'تدوير ومنظور' },
    { id: 'frame', label: 'إطار', panel: 'إطار وظل' },
    { id: 'size', label: 'مقاس', panel: 'مقاس للسوشال' },
    { id: 'layers', label: 'طبقات', panel: 'الطبقات' },
    { id: 'watermark', label: 'توقيع', panel: 'توقيع / ووترمارك' }
  ];
  var TOOLMODE = null;

  function buildTools() {
    var nav = $('tools');
    nav.innerHTML = '';
    TOOLS.forEach(function (t) {
      var b = el('button', { type: 'button', text: t.label });
      b.addEventListener('click', function () {
        nav.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        openPanel(t);
      });
      nav.appendChild(b);
    });
  }
  function openPanel(t) {
    $('panel').classList.remove('collapsed');
    $('panelTitle').textContent = t.panel;
    var body = $('panelBody');
    body.innerHTML = '';
    TOOLMODE = (t.id === 'draw') ? 'draw' : (t.id === 'bg' ? null : null);
    if (t.id !== 'bg') { D.eraseMode = false; }
    var fn = P[t.id];
    if (fn) body.appendChild(fn());
    if (t.id === 'text' || t.id === 'shapes' || t.id === 'stickers') TOOLMODE = 'move';
  }

  /* ============ لمس الكانفس ============ */
  var drag = null;
  function pt(e) {
    var r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * D.w, y: (e.clientY - r.top) / r.height * D.h };
  }
  function hit(p) {
    for (var i = D.layers.length - 1; i >= 0; i--) {
      var L = D.layers[i];
      if (!L.visible) continue;
      if (L.type === 'text') {
        var size = L.size, wdt = size * Math.max(1, String(L.text || '').length) * 0.55;
        if (Math.abs(p.x - L.x) < wdt / 2 + size * 0.3 && Math.abs(p.y - L.y) < size * 1.4) return L;
      } else if (L.type === 'shape') {
        if (Math.abs(p.x - L.x) < L.w / 2 + 20 && Math.abs(p.y - L.y) < L.h / 2 + 20) return L;
      } else if (L.type === 'sticker' || L.type === 'image') {
        if (Math.abs(p.x - L.x) < 200 && Math.abs(p.y - L.y) < 200) return L;
      }
    }
    return null;
  }

  cv.addEventListener('pointerdown', function (e) {
    cv.setPointerCapture(e.pointerId);
    var p = pt(e);
    if (TOOLMODE === 'draw' || D.eraseMode) {
      var L = D.layers.filter(function (x) { return x.type === 'draw' && x.active; })[0];
      if (!L) {
        L = { id: ED.nid('d'), type: 'draw', name: 'رسم', visible: true, opacity: 1, strokes: [], active: true };
        D.layers.push(L);
      }
      var st = { pts: [p], color: (D.draw && D.draw.color) || '#b4522f', size: (D.draw && D.draw.size) || 18 };
      L.strokes.push(st);
      drag = { kind: 'draw', st: st };
      render();
      return;
    }
    var t = hit(p);
    if (t) { D.sel = t.id; drag = { kind: 'move', L: t, dx: p.x - t.x, dy: p.y - t.y }; }
    else { D.sel = null; drag = { kind: 'none' }; }
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var p = pt(e);
    if (drag.kind === 'draw') { drag.st.pts.push(p); render(); }
    else if (drag.kind === 'move') {
      drag.L.x = p.x - drag.dx; drag.L.y = p.y - drag.dy; render();
    }
  });
  cv.addEventListener('pointerup', function () {
    if (drag && drag.kind === 'draw') {
      D.layers.forEach(function (l) { if (l.type === 'draw') l.active = false; });
      commit();
    } else if (drag && drag.kind === 'move') commit();
    drag = null;
  });
  cv.addEventListener('pointercancel', function () { drag = null; });

  // الممحاة على الصورة نفسها (من لوحة الخلفية)
  cv.addEventListener('pointerdown', function (e) {
    if (!D.eraseMode) return;
    var p = pt(e);
    var st = { pts: [p], size: D.eraseSize || 60 };
    D.erase.push(st);
    drag = { kind: 'erase', st: st };
    render();
  }, true);
  cv.addEventListener('pointermove', function (e) {
    if (drag && drag.kind === 'erase') { drag.st.pts.push(pt(e)); render(); }
  }, true);
  cv.addEventListener('pointerup', function () {
    if (drag && drag.kind === 'erase') commit();
  }, true);

  /* ============ ملفات ============ */
  $('stkFile').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    var url = URL.createObjectURL(f);
    ED.loadImage(url).then(function (im) {
      D.layers.push({ id: ED.nid('i'), type: 'image', name: 'صورة', visible: true, opacity: 1, img: im, x: D.w / 2, y: D.h / 2, scale: 1, rot: 0 });
      render(); commit(); toast('انضافت الصورة');
    });
  });
  $('bgFile').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    ED.loadImage(URL.createObjectURL(f)).then(function (im) {
      D.bg = { type: 'image', img: im }; render(); commit(); toast('انحطّت الخلفية');
    });
  });

  /* ============ الحفظ ============ */
  var fmt = 'image/jpeg';
  $('saveBtn').addEventListener('click', function () {
    $('expDims').textContent = 'الحجم النهائي: ' + D.w + ' × ' + D.h + ' بكسل';
    $('exportDlg').classList.add('open');
    var prev = ED.flatten(Math.min(1, 700 / Math.max(D.w, D.h)));
    $('expPreview').src = prev.toDataURL('image/jpeg', 0.6);
    $('expPreview').hidden = false;
  });
  $('cancelExp').addEventListener('click', function () { $('exportDlg').classList.remove('open'); });
  $('fmtSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    fmt = b.dataset.fmt;
    $('fmtSeg').querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on');
    $('qRow').style.display = fmt === 'image/jpeg' ? 'flex' : 'none';
  });
  $('qRange').addEventListener('input', function () { $('qOut').textContent = $('qRange').value; });

  function exportBlob() {
    return new Promise(function (res) {
      busy(true, 'عم نجهّز الصورة بالدقة الكاملة…');
      setTimeout(function () {
        var c = ED.flatten(1);
        var q = fmt === 'image/jpeg' ? parseFloat($('qRange').value) / 100 : undefined;
        c.toBlob(function (b) { busy(false); res(b); }, fmt, q);
      }, 40);
    });
  }
  $('dlBtn').addEventListener('click', function () {
    exportBlob().then(function (b) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'kamira-pro-' + Date.now() + (fmt === 'image/png' ? '.png' : '.jpg');
      document.body.appendChild(a); a.click(); a.remove();
      toast('نزلت الصورة');
    });
  });
  $('shBtn').addEventListener('click', function () {
    exportBlob().then(function (b) {
      var f = new File([b], 'kamira-pro.jpg', { type: fmt });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: 'كاميرا برو' }).catch(function () {});
      } else toast('المشاركة مش مدعومة هون، استعمل نزّل');
    });
  });

  $('undoBtn').addEventListener('click', ED.undo);
  $('redoBtn').addEventListener('click', ED.redo);
  $('panelClose').addEventListener('click', function () { $('panel').classList.add('collapsed'); TOOLMODE = null; D.eraseMode = false; });
  $('backBtn').addEventListener('click', function () { location.href = 'index.html'; });

  window.addEventListener('resize', function () { ED.fitCanvas(); render(); });

  /* ============ التشغيل ============ */
  function boot() {
    busy(true, 'عم نحمّل الصورة…');
    ED.kvGet('edit').then(function (saved) {
      return ED.kvGet('lastshot').then(function (shot) {
        if (saved && saved.base && (!shot || (saved.t || 0) > (shot.t || 0))) {
          return ED.loadImage(saved.base).then(function (im) {
            var c = ED.canvasOf(im.width, im.height);
            c.getContext('2d').drawImage(im, 0, 0);
            ED.setBaseFromCanvas(c);
            D.adj = saved.adj || D.adj; D.removal = { tol: saved.removal || 0 };
            D.erase = saved.erase || []; D.frame = saved.frame || D.frame; D.blurBg = saved.blurBg || 0;
            var imgs = (saved.images || []).map(function (s) { return s ? ED.loadImage(s) : Promise.resolve(null); });
            return Promise.all(imgs).then(function (loaded) {
              D.layers = (saved.layers || []).map(function (L, i) { L.img = loaded[i] || null; return L; });
              if (saved.bg) {
                if (saved.bg.type === 'image') return ED.loadImage(saved.bg.src).then(function (im2) { D.bg = { type: 'image', img: im2 }; });
                D.bg = saved.bg;
              }
              render(); commit(); toast('رجّعنا شغلك المحفوظ');
            });
          });
        }
        if (shot && shot.data) {
          return ED.loadImage(shot.data).then(function (im) {
            var c = ED.canvasOf(im.width, im.height);
            c.getContext('2d').drawImage(im, 0, 0);
            ED.setBaseFromCanvas(c); render(); commit();
          });
        }
        toast('ما في صورة — ارجع للكاميرا');
      });
    }).then(function () { busy(false); }).catch(function () { busy(false); toast('صار خطأ بالتحميل'); });
  }

  buildTools();
  boot();
})();
