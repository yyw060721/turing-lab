/*
 * 离线预渲染：把每个预设跑固定步数，拼成一张 PNG 联系表（contact sheet）。
 * 用途：不打开浏览器也能检查参数是否长成预期的斑图。
 *
 *   node tools/preset-sheet.cjs [输出路径] [步数] [单格边长]
 */
'use strict';

const fs = require('fs');
const path = require('path');

const TS = require('../src/simulation.js');
const PA = require('../src/palettes.js');
const PR = require('../src/presets.js');
const { encodePng } = require('./png.cjs');

const outPath = process.argv[2] || path.join(__dirname, '..', 'preview.png');
const STEPS = Number(process.argv[3] || 3000);
const CELL = Number(process.argv[4] || 180);
const GAP = 6;
const COLS = 4;

const presets = PR.PRESETS;
const rows = Math.ceil(presets.length / COLS);
const sheetW = COLS * CELL + (COLS + 1) * GAP;
const sheetH = rows * CELL + (rows + 1) * GAP;
const sheet = Buffer.alloc(sheetW * sheetH * 3, 10);

presets.forEach((preset, idx) => {
  const sim = TS.createSim({
    width: CELL,
    height: CELL,
    seed: 1000 + idx,
    params: { F: preset.F, k: preset.k }
  });
  sim.reset('dots');
  sim.step(STEPS);

  const palette = PA.byId(preset.palette);
  const lut = PA.buildLut(palette.stops);
  const data = new Uint8ClampedArray(CELL * CELL * 4);
  sim.toImageData(data, lut, palette.vmax);

  const col = idx % COLS;
  const row = Math.floor(idx / COLS);
  const ox = GAP + col * (CELL + GAP);
  const oy = GAP + row * (CELL + GAP);

  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const src = (y * CELL + x) * 4;
      const dst = ((oy + y) * sheetW + (ox + x)) * 3;
      sheet[dst] = data[src];
      sheet[dst + 1] = data[src + 1];
      sheet[dst + 2] = data[src + 2];
    }
  }

  const stats = sim.stats();
  console.log(
    `${String(idx + 1).padStart(2)}. ${preset.name} ` +
    `F=${preset.F} k=${preset.k}  ⟨v⟩=${stats.massV.toFixed(4)}  maxV=${stats.maxV.toFixed(3)}`
  );
});

fs.writeFileSync(outPath, encodePng(sheetW, sheetH, sheet));
console.log('\n已写出 ' + outPath + `  (${sheetW}×${sheetH}, ${STEPS} 步/格, ${CELL}px/格)`);
