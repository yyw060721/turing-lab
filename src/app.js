/*!
 * Turing Lab — 交互与渲染层
 * 仿真在 src/simulation.js，调色板在 src/palettes.js，这里只负责画布与控件。
 */
/* global TuringSim, TuringPalettes, TuringPresets */
(function () {
  'use strict';

  /* 预设参数集中在 src/presets.js，浏览器与离线预渲染工具共用同一份 */
  var PRESETS = TuringPresets.PRESETS;

  /* 仿真网格长边格点数：按视口大小自动选取，兼顾清晰度与帧率 */
  var MIN_GRID = 400;
  var MAX_GRID = 720;
  var GRID_PER_PIXEL = 2.6;

  var WARM_STEPS = 12;    /* 预热期每帧推进步数 */
  var WARM_FRAMES = 140;  /* 预热持续帧数 */

  var state = {
    sim: null,
    lut: null,
    palette: 'abyss',
    vmax: 0.36,
    speed: 2,
    paused: false,
    warm: 0,
    presetId: 'coral'
  };

  var perf = { frames: 0, fps: 0, tick: 0, steps: 0 };

  var view = document.getElementById('view');
  var stage = document.getElementById('stage');
  var ctx = view.getContext('2d', { alpha: false });
  var statsEl = document.getElementById('stats');

  var off = document.createElement('canvas');
  var offCtx = off.getContext('2d');
  var imgData = null;

  var $ = function (id) { return document.getElementById(id); };

  /* ============================ 仿真生命周期 ============================ */

  function targetGridSize() {
    var rect = stage.getBoundingClientRect();
    var longSide = Math.max(rect.width, rect.height);
    var quality = Math.round(longSide / GRID_PER_PIXEL);
    quality = Math.min(MAX_GRID, Math.max(MIN_GRID, quality));

    var aspect = Math.max(0.25, rect.width / Math.max(1, rect.height));
    var w, h;
    if (aspect >= 1) {
      w = quality;
      h = Math.max(64, Math.round(quality / aspect));
    } else {
      h = quality;
      w = Math.max(64, Math.round(quality * aspect));
    }

    /* 竖屏时短边容易太粗，补足到至少 220 格（同时限制总格点数） */
    var MIN_SHORT = 220;
    var MAX_CELLS = 320000;
    var shortSide = Math.min(w, h);
    if (shortSide < MIN_SHORT) {
      var k = MIN_SHORT / shortSide;
      w = Math.round(w * k);
      h = Math.round(h * k);
      if (w * h > MAX_CELLS) {
        var s = Math.sqrt(MAX_CELLS / (w * h));
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
    }

    return { w: Math.max(64, w), h: Math.max(64, h) };
  }

  function buildSim(w, h) {
    var prev = state.sim;
    var sim = TuringSim.createSim({
      width: w,
      height: h,
      seed: (Math.random() * 1e9) | 0,
      params: {
        F: prev ? prev.params.F : PRESETS[0].F,
        k: prev ? prev.params.k : PRESETS[0].k
      }
    });
    sim.reset('dots');

    off.width = w;
    off.height = h;
    imgData = offCtx.createImageData(w, h);
    state.sim = sim;

    /* 起步先同步推进一小段，避免打开页面时只有几颗种子 */
    sim.step(120);
    state.warm = WARM_FRAMES;
    return sim;
  }

  function syncCanvasSize() {
    var rect = stage.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    view.width = Math.max(1, Math.round(rect.width * dpr));
    view.height = Math.max(1, Math.round(rect.height * dpr));
  }

  var resizeTimer = null;

  function onResize() {
    syncCanvasSize();
    var size = targetGridSize();
    var sim = state.sim;
    var changed = !sim ||
      Math.abs(size.w - sim.width) > Math.max(8, sim.width * 0.12) ||
      Math.abs(size.h - sim.height) > Math.max(8, sim.height * 0.12);
    if (changed) buildSim(size.w, size.h);
  }

  /* ============================ 渲染 ============================ */

  function blit() {
    offCtx.putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, view.width, view.height);
  }

  function loop(now) {
    requestAnimationFrame(loop);

    var steps = 0;
    if (!state.paused) {
      steps = state.warm > 0 ? WARM_STEPS : state.speed;
      state.sim.step(steps);
      perf.steps += steps;
      if (state.warm > 0) state.warm--;
    }

    state.sim.toImageData(imgData.data, state.lut, state.vmax);
    blit();

    perf.frames++;
    if (perf.tick === 0) perf.tick = now;
    if (now - perf.tick >= 500) {
      perf.fps = Math.round((perf.frames * 1000) / (now - perf.tick));
      perf.frames = 0;
      perf.tick = now;
      updateStats();
    }
  }

  function formatSteps(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    return String(n);
  }

  function updateStats() {
    var s = state.sim.stats();
    statsEl.innerHTML =
      '<span>' + state.sim.width + '×' + state.sim.height + '</span>' +
      '<span>' + perf.fps + ' fps</span>' +
      '<span>步数 ' + formatSteps(perf.steps) + '</span>' +
      '<span>⟨v⟩ ' + s.massV.toFixed(4) + '</span>';
  }

  /* ============================ 播种与画笔 ============================ */

  function toSim(ev) {
    var rect = view.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * state.sim.width,
      y: ((ev.clientY - rect.top) / rect.height) * state.sim.height
    };
  }

  function brushRadius() {
    return Math.max(2, state.sim.width * 0.014);
  }

  function stroke(from, to, erase) {
    var r = brushRadius();
    var dx = to.x - from.x;
    var dy = to.y - from.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var n = Math.min(64, Math.max(1, Math.ceil(dist / (r * 0.5))));
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      state.sim.paint(from.x + dx * t, from.y + dy * t, r, erase ? -1 : 1);
    }
  }

  var pointer = { down: false, erase: false, last: null };

  view.addEventListener('pointerdown', function (ev) {
    if (ev.button !== 0 && ev.button !== 2) return;
    ev.preventDefault();
    pointer.down = true;
    pointer.erase = ev.button === 2 || ev.shiftKey;
    pointer.last = toSim(ev);
    stroke(pointer.last, pointer.last, pointer.erase);
    try { view.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
  });

  view.addEventListener('pointermove', function (ev) {
    if (!pointer.down) return;
    var p = toSim(ev);
    stroke(pointer.last, p, pointer.erase);
    pointer.last = p;
  });

  function endStroke() {
    pointer.down = false;
    pointer.last = null;
  }

  view.addEventListener('pointerup', endStroke);
  view.addEventListener('pointercancel', endStroke);
  view.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

  /* ============================ 控件 ============================ */

  function buildChips() {
    var host = $('presets');
    PRESETS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p.name;
      b.dataset.id = p.id;
      b.addEventListener('click', function () { applyPreset(p.id); });
      host.appendChild(b);
    });
  }

  function highlightChip(id) {
    var chips = document.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('on', chips[i].dataset.id === id);
    }
  }

  function buildSwatches() {
    var host = $('swatches');
    TuringPalettes.PALETTES.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.dataset.id = p.id;
      b.title = p.name;
      b.setAttribute('aria-label', '配色：' + p.name);
      b.style.background = 'linear-gradient(135deg, ' + p.stops.join(', ') + ')';
      b.addEventListener('click', function () { setPalette(p.id); });
      host.appendChild(b);
    });
  }

  function setPalette(id) {
    var p = TuringPalettes.byId(id);
    state.palette = p.id;
    state.lut = TuringPalettes.buildLut(p.stops);
    state.vmax = p.vmax;
    $('rngC').value = String(p.vmax);
    $('valC').value = p.vmax.toFixed(2);

    var dots = document.querySelectorAll('.swatch');
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('on', dots[i].dataset.id === p.id);
    }
  }

  function syncSliders() {
    $('rngF').value = String(state.sim.params.F);
    $('valF').value = state.sim.params.F.toFixed(4);
    $('rngK').value = String(state.sim.params.k);
    $('valK').value = state.sim.params.k.toFixed(4);
    $('meta').textContent =
      'F = ' + state.sim.params.F.toFixed(4) + ' · k = ' + state.sim.params.k.toFixed(4);
  }

  function applyPreset(id) {
    var p = null;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) p = PRESETS[i];
    if (!p) return;

    state.presetId = id;
    state.sim.params.F = p.F;
    state.sim.params.k = p.k;
    state.sim.reset('dots');
    state.sim.step(80);
    state.warm = WARM_FRAMES;
    perf.steps = 0;

    if (p.palette) setPalette(p.palette);
    syncSliders();
    highlightChip(id);
    setPaused(false);
  }

  function seedAgain() {
    var size = { w: state.sim.width, h: state.sim.height };
    var F = state.sim.params.F;
    var k = state.sim.params.k;
    buildSim(size.w, size.h);
    state.sim.params.F = F;
    state.sim.params.k = k;
    state.sim.reset('dots');
    state.sim.step(80);
    state.warm = WARM_FRAMES;
    perf.steps = 0;
  }

  function setPaused(v) {
    state.paused = v;
    $('btnPause').textContent = v ? '继续' : '暂停';
    $('btnPause').classList.toggle('on', v);
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
  }

  function stamp() {
    return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  }

  function savePng() {
    view.toBlob(function (blob) {
      if (blob) downloadBlob(blob, 'turing-' + stamp() + '.png');
    }, 'image/png');
  }

  /* ---------------- 录制：canvas.captureStream + MediaRecorder，无第三方依赖 ---------------- */

  var recorder = null;
  var recordTimer = null;

  function pickMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < list.length; i++) {
      if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function stopRecord() {
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }

  function toggleRecord() {
    var btn = $('btnRecord');
    if (recorder) {
      stopRecord();
      return;
    }

    var unsupported = function () {
      btn.textContent = '不支持录制';
      setTimeout(function () { btn.textContent = '录 6 秒'; }, 2000);
    };

    if (!window.MediaRecorder || !view.captureStream) {
      unsupported();
      return;
    }

    var stream = view.captureStream(30);
    var mime = pickMime();
    var chunks = [];

    try {
      recorder = new MediaRecorder(stream, mime ? {
        mimeType: mime,
        videoBitsPerSecond: 12000000
      } : undefined);
    } catch (e) {
      recorder = null;
      unsupported();
      return;
    }

    recorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size) chunks.push(ev.data);
    };

    recorder.onstop = function () {
      var blob = new Blob(chunks, { type: 'video/webm' });
      if (blob.size) downloadBlob(blob, 'turing-' + stamp() + '.webm');
      stream.getTracks().forEach(function (t) { t.stop(); });
      recorder = null;
      btn.textContent = '录 6 秒';
      btn.classList.remove('on');
    };

    recorder.start();
    btn.classList.add('on');

    var left = 6;
    btn.textContent = '录制中 ' + left + 's';
    recordTimer = setInterval(function () {
      left--;
      if (left <= 0) {
        stopRecord();
        return;
      }
      btn.textContent = '录制中 ' + left + 's';
    }, 1000);
  }

  /* 在当前参数附近小步随机游走：保持斑图"活着"，但形态不断漂移 */
  function jitterParams() {
    var p = state.sim.params;
    p.F = Math.min(0.095, Math.max(0.008, p.F + (Math.random() - 0.5) * 0.008));
    p.k = Math.min(0.072, Math.max(0.032, p.k + (Math.random() - 0.5) * 0.004));
    state.sim.reset('dots');
    state.sim.step(80);
    state.warm = WARM_FRAMES;
    perf.steps = 0;
    syncSliders();
    highlightChip(null);
    setPaused(false);
  }

  function toggleHud(show) {
    var hud = $('hud');
    var visible = show === undefined ? hud.classList.contains('hidden') : show;
    hud.classList.toggle('hidden', !visible);
    $('showHud').hidden = visible;
  }

  /* ============================ 事件绑定 ============================ */

  function bindControls() {
    $('rngF').addEventListener('input', function (ev) {
      state.sim.params.F = parseFloat(ev.target.value);
      $('valF').value = state.sim.params.F.toFixed(4);
      $('meta').textContent =
        'F = ' + state.sim.params.F.toFixed(4) + ' · k = ' + state.sim.params.k.toFixed(4);
    });

    $('rngK').addEventListener('input', function (ev) {
      state.sim.params.k = parseFloat(ev.target.value);
      $('valK').value = state.sim.params.k.toFixed(4);
      $('meta').textContent =
        'F = ' + state.sim.params.F.toFixed(4) + ' · k = ' + state.sim.params.k.toFixed(4);
    });

    $('rngC').addEventListener('input', function (ev) {
      state.vmax = parseFloat(ev.target.value);
      $('valC').value = state.vmax.toFixed(2);
    });

    $('speedSeg').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-speed]');
      if (!btn) return;
      state.speed = parseInt(btn.dataset.speed, 10);
      var btns = $('speedSeg').querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i] === btn);
    });

    $('btnPause').addEventListener('click', function () { setPaused(!state.paused); });

    $('btnReset').addEventListener('click', function () {
      state.sim.reset('dots');
      state.sim.step(80);
      state.warm = WARM_FRAMES;
      perf.steps = 0;
      setPaused(false);
    });

    $('btnSeed').addEventListener('click', function () {
      seedAgain();
      setPaused(false);
    });

    $('btnJitter').addEventListener('click', jitterParams);
    $('btnRecord').addEventListener('click', toggleRecord);
    $('btnSave').addEventListener('click', savePng);
    $('btnHide').addEventListener('click', function () { toggleHud(false); });
    $('showHud').addEventListener('click', function () { toggleHud(true); });

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (ev.code === 'Space') {
        ev.preventDefault();
        setPaused(!state.paused);
      } else if (ev.key === 'r' || ev.key === 'R') {
        $('btnReset').click();
      } else if (ev.key === 'h' || ev.key === 'H') {
        toggleHud();
      } else if (ev.key === 's' || ev.key === 'S') {
        savePng();
      }
    });

    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(onResize, 200);
    });
  }

  /* ============================ 启动 ============================ */

  function init() {
    buildChips();
    buildSwatches();
    setPalette(PRESETS[0].palette);
    bindControls();

    syncCanvasSize();
    var size = targetGridSize();
    buildSim(size.w, size.h);

    state.sim.params.F = PRESETS[0].F;
    state.sim.params.k = PRESETS[0].k;
    syncSliders();
    highlightChip(PRESETS[0].id);

    updateStats();
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
