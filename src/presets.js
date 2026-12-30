/*!
 * Turing Lab — 预设：Gray–Scott 参数空间里的几处著名"栖息地"
 * 浏览器与 Node（离线预渲染工具）共用同一份参数表。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TuringPresets = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PRESETS = [
    { id: 'coral', name: '珊瑚', F: 0.0545, k: 0.062, palette: 'abyss',
      note: '经典的珊瑚状迷宫，边界缓慢分叉成枝' },
    { id: 'mitosis', name: '有丝分裂', F: 0.0367, k: 0.0649, palette: 'moss',
      note: '细胞状团块不断分裂、长大' },
    { id: 'maze', name: '迷宫', F: 0.029, k: 0.057, palette: 'amber',
      note: '细密的指纹状条纹' },
    { id: 'worms', name: '蠕虫', F: 0.078, k: 0.061, palette: 'magma',
      note: '快速伸缩的蠕虫状条带' },
    { id: 'solitons', name: '孤子', F: 0.03, k: 0.062, palette: 'neon',
      note: '彼此不融合的孤立斑点' },
    { id: 'holes', name: '空洞', F: 0.039, k: 0.058, palette: 'sundown',
      note: '膜状的孔洞与负斑' },
    { id: 'uskate', name: '飞鱼', F: 0.062, k: 0.0609, palette: 'abyss',
      note: '形似 U 形的游动斑块，合并后随机漂移' },
    { id: 'ravine', name: '沟壑', F: 0.02, k: 0.05, palette: 'amber',
      note: '厚实的脊与洼相间，像被风蚀出的沟壑' }
  ];

  function byId(id) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return PRESETS[i];
    }
    return PRESETS[0];
  }

  return { PRESETS: PRESETS, byId: byId };
});
