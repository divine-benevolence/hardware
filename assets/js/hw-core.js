/* ==========================================================================
   Hardware Engineering — pure functions behind every lab and figure.
   No DOM. Runs in the browser (window.HWC) and in Node (tools/test_labs.js),
   which checks these against the numbers quoted in the chapters.
   ========================================================================== */
(function (root) {
  'use strict';
  var C = {};

  // ------------------------------------------------ deterministic random
  C.rng = function (seed) {             // mulberry32
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  C.sampler = function (dist, rnd) {
    var spare = null;
    function gauss() {
      if (spare !== null) { var s = spare; spare = null; return s; }
      var u = 0, v = 0; while (u === 0) u = rnd(); v = rnd();
      var r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * v); return r * Math.cos(2 * Math.PI * v);
    }
    // every distribution is scaled to unit variance so that shapes, not sizes, differ
    switch (dist) {
      case 'uniform': return function () { return (rnd() * 2 - 1) * Math.sqrt(3); };
      case 'gauss': return gauss;
      case 'laplace': return function () { var u = rnd() - 0.5; return -Math.sign(u) * Math.log(1 - 2 * Math.abs(u)) / Math.SQRT2; };
      case 'sparse': return function () { return rnd() < 0.8 ? 0 : gauss() * Math.sqrt(5); };          // 80 % zeros (post-ReLU-like)
      case 'outlier': return function () { return rnd() < 0.01 ? gauss() * 8.5 : gauss() * 0.6; };       // heavy tails
      case 'bimodal': return function () { return (rnd() < 0.5 ? -1 : 1) * (0.9 + gauss() * 0.436); };
      default: return gauss;
    }
  };
  C.stats = function (a) {
    var n = a.length, m = 0, i; for (i = 0; i < n; i++) m += a[i]; m /= n;
    var v = 0, k4 = 0, mn = Infinity, mx = -Infinity;
    for (i = 0; i < n; i++) { var d = a[i] - m; v += d * d; k4 += d * d * d * d; if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; }
    v /= n; k4 /= n;
    return { mean: m, std: Math.sqrt(v), kurt: v > 0 ? k4 / (v * v) : 0, min: mn, max: mx };
  };

  // ------------------------------------------------ gate count and area
  // Three gate models, all in NAND2 gate equivalents (GE), from chapter 7:
  //  yosys   — Yosys mapped to 2-input NAND/NOR/NOT, GE = transistors / 4 (measured: mul ≈ 14·n², add ≈ 11.5·n)
  //  nangate — Yosys + ABC mapped to the open Nangate 45 nm library, GE = µm² / 0.798 (measured: mul ≈ 9.0·n², add ≈ 6.7·n)
  //  stdcell — array multiplier from library cells: n² AND2 (1.33 GE) + n(n−1) full adders (FA_X1 = 5.33 GE);
  //            ripple-carry adder: n full adders. Closest to what commercial synthesis reaches.
  C.GE = {
    yosys:   { mul: function (n) { return 14.0 * n * n; }, add: function (n) { return 11.5 * n; }, label: 'Yosys, 2-input gates (measured)' },
    nangate: { mul: function (n) { return 9.0 * n * n; },  add: function (n) { return 6.7 * n; },  label: 'Yosys + Nangate 45 nm cells (measured)' },
    stdcell: { mul: function (n) { return 1.333 * n * n + 5.333 * n * (n - 1); }, add: function (n) { return 5.333 * n; }, label: 'Array of library cells (AND2 + full adders)' }
  };
  C.DFF_GE = 5.67;             // Nangate DFF_X1 = 4.522 µm² = 5.67 GE
  C.mulGE = function (n, lib) { return C.GE[lib || 'stdcell'].mul(n); };
  C.addGE = function (n, lib) { return C.GE[lib || 'stdcell'].add(n); };
  C.accBits = function (n, k) { return 2 * n + Math.ceil(Math.log2(Math.max(2, k))); };   // product bits + growth over k terms
  C.macGE = function (n, k, lib) {
    var acc = C.accBits(n, k), m = C.mulGE(n, lib), a = C.addGE(acc, lib), r = C.DFF_GE * acc;
    return { mul: m, add: a, reg: r, acc: acc, total: m + a + r };
  };
  // Horowitz, ISSCC 2014, 45 nm: area µm² and energy pJ per operation
  C.HOROWITZ = {
    int8_add: { area: 36, pj: 0.03 }, int32_add: { area: 137, pj: 0.1 },
    int8_mul: { area: 282, pj: 0.2 }, int32_mul: { area: 3495, pj: 3.1 },
    fp16_add: { area: 1360, pj: 0.4 }, fp16_mul: { area: 1640, pj: 1.1 },
    fp32_add: { area: 4184, pj: 0.9 }, fp32_mul: { area: 7700, pj: 3.7 },
    sram8k: { pj: 10 }, sram32k: { pj: 20 }, sram1m: { pj: 100 }, dram: { pj: 1300 }
  };
  // NAND2 ≈ 3 contacted-poly pitches wide × one cell height tall (Nangate 45: 3 × 0.19 × 1.4 = 0.798 µm², exact).
  // Other nodes use reported CPP and cell heights — estimates, see chapter 7. geUm2 is the effective area per
  // gate equivalent after ~70 % placement utilization; sramUm2 is the reported high-density 6T bitcell.
  C.UTIL = 0.7;
  C.NODES = {
    n45: { name: '45 nm', nand2: 0.798, sramUm2: 0.346 },
    n28: { name: '28 nm', nand2: 0.284, sramUm2: 0.127 },
    n16: { name: '16 nm', nand2: 0.156, sramUm2: 0.074 },
    n7:  { name: '7 nm',  nand2: 0.041, sramUm2: 0.027 },
    n5:  { name: '5 nm',  nand2: 0.032, sramUm2: 0.021 },
    n3:  { name: '3 nm',  nand2: 0.024, sramUm2: 0.021 }
  };
  Object.keys(C.NODES).forEach(function (k) { C.NODES[k].geUm2 = C.NODES[k].nand2 / C.UTIL; });
  C.geToMm2 = function (ge, node) { return ge * C.NODES[node].geUm2 / 1e6; };
  // SRAM macro area: bitcell area / array efficiency (periphery, sense amps, redundancy)
  C.sramMm2 = function (bytes, node, eff) { return bytes * 8 * C.NODES[node].sramUm2 / (eff || 0.6) / 1e6; };

  // ------------------------------------------------ die economics
  C.diesPerWafer = function (areaMm2, waferMm) {
    var d = waferMm || 300;
    return Math.max(0, Math.floor(Math.PI * (d / 2) * (d / 2) / areaMm2 - Math.PI * d / Math.sqrt(2 * areaMm2)));
  };
  C.yieldModel = function (areaMm2, d0PerCm2, model, alpha) {
    var ad = areaMm2 / 100 * d0PerCm2;
    if (ad === 0) return 1;
    if (model === 'poisson') return Math.exp(-ad);
    if (model === 'negbin') { var a = alpha || 3; return Math.pow(1 + ad / a, -a); }
    var m = (1 - Math.exp(-ad)) / ad; return m * m;          // Murphy
  };
  C.dieCost = function (areaMm2, waferCost, d0, model) {
    var dpw = C.diesPerWafer(areaMm2), y = C.yieldModel(areaMm2, d0, model);
    var good = dpw * y;
    return { dpw: dpw, yield: y, good: good, cost: good > 0 ? waferCost / good : Infinity };
  };
  C.WAFER = { n28: 2891, n16: 3984, n7: 9346, n5: 16988, n3: 20000, n2: 30000 };   // USD per 300 mm wafer; CSET 2020 to 5 nm, press reports for 3 and 2 nm
  C.RETICLE = 858;   // mm², 26 × 33 mm exposure field

  // ------------------------------------------------ timing / pipelining
  C.pipeline = function (logicNs, stages, regOverheadNs, width) {
    var period = logicNs / stages + regOverheadNs;
    return { period: period, fmax: 1000 / period, latencyNs: stages * period, regs: (stages - 1) * width, throughputGops: 1000 / period / 1000 };
  };

  // ------------------------------------------------ fixed point
  C.roundBy = function (x, mode) {
    switch (mode) {
      case 'trunc': return Math.floor(x);                       // two's-complement truncation = floor
      case 'rtz': return Math.trunc(x);
      case 'rhu': return Math.floor(x + 0.5);                    // round half up (towards +inf)
      case 'rhaz': return Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
      case 'rne': { var f = Math.floor(x), r = x - f; if (r > 0.5) return f + 1; if (r < 0.5) return f; return (f % 2 === 0) ? f : f + 1; }
      default: return Math.round(x);
    }
  };
  C.toFixed = function (x, intBits, fracBits, signed, mode, saturate) {
    var total = intBits + fracBits + (signed ? 1 : 0);
    var qmin = signed ? -Math.pow(2, total - 1) : 0, qmax = signed ? Math.pow(2, total - 1) - 1 : Math.pow(2, total) - 1;
    var code = C.roundBy(x * Math.pow(2, fracBits), mode), over = code > qmax || code < qmin;
    if (over) {
      if (saturate) code = Math.min(qmax, Math.max(qmin, code));
      else { var span = Math.pow(2, total); code = ((code - qmin) % span + span) % span + qmin; }   // wrap
    }
    var val = code / Math.pow(2, fracBits);
    return { code: code, value: val, err: val - x, overflow: over, total: total, qmin: qmin, qmax: qmax, lsb: Math.pow(2, -fracBits) };
  };
  C.bitsOf = function (code, total) {
    var u = code < 0 ? Math.pow(2, total) + code : code, s = '';
    for (var i = total - 1; i >= 0; i--) s += (Math.floor(u / Math.pow(2, i)) % 2) ? '1' : '0';
    return s;
  };

  // ------------------------------------------------ requantization (gemmlowp / TFLite reference semantics)
  C.quantizeMultiplier = function (M) {
    if (M === 0) return { m0: 0, shift: 0 };
    var e = Math.floor(Math.log2(M)) + 1, q = M / Math.pow(2, e);     // q in [0.5, 1)
    var m0 = Math.round(q * 2147483648);
    if (m0 === 2147483648) { m0 /= 2; e += 1; }
    return { m0: m0, shift: e };                                      // M ≈ m0 · 2^-31 · 2^shift
  };
  var B = typeof BigInt === 'function' ? BigInt : null;
  C.srdhm = function (a, b) {          // SaturatingRoundingDoublingHighMul
    if (a === -2147483648 && b === -2147483648) return 2147483647;
    var ab = B(a) * B(b), nudge = ab >= 0n ? (1n << 30n) : (1n - (1n << 30n));
    var x = (ab + nudge) / (1n << 31n);                               // BigInt division truncates toward zero, like C
    return Number(x);
  };
  C.rdbpot = function (x, exponent) {   // RoundingDivideByPOT: round half away from zero
    if (exponent <= 0) return x;
    var mask = Math.pow(2, exponent) - 1, rem = ((x % (mask + 1)) + (mask + 1)) % (mask + 1);
    var thr = (mask >> 1) + (x < 0 ? 1 : 0);
    return Math.floor(x / Math.pow(2, exponent)) + (rem > thr ? 1 : 0);
  };
  C.requant = function (acc, m0, shift) {
    var left = shift > 0 ? shift : 0, right = shift > 0 ? 0 : -shift;
    var a = acc * Math.pow(2, left);
    a = Math.max(-2147483648, Math.min(2147483647, a));
    return C.rdbpot(C.srdhm(a, m0), right);
  };

  // ------------------------------------------------ comparison metrics
  C.metrics = function (ref, test) {
    var n = ref.length, se = 0, sr = 0, dot = 0, st = 0, mx = 0, exact = 0;
    for (var i = 0; i < n; i++) {
      var d = test[i] - ref[i]; se += d * d; sr += ref[i] * ref[i]; st += test[i] * test[i]; dot += ref[i] * test[i];
      if (Math.abs(d) > mx) mx = Math.abs(d); if (d === 0) exact++;
    }
    return { rrmse: sr > 0 ? Math.sqrt(se / sr) : 0, rmse: Math.sqrt(se / n), cos: (sr > 0 && st > 0) ? dot / Math.sqrt(sr * st) : 1,
             sqnr: se > 0 ? 10 * Math.log10(sr / se) : Infinity, maxAbs: mx, exactFrac: exact / n };
  };
  C.quantSym = function (arr, bits, scale) {
    var qmax = Math.pow(2, bits - 1) - 1, s = scale;
    if (!s) { var m = 0; for (var i = 0; i < arr.length; i++) m = Math.max(m, Math.abs(arr[i])); s = m / qmax || 1; }
    var q = new Array(arr.length);
    for (var j = 0; j < arr.length; j++) q[j] = Math.max(-qmax - 1, Math.min(qmax, Math.round(arr[j] / s)));
    return { q: q, s: s };
  };

  // dot products of random tensors: the "uniform in, Gaussian out" check
  C.dotExperiment = function (distX, distW, K, N, seed) {
    var rnd = C.rng(seed || 7), sx = C.sampler(distX, rnd), sw = C.sampler(distW, rnd), out = new Array(N);
    for (var n = 0; n < N; n++) { var acc = 0; for (var k = 0; k < K; k++) acc += sx() * sw(); out[n] = acc; }
    var st = C.stats(out);
    return { out: out, stats: st, predictedStd: Math.sqrt(K) };       // unit-variance x and w → Var(y) = K
  };

  // isolated (layer-level) vs propagated (model-level) error through a chain of layers
  C.chain = function (L, dim, bits, seed) {
    var rnd = C.rng(seed || 3), g = C.sampler('gauss', rnd), i, j, l;
    var x = []; for (i = 0; i < dim; i++) x.push(Math.abs(g()));
    var Ws = [];
    for (l = 0; l < L; l++) { var W = []; for (i = 0; i < dim * dim; i++) W.push(g() * Math.sqrt(2 / dim)); Ws.push(W); }
    function layer(W, inp, quant) {
      var w = W, a = inp, sw = 1, sa = 1;
      if (quant) { var qw = C.quantSym(W, bits), qa = C.quantSym(inp, bits); w = qw.q; a = qa.q; sw = qw.s; sa = qa.s; }
      var y = new Array(dim);
      for (var r = 0; r < dim; r++) { var acc = 0; for (var c = 0; c < dim; c++) acc += w[r * dim + c] * a[c]; y[r] = Math.max(0, acc * sw * sa); }
      return y;
    }
    var ref = x, prop = x, rows = [];
    for (l = 0; l < L; l++) {
      var nref = layer(Ws[l], ref, false), iso = layer(Ws[l], ref, true), nprop = layer(Ws[l], prop, true);
      rows.push({ layer: l + 1, isolated: C.metrics(nref, iso).rrmse, propagated: C.metrics(nref, nprop).rrmse });
      ref = nref; prop = nprop;
    }
    return rows;
  };

  // ------------------------------------------------ memory structures
  C.lineBufferBytes = function (W, K, Cch, bits) { return (K - 1) * W * Cch * bits / 8; };
  C.frameBufferBytes = function (W, H, Cch, bits) { return W * H * Cch * bits / 8; };

  // ------------------------------------------------ simulation speed
  C.SIMS = [
    { id: 'event', name: 'Event-driven RTL simulator, full SoC', hz: 100 },
    { id: 'verilator', name: 'Verilator, accelerator block', hz: 100e3 },
    { id: 'tlm', name: 'SystemC TLM virtual platform', hz: 50e6 },
    { id: 'emu', name: 'Emulator (Palladium / ZeBu class)', hz: 1.5e6 },
    { id: 'fpga', name: 'FPGA prototype (HAPS class)', hz: 30e6 },
    { id: 'si', name: 'Silicon', hz: 1e9 }
  ];
  C.simTime = function (cycles, hz) { return cycles / hz; };
  C.fmtTime = function (s) {
    if (!isFinite(s)) return '∞';
    if (s < 1e-3) return (s * 1e6).toFixed(s < 1e-5 ? 2 : 0) + ' µs';
    if (s < 1) return (s * 1e3).toFixed(s < 1e-2 ? 2 : 0) + ' ms';
    if (s < 120) return s.toFixed(s < 10 ? 2 : 0) + ' s';
    if (s < 7200) return (s / 60).toFixed(0) + ' min';
    if (s < 172800) return (s / 3600).toFixed(1) + ' h';
    if (s < 3.15e7 * 2) return (s / 86400).toFixed(0) + ' days';
    return (s / 3.15e7).toFixed(0) + ' years';
  };

  // ------------------------------------------------ packaging
  C.HBM_MM2 = { hbm3e: 121, hbm4: 140 };     // ~11 × 11 mm and ~12 × 11.7 mm footprints (approximate)
  C.packageFit = function (computeDies, dieMm2, hbmStacks, hbmGen, overhead) {
    var area = (computeDies * dieMm2 + hbmStacks * C.HBM_MM2[hbmGen || 'hbm4']) * (1 + (overhead == null ? 0.3 : overhead));
    var ret = area / C.RETICLE, fits = 'organic substrate (no interposer)';
    if (ret > 0) fits = ret <= 1 ? 'one reticle — CoWoS-S class' : ret <= 3.3 ? 'CoWoS-S class (up to ~3.3 reticles)' : ret <= 5.5 ? 'CoWoS-L class (5.5 reticles, in volume 2026)' : ret <= 9.5 ? 'CoWoS-L 9.5-reticle class (planned 2027)' : 'beyond 2027 interposers: wafer-scale / SoW territory';
    return { area: area, reticles: ret, fits: fits };
  };

  // ------------------------------------------------ tiling (compiler mode)
  C.tileMatmul = function (M, K, N, sramBytes, bytesPerEl) {
    // square output tiles T×T, full-K panels: A tile T×K, B tile K×T, C tile T×T (accumulators 4 B)
    var best = null;
    for (var T = 1; T <= Math.max(M, N); T *= 2) {
      var need = (T * K + K * T) * bytesPerEl + T * T * 4;
      if (need > sramBytes) break;
      best = T;
    }
    if (!best) return null;
    var Tm = Math.min(best, M), Tn = Math.min(best, N);
    var traffic = (M * K * Math.ceil(N / Tn) + K * N * Math.ceil(M / Tm)) * bytesPerEl + M * N * bytesPerEl;
    var ideal = (M * K + K * N + M * N) * bytesPerEl;
    return { T: best, tiles: Math.ceil(M / Tm) * Math.ceil(N / Tn), traffic: traffic, ideal: ideal, untiled: (M * N * K * 2 + M * N) * bytesPerEl };
  };

  // ------------------------------------------------ data movement (Eyeriss normalized energy)
  // Normalized energy per access, relative to one MAC (Chen et al., Eyeriss, ISCA 2016):
  // register file 1×, PE-to-PE 2×, global buffer 6×, DRAM 200×.
  C.EYERISS = { mac: 1, rf: 1, noc: 2, buf: 6, dram: 200 };
  // An L-layer MLP of width D on a batch of B, on three machine styles. Returns energy split into
  // compute, on-chip movement and DRAM, in units of one MAC.
  C.archEnergy = function (L, D, B, arch) {
    var E = C.EYERISS, macs = L * D * D * B, W = L * D * D, A = L * D * B, on = 0, dram = 0;
    if (arch === 'cpu') {            // von Neumann: both operands come through the cache for every MAC
      on = macs * (2 * E.buf + E.rf) + A * 2 * E.buf;
      dram = W * E.dram;             // weights fetched once per batch
    } else if (arch === 'npu') {     // layer-by-layer accelerator with a systolic core and a global buffer
      on = macs * (E.rf + 2 * E.noc / 2) + W * E.buf + A * 2 * E.buf;
      dram = W * E.dram;             // weights stream from DRAM once per batch; activations stay in the buffer
    } else {                         // spatial dataflow: weights pinned next to their MACs, activations flow layer to layer
      on = macs * (E.rf + E.noc / 2) + A * E.noc;
      dram = 2 * D * B * E.dram;     // only the network input and output touch DRAM
    }
    var compute = macs * E.mac, total = compute + on + dram;
    return { macs: macs, compute: compute, onchip: on, dram: dram, total: total, perMac: total / macs, weightBytes8: W };
  };

  // ------------------------------------------------ the four-model ladder
  // reference (fp) → QM (fake-quant, float math) → fixed kernel (integer, chosen rounding) → RTL (integer, as built)
  C.ladder = function (opts) {
    var o = Object.assign({ K: 64, N: 512, bits: 8, seed: 11, rtlRound: 'rhaz', kernelRound: 'rhaz', accBits: 32, rtlAccBits: 32, sat: true, rtlSat: true, lutBits: 0 }, opts || {});
    var rnd = C.rng(o.seed), g = C.sampler('gauss', rnd), u = C.sampler('uniform', rnd);
    var qmax = Math.pow(2, o.bits - 1) - 1, sx = 3 / qmax, sw = 1.8 / qmax;
    var so = Math.sqrt(o.K) * 1.0 * 1.0 * 3 / qmax;     // output scale: ±3σ of the expected output
    var M = sx * sw / so, qm = C.quantizeMultiplier(M);
    var ref = [], qmo = [], ker = [], rtl = [];
    function wrapAcc(a, bits) { var span = Math.pow(2, bits), h = span / 2; return ((a + h) % span + span) % span - h; }
    function satAcc(a, bits) { var h = Math.pow(2, bits - 1); return Math.max(-h, Math.min(h - 1, a)); }
    for (var n = 0; n < o.N; n++) {
      var xs = [], ws = [];
      for (var k = 0; k < o.K; k++) { xs.push(u()); ws.push(g() * 0.6); }
      var yf = 0, yq = 0, acc = 0;
      for (k = 0; k < o.K; k++) {
        yf += xs[k] * ws[k];
        var xq = Math.max(-qmax - 1, Math.min(qmax, Math.round(xs[k] / sx))), wq = Math.max(-qmax - 1, Math.min(qmax, Math.round(ws[k] / sw)));
        yq += (xq * sx) * (wq * sw);
        acc += xq * wq;
      }
      ref.push(yf);
      qmo.push(Math.max(-qmax - 1, Math.min(qmax, Math.round(yq / so))) * so);
      var aK = o.sat ? satAcc(acc, o.accBits) : wrapAcc(acc, o.accBits);
      var kOut = C.roundBy(aK * M, o.kernelRound); kOut = Math.max(-qmax - 1, Math.min(qmax, kOut));
      ker.push(kOut);
      var aR = o.rtlSat ? satAcc(acc, o.rtlAccBits) : wrapAcc(acc, o.rtlAccBits);
      var rOut = o.rtlRound === 'gemmlowp' ? C.requant(aR, qm.m0, qm.shift) : C.roundBy(aR * M, o.rtlRound);
      rOut = Math.max(-qmax - 1, Math.min(qmax, rOut));
      rtl.push(rOut);
    }
    var kerD = ker.map(function (v) { return v * so; }), rtlD = rtl.map(function (v) { return v * so; });
    var mism = 0, maxLsb = 0;
    for (n = 0; n < o.N; n++) { var dl = Math.abs(ker[n] - rtl[n]); if (dl) mism++; if (dl > maxLsb) maxLsb = dl; }
    return {
      qmVsRef: C.metrics(ref, qmo), kerVsRef: C.metrics(ref, kerD), rtlVsRef: C.metrics(ref, rtlD),
      kerVsQm: C.metrics(qmo, kerD), rtlVsKer: { mismatches: mism, frac: mism / o.N, maxLsb: maxLsb },
      scale: { sx: sx, sw: sw, so: so, M: M, m0: qm.m0, shift: qm.shift }, sample: { ref: ref.slice(0, 8), ker: ker.slice(0, 8), rtl: rtl.slice(0, 8) }
    };
  };

  // ------------------------------------------------ pathway: binary numbers and the clock
  C.signedOf = function (code, n) { return code >= Math.pow(2, n - 1) ? code - Math.pow(2, n) : code; };
  C.codeOf = function (v, n) { var m = Math.pow(2, n); return ((v % m) + m) % m; };
  C.addBits = function (a, b, n) {   // a, b: n-bit codes; returns the n-bit sum and every carry, like a ripple-carry adder
    var c = 0, sum = 0, carries = [0];
    for (var i = 0; i < n; i++) { var t = ((a >> i) & 1) + ((b >> i) & 1) + c; sum |= (t & 1) << i; c = t >> 1; carries.push(c); }
    sum = sum >>> 0;
    var sa = C.signedOf(a, n), sb = C.signedOf(b, n);
    return { sum: sum, carryOut: c, carries: carries, signed: C.signedOf(sum, n), unsignedOverflow: c === 1, signedOverflow: sa + sb !== C.signedOf(sum, n) };
  };
  C.macTrace = function (w, x) { var acc = 0, out = [0]; for (var i = 0; i < w.length; i++) { acc += w[i] * x[i]; out.push(acc); } return out; };

  C.fullAdder = function (a, b, c) { var s = a ^ b ^ c, co = (a & b) | (c & (a ^ b)); return { s: s, co: co }; };

  // ------------------------------------------------ Ch 20: shifts and the barrel shifter
  // code: an n-bit pattern (0 … 2ⁿ−1). op: 'shl' (<<), 'lsr' (>> logical), 'asr' (>>> arithmetic),
  // 'asr-round' ((x + 2^(s−1)) >>> s, computed one bit wider so the added half cannot overflow).
  C.shiftOp = function (code, s, op, n) {
    n = n || 8;
    var mask = Math.pow(2, n) - 1, x = C.signedOf(code, n), out, exact;
    if (op === 'shl') { out = (code * Math.pow(2, s)) % (mask + 1); exact = x * Math.pow(2, s); }
    else if (op === 'lsr') { out = Math.floor(code / Math.pow(2, s)); exact = code / Math.pow(2, s); }
    else if (op === 'asr') { out = C.codeOf(Math.floor(x / Math.pow(2, s)), n); exact = x / Math.pow(2, s); }
    else { out = C.codeOf(Math.floor((x + (s ? Math.pow(2, s - 1) : 0)) / Math.pow(2, s)), n); exact = x / Math.pow(2, s); }
    var value = op === 'lsr' ? out : C.signedOf(out, n);
    var dropped = op === 'shl' ? Math.floor(code / Math.pow(2, n - s)) : code % Math.pow(2, s);   // the bits that fall off
    return { code: out, value: value, signed: C.signedOf(out, n), exact: exact, err: value - exact,
             dropped: dropped, overflow: op === 'shl' && C.signedOf(out, n) !== exact };
  };
  C.barrelMuxes = function (n) { return n * Math.round(Math.log2(n)); };
  C.barrel = function (code, s, n, arith) {   // the word after each layer of an n-bit right-shifting barrel shifter
    var L = Math.round(Math.log2(n)), cur = code, sign = (code >> (n - 1)) & 1, layers = [code];
    for (var k = 0; k < L; k++) {
      if ((s >> k) & 1) { var sh = 1 << k, fill = arith && sign ? ((1 << sh) - 1) << (n - sh) : 0; cur = ((cur >> sh) | fill) & ((1 << n) - 1); }
      layers.push(cur);
    }
    return { out: cur, layers: layers, muxes: C.barrelMuxes(n) };
  };

  // ------------------------------------------------ Ch 21: a fixed-point MAC
  // 8-bit signed inputs: x in Q(7−fx).fx, w in Q(7−fw).fw; K equal terms; 8-bit signed output in Q(7−fo).fo.
  C.fxmac = function (xc, wc, fx, fw, fo, K) {
    var prod = xc * wc, pf = fx + fw, guard = K > 1 ? Math.ceil(Math.log2(K)) : 0, acc = K * prod;
    var shift = pf - fo, raw = shift > 0 ? Math.floor((acc + Math.pow(2, shift - 1)) / Math.pow(2, shift)) : acc * Math.pow(2, -shift);
    var y = Math.max(-128, Math.min(127, raw));
    return {
      x: xc / Math.pow(2, fx), w: wc / Math.pow(2, fw), prod: prod, prodFmt: 'Q' + (15 - pf) + '.' + pf, guard: guard, accBits: 16 + guard,
      acc: acc, accFmt: 'Q' + (15 + guard - pf) + '.' + pf, shift: shift, raw: raw, y: y, sat: y !== raw,
      yReal: y / Math.pow(2, fo), exact: K * (xc / Math.pow(2, fx)) * (wc / Math.pow(2, fw))
    };
  };

  // ------------------------------------------------ Ch 22: valid/ready traffic
  C.directThroughput = function (p, q) { return p * q / (p + q - p * q); };
  // Cycle-by-cycle model of Chapter 22's test bench: a producer that offers a new beat with probability p and holds it
  // until taken; a consumer ready with probability q; between them a wire, the skid buffer or a FIFO of `depth`.
  C.handshakeSim = function (kind, depth, p, q, n, seed, traceLen) {
    var rnd = C.rng(seed || 5), sv = 0, sd = 0, mr = 0, sent = 0, got = 0, bad = 0, cyc = 0, trace = [];
    var mainV = 0, mainD = 0, skidV = 0, skidD = 0, fifo = [];
    traceLen = traceLen || 0;
    while (got < n && cyc < 100 * n) {
      var sr, mv, md;
      if (kind === 'wire') { sr = mr; mv = sv; md = sd; }
      else if (kind === 'skid') { sr = skidV ? 0 : 1; mv = mainV; md = mainD; }
      else { sr = fifo.length < depth ? 1 : 0; mv = fifo.length > 0 ? 1 : 0; md = fifo[0]; }
      var inF = sv && sr, outF = mv && mr;
      if (cyc < traceLen) trace.push({ sv: sv, sr: sr, mv: mv, mr: mr, inF: inF, outF: outF, sd: sd, md: md });
      cyc++;
      if (inF) sent++;
      if (outF) { if (md !== got) bad++; got++; }
      if (kind === 'skid') {
        if (!mainV || mr) { if (skidV) { mainD = skidD; mainV = 1; skidV = 0; } else { mainD = sd; mainV = sv; } }
        else if (sv && sr) { skidD = sd; skidV = 1; }
      } else if (kind === 'fifo') {
        if (outF) fifo.shift();
        if (inF) fifo.push(sd);
      }
      if (!sv || sr) { if (sent < n && rnd() < p) { sv = 1; sd = sent; } else sv = 0; }
      mr = rnd() < q ? 1 : 0;
    }
    return { got: got, bad: bad, cycles: cyc, throughput: got / cyc, trace: trace };
  };
  // Measured in Chapter 22 (Yosys): flip-flops and logic GE of each buffer, 16-bit data
  C.BUFCOST = { wire: [0, 0], skid: [34, 58], fifo2: [36, 66], fifo4: [71, 160], fifo8: [138, 318], fifo16: [269, 634], fifo32: [528, 1210] };

  // ------------------------------------------------ Ch 25: what unrolling a 16-term dot product costs
  // Measured in Chapter 25: toy-HLS RTL at each UNROLL factor, simulated against gcc and synthesized by Yosys.
  C.UNROLL = [
    { u: 1, cyc: 17, ge: 3424, ff: 70, depth: 82 }, { u: 2, cyc: 9, ge: 5052, ff: 69, depth: 88 },
    { u: 4, cyc: 5, ge: 8236, ff: 68, depth: 94 }, { u: 8, cyc: 3, ge: 14446, ff: 67, depth: 100 },
    { u: 16, cyc: 2, ge: 26756, ff: 67, depth: 105 }
  ];
  C.UNROLL_HAND = { u: 4, cyc: 5, ge: 8158, ff: 68, depth: 94 };
  C.unrollCost = function (row, overlap) {   // overlap: hide the start cycle behind the previous call
    var cyc = overlap ? row.cyc - 1 : row.cyc, area = row.ge + 5.67 * row.ff;   // flip-flops at 5.67 GE (Chapter 7)
    return { cycles: cyc, area: area, areaTime: area * cyc / 1000, gateDelays: cyc * row.depth };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.HWC = C;
})(typeof window !== 'undefined' ? window : this);
