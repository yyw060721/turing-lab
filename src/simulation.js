/*!
 * Turing Lab — Gray–Scott 反应扩散求解器（零依赖，纯 JS）
 *
 * 两个耦合的反应扩散方程：
 *   ∂u/∂t = Du·∇²u − u·v² + F·(1 − u)
 *   ∂v/∂t = Dv·∇²v + u·v² − (F + k)·v
 *
 * 数值方案：
 *   · 9 点各向同性拉普拉斯模板（正交 0.2、对角 0.05、中心 −1，权重和为 0）
 *   · 环形（周期）边界，图案无缝可平铺
 *   · 双缓冲显式欧拉推进，避免原地更新引入的方向偏置
 *
 * 同时支持浏览器 <script>（全局 TuringSim）与 Node require。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TuringSim = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* 经典 Gray-Scott 参数（Karl Sims 方案）：F / k 控制斑图形态，
     dA / dB 是相对扩散系数，dt 为时间步长 */
  var DEFAULTS = {
    F: 0.0545,
    k: 0.062,
    dA: 1.0,
    dB: 0.5,
    dt: 1.0
  };

  /* 可复现的伪随机数发生器（mulberry32） */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createSim(opts) {
    opts = opts || {};

    var width = Math.max(8, (opts.width | 0) || 256);
    var height = Math.max(8, (opts.height | 0) || 256);
    var seed = opts.seed === undefined ? 20261230 : (opts.seed | 0);
    var rng = mulberry32(seed);

    var n = width * height;
    var u = new Float32Array(n);
    var v = new Float32Array(n);
    var uNext = new Float32Array(n);
    var vNext = new Float32Array(n);

    /* 参数既可放在 opts.params 里，也可直接平铺在 opts 上 */
    var p = opts.params || opts;
    var params = {
      F: p.F === undefined ? DEFAULTS.F : p.F,
      k: p.k === undefined ? DEFAULTS.k : p.k,
      dA: p.dA === undefined ? DEFAULTS.dA : p.dA,
      dB: p.dB === undefined ? DEFAULTS.dB : p.dB,
      dt: p.dt === undefined ? DEFAULTS.dt : p.dt
    };

    var totalSteps = 0;

    /* ------------------------- 播种 ------------------------- */

    function paint(cx, cy, radius, value) {
      if (radius <= 0) return;
      var x0 = Math.floor(cx - radius) - 1;
      var x1 = Math.ceil(cx + radius) + 1;
      var y0 = Math.floor(cy - radius) - 1;
      var y1 = Math.ceil(cy + radius) + 1;

      for (var yy = y0; yy <= y1; yy++) {
        var py = ((yy % height) + height) % height;
        for (var xx = x0; xx <= x1; xx++) {
          var dx = xx - cx;
          var dy = yy - cy;
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d > radius) continue;

          var px = ((xx % width) + width) % width;
          var i = py * width + px;

          /* 软边：边缘处权重平滑衰减到 0 */
          var w = 1 - d / radius;
          w = w * w * (3 - 2 * w);

          if (value > 0) {
            if (v[i] < w) v[i] = w;
            if (u[i] > 1 - w) u[i] = 1 - w;
          } else {
            v[i] = v[i] * (1 - w);
            if (u[i] < w) u[i] = w;
          }
        }
      }
    }

    function reset(mode, resetOpts) {
      mode = mode || 'dots';
      resetOpts = resetOpts || {};
      u.fill(1);
      v.fill(0);

      var minDim = Math.min(width, height);

      if (mode === 'dots') {
        /* 种子数量随网格面积缩放，让不同分辨率的画布看起来密度一致 */
        var count = resetOpts.count ||
          Math.max(10, Math.min(90, Math.round((width * height) / 2600)));
        for (var i = 0; i < count; i++) {
          var cx = width * (0.05 + 0.9 * rng());
          var cy = height * (0.05 + 0.9 * rng());
          var r = minDim * (0.012 + 0.03 * rng());
          paint(cx, cy, r, 1);
        }
      } else if (mode === 'center') {
        paint(width / 2, height / 2, minDim * 0.06, 1);
      } else if (mode === 'triple') {
        for (var j = 0; j < 3; j++) {
          var ang = (j / 3) * Math.PI * 2 - Math.PI / 2;
          paint(
            width / 2 + Math.cos(ang) * minDim * 0.22,
            height / 2 + Math.sin(ang) * minDim * 0.22,
            minDim * 0.045,
            1
          );
        }
      } else if (mode === 'band') {
        var bandH = Math.max(2, Math.round(height * 0.08));
        var startY = Math.round((height - bandH) / 2);
        for (var y = startY; y < startY + bandH; y++) {
          for (var x = 0; x < width; x++) {
            var idx = y * width + x;
            v[idx] = 1;
            u[idx] = 0;
          }
        }
      }
      /* mode === 'clean' 时保持 u=1, v=0 的均匀稳态 */
      totalSteps = 0;
    }

    /* ------------------------- 推进 ------------------------- */

    function stepOnce() {
      var F = params.F;
      var K = params.k;
      var dA = params.dA;
      var dB = params.dB;
      var dt = params.dt;
      var w = width;
      var h = height;

      for (var y = 0; y < h; y++) {
        var yPrev = (y === 0 ? h - 1 : y - 1) * w;
        var yRow = y * w;
        var yNext = (y === h - 1 ? 0 : y + 1) * w;

        for (var x = 0; x < w; x++) {
          var xPrev = x === 0 ? w - 1 : x - 1;
          var xNext = x === w - 1 ? 0 : x + 1;

          var i = yRow + x;
          var c = u[i];
          var d = v[i];

          /* 9 点拉普拉斯：正交邻域 0.2，对角邻域 0.05 */
          var lapU =
            0.2 * (u[yRow + xPrev] + u[yRow + xNext] + u[yPrev + x] + u[yNext + x]) +
            0.05 * (u[yPrev + xPrev] + u[yPrev + xNext] + u[yNext + xPrev] + u[yNext + xNext]) -
            c;
          var lapV =
            0.2 * (v[yRow + xPrev] + v[yRow + xNext] + v[yPrev + x] + v[yNext + x]) +
            0.05 * (v[yPrev + xPrev] + v[yPrev + xNext] + v[yNext + xPrev] + v[yNext + xNext]) -
            d;

          var uvv = c * d * d; /* 自催化项 u·v² */

          var nu = c + (dA * lapU - uvv + F * (1 - c)) * dt;
          var nv = d + (dB * lapV + uvv - (F + K) * d) * dt;

          uNext[i] = nu < 0 ? 0 : nu > 1 ? 1 : nu;
          vNext[i] = nv < 0 ? 0 : nv > 1 ? 1 : nv;
        }
      }

      /* 交换缓冲 */
      var tmpU = u;
      u = uNext;
      uNext = tmpU;
      var tmpV = v;
      v = vNext;
      vNext = tmpV;
      totalSteps++;
    }

    function step(count) {
      var c = count === undefined ? 1 : count | 0;
      for (var i = 0; i < c; i++) stepOnce();
      api.u = u;
      api.v = v;
      return totalSteps;
    }

    /* ------------------------- 统计与导出 ------------------------- */

    function stats() {
      var sumU = 0;
      var sumV = 0;
      var maxV = 0;
      var minU = 1;
      for (var i = 0; i < n; i++) {
        sumU += u[i];
        sumV += v[i];
        if (v[i] > maxV) maxV = v[i];
        if (u[i] < minU) minU = u[i];
      }
      return {
        massU: sumU / n,
        massV: sumV / n,
        maxV: maxV,
        minU: minU,
        steps: totalSteps
      };
    }

    /*
     * 把 v 场映射到 RGBA。vmax 是色阶上限（约 0.15~0.6），
     * lut 为 256×3 的调色板查表。
     */
    function toImageData(data, lut, vmax) {
      var limit = vmax || 0.35;
      var scale = 255 / limit;
      for (var i = 0, p = 0; i < n; i++, p += 4) {
        var t = v[i] * scale;
        if (t < 0) t = 0;
        else if (t > 255) t = 255;
        var j = t | 0;
        var k3 = j * 3;
        data[p] = lut[k3];
        data[p + 1] = lut[k3 + 1];
        data[p + 2] = lut[k3 + 2];
        data[p + 3] = 255;
      }
      return data;
    }

    function sample(x, y) {
      var px = ((x | 0) % width + width) % width;
      var py = ((y | 0) % height + height) % height;
      var i = py * width + px;
      return { u: u[i], v: v[i] };
    }

    var api = {
      width: width,
      height: height,
      params: params,
      u: u,
      v: v,
      reset: reset,
      step: step,
      paint: paint,
      stats: stats,
      toImageData: toImageData,
      sample: sample,
      getSteps: function () {
        return totalSteps;
      },
      setParam: function (name, value) {
        if (params[name] === undefined) return false;
        params[name] = value;
        return true;
      }
    };

    return api;
  }

  return {
    createSim: createSim,
    mulberry32: mulberry32,
    DEFAULTS: DEFAULTS
  };
});
