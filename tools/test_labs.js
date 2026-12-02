#!/usr/bin/env node
/* Checks the arithmetic behind every lab against the numbers printed in the chapters.
   Usage: node tools/test_labs.js */
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'assets', 'js', 'hw-core.js'));
let pass = 0, fail = 0;
function ok(name, cond, detail) { if (cond) pass++; else { fail++; console.error('FAIL', name, detail === undefined ? '' : detail); } }
function near(name, v, want, tol) { ok(name, Math.abs(v - want) <= tol, `got ${v}, want ${want} ± ${tol}`); }

// Ch 3 — full adder
for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
  const r = C.fullAdder(a, b, c); ok(`full adder ${a}${b}${c}`, r.s + 2 * r.co === a + b + c);
}
// Pathway Step 3 — binary numbers and the ripple-carry adder
ok('signed 0xFF = -1', C.signedOf(255, 8) === -1);
ok('signed 0x80 = -128', C.signedOf(128, 8) === -128);
ok('code of -3 in 8 bits = 253', C.codeOf(-3, 8) === 253);
{ const r = C.addBits(127, 1, 8); ok('127 + 1 wraps to -128 (signed overflow)', r.sum === 128 && r.signed === -128 && r.signedOverflow && !r.unsignedOverflow); }
{ const r = C.addBits(200, 100, 8); ok('200 + 100 = 44 with carry out (unsigned overflow)', r.sum === 44 && r.carryOut === 1 && r.unsignedOverflow); }
{ const r = C.addBits(6, 7, 4); ok('6 + 7 = 13 in 4 bits', r.sum === 13 && r.carryOut === 0); }
{ const r = C.addBits(C.codeOf(-5, 8), C.codeOf(3, 8), 8); ok('-5 + 3 = -2 with the same adder', r.signed === -2 && !r.signedOverflow); }
for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) { const r = C.addBits(a, b, 4); ok(`4-bit add ${a}+${b}`, r.sum + 16 * r.carryOut === a + b); }
// Pathway Steps 2 and 4 — the dot product the Big Picture and the tick lab use: [2,1,3,1]·[1,2,3,1] = 14
ok('MAC trace 0,2,4,13,14', JSON.stringify(C.macTrace([2, 1, 3, 1], [1, 2, 3, 1])) === '[0,2,4,13,14]');
// Ch 4 — pipelining (4 ns logic, 0.08 ns overhead)
near('pipeline 1 stage period', C.pipeline(4, 1, 0.08, 32).period, 4.08, 1e-9);
near('pipeline 16 stage period', C.pipeline(4, 16, 0.08, 32).period, 0.33, 1e-9);
near('pipeline 16 stage f_max', C.pipeline(4, 16, 0.08, 32).fmax, 3030, 1);
// Ch 7 — gate models (cell-array estimate quoted in the chapter)
near('INT8 multiplier GE', C.mulGE(8, 'stdcell'), 384, 1);
near('INT8 MAC GE, K=1024', C.macGE(8, 1024, 'stdcell').total, 670, 1);
near('INT4 MAC GE, K=1024', C.macGE(4, 1024, 'stdcell').total, 283, 1);
near('INT8->INT4 multiplier ratio', C.mulGE(8, 'stdcell') / C.mulGE(4, 'stdcell'), 4.50, 0.01);
near('INT8->INT4 MAC ratio', C.macGE(8, 1024).total / C.macGE(4, 1024).total, 2.37, 0.01);
near('Yosys 2-input multiplier fit, n=16 (fit vs measured 3636)', C.mulGE(16, 'yosys'), 3636, 60);
near('Nangate multiplier fit, n=16', C.mulGE(16, 'nangate'), 2315, 40);
near('4K INT8 MACs at 7 nm (mm²)', C.geToMm2(4096 * 670, 'n7'), 0.16, 0.01);
// Ch 8 — SRAM area at 5 nm, 60 % efficiency
near('SRAM mm² per MiB at 5 nm', C.sramMm2(1048576, 'n5', 0.6), 0.29, 0.01);
// Ch 9 — line buffers
ok('line buffer 1080p K=3 C=16', C.lineBufferBytes(1920, 3, 16, 8) === 61440);
ok('line buffer 4K K=5 C=32', C.lineBufferBytes(3840, 5, 32, 8) === 491520);
// Ch 10 — die cost at 5 nm, D0 = 0.1, Murphy
const d150 = C.dieCost(150, 16988, 0.1, 'murphy'), d300 = C.dieCost(300, 16988, 0.1, 'murphy'), d450 = C.dieCost(450, 16988, 0.1, 'murphy');
ok('dies per wafer 150 mm²', d150.dpw === 416, d150.dpw);
near('yield 100 mm²', C.yieldModel(100, 0.1, 'murphy'), 0.906, 0.001);
near('2x die cost ratio', d300.cost / d150.cost, 2.44, 0.01);
near('3x die cost ratio', d450.cost / d150.cost, 4.43, 0.01);
// Ch 11 — fixed point and requantization
ok('Q3.4 of 1.37 = 22', C.toFixed(1.37, 3, 4, true, 'rne', true).code === 22);
const ties = [[2.5, 'trunc', 2], [2.5, 'rhu', 3], [2.5, 'rhaz', 3], [2.5, 'rne', 2], [-2.5, 'trunc', -3], [-2.5, 'rhu', -2], [-2.5, 'rhaz', -3], [-2.5, 'rne', -2], [3.5, 'rne', 4], [-1.5, 'rtz', -1]];
ties.forEach(([x, m, w]) => ok(`round ${x} ${m}`, C.roundBy(x, m) === w, C.roundBy(x, m)));
const q = C.quantizeMultiplier(0.0016);
ok('m0 for M=0.0016', q.m0 === 1759218604 && q.shift === -9, JSON.stringify(q));
const accs = [12345, -12345, 0, 312, -312, 313, -313, 79688, -80000, 1000000, -59999];
const want = [20, -20, 0, 1, -1, 1, -1, 128, -128, 1600, -96];          // Python gemmlowp reference (chapter 11 functions)
accs.forEach((a, i) => ok(`requant ${a}`, C.requant(a, q.m0, q.shift) === want[i], C.requant(a, q.m0, q.shift)));
ok('wrap: 130 in INT8 -> -126', C.toFixed(130, 7, 0, true, 'rne', false).code === -126);
// Ch 12 — the ladder
ok('ladder bit-exact by default', C.ladder({}).rtlVsKer.mismatches === 0);
ok('ladder truncation mismatches', C.ladder({ rtlRound: 'trunc' }).rtlVsKer.mismatches > 0);
ok('ladder 16-bit wrap gives large errors', C.ladder({ rtlAccBits: 16, rtlSat: false }).rtlVsKer.maxLsb > 4);
// Ch 13 — uniform in, Gaussian out
const d = C.dotExperiment('uniform', 'uniform', 256, 6000, 7);
near('CLT std ≈ √K', d.stats.std / d.predictedStd, 1, 0.03);
near('CLT kurtosis ≈ 3', d.stats.kurt, 3, 0.2);
const ch = C.chain(8, 48, 6, 3);
ok('propagated error grows past isolated', ch[7].propagated > ch[7].isolated);
// Ch 16 — package
near('package reticles', C.packageFit(2, 800, 8, 'hbm4', 0.3).reticles, 4.12, 0.01);
// Ch 17 — tiling
ok('tile for 1024³ in 1 MiB', C.tileMatmul(1024, 1024, 1024, 1 << 20, 1).T === 256);
// Ch 18 — architecture energy (per MAC, MAC = 1)
near('CPU batch 1', C.archEnergy(8, 1024, 1, 'cpu').perMac, 214.0, 0.05);
near('NPU batch 1', C.archEnergy(8, 1024, 1, 'npu').perMac, 210.0, 0.05);
near('dataflow batch 1', C.archEnergy(8, 1024, 1, 'dataflow').perMac, 3.05, 0.05);
near('NPU batch 256', C.archEnergy(8, 1024, 256, 'npu').perMac, 4.82, 0.05);

console.log(`${pass}/${pass + fail} lab checks passed`);
process.exit(fail ? 1 : 0);
