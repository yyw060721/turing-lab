/*
 * Turing Lab 数值核单元测试（零依赖，Node 直接运行）
 *   node test/simulation.test.cjs
 */
'use strict';

const TS = require('../src/simulation.js');
const PA = require('../src/palettes.js');

let pass = 0;
let fail = 0;

function ok(name) {
  pass++;
  console.log('  ✓ ' + name);
}

function bad(name, detail) {
  fail++;
  console.log('  ✗ ' + name + (detail ? '  → ' + detail : ''));
}

function check(name, fn) {
  try {
    fn();
    ok(name);
  } catch (e) {
    bad(name, e.message);
  }
}

function close(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= tol)) {
    throw new Error((msg || '') + ' 期望 ' + b + '，实得 ' + a);
  }
}

/* ------------------------- 1. 拉普拉斯模板 ------------------------- */

console.log('\n[1] 9 点拉普拉斯模板');

check('常数场拉普拉斯为 0（权重和为 0）', () => {
  const sim = TS.createSim({ width: 24, height: 24, params: { F: 0, k: 0, dA: 1, dB: 0, dt: 1 } });
  sim.u.fill(0.5);
  sim.v.fill(0);
  const before = Float32Array.from(sim.u);
  sim.step(1);
  for (let i = 0; i < before.length; i++) {
    close(sim.u[i], before[i], 1e-6, '第 ' + i + ' 个格点');
  }
});

check('平面波的本征响应 = (0.6·cos k − 0.6)·u', () => {
  const W = 64, H = 64, m = 5;
  const k = (2 * Math.PI * m) / W;
  const sim = TS.createSim({ width: W, height: H, params: { F: 0, k: 0, dA: 1, dB: 0, dt: 1 } });
  const before = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const val = 0.5 + 0.4 * Math.cos(k * x);
      before[y * W + x] = val;
      sim.u[y * W + x] = val;
    }
  }
  sim.v.fill(0);
  sim.step(1);
  const amp = 0.6 * Math.cos(k) - 0.6;
  for (let x = 0; x < W; x++) {
    const expected = before[x] + amp * 0.4 * Math.cos(k * x);
    close(sim.u[x], expected, 1e-5, 'x=' + x);
  }
});

check('环形边界：左右/上下边缘与内部同样平滑', () => {
  const W = 32, H = 32;
  const sim = TS.createSim({ width: W, height: H, params: { F: 0, k: 0, dA: 1, dB: 0, dt: 1 } });
  /* 只把左上角的格子置 1，其余为 0 */
  sim.u.fill(0);
  sim.v.fill(0);
  sim.u[0] = 1;
  sim.step(1);
  /* 周期边界下，四个"对角"格子都应收到 0.05 的贡献 */
  close(sim.u[(H - 1) * W + (W - 1)], 0.05, 1e-6, '右下角');
  close(sim.u[1], 0.2, 1e-6, '右侧');
  close(sim.u[W], 0.2, 1e-6, '下方');
});

/* ------------------------- 2. 求解器行为 ------------------------- */

console.log('\n[2] 求解器行为');

check('u=1, v=0 是稳定的均匀稳态', () => {
  const sim = TS.createSim({ width: 32, height: 32, seed: 7 });
  sim.reset('clean');
  sim.step(50);
  const s = sim.stats();
  close(s.maxV, 0, 1e-9, 'maxV');
  close(s.minU, 1, 1e-6, 'minU');
});

check('相同种子 → 逐位相同的演化', () => {
  const a = TS.createSim({ width: 40, height: 30, seed: 99 });
  const b = TS.createSim({ width: 40, height: 30, seed: 99 });
  a.reset('dots');
  b.reset('dots');
  a.step(80);
  b.step(80);
  for (let i = 0; i < a.u.length; i++) {
    if (a.u[i] !== b.u[i] || a.v[i] !== b.v[i]) {
      throw new Error('第 ' + i + ' 个格点不一致');
    }
  }
});

check('长时间演化不发散、不越界 [0,1]', () => {
  const sim = TS.createSim({ width: 48, height: 48, seed: 3 });
  sim.reset('dots');
  for (let t = 0; t < 4; t++) {
    sim.step(250);
    for (let i = 0; i < sim.u.length; i++) {
      const u = sim.u[i], v = sim.v[i];
      if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error('出现 NaN/Inf');
      if (u < 0 || u > 1 || v < 0 || v > 1) throw new Error('越界：u=' + u + ' v=' + v);
    }
  }
});

check('极端参数仍被夹在 [0,1]，不产生 NaN', () => {
  const sim = TS.createSim({
    width: 32,
    height: 32,
    seed: 5,
    params: { F: 0.5, k: 0.5, dA: 1.0, dB: 0.5, dt: 1.0 }
  });
  sim.reset('dots');
  sim.step(200);
  for (let i = 0; i < sim.u.length; i++) {
    if (!Number.isFinite(sim.u[i]) || !Number.isFinite(sim.v[i])) throw new Error('出现 NaN/Inf');
    if (sim.u[i] < 0 || sim.u[i] > 1) throw new Error('u 越界');
    if (sim.v[i] < 0 || sim.v[i] > 1) throw new Error('v 越界');
  }
});

/* ------------------------- 3. 斑图确实形成 ------------------------- */

console.log('\n[3] 斑图形成');

