/*!
 * Turing Lab — 调色板：把化学浓度 v 映射成颜色
 * 每个调色板由若干等距色标组成，插值后生成 256×3 的查表（LUT）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TuringPalettes = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PALETTES = [
    {
      id: 'abyss',
      name: '深海',
      vmax: 0.36,
      stops: ['#04060e', '#0a2038', '#13566b', '#4fb3a8', '#dff6ee']
    },
    {
      id: 'magma',
      name: '岩浆',
      vmax: 0.34,
      stops: ['#080200', '#330c05', '#7e1f08', '#e0621a', '#ffd79a']
    },
    {
      id: 'moss',
      name: '苔原',
      vmax: 0.36,
      stops: ['#030c07', '#0b2b1b', '#2c6b3c', '#8ecb78', '#efffe0']
    },
    {
      id: 'neon',
      name: '霓虹',
      vmax: 0.33,
      stops: ['#05010e', '#28064e', '#7a1ba0', '#e33ea8', '#ffd8f1']
    },
    {
      id: 'amber',
      name: '琥珀',
      vmax: 0.40,
      stops: ['#0a0700', '#2a1e04', '#7a5a10', '#d9a838', '#fff4cf']
    },
    {
      id: 'sundown',
      name: '日落',
      vmax: 0.34,
      stops: ['#150410', '#5e1230', '#c83b28', '#f2a65a', '#fff1d0']
    },
    {
      id: 'mono',
      name: '灰阶',
      vmax: 0.42,
      stops: ['#05070b', '#242b38', '#6a7a92', '#c3d2e6', '#ffffff']
    }
  ];

  function hexToRgb(hex) {
    var s = hex.replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var num = parseInt(s, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function buildLut(stops) {
    var rgb = stops.map(hexToRgb);
    var lut = new Uint8ClampedArray(256 * 3);
    var segs = rgb.length - 1;

    for (var i = 0; i < 256; i++) {
      var t = (i / 255) * segs;
      var i0 = Math.min(segs - 1, Math.floor(t));
      var f = t - i0;
      /* smoothstep 过渡，避免色带出现硬折角 */
      f = f * f * (3 - 2 * f);
      var c0 = rgb[i0];
      var c1 = rgb[i0 + 1];
      lut[i * 3] = c0[0] + (c1[0] - c0[0]) * f;
      lut[i * 3 + 1] = c0[1] + (c1[1] - c0[1]) * f;
      lut[i * 3 + 2] = c0[2] + (c1[2] - c0[2]) * f;
    }
    return lut;
  }

  function byId(id) {
    for (var i = 0; i < PALETTES.length; i++) {
      if (PALETTES[i].id === id) return PALETTES[i];
    }
    return PALETTES[0];
  }

  return {
    PALETTES: PALETTES,
    buildLut: buildLut,
    hexToRgb: hexToRgb,
    byId: byId
  };
});
