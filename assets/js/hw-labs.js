/* ==========================================================================
   Hardware Engineering — the Bench: interactive labs.
   <div class="lab" data-lab="NAME" id="lab-NAME"></div> is built by LABS[NAME].
   All arithmetic lives in hw-core.js (window.HWC) so tools/test_labs.js can
   check it against the numbers printed in the chapters.
   ========================================================================== */
(function () {
  'use strict';
  var C = window.HWC;
  if (!C) return;
  var LABS = {};
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function fmt(v, d) { if (!isFinite(v)) return '∞'; var a = Math.abs(v); d = d == null ? (a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3) : d; return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function si(v, unit) { var a = Math.abs(v); if (a >= 1e9) return fmt(v / 1e9) + ' G' + unit; if (a >= 1e6) return fmt(v / 1e6) + ' M' + unit; if (a >= 1e3) return fmt(v / 1e3) + ' k' + unit; return fmt(v) + ' ' + unit; }
  function bytes(b) { return b >= 1048576 ? fmt(b / 1048576) + ' MiB' : b >= 1024 ? fmt(b / 1024) + ' KiB' : fmt(b, 0) + ' B'; }

  function frame(el, title, desc) {
    el.innerHTML = '<div class="lab-h"><span class="lk">lab</span><b>' + esc(title) + '</b><span class="lh-led" aria-hidden="true"></span></div><div class="lab-b">' + (desc ? '<p class="lab-d">' + desc + '</p>' : '') + '<div class="lab-grid"><div class="ctl"></div><div class="lab-out"><div class="lab-vis"></div><div class="readout"></div><div class="lab-msg"></div></div></div></div>';
    var o = { ctl: el.querySelector('.ctl'), vis: el.querySelector('.lab-vis'), ro: el.querySelector('.readout'), msg: el.querySelector('.lab-msg'), v: {} };
    o.range = function (key, label, min, max, step, val, show) {
      var w = document.createElement('label');
      w.innerHTML = '<span class="row"><span>' + label + '</span><output></output></span><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '">';
      var inp = w.querySelector('input'), out = w.querySelector('output');
      var upd = function () { o.v[key] = +inp.value; out.textContent = show ? show(+inp.value) : inp.value; };
      inp.addEventListener('input', function () { upd(); o.run(); }); upd(); o.ctl.appendChild(w); return inp;
    };
    o.select = function (key, label, opts, val) {
      var w = document.createElement('label'), h = '<span>' + label + '</span><select>';
      opts.forEach(function (op) { h += '<option value="' + op[0] + '"' + (op[0] === val ? ' selected' : '') + '>' + esc(op[1]) + '</option>'; });
      w.innerHTML = h + '</select>';
      var s = w.querySelector('select'); o.v[key] = s.value;
      s.addEventListener('change', function () { o.v[key] = s.value; o.run(); }); o.ctl.appendChild(w); return s;
    };
    o.check = function (key, label, val) {
      var w = document.createElement('label'); w.className = 'row';
      w.innerHTML = '<span>' + label + '</span><input type="checkbox"' + (val ? ' checked' : '') + '>';
      var c = w.querySelector('input'); o.v[key] = c.checked;
      c.addEventListener('change', function () { o.v[key] = c.checked; o.run(); }); o.ctl.appendChild(w); return c;
    };
    o.readout = function (items) { o.ro.innerHTML = items.map(function (it) { return '<div class="' + (it[2] || '') + '"><b>' + it[1] + '</b><span>' + it[0] + '</span></div>'; }).join(''); };
    o.say = function (html) { o.msg.innerHTML = html; o.msg.hidden = !html; };
    o.run = function () {};
    return o;
  }
  function svgW(w, h, inner) { return '<svg class="fg" viewBox="0 0 ' + w + ' ' + h + '" role="img">' + inner + '</svg>'; }
  function tx(x, y, s, c) { return '<text x="' + x + '" y="' + y + '"' + (c ? ' class="' + c + '"' : '') + '>' + esc(s) + '</text>'; }
  function rc(x, y, w, h, c, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + Math.max(0, w) + '" height="' + Math.max(0, h) + '" rx="' + (rx == null ? 3 : rx) + '" class="' + c + '"/>'; }
  function hist(vals, bins, lo, hi) { var h = new Array(bins).fill(0); vals.forEach(function (v) { var b = Math.floor((v - lo) / (hi - lo) * bins); if (b >= 0 && b < bins) h[b]++; }); return h; }

  // ---------------------------------------------------------------- Ch 3: full adder
  LABS.gates = function (el) {
    var onPath = window.HW && window.HW.step != null;   // on a pathway step, use only words introduced so far
    var o = frame(el, 'A full adder, gate by gate', onPath ? 'Toggle the three inputs. Lit wires carry a 1. Five gates add three bits — a, b and the carry from the column to the right — into a sum bit and a carry for the next column.' : 'Toggle the three inputs. Lit wires carry a 1. This is what <code>assign {cout, s} = a + b + cin;</code> becomes after synthesis.');
    var st = { a: 1, b: 0, c: 1 };
    o.ctl.innerHTML = '<div class="chips-row"><button class="lb" data-b="a">a</button><button class="lb" data-b="b">b</button><button class="lb" data-b="c">cin</button></div>';
    o.ctl.addEventListener('click', function (e) { var k = e.target.getAttribute('data-b'); if (!k) return; st[k] ^= 1; o.run(); });
    o.run = function () {
      o.ctl.querySelectorAll('[data-b]').forEach(function (b) { b.classList.toggle('on', !!st[b.getAttribute('data-b')]); });
      var x1 = st.a ^ st.b, s = x1 ^ st.c, a1 = st.a & st.b, a2 = x1 & st.c, co = a1 | a2;
      var w = function (v) { return v ? 'ac' : 'ln2'; }, g = function (x, y, lab, v) { return rc(x, y, 54, 34, v ? 'acb' : 'bx', 8) + tx(x + 27, y + 21, lab, 'h mid'); };
      var h = '';
      h += tx(10, 34, 'a=' + st.a, 'h') + tx(10, 84, 'b=' + st.b, 'h') + tx(10, 164, 'cin=' + st.c, 'h');
      h += '<path d="M56 30 H110 V44 H130" class="' + w(st.a) + '"/><path d="M56 80 H110 V58 H130" class="' + w(st.b) + '"/>';
      h += g(130, 34, 'XOR', x1) + '<path d="M184 51 H250 V64 H270" class="' + w(x1) + '"/><path d="M70 160 H240 V80 H270" class="' + w(st.c) + '"/>';
      h += g(270, 52, 'XOR', s) + '<path d="M324 69 H420" class="' + w(s) + '"/>' + tx(428, 74, 's = ' + s, 'lg');
      h += '<path d="M90 30 V120 H130" class="' + w(st.a) + '"/><path d="M100 80 V134 H130" class="' + w(st.b) + '"/>' + g(130, 110, 'AND', a1);
      h += '<path d="M200 51 V170 H270 M240 160 V184 H270" class="' + w(x1) + '"/>' + g(270, 160, 'AND', a2);
      h += '<path d="M184 127 H340 V130 H360 M324 177 H340 V150 H360" class="' + w(a1 || a2) + '"/>' + g(360, 122, 'OR', co) + '<path d="M414 139 H420" class="' + w(co) + '"/>' + tx(428, 144, 'cout = ' + co, 'lg');
      o.vis.innerHTML = svgW(560, 210, h);
      o.readout([['a + b + cin', String(st.a + st.b + st.c)], ['binary {cout,s}', '' + co + s, 'hl'], ['gates', '5'], ['≈ transistors', '~28']]);
      o.say(onPath ? 'Five gates make one column of addition. An 8-bit adder chains 8 of these; an INT8 multiplier needs about 56 of them plus 64 AND gates.' : 'Five gates make one bit of addition. A 32-bit ripple-carry adder chains 32 of these; an INT8 multiplier needs about 56 of them plus 64 AND gates — that is where “gate count” comes from.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 4: pipeline
  LABS.pipeline = function (el) {
    var o = frame(el, 'Pipeline a datapath', 'Cut a 4 ns block of logic into stages. Each cut adds a bank of flip-flops and their overhead (clock-to-Q + setup + skew).');
    o.range('d', 'combinational delay (ns)', 1, 12, 0.5, 4, function (v) { return v + ' ns'; });
    o.range('s', 'pipeline stages', 1, 8, 1, 1);
    o.range('ov', 'register overhead (ns)', 0.02, 0.3, 0.01, 0.08, function (v) { return v.toFixed(2) + ' ns'; });
    o.range('w', 'datapath width (bits)', 8, 128, 8, 32);
    o.run = function () {
      var r = C.pipeline(o.v.d, o.v.s, o.v.ov, o.v.w), base = C.pipeline(o.v.d, 1, o.v.ov, o.v.w);
      var h = '', W = 520, seg = (W - 40) / o.v.s;
      for (var i = 0; i < o.v.s; i++) { h += rc(20 + i * seg + 8, 30, seg - 16, 30, 'k4', 4) + tx(20 + i * seg + seg / 2, 50, fmt(o.v.d / o.v.s, 2) + ' ns', 'sm mid'); }
      for (var j = 0; j <= o.v.s; j++) h += rc(14 + j * seg, 24, 10, 42, 'acb', 2);
      h += tx(20, 90, 'period ' + fmt(r.period, 2) + ' ns  ·  f_max ' + fmt(r.fmax, 0) + ' MHz  ·  latency ' + o.v.s + ' cycles', 'ui');
      o.vis.innerHTML = svgW(W, 104, h);
      o.readout([['f_max', fmt(r.fmax, 0) + ' MHz', 'hl'], ['speed-up', '×' + fmt(r.fmax / base.fmax, 2)], ['latency', fmt(r.latencyNs, 2) + ' ns'], ['extra flip-flops', String(r.regs)]]);
      var eff = (r.fmax / base.fmax) / o.v.s;
      o.say(eff > .85 ? 'Each stage still does real work: the clock speeds up almost in proportion to the number of cuts.' : 'Diminishing returns: register overhead is now a big share of each cycle (' + fmt(100 * o.v.ov / r.period, 0) + ' %). More stages buy little clock and cost flip-flops, area and latency.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 6: LUT
  LABS.lut = function (el) {
    var o = frame(el, 'A 4-input LUT is a 16-bit memory', 'Pick a function. The LUT stores its truth table; the four inputs are just an address.');
    var FN = { and: function (a, b, c, d) { return a & b & c & d; }, xor: function (a, b, c, d) { return a ^ b ^ c ^ d; }, maj: function (a, b, c) { return (a + b + c) >= 2 ? 1 : 0; }, mux: function (a, b, c) { return c ? b : a; }, ge: function (a, b, c, d) { return (a * 2 + b) >= (c * 2 + d) ? 1 : 0; } };
    o.select('f', 'function', [['and', 'AND of 4'], ['xor', 'XOR of 4 (parity)'], ['maj', 'majority of a,b,c'], ['mux', 'mux: c ? b : a'], ['ge', '2-bit compare ab ≥ cd']], 'xor');
    var st = [1, 0, 1, 1];
    var bx = document.createElement('div'); bx.className = 'chips-row'; bx.innerHTML = ['a', 'b', 'c', 'd'].map(function (n, i) { return '<button class="lb" data-i="' + i + '">' + n + '</button>'; }).join(''); o.ctl.appendChild(bx);
    bx.addEventListener('click', function (e) { var i = e.target.getAttribute('data-i'); if (i == null) return; st[+i] ^= 1; o.run(); });
    o.run = function () {
      bx.querySelectorAll('[data-i]').forEach(function (b) { b.classList.toggle('on', !!st[+b.getAttribute('data-i')]); });
      var f = FN[o.v.f], addr = st[0] * 8 + st[1] * 4 + st[2] * 2 + st[3], h = '', bits = '';
      for (var k = 0; k < 16; k++) { var v = f((k >> 3) & 1, (k >> 2) & 1, (k >> 1) & 1, k & 1); bits = v + bits; h += rc(10 + k * 31, 30, 26, 30, k === addr ? 'acb' : (v ? 'k4' : 'bx'), 4) + tx(23 + k * 31, 50, String(v), 'h mid') + tx(23 + k * 31, 76, String(k), 'sm mid'); }
      h += tx(10, 20, 'configuration bits (address 0 → 15)', 'sm') + tx(10, 100, 'inputs abcd = ' + st.join('') + ' → address ' + addr + ' → output ' + f(st[0], st[1], st[2], st[3]), 'ui');
      o.vis.innerHTML = svgW(510, 110, h);
      o.readout([['config word', '0x' + parseInt(bits, 2).toString(16).toUpperCase().padStart(4, '0'), 'hl'], ['output', String(f(st[0], st[1], st[2], st[3]))], ['cost', '1 LUT, any function']]);
      o.say('Every 4-input function costs exactly one 4-LUT — which is why FPGAs count “LUTs” instead of gates, and why an FPGA design’s gate count does not translate directly into ASIC gates.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 7: MAC area
  LABS.macarea = function (el) {
    var o = frame(el, 'MAC area and gate count', 'Size a MAC array. Multiplier gates grow with bits², adders and registers with bits. Fits come from the Yosys runs in this chapter.');
    o.range('n', 'operand bits', 2, 16, 1, 8, function (v) { return 'INT' + v; });
    o.range('m', 'MACs (log₂)', 6, 16, 1, 12, function (v) { return (1 << v).toLocaleString(); });
    o.range('k', 'accumulation depth K (log₂)', 4, 14, 1, 10, function (v) { return (1 << v).toLocaleString(); });
    o.select('lib', 'gate model', [['stdcell', 'array of library cells'], ['nangate', 'Yosys + Nangate 45 (measured)'], ['yosys', 'Yosys 2-input gates (measured)']], 'stdcell');
    o.select('node', 'process node', Object.keys(C.NODES).map(function (k) { return [k, C.NODES[k].name]; }), 'n7');
    o.run = function () {
      var n = o.v.n, M = 1 << o.v.m, K = 1 << o.v.k, g = C.macGE(n, K, o.v.lib), tot = g.total * M, mm2 = C.geToMm2(tot, o.v.node);
      var parts = [['multiplier', g.mul, 'k4'], ['adder', g.add, 'k2'], ['acc register', g.reg, 'k6']], W = 520, x = 10, h = '';
      parts.forEach(function (pp) { var w = (W - 20) * pp[1] / g.total; h += rc(x, 24, w, 30, pp[2], 3) + (w > 60 ? tx(x + 6, 44, pp[0] + ' ' + fmt(100 * pp[1] / g.total, 0) + '%', 'sm') : ''); x += w; });
      h += tx(10, 16, 'one MAC = ' + fmt(g.total, 0) + ' GE  (' + g.acc + '-bit accumulator)', 'sm');
      var rows = [4, 8, 16].map(function (b) { var gg = C.macGE(b, K, o.v.lib); return [b, gg.total]; });
      h += tx(10, 80, 'same K, other widths:', 'sm');
      rows.forEach(function (rw, i) { var w = (W - 120) * rw[1] / rows[2][1]; h += tx(10, 102 + i * 22, 'INT' + rw[0], 'sm') + rc(60, 90 + i * 22, w, 16, rw[0] === n ? 'acb' : 'k4', 2) + tx(66 + w, 102 + i * 22, fmt(rw[1], 0) + ' GE', 'sm'); });
      o.vis.innerHTML = svgW(W, 160, h);
      o.readout([['GE per MAC', fmt(g.total, 0)], ['array gate count', si(tot, 'GE'), 'hl'], ['array area', fmt(mm2, 2) + ' mm²'], ['multiplier share', fmt(100 * g.mul / g.total, 0) + ' %']]);
      o.say('Going INT8 → INT4 cuts the multiplier by ' + fmt(C.mulGE(8, o.v.lib) / C.mulGE(4, o.v.lib), 1) + '× but the accumulator only shrinks by 8 bits, so a whole MAC shrinks by ' + fmt(C.macGE(8, K, o.v.lib).total / C.macGE(4, K, o.v.lib).total, 1) + '×. Area here is logic only — SRAM usually dominates the die.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 8: SRAM area
  LABS.sramarea = function (el) {
    var o = frame(el, 'How much die does SRAM take?', 'Bitcell area ÷ array efficiency = macro area. Compare with the MAC array next to it.');
    o.range('mb', 'on-chip SRAM (MiB)', 0.25, 256, 0.25, 8, function (v) { return v + ' MiB'; });
    o.select('node', 'process node', Object.keys(C.NODES).map(function (k) { return [k, C.NODES[k].name + ' · ' + C.NODES[k].sramUm2 + ' µm²/bit']; }), 'n5');
    o.range('eff', 'array efficiency', 0.4, 0.85, 0.05, 0.6, function (v) { return fmt(100 * v, 0) + ' %'; });
    o.range('m', 'INT8 MACs (log₂)', 8, 16, 1, 12, function (v) { return (1 << v).toLocaleString(); });
    o.run = function () {
      var b = o.v.mb * 1048576, a = C.sramMm2(b, o.v.node, o.v.eff), mac = C.geToMm2(C.macGE(8, 1024).total * (1 << o.v.m), o.v.node), W = 520, mx = Math.max(a, mac);
      var h = tx(10, 18, 'SRAM', 'sm') + rc(70, 6, (W - 160) * a / mx, 18, 'k2', 3) + tx(76 + (W - 160) * a / mx, 20, fmt(a, 2) + ' mm²', 'sm') + tx(10, 48, 'MAC array', 'sm') + rc(70, 36, (W - 160) * mac / mx, 18, 'k4', 3) + tx(76 + (W - 160) * mac / mx, 50, fmt(mac, 2) + ' mm²', 'sm');
      o.vis.innerHTML = svgW(W, 64, h);
      o.readout([['SRAM area', fmt(a, 2) + ' mm²', 'hl'], ['MAC area', fmt(mac, 2) + ' mm²'], ['SRAM : MAC', fmt(a / mac, 1) + ' : 1'], ['mm² per MiB', fmt(a / o.v.mb, 2)]]);
      o.say(a > mac ? 'Memory, not arithmetic, is the bigger block — the usual situation on ML chips. Every MiB you can avoid (smaller tiles, INT4 weights, better reuse) is die area saved.' : 'The MAC array dominates here — a compute-dense design that will lean on DRAM bandwidth.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 9: line buffer
  LABS.linebuf = function (el) {
    var o = frame(el, 'Line buffer for a streaming K×K convolution', 'Pixels arrive in raster order, one per cycle. The line buffer keeps the last K−1 rows so every K×K window is available without re-reading DRAM.');
    o.range('k', 'kernel K', 1, 7, 2, 3);
    o.range('w', 'image width W', 64, 3840, 64, 1920);
    o.range('c', 'channels C', 1, 256, 1, 16);
    o.range('b', 'bits per value', 4, 16, 4, 8);
    var t0 = 0, timer = null;
    var btn = document.createElement('button'); btn.className = 'lb'; btn.textContent = 'stream ▶'; o.ctl.appendChild(btn);
    btn.addEventListener('click', function () { if (timer) { clearInterval(timer); timer = null; btn.textContent = 'stream ▶'; return; } btn.textContent = 'pause'; timer = setInterval(function () { t0++; draw(); }, 180); });
    function draw() {
      var K = o.v.k, Wd = 16, Hh = 9, pos = t0 % (Wd * Hh), cr = Math.floor(pos / Wd), cc = pos % Wd, cs = 26, h = '';
      for (var y = 0; y < Hh; y++) for (var x = 0; x < Wd; x++) {
        var idx = y * Wd + x, cls = 'bx';
        if (idx <= pos && idx > pos - (K - 1) * Wd - K && idx > pos - (K - 1) * Wd - Wd) cls = 'k3';
        if (idx > pos) cls = 'bk';
        if (y > cr - K && y <= cr && x > cc - K && x <= cc && cr >= K - 1 && cc >= K - 1) cls = 'acb';
        h += rc(10 + x * cs, 10 + y * cs, cs - 3, cs - 3, cls, 3);
      }
      h += tx(10, Hh * cs + 26, 'teal = held in the line buffer · copper = the current K×K window · dark = not yet arrived', 'sm');
      o.vis.innerHTML = svgW(Wd * cs + 20, Hh * cs + 34, h);
    }
    o.run = function () {
      var lb = C.lineBufferBytes(o.v.w, o.v.k, o.v.c, o.v.b), fb = C.frameBufferBytes(o.v.w, o.v.w * 9 / 16, o.v.c, o.v.b);
      draw();
      o.readout([['line buffer', bytes(lb), 'hl'], ['whole frame', bytes(fb)], ['saving', '×' + fmt(fb / Math.max(lb, 1), 0)], ['DRAM reads / pixel', '1 instead of ' + o.v.k * o.v.k]]);
      o.say('(K−1) × W × C × bits ÷ 8 = ' + (o.v.k - 1) + ' × ' + o.v.w + ' × ' + o.v.c + ' × ' + o.v.b + ' ÷ 8 = <b>' + bytes(lb) + '</b>. Width matters more than height: a 4K-wide frame needs twice the buffer of 1080p regardless of how tall it is.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 10: die cost + wafer map
  LABS.diecost = function (el) {
    var o = frame(el, 'Die cost: why 2× the area costs more than 2× per good die', 'Dies per 300 mm wafer, times yield, divided into the wafer price. Defects land at random; a die with one defect is scrap.');
    o.range('a', 'die area (mm²)', 10, 858, 2, 150, function (v) { return v + ' mm²'; });
    o.select('node', 'wafer price', [['n28', '28 nm · $2,891'], ['n16', '16/12 nm · $3,984'], ['n7', '7 nm · $9,346'], ['n5', '5 nm · $16,988'], ['n3', '3 nm · ~$20,000'], ['n2', '2 nm · ~$30,000']], 'n5');
    o.range('d0', 'defect density D₀ (/cm²)', 0.02, 0.5, 0.01, 0.1, function (v) { return v.toFixed(2); });
    o.select('model', 'yield model', [['murphy', 'Murphy'], ['poisson', 'Poisson'], ['negbin', 'negative binomial (α=3)']], 'murphy');
    o.run = function () {
      var A = o.v.a, wc = C.WAFER[o.v.node], r1 = C.dieCost(A, wc, o.v.d0, o.v.model);
      // wafer map
      var R = 150, side = Math.sqrt(A) * (R / 150), h = '<circle cx="160" cy="160" r="' + R + '" class="bk"/>', rnd = C.rng(Math.round(A * 7 + o.v.d0 * 1000)), good = 0, tot = 0;
      var nd = Math.round(Math.PI * 150 * 150 / 100 * o.v.d0), defects = [];
      for (var d = 0; d < nd; d++) { var ang = rnd() * 2 * Math.PI, rad = Math.sqrt(rnd()) * R; defects.push([160 + rad * Math.cos(ang), 160 + rad * Math.sin(ang)]); }
      var n = Math.floor(2 * R / side);
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        var x = 160 - n * side / 2 + i * side, y = 160 - n * side / 2 + j * side;
        var inside = [[x, y], [x + side, y], [x, y + side], [x + side, y + side]].every(function (q) { return Math.hypot(q[0] - 160, q[1] - 160) <= R - 3; });
        if (!inside) continue; tot++;
        var bad = defects.some(function (q) { return q[0] >= x && q[0] < x + side && q[1] >= y && q[1] < y + side; });
        if (!bad) good++;
        h += rc(x + .6, y + .6, side - 1.2, side - 1.2, bad ? 'k5' : 'k3', 1);
      }
      defects.forEach(function (q) { h += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="1.6" class="acf"/>'; });
      var rows = [1, 2, 3].map(function (m) { var rr = C.dieCost(A * m, wc, o.v.d0, o.v.model); return [m, rr]; });
      var tb = '<table class="mini"><tr><th>area</th><th>dies/wafer</th><th>yield</th><th>$/good die</th><th>vs 1×</th></tr>' + rows.map(function (rw) { return '<tr' + (rw[0] === 1 ? ' class="hl"' : '') + '><td>' + rw[0] + '× = ' + fmt(A * rw[0], 0) + ' mm²' + (A * rw[0] > C.RETICLE ? ' (over reticle!)' : '') + '</td><td>' + rw[1].dpw + '</td><td>' + fmt(100 * rw[1].yield, 0) + '%</td><td>$' + fmt(rw[1].cost, 0) + '</td><td>×' + fmt(rw[1].cost / rows[0][1].cost, 2) + '</td></tr>'; }).join('') + '</table>';
      o.vis.innerHTML = '<div class="lab-split">' + svgW(320, 320, h) + '<div class="lab-tw">' + tb + '<p class="lab-d">Wafer map: ' + good + ' of ' + tot + ' whole dies escape the ' + nd + ' random defects (one random draw; the table uses the ' + o.v.model + ' model).</p></div></div>';
      o.readout([['dies / wafer', String(r1.dpw)], ['yield', fmt(100 * r1.yield, 1) + ' %'], ['cost / good die', '$' + fmt(r1.cost, 0), 'hl'], ['2× area costs', '×' + fmt(rows[1][1].cost / rows[0][1].cost, 2), 'bad']]);
      o.say('Doubling area halves the dies per wafer <i>and</i> lowers yield, so cost per good die rises faster than area. That is the “die 2× or 3×” worry in a design review — and the reason big accelerators are split into chiplets.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 11: fixed point
  LABS.fixedpt = function (el) {
    var o = frame(el, 'Fixed-point explorer', 'A Q-format number is an integer with an agreed binary point. Change the value, the format and the rounding; watch the bits.');
    o.range('x', 'real value x', -10, 10, 0.001, 1.37, function (v) { return v.toFixed(3); });
    o.range('i', 'integer bits', 0, 8, 1, 3);
    o.range('f', 'fraction bits', 0, 12, 1, 4);
    o.check('sg', 'signed (two’s complement)', true);
    o.select('rm', 'rounding', [['trunc', 'truncate (floor)'], ['rtz', 'toward zero'], ['rhu', 'half up'], ['rhaz', 'half away from zero'], ['rne', 'half to even (banker’s)']], 'rhaz');
    o.check('sat', 'saturate on overflow (else wrap)', true);
    o.run = function () {
      var r = C.toFixed(o.v.x, o.v.i, o.v.f, o.v.sg, o.v.rm, o.v.sat), bs = C.bitsOf(r.code, r.total), h = '<div class="bits">';
      for (var k = 0; k < bs.length; k++) { var cls = (bs[k] === '1' ? 'one' : '') + (o.v.sg && k === 0 ? ' sg' : '') + (k >= bs.length - o.v.f ? ' fr' : ''); if (k === bs.length - o.v.f && o.v.f > 0) h += '<i class="gap"></i>'; h += '<i class="' + cls + '">' + bs[k] + '</i>'; }
      o.vis.innerHTML = h + '</div><p class="lab-d">Q' + o.v.i + '.' + o.v.f + (o.v.sg ? ' signed' : ' unsigned') + ' · ' + r.total + ' bits · range [' + fmt(r.qmin * r.lsb, 4) + ', ' + fmt(r.qmax * r.lsb, 4) + '] · step 2^−' + o.v.f + ' = ' + r.lsb + '</p>';
      o.readout([['integer code', String(r.code), 'hl'], ['represents', fmt(r.value, 5)], ['error', fmt(r.err, 5), Math.abs(r.err) > r.lsb ? 'bad' : ''], ['overflow', r.overflow ? (o.v.sat ? 'saturated' : 'WRAPPED') : 'no', r.overflow ? 'bad' : 'good']]);
      o.say(r.overflow && !o.v.sat ? 'Wrap-around: the value silently became ' + fmt(r.value, 3) + '. Hardware that wraps instead of saturating turns a large positive activation into a large negative one — a classic RTL-vs-model mismatch.' : 'Hardware stores only the integer ' + r.code + '. The binary point and the rounding rule are a contract that the C model and the RTL must both honour.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 11: requant
  LABS.requant = function (el) {
    var o = frame(el, 'Requantization: a float scale becomes an integer multiply and a shift', 'M = s_x·s_w / s_y is real. Hardware stores M as a 31-bit integer m₀ and an exponent, then computes round(acc · m₀ / 2³¹ · 2^shift) with integer ops only.');
    o.range('lm', 'log₁₀ M', -5, 0, 0.01, -2.1, function (v) { return Math.pow(10, v).toExponential(3); });
    o.range('acc', 'accumulator value', -200000, 200000, 1, 12345);
    o.run = function () {
      var M = Math.pow(10, o.v.lm), q = C.quantizeMultiplier(M), hw = C.requant(o.v.acc, q.m0, q.shift), fl = C.roundBy(o.v.acc * M, 'rhaz');
      var rnd = C.rng(5), mism = 0, N = 20000;
      for (var i = 0; i < N; i++) { var a = Math.round((rnd() * 2 - 1) * 200000); if (C.requant(a, q.m0, q.shift) !== C.roundBy(a * M, 'rhaz')) mism++; }
      o.vis.innerHTML = '<p class="lab-d">M = ' + M.toPrecision(8) + ' ≈ m₀ · 2⁻³¹ · 2^' + q.shift + ' with m₀ = ' + q.m0 + ' (stored error ' + ((q.m0 / 2147483648 * Math.pow(2, q.shift) - M) / M).toExponential(2) + ')</p>';
      o.readout([['m₀', String(q.m0)], ['shift', String(q.shift)], ['integer result', String(hw), 'hl'], ['float result', String(fl)], ['mismatch rate', fmt(100 * mism / N, 3) + ' %', mism ? 'bad' : 'good']]);
      o.say(mism ? 'Over ' + N.toLocaleString() + ' random accumulators, the integer pipeline and the float formula disagree by one LSB ' + mism + ' times. Both are “right”; only one is the hardware. The fixed-point C model must implement the integer version.' : 'No mismatches at this M — but try other values: rounding the multiplier itself to 31 bits shifts a few ties.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 12: the ladder
  LABS.ladder = function (el) {
    var o = frame(el, 'The four-model ladder: inject a hardware difference', 'Random INT8 dot products (K terms) through four models. Pick something the RTL does differently from the fixed-point kernel and see which comparison catches it.');
    o.select('dev', 'RTL differs by…', [['none', 'nothing (bit-exact)'], ['trunc', 'truncates instead of rounding'], ['rne', 'rounds half to even'], ['gemmlowp', 'integer requant (m₀, shift)'], ['acc16', '16-bit accumulator that wraps'], ['acc20', '20-bit accumulator that saturates']], 'trunc');
    o.range('k', 'K (dot-product length)', 16, 1024, 16, 256);
    o.range('b', 'bits', 4, 8, 1, 8);
    o.run = function () {
      var opt = { K: o.v.k, bits: o.v.b, N: 512 };
      if (o.v.dev === 'trunc' || o.v.dev === 'rne' || o.v.dev === 'gemmlowp') opt.rtlRound = o.v.dev;
      if (o.v.dev === 'acc16') { opt.rtlAccBits = 16; opt.rtlSat = false; }
      if (o.v.dev === 'acc20') { opt.rtlAccBits = 20; opt.rtlSat = true; }
      var r = C.ladder(opt), rows = [['QM vs reference', r.qmVsRef], ['fixed-pt kernel vs reference', r.kerVsRef], ['RTL vs reference', r.rtlVsRef]];
      var tb = '<table class="mini"><tr><th>comparison</th><th>RRMSE</th><th>cosine</th><th>SQNR dB</th></tr>' + rows.map(function (rw) { return '<tr><td>' + rw[0] + '</td><td>' + fmt(rw[1].rrmse, 4) + '</td><td>' + fmt(rw[1].cos, 5) + '</td><td>' + fmt(rw[1].sqnr, 1) + '</td></tr>'; }).join('') + '<tr class="hl"><td>RTL vs kernel (bit-exact?)</td><td colspan="3">' + r.rtlVsKer.mismatches + ' of 512 outputs differ · max ' + r.rtlVsKer.maxLsb + ' LSB</td></tr></table>';
      o.vis.innerHTML = tb;
      o.readout([['bit-exact', r.rtlVsKer.mismatches ? 'NO' : 'YES', r.rtlVsKer.mismatches ? 'bad' : 'good'], ['mismatch', fmt(100 * r.rtlVsKer.frac, 1) + ' %'], ['RTL RRMSE vs FP32', fmt(r.rtlVsRef.rrmse, 4)], ['QM RRMSE vs FP32', fmt(r.qmVsRef.rrmse, 4)]]);
      var d = r.rtlVsRef.rrmse - r.kerVsRef.rrmse;
      o.say(r.rtlVsKer.mismatches === 0 ? 'Bit-exact: the RTL and the kernel agree on every output, so every accuracy number measured with the kernel holds for the silicon.' : 'The bit-exact check fails on ' + r.rtlVsKer.mismatches + ' outputs, while RRMSE against FP32 moves by only ' + fmt(d, 4) + '. <b>Statistical metrics hide hardware bugs;</b> only equality against the fixed-point kernel catches them.' + (r.rtlVsKer.maxLsb > 4 ? ' Here the error is huge on a few outputs — overflow, which a mean-based metric dilutes.' : ''));
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 13: random tensors
  LABS.randtensor = function (el) {
    var o = frame(el, 'Random tensors: uniform in, Gaussian out', 'Each output is a K-term dot product of an input row and a weight column, both drawn from the chosen distributions (scaled to unit variance). The central limit theorem predicts a Gaussian with σ = √K.');
    var D = [['uniform', 'uniform'], ['gauss', 'Gaussian'], ['laplace', 'Laplace (peaky)'], ['sparse', '80 % zeros'], ['outlier', 'rare outliers'], ['bimodal', 'bimodal ±1']];
    o.select('dx', 'input distribution', D, 'uniform');
    o.select('dw', 'weight distribution', D, 'uniform');
    o.range('k', 'K (log₂)', 0, 12, 1, 8, function (v) { return (1 << v).toLocaleString(); });
    o.range('seed', 'seed', 1, 50, 1, 7);
    o.run = function () {
      var K = 1 << o.v.k, N = 6000, r = C.dotExperiment(o.v.dx, o.v.dw, K, N, o.v.seed), st = r.stats;
      var lo = -4 * st.std, hi = 4 * st.std, B = 48, hs = hist(r.out, B, lo, hi), mx = Math.max.apply(null, hs), W = 520, H = 170, h = '';
      hs.forEach(function (c, i) { var bh = (H - 30) * c / mx; h += rc(10 + i * (W - 20) / B, H - 20 - bh, (W - 20) / B - 1, bh, 'k2', 1); });
      var path = '';
      for (var i = 0; i <= 120; i++) { var x = lo + (hi - lo) * i / 120, g = Math.exp(-x * x / (2 * st.std * st.std)) / (st.std * Math.sqrt(2 * Math.PI)) * N * (hi - lo) / B; path += (i ? 'L' : 'M') + (10 + (W - 20) * i / 120).toFixed(1) + ' ' + (H - 20 - (H - 30) * g / mx).toFixed(1); }
      h += '<path d="' + path + '" class="ac"/>' + tx(10, H - 4, '−4σ', 'sm') + tx(W - 10, H - 4, '+4σ', 'sm end') + tx(W / 2, H - 4, '0', 'sm mid');
      o.vis.innerHTML = svgW(W, H, h);
      var kOk = Math.abs(st.kurt - 3) < 0.3, sOk = Math.abs(st.std / r.predictedStd - 1) < 0.05;
      o.readout([['σ measured', fmt(st.std, 2)], ['σ predicted √K', fmt(r.predictedStd, 2)], ['kurtosis (Gauss = 3)', fmt(st.kurt, 2), kOk ? 'good' : 'bad'], ['max |y| / σ', fmt(Math.max(-st.min, st.max) / st.std, 1)]]);
      o.say((sOk ? 'σ matches √K: the accumulator range can be sized from K alone. ' : 'σ is off from √K — with tiny K or very heavy tails the prediction needs more samples. ') + (kOk ? 'Kurtosis ≈ 3: the output is Gaussian even though the inputs were not. That is why a test that drives uniform inputs and weights should <b>check for a Gaussian output</b> — a skewed or clipped histogram points at a datapath bug.' : 'Kurtosis far from 3: K is too small (or the tails too heavy) for the CLT to have kicked in — these vectors exercise the extremes of the accumulator, which is exactly what corner-case tests want.'));
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 13: layer vs model
  LABS.chain = function (el) {
    var o = frame(el, 'Layer-level vs model-level comparison', 'A chain of random Linear+ReLU layers in FP32 and in INT-b. Isolated: each quantized layer gets the FP32 input (layer-level test). Propagated: the quantized network runs end to end (model-level test).');
    o.range('l', 'layers', 2, 16, 1, 8);
    o.range('b', 'bits', 3, 8, 1, 6);
    o.range('d', 'width', 16, 96, 16, 48);
    o.run = function () {
      var rows = C.chain(o.v.l, o.v.d, o.v.b, 3), W = 520, H = 190, mx = 0, h = '';
      rows.forEach(function (r) { mx = Math.max(mx, r.propagated, r.isolated); });
      var xs = function (i) { return 40 + (W - 60) * i / Math.max(1, rows.length - 1); }, ys = function (v) { return H - 30 - (H - 50) * v / mx; };
      var p1 = '', p2 = '';
      rows.forEach(function (r, i) { p1 += (i ? 'L' : 'M') + xs(i) + ' ' + ys(r.isolated); p2 += (i ? 'L' : 'M') + xs(i) + ' ' + ys(r.propagated); h += tx(xs(i), H - 12, String(r.layer), 'sm mid'); });
      h += '<path d="' + p1 + '" class="ln" style="stroke:var(--c2);stroke-width:2"/><path d="' + p2 + '" class="ac"/>';
      h += tx(40, 16, '— propagated (model-level)', 'sm acc') + tx(250, 16, '— isolated (layer-level)', 'sm t2') + tx(W - 10, H - 12, 'layer', 'sm end') + tx(4, ys(mx) + 4, fmt(mx, 3), 'sm');
      o.vis.innerHTML = svgW(W, H, h);
      var last = rows[rows.length - 1];
      o.readout([['last layer isolated', fmt(last.isolated, 4)], ['last layer propagated', fmt(last.propagated, 4), 'hl'], ['growth', '×' + fmt(last.propagated / last.isolated, 1)]]);
      o.say('Layer-level RRMSE tells you which layer is <i>locally</i> bad and stays flat; model-level RRMSE accumulates. Debug with layer-level (it localizes), sign off with model-level (it is what the user sees).');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 14: sim speed
  LABS.simspeed = function (el) {
    var o = frame(el, 'How long will this take to simulate?', 'Cycles ÷ platform speed. Speeds are typical orders of magnitude, not vendor maxima.');
    var WL = [['resnet', 'ResNet-50 inference on a 4K-MAC NPU', 1.25e6], ['tile', 'one 64×64×64 tile on a 16×16 array', 1.2e3], ['token', 'one 7B-LLM decode token (memory-bound, ~4 ms at 1 GHz)', 4e6], ['boot', 'boot Linux on the AP (~5 s at 1 GHz)', 5e9], ['regress', 'regression: 10,000 tests × 50k cycles', 5e8]];
    o.select('w', 'workload', WL.map(function (w) { return [w[0], w[1]]; }), 'resnet');
    o.run = function () {
      var cyc = WL.filter(function (w) { return w[0] === o.v.w; })[0][2], h = '<table class="mini"><tr><th>platform</th><th>speed</th><th>wall-clock</th></tr>';
      C.SIMS.forEach(function (s) { var tt = C.simTime(cyc, s.hz); h += '<tr' + (tt > 86400 ? '' : tt < 60 ? ' class="hl"' : '') + '><td>' + s.name + '</td><td>' + (s.hz >= 1e6 ? fmt(s.hz / 1e6, 1) + ' MHz' : s.hz >= 1e3 ? fmt(s.hz / 1e3, 0) + ' kHz' : s.hz + ' Hz') + '</td><td class="' + (tt > 86400 ? 'bad' : tt < 60 ? 'good' : '') + '">' + C.fmtTime(tt) + '</td></tr>'; });
      o.vis.innerHTML = h + '</table>';
      o.readout([['cycles', si(cyc, '')], ['on RTL sim (full SoC)', C.fmtTime(C.simTime(cyc, 100)), 'bad'], ['on emulator', C.fmtTime(C.simTime(cyc, 1.5e6)), 'hl']]);
      o.say('Five to seven orders of magnitude separate an RTL simulator from silicon. That gap is why teams verify blocks in simulation, run networks on emulators and FPGAs, and validate the numerics in the C model, where a full inference takes seconds.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 16: package
  LABS.package = function (el) {
    var o = frame(el, 'Package builder: how many reticles?', 'Compute dies plus HBM stacks, plus spacing and routing overhead, must fit on one interposer. One reticle ≈ 858 mm².');
    o.range('n', 'compute dies', 1, 8, 1, 2);
    o.range('a', 'area per die (mm²)', 100, 858, 2, 800, function (v) { return v + ' mm²'; });
    o.range('h', 'HBM stacks', 0, 16, 1, 8);
    o.select('g', 'HBM generation', [['hbm3e', 'HBM3E (~121 mm²)'], ['hbm4', 'HBM4 (~140 mm²)']], 'hbm4');
    o.range('ov', 'spacing + routing overhead', 0.1, 0.6, 0.05, 0.3, function (v) { return fmt(100 * v, 0) + ' %'; });
    o.run = function () {
      var r = C.packageFit(o.v.n, o.v.a, o.v.h, o.v.g, o.v.ov), W = 520, H = 120, h = '', marks = [[1, '1×'], [3.3, 'CoWoS-S ~3.3×'], [5.5, 'CoWoS-L 5.5× (2026)'], [9.5, '9.5× (2027 plan)']];
      var sc = function (v) { return 10 + (W - 20) * Math.min(v, 12) / 12; };
      h += rc(10, 40, sc(r.reticles) - 10, 26, r.reticles > 9.5 ? 'k5' : 'acb', 4);
      marks.forEach(function (m) { h += '<path d="M' + sc(m[0]) + ' 30 V76" class="ln dash"/>' + tx(sc(m[0]) + 3, 26 + (m[0] === 3.3 ? 62 : 0) + (m[0] === 9.5 ? 62 : 0), m[1], 'sm'); });
      h += tx(10, 16, 'interposer area in reticles (0–12)', 'sm');
      o.vis.innerHTML = svgW(W, H, h);
      o.readout([['silicon + overhead', fmt(r.area, 0) + ' mm²'], ['reticles', fmt(r.reticles, 2), 'hl'], ['HBM bandwidth (HBM4 @ 2 TB/s)', fmt(o.v.h * (o.v.g === 'hbm4' ? 2.0 : 1.2), 1) + ' TB/s']]);
      o.say('Fits: <b>' + r.fits + '</b>. A single die can never exceed one reticle, so anything bigger is necessarily a multi-die package — which is why “2× or 3× die” discussions so often end in chiplets on CoWoS.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 17: tiling
  LABS.tiling = function (el) {
    var o = frame(el, 'What a compiler decides: tiling a matmul into SRAM', 'C = A·B with A: M×K, B: K×N. Square output tiles T×T with full-K panels must fit in SRAM. Bigger tiles → more reuse → less DRAM traffic.');
    o.range('m', 'M = N (log₂)', 6, 13, 1, 10, function (v) { return (1 << v).toLocaleString(); });
    o.range('k', 'K (log₂)', 6, 13, 1, 10, function (v) { return (1 << v).toLocaleString(); });
    o.range('s', 'SRAM (KiB, log₂)', 6, 14, 1, 10, function (v) { return bytes((1 << v) * 1024); });
    o.select('e', 'element size', [['1', 'INT8 (1 B)'], ['2', 'FP16/BF16 (2 B)'], ['0.5', 'INT4 (0.5 B)']], '1');
    o.run = function () {
      var M = 1 << o.v.m, K = 1 << o.v.k, S = (1 << o.v.s) * 1024, e = +o.v.e, r = C.tileMatmul(M, K, M, S, e);
      if (!r) { o.vis.innerHTML = ''; o.readout([['tile', 'does not fit', 'bad']]); o.say('Not even a 1×1 tile with full-K panels fits. A real compiler would also split K (accumulating partial sums), which this simple model does not.'); return; }
      var W = 260, h = '', n = Math.ceil(M / r.T), cs = Math.min(W / n, 40);
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) h += rc(10 + i * cs, 10 + j * cs, cs - 1.5, cs - 1.5, (i + j) % 2 ? 'k4' : 'k6', 1);
      o.vis.innerHTML = svgW(W + 20, n * cs + 20, h);
      o.readout([['tile T×T', r.T + '×' + r.T, 'hl'], ['tiles', String(r.tiles)], ['DRAM traffic', bytes(r.traffic)], ['vs ideal (read once)', '×' + fmt(r.traffic / r.ideal, 2)], ['vs no tiling', '÷' + fmt(r.untiled / r.traffic, 0)]]);
      o.say('In <b>compiler mode</b> a program makes this choice for every layer, plus the order of tiles, double-buffering and where each tensor lives. In <b>non-compiler mode</b> an engineer makes it once, by hand, and writes it into the firmware.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 18: architecture energy
  LABS.arch = function (el) {
    var o = frame(el, 'Where the energy goes: von Neumann vs NPU vs dataflow', 'An L-layer MLP of width D on a batch of B. Energy per MAC in units of one MAC, using Eyeriss’s normalized costs (RF 1×, PE-to-PE 2×, buffer 6×, DRAM 200×).');
    o.range('l', 'layers L', 1, 32, 1, 8);
    o.range('d', 'width D (log₂)', 6, 13, 1, 10, function (v) { return (1 << v).toLocaleString(); });
    o.range('b', 'batch B (log₂)', 0, 10, 1, 0, function (v) { return (1 << v).toLocaleString(); });
    o.run = function () {
      var L = o.v.l, D = 1 << o.v.d, B = 1 << o.v.b, A = ['cpu', 'npu', 'dataflow'], names = { cpu: 'von Neumann CPU', npu: 'layer-by-layer NPU', dataflow: 'spatial dataflow' };
      var R = A.map(function (a) { return C.archEnergy(L, D, B, a); }), mx = Math.max.apply(null, R.map(function (r) { return r.perMac; })), W = 520, h = '';
      R.forEach(function (r, i) {
        var y = 14 + i * 44, x = 150, sc = (W - 230) / mx, parts = [[r.compute, 'k4'], [r.onchip, 'k2'], [r.dram, 'k5']];
        h += tx(10, y + 18, names[A[i]], 'ui sm');
        parts.forEach(function (pp) { var w = sc * pp[0] / r.macs; h += rc(x, y + 4, w, 22, pp[1], 2); x += w; });
        h += tx(x + 6, y + 19, fmt(r.perMac, 1) + '×', 'sm');
      });
      h += rc(150, 150, 12, 10, 'k4', 2) + tx(166, 159, 'compute', 'sm') + rc(230, 150, 12, 10, 'k2', 2) + tx(246, 159, 'on-chip movement', 'sm') + rc(360, 150, 12, 10, 'k5', 2) + tx(376, 159, 'DRAM', 'sm');
      o.vis.innerHTML = svgW(W, 166, h);
      var wMB = L * D * D / 1048576;
      o.readout([['CPU / MAC', fmt(R[0].perMac, 1)], ['NPU / MAC', fmt(R[1].perMac, 1)], ['dataflow / MAC', fmt(R[2].perMac, 1), 'hl'], ['weights (INT8)', fmt(wMB, 1) + ' MiB', wMB > 200 ? 'bad' : '']]);
      o.say(B === 1 ? 'At batch 1 every weight is used once per fetch, so streaming weights from DRAM costs ~200× a MAC — the NPU is DRAM-bound. Dataflow machines pin weights on chip and pay almost nothing; the catch is that ' + fmt(wMB, 1) + ' MiB of weights must fit in on-chip SRAM, possibly across many chips.' : 'Batching reuses each fetched weight ' + B + ' times, so the NPU’s DRAM cost per MAC falls to ' + fmt(200 / B, 1) + '. The dataflow advantage shrinks as batch grows — one reason dataflow designs target low-latency, small-batch inference.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Pathway Step 3: binary numbers and an adder
  LABS.binary = function (el) {
    var o = frame(el, 'Binary numbers on an 8-bit adder', 'Click bits to flip them. The same eight wires read as an unsigned number (0 … 255) or, with the top bit counting as −128, a signed one (−128 … 127). The adder underneath does not know which one you mean.');
    var st = { a: 100, b: 60 };
    function row(key) {
      var w = document.createElement('div'); w.className = 'cl';
      w.innerHTML = '<span>' + key.toUpperCase() + '</span><div class="chips-row bits" data-k="' + key + '">' + [7, 6, 5, 4, 3, 2, 1, 0].map(function (i) { return '<button type="button" class="lb" data-i="' + i + '">0</button>'; }).join('') + '</div>';
      w.addEventListener('click', function (e) { var i = e.target.getAttribute('data-i'); if (i == null) return; st[key] ^= (1 << +i); o.run(); });
      o.ctl.appendChild(w);
    }
    row('a'); row('b');
    var pre = document.createElement('div'); pre.className = 'chips-row';
    pre.innerHTML = '<button type="button" class="lb" data-p="127,1">127 + 1</button><button type="button" class="lb" data-p="200,100">200 + 100</button><button type="button" class="lb" data-p="251,3">−5 + 3</button><button type="button" class="lb" data-p="128,128">−128 + −128</button>';
    pre.addEventListener('click', function (e) { var v = e.target.getAttribute('data-p'); if (!v) return; v = v.split(','); st.a = +v[0]; st.b = +v[1]; o.run(); });
    o.ctl.appendChild(pre);
    o.run = function () {
      ['a', 'b'].forEach(function (k) { o.ctl.querySelectorAll('[data-k="' + k + '"] [data-i]').forEach(function (b) { var v = (st[k] >> +b.getAttribute('data-i')) & 1; b.textContent = v; b.classList.toggle('on', !!v); }); });
      var r = C.addBits(st.a, st.b, 8), h = '', cw = 52, x0 = 96;
      var wts = [-128, 64, 32, 16, 8, 4, 2, 1];
      h += tx(10, 22, 'weight', 'sm');
      for (var i = 0; i < 8; i++) { var bit = 7 - i, x = x0 + i * cw; h += tx(x + cw / 2, 22, (i === 0 ? '128 / −128' : String(wts[i])), 'sm mid'); }
      h += tx(10, 46, 'carry', 'sm') + tx(10, 72, 'A', 'h') + tx(10, 98, 'B', 'h') + tx(10, 132, 'A + B', 'h');
      for (var j = 0; j < 8; j++) {
        var bt = 7 - j, xx = x0 + j * cw, cin = r.carries[bt];
        if (bt > 0 && cin) h += tx(xx + cw / 2, 46, '1', 'sm mid acc');
        h += rc(xx + 8, 56, cw - 16, 22, (st.a >> bt) & 1 ? 'acb' : 'bx', 4) + tx(xx + cw / 2, 72, String((st.a >> bt) & 1), 'h mid');
        h += rc(xx + 8, 82, cw - 16, 22, (st.b >> bt) & 1 ? 'acb' : 'bx', 4) + tx(xx + cw / 2, 98, String((st.b >> bt) & 1), 'h mid');
        h += rc(xx + 8, 116, cw - 16, 24, (r.sum >> bt) & 1 ? 'k4' : 'bx', 4) + tx(xx + cw / 2, 133, String((r.sum >> bt) & 1), 'h mid');
      }
      h += '<path d="M' + x0 + ' 110 H' + (x0 + 8 * cw) + '" class="ln"/>';
      h += tx(x0 - 8, 133, r.carryOut ? '1' : '', 'h end acc') + tx(10, 160, 'carry out of the top bit = ' + r.carryOut + '  (no wire to put it in: it is dropped)', 'sm');
      o.vis.innerHTML = svgW(x0 + 8 * cw + 10, 170, h);
      var sa = C.signedOf(st.a, 8), sb = C.signedOf(st.b, 8);
      o.readout([['unsigned', st.a + ' + ' + st.b + ' → ' + r.sum, r.unsignedOverflow ? 'bad' : ''], ['signed', sa + ' + ' + sb + ' → ' + r.signed, r.signedOverflow ? 'bad' : 'hl'], ['true sum', String(st.a + st.b) + ' / ' + (sa + sb)], ['carry out', String(r.carryOut)]]);
      o.say(r.signedOverflow ? 'Signed overflow: ' + sa + ' + ' + sb + ' = ' + (sa + sb) + ' does not fit in −128 … 127, so the result wraps around to ' + r.signed + '. Nothing flags it unless extra logic checks.' : r.unsignedOverflow ? 'As unsigned numbers this wrapped (' + (st.a + st.b) + ' > 255), but read as signed it is correct: ' + sa + ' + ' + sb + ' = ' + r.signed + '. Same wires, same adder, two meanings.' : 'Both readings are correct. Try the presets to see the two kinds of overflow.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Pathway Step 4: tick the clock
  LABS.tick = function (el) {
    var o = frame(el, 'Tick the clock: a MAC, one edge at a time', 'The logic (multiplier and adder) recomputes the instant its inputs change. The register changes only when you tick the clock. Step through the dot product [2, 1, 3, 1] · [1, 2, 3, 1].');
    var Wv = [2, 1, 3, 1], Xv = [1, 2, 3, 1], st = { i: 0, acc: 0, hist: [0] };
    var bx = document.createElement('div'); bx.className = 'chips-row';
    bx.innerHTML = '<button type="button" class="lb on" data-a="tick">tick the clock ↑</button><button type="button" class="lb" data-a="reset">reset</button>';
    bx.addEventListener('click', function (e) {
      var a = e.target.getAttribute('data-a'); if (!a) return;
      if (a === 'reset') st = { i: 0, acc: 0, hist: [0] };
      else if (st.i < Wv.length) { st.acc = st.acc + Wv[st.i] * Xv[st.i]; st.i++; st.hist.push(st.acc); }
      o.run();
    });
    o.ctl.appendChild(bx);
    o.run = function () {
      var done = st.i >= Wv.length, w = done ? null : Wv[st.i], x = done ? null : Xv[st.i];
      var prod = done ? 0 : w * x, next = st.acc + prod, h = '';
      h += rc(10, 30, 70, 34, 'k1', 5) + tx(45, 52, 'w = ' + (done ? '—' : w), 'h mid') + rc(10, 80, 70, 34, 'k1', 5) + tx(45, 102, 'x = ' + (done ? '—' : x), 'h mid');
      h += '<path d="M80 47 L120 70 M80 97 L120 76" class="ln"/>' + rc(120, 52, 80, 40, 'k4', 20) + tx(160, 69, '×', 'h mid') + tx(160, 85, String(prod), 'sm mid');
      h += '<path d="M200 72 H240" class="ln"/>' + rc(240, 52, 80, 40, 'k4', 20) + tx(280, 69, '+', 'h mid') + tx(280, 85, done ? '—' : String(next), 'sm mid acc');
      h += '<path d="M320 72 H360" class="ac"/>' + rc(360, 40, 90, 64, 'acb', 5) + tx(405, 66, 'acc', 'h mid') + tx(405, 88, String(st.acc), 'lg mid');
      h += '<path d="M392 104 l13 -10 l13 10" class="ac"/><path d="M405 104 V128 H280 V92" class="ln"/>';
      h += tx(120, 126, 'logic: settled, waiting', 'sm') + tx(360, 126, 'register: changes only on ↑', 'sm');
      h += tx(10, 156, 'acc over time:', 'sm');
      st.hist.forEach(function (v, k) { h += rc(110 + k * 64, 142, 56, 22, k === st.hist.length - 1 ? 'acb' : 'bx', 4) + tx(138 + k * 64, 157, String(v), 'sm mid'); if (k) h += tx(106 + k * 64, 157, '→', 'sm mid'); });
      o.vis.innerHTML = svgW(470, 172, h);
      o.readout([['ticks so far', String(st.i)], ['acc (register)', String(st.acc), 'hl'], ['adder output now', done ? '—' : String(next)], ['answer', done ? String(st.acc) : '…']]);
      o.say(done ? 'Four ticks, four multiply-accumulates: acc = 2·1 + 1·2 + 3·3 + 1·1 = 14. Press reset to watch it again.' : 'Before the tick, the adder already shows ' + next + ' — but acc still holds ' + st.acc + '. At the tick, acc takes in ' + next + ' and the next pair of numbers arrives.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 20: shift an 8-bit word
  function bitRow(code, y, label, opts) {   // 8 bit cells, MSB on the left; opts.fill = indices drawn as fill bits
    var h = tx(4, y + 19, label, 'sm'), o2 = opts || {};
    for (var i = 7; i >= 0; i--) {
      var x = 70 + (7 - i) * 34, b = (code >> i) & 1, cls = (o2.fill && o2.fill.indexOf(i) !== -1) ? 'k3' : b ? 'acb' : 'bx';
      h += rc(x, y, 30, 28, cls, 4) + tx(x + 15, y + 19, String(b), 'h mid');
    }
    return h;
  }
  LABS.shifter = function (el) {
    var o = frame(el, 'Shift an 8-bit number', 'Pick a value, an amount and a kind of shift. A shift by a constant costs no gates — only wiring — so everything you see here is free in hardware except the rounding adder.');
    o.range('x', 'value x (INT8)', -128, 127, 1, -102);
    o.range('s', 'shift amount s', 0, 7, 1, 2);
    o.select('op', 'kind', [['asr', 'x >>> s   arithmetic right (floor)'], ['asr-round', '(x + 2^(s−1)) >>> s   round half up'], ['lsr', 'x >> s   logical right'], ['shl', 'x << s   left']], 'asr');
    o.run = function () {
      var code = C.codeOf(o.v.x, 8), s = o.v.s, op = o.v.op, r = C.shiftOp(code, s, op, 8), fill = [], i;
      if (op === 'shl') for (i = 0; i < s; i++) fill.push(i); else for (i = 0; i < s; i++) fill.push(7 - i);
      var h = bitRow(code, 6, 'x = ' + o.v.x) + bitRow(r.code, 84, 'result', { fill: fill });
      for (i = 0; i < 8; i++) {   // where each input bit lands
        var to = op === 'shl' ? i + s : i - s;
        if (to < 0 || to > 7) continue;
        h += '<path d="M' + (85 + (7 - i) * 34) + ' 36 L' + (85 + (7 - to) * 34) + ' 82" class="ln"/>';
      }
      var droppedTxt = s ? (op === 'shl' ? 'top ' + s + ' bit' + (s > 1 ? 's' : '') + ' fall off' : 'low ' + s + ' bit' + (s > 1 ? 's' : '') + ' fall off: ' + (r.dropped >>> 0).toString(2).padStart(s, '0')) : 'nothing moves';
      h += tx(70, 132, droppedTxt, 'sm') + tx(70, 146, s ? (op === 'shl' ? 'zeros fill the right' : op === 'lsr' ? 'zeros fill the left' : 'copies of the sign bit fill the left (green)') : '', 'sm');
      o.vis.innerHTML = svgW(350, 152, h);
      var exactTxt = op === 'shl' ? o.v.x + ' × 2^' + s + ' = ' + r.exact : (op === 'lsr' ? code : o.v.x) + ' / 2^' + s + ' = ' + fmt(r.exact, 4);
      o.readout([['result bits', (r.code >>> 0).toString(2).padStart(8, '0')], ['result', String(r.value), 'hl'], ['exact', exactTxt], ['error', op === 'shl' ? (r.overflow ? 'overflow' : '0') : fmt(r.err, 4)]]);
      var msg;
      if (op === 'lsr' && o.v.x < 0) msg = 'A logical shift treats the bits as unsigned (' + code + '), so a negative number comes out large and positive. For signed values use <code>&gt;&gt;&gt;</code> on a signed operand.';
      else if (op === 'shl' && r.overflow) msg = o.v.x + ' × 2^' + s + ' = ' + r.exact + ' does not fit in 8 bits: the top bits fell off and the result wrapped to ' + r.signed + '. Widen the result first, or saturate.';
      else if (op === 'asr' && r.err !== 0) msg = 'An arithmetic right shift rounds <b>down</b> (towards −∞): the error is between −1 and 0, never positive, so it adds up as a bias over many values.';
      else if (op === 'asr-round' && s) msg = 'Adding half (2^' + (s - 1) + ' = ' + Math.pow(2, s - 1) + ') before the shift turns the floor into round half up. The error now stays within ±½, and it costs one small adder.';
      else msg = 'This shift is exact: no 1-bits fell off.';
      o.say(msg);
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 21: the fixed-point MAC
  LABS.fxmac = function (el) {
    var o = frame(el, 'A fixed-point MAC, format by format', 'x and w are INT8 codes; their formats say where the binary point is. The product and the accumulator are exact — only the point moves — and all the rounding and clamping happens once, at the end.');
    var q = function (f) { return function (v) { return 'Q' + (7 - v) + '.' + v; }; };
    o.range('xc', 'x code', -128, 127, 1, 21);
    o.range('fx', 'x format', 0, 7, 1, 4, q());
    o.range('wc', 'w code', -128, 127, 1, 64);
    o.range('fw', 'w format', 0, 7, 1, 7, q());
    o.range('k', 'terms K (all equal to x·w)', 0, 10, 1, 0, function (v) { return String(Math.pow(2, v)); });
    o.range('fo', 'output format', 0, 7, 1, 4, q());
    o.run = function () {
      var K = Math.pow(2, o.v.k), m = C.fxmac(o.v.xc, o.v.wc, o.v.fx, o.v.fw, o.v.fo, K), h = '';
      var lane = function (y, bits, frac, label, val, cls) {
        var w = Math.min(11, 176 / bits), x0 = 84, s2 = tx(2, y + 13, label, 'sm');
        for (var b2 = 0; b2 < bits; b2++) s2 += rc(x0 + b2 * w, y, w - 1.2, 18, cls, 1.5);
        var px = x0 + (bits - frac) * w - 0.6;
        if (frac > 0 && frac < bits) s2 += '<path d="M' + px + ' ' + (y - 3) + ' V' + (y + 21) + '" class="ac"/>';
        s2 += tx(x0 + bits * w + 6, y + 13, val, 'sm');
        return s2;
      };
      h += lane(8, 8, o.v.fx, 'x  Q' + (7 - o.v.fx) + '.' + o.v.fx, fmt(m.x, 4), 'k1');
      h += lane(34, 8, o.v.fw, 'w  Q' + (7 - o.v.fw) + '.' + o.v.fw, fmt(m.w, 4), 'k1');
      h += lane(60, 16, o.v.fx + o.v.fw, 'x·w ' + m.prodFmt, String(m.prod), 'k4');
      h += lane(86, m.accBits, o.v.fx + o.v.fw, 'acc ' + m.accFmt, String(m.acc), 'k4');
      h += lane(112, 8, o.v.fo, 'y  Q' + (7 - o.v.fo) + '.' + o.v.fo, fmt(m.yReal, 4), m.sat ? 'k3' : 'acb');
      h += tx(2, 150, 'accent line = binary point · acc has ' + m.guard + ' guard bit' + (m.guard === 1 ? '' : 's'), 'sm');
      o.vis.innerHTML = svgW(350, 156, h);
      o.readout([
        ['product', m.prod + ' in ' + m.prodFmt], ['accumulator', m.accBits + ' bits (16 + ' + m.guard + ' guard)'],
        ['rescale', m.shift > 0 ? '(acc + 2^' + (m.shift - 1) + ') >>> ' + m.shift : m.shift === 0 ? 'none' : '<< ' + (-m.shift)],
        ['y code', String(m.y) + (m.sat ? ' (saturated)' : ''), 'hl'], ['y value', fmt(m.yReal, 4)], ['exact K·x·w', fmt(m.exact, 4)]
      ]);
      var step = Math.pow(2, -o.v.fo);
      o.say(m.sat ? 'The exact result, ' + fmt(m.exact, 4) + ', is outside what ' + 'Q' + (7 - o.v.fo) + '.' + o.v.fo + ' can hold (' + fmt(-128 * step, 4) + ' … ' + fmt(127 * step, 4) + '), so the output clamps to ' + m.y + '. Without saturation it would have wrapped to ' + (((m.raw + 128) % 256 + 256) % 256 - 128) + '.'
        : m.shift > 0 ? 'Dropping ' + m.shift + ' fraction bits with round half up leaves an error of at most half an output step (' + fmt(step / 2, 4) + '). Here it is ' + fmt(m.yReal - m.exact, 4) + '.'
        : 'The output has at least as many fraction bits as the product, so nothing is rounded away: the point only moves.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 22: valid/ready traffic
  LABS.handshake = function (el) {
    var o = frame(el, 'Valid, ready and a buffer between them', 'A producer offers a new beat with probability p each cycle and holds it until it is taken; a consumer is ready with probability q. Every beat is numbered and checked for order at the far end. 20,000 beats per run, same random seed each time.');
    var pct = function (v) { return Math.round(v * 100) + ' %'; };
    o.range('p', 'producer has data (p)', 0.05, 1, 0.05, 0.5, pct);
    o.range('q', 'consumer ready (q)', 0.05, 1, 0.05, 0.5, pct);
    o.select('buf', 'between them', [['wire', 'a wire (direct)'], ['skid', 'skid buffer'], ['fifo2', 'FIFO, 2 deep'], ['fifo4', 'FIFO, 4 deep'], ['fifo8', 'FIFO, 8 deep'], ['fifo16', 'FIFO, 16 deep'], ['fifo32', 'FIFO, 32 deep']], 'wire');
    o.run = function () {
      var b = o.v.buf, kind = b.indexOf('fifo') === 0 ? 'fifo' : b, depth = kind === 'fifo' ? +b.slice(4) : 0;
      var r = C.handshakeSim(kind, depth, o.v.p, o.v.q, 20000, 7, 24), direct = C.directThroughput(o.v.p, o.v.q), ideal = Math.min(o.v.p, o.v.q);
      var h = '', W = 350, bar = function (y, v, lab, cls) { return tx(2, y + 13, lab, 'sm') + rc(110, y, 200 * v, 18, cls, 3) + tx(114 + 200 * v, y + 13, fmt(v, 3), 'sm'); };
      h += bar(4, r.throughput, 'measured', 'acb') + bar(26, direct, 'direct pq/(p+q−pq)', 'bx') + bar(48, ideal, 'ideal min(p, q)', 'k2');
      var rows = [['s_valid', 'sv'], ['s_ready', 'sr'], ['m_valid', 'mv'], ['m_ready', 'mr']], cw = 11;
      h += tx(2, 86, 'first ' + r.trace.length + ' cycles · filled = high · accent = beat moved', 'sm');
      rows.forEach(function (rw, i) {
        var y = 94 + i * 18;
        h += tx(2, y + 11, rw[0], 'sm');
        r.trace.forEach(function (c, k) {
          var on = c[rw[1]], moved = (i < 2 && c.inF) || (i >= 2 && c.outF);
          h += rc(60 + k * cw, y, cw - 2, 13, moved ? 'acb' : on ? 'k4' : 'bx', 2);
        });
      });
      o.vis.innerHTML = svgW(W, 168, h);
      var cost = C.BUFCOST[b];
      o.readout([['throughput', fmt(r.throughput, 3) + ' /cycle', 'hl'], ['direct formula', fmt(direct, 3)], ['ideal', fmt(ideal, 3)],
        ['delivered in order', r.got + ' of 20000' + (r.bad ? ', ' + r.bad + ' bad' : '')], ['cost, 16-bit data', cost[0] + ' flip-flops · ' + cost[1] + ' GE']]);
      var gap = ideal - r.throughput;
      o.say(kind === 'wire' ? 'With nothing between them, a beat moves only when both sides are willing in the same cycle, so the link loses ' + fmt(ideal - direct, 3) + ' beats per cycle against the ideal.'
        : gap < 0.01 ? 'This buffer is deep enough for this traffic: the link runs within 1 % of min(p, q).'
        : 'The buffer absorbs short mismatches; ' + fmt(gap, 3) + ' beats per cycle are still lost to longer runs of stalls. Try a deeper FIFO — and watch the flip-flops double.');
    };
    o.run();
  };

  // ---------------------------------------------------------------- Ch 25: unroll factor
  LABS.unroll = function (el) {
    var o = frame(el, 'Unroll a dot product', 'The measured cost of each version from this chapter (toy HLS at UNROLL = 1 … 16, and the hand-written 4-lane design), with area × time as the figure of merit: total gates, flip-flops at 5.67 GE, times cycles per call. Lower is better.');
    o.range('i', 'UNROLL factor', 0, 4, 1, 2, function (v) { return String(C.UNROLL[v].u); });
    o.check('ov', 'hide the start cycle (overlap calls)', false);
    o.run = function () {
      var row = C.UNROLL[o.v.i], c = C.unrollCost(row, o.v.ov), all = C.UNROLL.map(function (r2) { return C.unrollCost(r2, o.v.ov).areaTime; });
      var hand = C.unrollCost(C.UNROLL_HAND, o.v.ov), mx = Math.max.apply(null, all.concat([hand.areaTime])), best = all.indexOf(Math.min.apply(null, all)), h = '';
      C.UNROLL.forEach(function (r2, k) {
        var x = 6 + k * 57, hgt = 110 * all[k] / mx;
        h += rc(x, 130 - hgt, 44, hgt, k === o.v.i ? 'acb' : k === best ? 'k2' : 'bx', 3) + tx(x + 22, 125 - hgt, fmt(all[k], 1), 'sm mid') + tx(x + 22, 144, 'U=' + r2.u, 'sm mid');
      });
      var hx = 6 + 5 * 57, hh = 110 * hand.areaTime / mx;
      h += rc(hx, 130 - hh, 44, hh, 'k5', 3) + tx(hx + 22, 125 - hh, fmt(hand.areaTime, 1), 'sm mid') + tx(hx + 22, 144, 'hand', 'sm mid');
      h += tx(2, 162, 'kGE × cycles per call' + (o.v.ov ? ' · start cycle hidden' : '') + ' · green = lowest', 'sm');
      o.vis.innerHTML = svgW(350, 168, h);
      o.readout([['multipliers', String(row.u)], ['cycles per call', String(c.cycles)], ['logic GE', String(row.ge)], ['flip-flops', String(row.ff)],
        ['logic depth', row.depth + ' gates'], ['area × time', fmt(c.areaTime, 1) + ' kGE·cycles', 'hl'], ['time per call', c.gateDelays + ' gate delays']]);
      o.say(o.v.ov ? 'With the start cycle hidden, each doubling of lanes halves the cycles exactly, and since the fixed parts (accumulator, control, flip-flops) are shared, the widest version wins: the best factor moves to ' + C.UNROLL[best].u + '. Real HLS tools pipeline calls for this reason.'
        : 'Each call spends one cycle starting. That is 1 cycle in ' + C.UNROLL[0].cyc + ' at UNROLL=1 but 1 in 2 at UNROLL=16, so area × time is lowest in the middle, at UNROLL=' + C.UNROLL[best].u + '. Logic depth also grows with the lanes (' + C.UNROLL[0].depth + ' → ' + C.UNROLL[4].depth + ' gates), so the wide versions also need a slower clock.');
    };
    o.run();
  };

  function boot() {
    document.querySelectorAll('.lab[data-lab]').forEach(function (el) {
      var f = LABS[el.getAttribute('data-lab')];
      if (f) { try { f(el); } catch (e) { el.innerHTML = '<p class="lab-d">Lab failed to start: ' + esc(e.message) + '</p>'; } }
    });
  }
  window.HWLabs = LABS;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