check('珊瑚参数下出现非均匀斑图（方差显著）', () => {
  const sim = TS.createSim({ width: 96, height: 96, seed: 11 });
  sim.params.F = 0.0545;
  sim.params.k = 0.062;
  sim.reset('center');
  sim.step(3000);
  const s = sim.stats();
  if (!(s.maxV > 0.15)) throw new Error('v 峰值过低：' + s.maxV);
  if (!(s.massV > 0.01)) throw new Error('v 总量过低：' + s.massV);
  if (!(s.minU < 0.97)) throw new Error('u 未被消耗，可能没有反应');
});

check('k 偏离稳定区时斑图消失（对照组）', () => {
  const sim = TS.createSim({ width: 96, height: 96, seed: 11 });
  sim.params.F = 0.0545;
  sim.params.k = 0.075; /* 超出斑图区，应熄灭 */
  sim.reset('center');
  sim.step(3000);
  const s = sim.stats();
  if (!(s.maxV < 0.1)) throw new Error('对照组仍有明显斑图：maxV=' + s.maxV);
});

/* ------------------------- 4. 画笔与采样 ------------------------- */

console.log('\n[4] 画笔与采样');

check('画笔在指定半径内播种，半径外不受影响', () => {
  const sim = TS.createSim({ width: 64, height: 64, seed: 1 });
  sim.reset('clean');
  sim.paint(32, 32, 8, 1);
  const inside = sim.sample(32, 32);
  const outside = sim.sample(32 + 12, 32);
  if (!(inside.v > 0.9)) throw new Error('圆心未被播种：' + inside.v);
  if (outside.v !== 0) throw new Error('半径外被误改：' + outside.v);
});

check('擦除把 v 清零、u 复原', () => {
  const sim = TS.createSim({ width: 64, height: 64, seed: 1 });
  sim.reset('clean');
  sim.paint(20, 20, 6, 1);
  sim.paint(20, 20, 6, -1);
  const s = sim.sample(20, 20);
  if (s.v > 1e-6) throw new Error('v 未清除：' + s.v);
  if (s.u < 0.999) throw new Error('u 未复原：' + s.u);
});

check('画笔跨越边界时环绕填充', () => {
  const sim = TS.createSim({ width: 64, height: 64, seed: 1 });
  sim.reset('clean');
  sim.paint(1, 32, 6, 1);
  const wrapped = sim.sample(sim.width - 3, 32);
  /* 距圆心 4 格、半径 6：软边权重约 0.26 */
  if (!(wrapped.v > 0.15)) throw new Error('未环绕：v=' + wrapped.v);
});

check('采样索引自动取模', () => {
  const sim = TS.createSim({ width: 16, height: 16, seed: 1 });
  sim.reset('clean');
  sim.paint(0, 0, 3, 1);
  const a = sim.sample(0, 0);
  const b = sim.sample(16, 16);
  if (a.v !== b.v) throw new Error('取模结果不一致');
});

/* ------------------------- 5. 调色板与导出 ------------------------- */

console.log('\n[5] 调色板与导出');

check('LUT 尺寸为 256×3，端点等于色标', () => {
  const p = PA.byId('abyss');
  const lut = PA.buildLut(p.stops);
  if (lut.length !== 768) throw new Error('长度错误：' + lut.length);
  const first = PA.hexToRgb(p.stops[0]);
  const last = PA.hexToRgb(p.stops[p.stops.length - 1]);
  close(lut[0], first[0], 1, '首色 R');
  close(lut[1], first[1], 1, '首色 G');
  close(lut[765], last[0], 1, '末色 R');
  close(lut[766], last[1], 1, '末色 G');
});

check('所有调色板均合法', () => {
  PA.PALETTES.forEach((p) => {
    if (p.stops.length < 2) throw new Error(p.id + ' 色标不足');
    p.stops.forEach((s) => {
      if (!/^#[0-9a-f]{6}$/i.test(s)) throw new Error(p.id + ' 色标格式错误：' + s);
    });
    const lut = PA.buildLut(p.stops);
    for (let i = 0; i < 768; i++) {
      if (!(lut[i] >= 0 && lut[i] <= 255)) throw new Error(p.id + ' LUT 越界');
    }
  });
});

check('v=0 映到首色，v≥vmax 映到末色，alpha 恒为 255', () => {
  const p = PA.byId('magma');
  const lut = PA.buildLut(p.stops);
  const sim = TS.createSim({ width: 8, height: 8, seed: 1 });
  sim.reset('clean');
  sim.v[0] = 0;
  sim.v[1] = 1;
  const data = new Uint8ClampedArray(8 * 8 * 4);
  sim.toImageData(data, lut, 0.35);
  close(data[0], PA.hexToRgb(p.stops[0])[0], 1, 'v=0');
  close(data[4], PA.hexToRgb(p.stops[p.stops.length - 1])[0], 1, 'v=1');
  close(data[3], 255, 0, 'alpha');
  close(data[7], 255, 0, 'alpha');
});

/* ------------------------- 6. 性能基线 ------------------------- */

console.log('\n[6] 性能基线（用于设定默认分辨率）');

const bm = TS.createSim({ width: 480, height: 270, seed: 2 });
bm.reset('dots');
const t0 = process.hrtime.bigint();
bm.step(60);
const t1 = process.hrtime.bigint();
const ms = Number(t1 - t0) / 1e6 / 60;
console.log('    480×270 单步平均 ' + ms.toFixed(2) + ' ms（Node，' + (60 / ms * 1000).toFixed(0) + ' 步/秒）');
if (ms > 12) {
  bad('单步耗时', '过慢：' + ms.toFixed(2) + ' ms');
} else {
  ok('480×270 单步 < 12 ms');
}

console.log('\n----------------------------------------');
console.log(pass + ' 通过, ' + fail + ' 失败');
if (fail > 0) process.exit(1);
console.log('全部测试通过 ✅');
