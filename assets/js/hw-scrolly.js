/* ==========================================================================
   Hardware Engineering — The Big Picture: a scroll-driven stage.
   <div class="scrolly"> holds a sticky .sc-stage and a column of
   <section class="sc-step" data-scene="N"> cards. As a card reaches the
   reading line, the stage draws scene N: zooming in from a PyTorch layer to
   a single transistor, back out to a packaged chip, then through how the
   chip is made and how its numbers are proven. Numbers on the stage come from
   hw-core.js (the same functions the chapters and labs use).
   ========================================================================== */
(function () {
  'use strict';
  var root = document.querySelector('.scrolly');
  if (!root) return;
  var C = window.HWC || {};
  var HW = window.HW || { base: '' };

  // ------------------------------------------------------------ helpers
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function T(x, y, s, c) { return '<text x="' + x + '" y="' + y + '"' + (c ? ' class="' + c + '"' : '') + '>' + esc(s) + '</text>'; }
  function R(x, y, w, h, c, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (rx == null ? 5 : rx) + '" class="' + (c || 'bx') + '"/>'; }
  function P(d, c) { return '<path d="' + d + '" class="' + (c || 'ln') + '"/>'; }
  function Cc(x, y, r, c) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" class="' + (c || 'bx') + '"/>'; }
  function G(inner, d, extra) { return '<g class="in' + (extra ? ' ' + extra : '') + '" style="--d:' + (d || 0) + 's">' + inner + '</g>'; }
  function A(x1, y1, x2, y2, c) {
    var a = Math.atan2(y2 - y1, x2 - x1), s = 7, ac = (c || '').indexOf('ac') !== -1;
    var h = 'M' + x2 + ' ' + y2 + ' L' + (x2 - s * Math.cos(a - .45)) + ' ' + (y2 - s * Math.sin(a - .45)) + ' L' + (x2 - s * Math.cos(a + .45)) + ' ' + (y2 - s * Math.sin(a + .45)) + 'Z';
    return '<path d="M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + '" class="' + (c || 'ln') + '"/><path d="' + h + '" style="fill:' + (ac ? 'var(--acc)' : 'var(--ink-3)') + '"/>';
  }
  function dot(path, dur, begin, r) { return '<circle r="' + (r || 4) + '" class="tok"><animateMotion dur="' + dur + 's" begin="' + (begin || 0) + 's" repeatCount="indefinite" path="' + path + '"/></circle>'; }
  function code(x, y, w, lines, title) {
    var h = 26 + lines.length * 17, s = R(x, y, w, h, 'bk', 8);
    if (title) s += T(x + 10, y + 15, title, 'sm');
    lines.forEach(function (l, i) { s += '<text x="' + (x + 12) + '" y="' + (y + (title ? 34 : 20) + i * 17) + '" class="code">' + l + '</text>'; });
    return s;
  }
  function kw(s) { return '<tspan class="ck">' + s + '</tspan>'; }
  function cm(s) { return '<tspan class="cs">' + s + '</tspan>'; }
  function flowBar(k) {
    var st = ['spec', 'RTL', 'simulate', 'synthesize', 'layout', 'tape-out', 'fab', 'bring-up'], s = '', w = 74;
    st.forEach(function (n, i) {
      var x = 24 + i * w, on = i === k, past = i < k;
      s += R(x, 386, w - 8, 22, on ? 'acb' : past ? 'k2' : 'bx', 11) + T(x + (w - 8) / 2, 401, n, 'sm mid' + (on ? ' acc' : ''));
      if (i) s += P('M' + (x - 8) + ' 397 h8', 'ln2');
    });
    return s;
  }
  var fmt = function (v) { return Math.round(v).toLocaleString('en-US'); };

  // ------------------------------------------------------------ scenes
  // Each scene: act index, title, scale badge, draw() → SVG inner (640 × 420), optional run(svg) → stop()
  var ACTS = ['Zoom in', 'Zoom out', 'How it is made', 'Getting the numbers right', 'The room'];
  var MAC = C.macGE ? C.macGE(8, 1024, 'stdcell') : { mul: 384, add: 139, reg: 147, acc: 26, total: 670 };
  var macUm2 = C.geToMm2 ? C.geToMm2(MAC.total, 'n7') * 1e6 : 39;
  var arrMm2 = C.geToMm2 ? C.geToMm2(4096 * MAC.total, 'n7') : 0.16;
  var die = C.dieCost ? C.dieCost(150, C.WAFER.n5, 0.1, 'murphy') : { dpw: 416, yield: 0.86, cost: 47 };
  var W = [[1, 0, 2, 1], [2, 1, 3, 1], [0, 3, 1, 2], [1, 2, 0, 3]], X = [1, 2, 3, 1];
  var Y = W.map(function (r) { return r.reduce(function (a, w, i) { return a + w * X[i]; }, 0); });
  var ROW = 1, ACC = [], run = 0;
  W[ROW].forEach(function (w, i) { run += w * X[i]; ACC.push(run); });

  var S = [];
  // ---------------- Act I: zoom in
  S.push({ act: 0, title: 'Your model is a pile of dot products', scale: 'software · one nn.Linear', draw: function () {
    var s = '';
    s += G(code(20, 14, 600, ['y = layer(x)        ' + cm('# nn.Linear(4, 4) computes y = W · x')]), 0);
    var cx = 70, cy = 92, c = 46, i, j;
    for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) s += G(R(cx + j * c, cy + i * c, c - 6, c - 6, i === ROW ? 'acb' : 'bx', 6) + T(cx + j * c + (c - 6) / 2, cy + i * c + 26, W[i][j], 'lg mid'), .1 + (i * 4 + j) * .03);
    s += T(cx + 2 * c - 3, cy - 12, 'weights W', 'sm mid');
    s += T(cx + 4 * c + 18, cy + 2 * c, '×', 'big mid');
    for (i = 0; i < 4; i++) s += G(R(cx + 4 * c + 40, cy + i * c, c - 6, c - 6, 'k1', 6) + T(cx + 4 * c + 40 + (c - 6) / 2, cy + i * c + 26, X[i], 'lg mid'), .7 + i * .05);
    s += T(cx + 4 * c + 60, cy - 12, 'input x', 'sm mid');
    s += T(cx + 5 * c + 52, cy + 2 * c, '=', 'big mid');
    for (i = 0; i < 4; i++) s += G(R(cx + 5 * c + 74, cy + i * c, c - 6, c - 6, i === ROW ? 'acb' : 'k2', 6) + T(cx + 5 * c + 74 + (c - 6) / 2, cy + i * c + 26, Y[i], 'lg mid'), 1 + i * .05);
    s += T(cx + 5 * c + 94, cy - 12, 'output y', 'sm mid');
    s += G(T(480, 150, 'one output =', 'ui') + T(480, 170, 'one dot product:', 'ui') + T(480, 196, W[ROW].map(function (w, k) { return w + '·' + X[k]; }).join(' + '), 'code') + T(480, 220, '= ' + Y[ROW], 'lg acc'), 1.4);
    s += G(T(320, 322, 'This tiny layer: 16 multiplies and 12 additions.', 'h mid'), 1.8);
    s += G(T(320, 346, 'A 7-billion-parameter language model: about 7 billion multiply-adds for every token.', 'ui mid'), 2.2);
    s += G(T(320, 372, 'Question: what physically happens when one of them runs?', 'ui mid acc'), 2.6);
    return s;
  } });
  S.push({ act: 0, title: 'A dot product is one multiply-accumulate after another', scale: 'one output · four ticks', draw: function () {
    var s = T(320, 30, 'acc ← acc + w · x     (repeat for every pair, then read acc)', 'code mid');
    for (var k = 0; k < 4; k++) {
      var x = 40 + k * 150, d = .3 + k * .8, h = ACC[k] * 12;
      s += G(R(x, 60, 120, 54, 'bx', 8) + T(x + 60, 82, 'w = ' + W[ROW][k] + ',  x = ' + X[k], 'ui mid') + T(x + 60, 102, 'w · x = ' + (W[ROW][k] * X[k]), 'h mid'), d);
      s += G(A(x + 60, 116, x + 60, 140, 'ac'), d + .2);
      s += G(R(x + 30, 330 - h, 60, h, 'acb', 4) + T(x + 60, 322 - h, 'acc = ' + ACC[k], 'h mid acc'), d + .35);
      s += G(T(x + 60, 352, 'tick ' + (k + 1), 'sm mid'), d);
      if (k) s += G(P('M' + (x - 30) + ' ' + (330 - ACC[k - 1] * 12) + ' H' + (x + 30), 'ln dash'), d + .3);
    }
    s += P('M30 330 H620', 'ln');
    s += G(T(320, 388, 'Multiply, add to a running total, remember the total, repeat: a MAC (multiply-accumulate).', 'ui mid'), 3.6);
    return s;
  } });
  S.push({ act: 0, title: 'A MAC is three parts: a multiplier, an adder and a register', scale: '≈ ' + Math.round(Math.sqrt(macUm2)) + ' µm across · INT8 MAC at 7 nm', draw: function () {
    var s = '';
    s += G(R(30, 110, 70, 40, 'k1', 6) + T(65, 135, 'w (8 bit)', 'sm mid') + R(30, 210, 70, 40, 'k1', 6) + T(65, 235, 'x (8 bit)', 'sm mid'), 0);
    s += G(A(100, 130, 168, 165) + A(100, 230, 168, 195), .2);
    s += G(Cc(200, 180, 32, 'k4') + T(200, 188, '×', 'big mid') + T(200, 238, 'multiplier', 'h mid') + T(200, 254, '≈ ' + fmt(MAC.mul) + ' gates', 'sm mid'), .4);
    s += G(A(232, 180, 300, 180) + T(266, 172, '16 bit', 'sm mid'), .7);
    s += G(Cc(332, 180, 32, 'k4') + T(332, 188, '+', 'big mid') + T(332, 124, 'adder', 'h mid') + T(332, 140, '≈ ' + fmt(MAC.add) + ' gates', 'sm mid'), .9);
    s += G(A(364, 180, 430, 180) + T(398, 172, MAC.acc + ' bit', 'sm mid'), 1.2);
    s += G(R(430, 140, 96, 80, 'acb', 6) + T(478, 172, 'acc', 'lg mid') + T(478, 190, 'register', 'sm mid') + P('M486 220 l16 -13 l16 13', 'ac') + T(500, 238, 'register', 'h mid') + T(500, 254, '≈ ' + fmt(MAC.reg) + ' gates', 'sm mid'), 1.4);
    s += G(P('M450 220 V292 H332 V212', 'ac') + T(391, 310, 'feedback: the total goes round again', 'sm mid acc'), 1.8);
    s += G(P('M478 70 V140', 'ln dash') + T(478, 62, 'clock ↑', 'h mid acc') + Cc(478, 92, 6, 'acb blink'), 2.1);
    s += G(A(526, 180, 600, 180, 'ac') + T(606, 184, 'y', 'lg'), 2.3);
    s += dot('M100 130 L168 165 L232 180 L300 180 L364 180 L430 180', 2.4, 2.4);
    s += G(T(320, 360, 'The register is the only part that remembers. It updates once per tick of the clock.', 'ui mid'), 2.6);
    s += G(T(320, 384, 'Total ≈ ' + fmt(MAC.total) + ' gate-equivalents ≈ ' + Math.round(macUm2) + ' µm² at 7 nm.', 'sm mid'), 2.9);
    return s;
  } });
  S.push({ act: 0, title: 'An adder is a chain of logic gates', scale: 'a full adder · five gates', draw: function () {
    var a = [0, 1, 1, 0], b = [0, 0, 1, 1], s = '', c = 0, sum = [], car = [0];
    for (var i = 3; i >= 0; i--) { var t = a[i] + b[i] + c; sum[i] = t & 1; c = t >> 1; car.unshift(c); }
    s += G(T(60, 36, 'carry', 'sm') + T(60, 60, 'a = 6', 'ui') + T(60, 84, 'b = 3', 'ui') + T(60, 112, 'sum = 9', 'h acc'), 0);
    for (var k = 0; k < 4; k++) {
      var x = 160 + k * 40;
      s += G(T(x, 36, car[k + 1] && k < 3 ? '1' : ' ', 'sm mid acc') + T(x, 60, a[k], 'code mid') + T(x, 84, b[k], 'code mid') + T(x, 112, sum[k], 'lg mid acc'), .1 + (3 - k) * .25);
    }
    s += P('M140 94 H310', 'ln');
    s += G(T(340, 60, 'Binary: each column is a power of two (8, 4, 2, 1).', 'sm') + T(340, 78, 'Add column by column, right to left,', 'sm') + T(340, 96, 'carrying a 1 when a column overflows.', 'sm'), .4);
    for (var f = 0; f < 4; f++) {
      var fx = 470 - f * 130;
      s += G(R(fx, 150, 92, 52, f === 0 ? 'acb' : 'k4', 8) + T(fx + 46, 174, 'full adder', 'h mid') + T(fx + 46, 192, 'bit ' + f, 'sm mid'), .8 + f * .3);
      if (f < 3) s += G(A(fx, 176, fx - 36, 176, 'ac') + T(fx - 18, 168, 'carry', 'sm mid'), 1 + f * .3);
    }
    s += G(P('M516 202 L560 238 H600', 'ln dash') + P('M516 202 L72 238 H40', 'ln dash'), 2);
    s += G(R(40, 238, 560, 128, 'bk', 10), 2.1);
    var g = function (x, y, n, d) { return G(R(x, y, 64, 30, 'k1', 7) + T(x + 32, y + 20, n, 'h mid'), d); };
    s += g(110, 256, 'XOR', 2.3) + g(250, 256, 'XOR', 2.5) + g(110, 316, 'AND', 2.4) + g(250, 316, 'AND', 2.6) + g(390, 286, 'OR', 2.8);
    s += G(P('M70 266 H110 M70 278 H110 M174 271 H250 M90 266 V326 H110 M100 278 V338 H110 M200 271 V326 H250 M150 352 H230 V338 H250 M174 331 H350 V296 H390 M314 331 H330 V306 H390', 'ln2') + T(60, 262, 'a', 'sm') + T(60, 284, 'b', 'sm') + T(140, 362, 'carry in', 'sm'), 2.5);
    s += G(A(314, 271, 520, 271, 'ac') + T(530, 275, 'sum', 'h acc') + A(454, 301, 520, 301, 'ac') + T(530, 305, 'carry out', 'h acc'), 3);
    s += G(T(320, 398, 'Five gates add one column. An 8-bit adder chains eight of them; a multiplier is rows of adders.', 'ui mid'), 3.3);
    return s;
  } });
  S.push({ act: 0, title: 'A gate is four transistors used as switches', scale: 'a NAND gate · 4 transistors', draw: function () {
    var s = '';
    s += G(P('M90 50 H380', 'ln') + T(388, 54, 'supply ≈ 0.7 V  (= 1)', 'sm') + P('M90 370 H380', 'ln') + T(388, 374, 'ground 0 V  (= 0)', 'sm'), 0);
    // pull-up: two p-switches in parallel from VDD to OUT; pull-down: two n-switches in series to ground
    s += '<g class="in" style="--d:.2s">' + P('M170 50 V90 M290 50 V90 M170 150 V190 M290 150 V190 M170 190 H290 M230 190 V230 M230 290 V310 M230 350 V370', 'ln') + '</g>';
    s += '<g id="swPA"></g><g id="swPB"></g><g id="swNA"></g><g id="swNB"></g>';
    s += G(A(230, 190, 420, 190, 'ln') + T(430, 194, 'OUT', 'h'), .5);
    s += '<g id="nandIO"></g>';
    s += G(T(470, 250, 'A   B   OUT', 'code') + '<g id="nandTT"></g>', .7);
    s += G(T(320, 404, 'p-switches close on 0 and pull OUT up to 1; n-switches close on 1 and pull it down to 0.', 'sm mid'), 1);
    return s;
  }, run: function (svg) {
    var k = 0, tt = [[0, 0], [0, 1], [1, 0], [1, 1]];
    function sw(id, x, y1, y2, on, lab) {
      var g = svg.querySelector('#' + id); if (!g) return;
      g.innerHTML = '<path class="' + (on ? 'on-wire' : 'off-wire') + '" d="M' + x + ' ' + y1 + (on ? ' V' + y2 : ' L' + (x + 22) + ' ' + (y2 - 10)) + '"/>' + R(x - 76, (y1 + y2) / 2 - 11, 62, 22, on ? 'acb' : 'bx', 5) + T(x - 45, (y1 + y2) / 2 + 4, lab, 'h mid') + Cc(x, y1, 3, 'acb') + Cc(x, y2, 3, 'acb');
    }
    function step() {
      var a = tt[k][0], b = tt[k][1], out = (a && b) ? 0 : 1;
      sw('swPA', 170, 90, 150, !a, 'p · A=' + a); sw('swPB', 290, 90, 150, !b, 'p · B=' + b);
      sw('swNA', 230, 230, 290, !!a, 'n · A=' + a); sw('swNB', 230, 310, 350, !!b, 'n · B=' + b);
      var io = svg.querySelector('#nandIO');
      if (io) io.innerHTML = T(470, 170, 'inputs A=' + a + ' B=' + b, 'ui') + T(470, 214, 'OUT = ' + out, 'lg acc');
      var t = svg.querySelector('#nandTT');
      if (t) t.innerHTML = tt.map(function (r, i) { var o = (r[0] && r[1]) ? 0 : 1; return (i === k ? R(462, 258 + i * 22, 110, 20, 'acb', 4) : '') + T(470, 273 + i * 22, r[0] + '   ' + r[1] + '    ' + o, 'code'); }).join('');
      k = (k + 1) % 4;
    }
    step(); var id = setInterval(step, 1500);
    return function () { clearInterval(id); };
  } });
  S.push({ act: 0, title: 'A transistor is a switch flipped by a voltage', scale: 'a transistor · tens of nanometres', draw: function () {
    var s = '';
    function tr(x, on, d) {
      var g = '';
      g += R(x, 160, 230, 110, 'k3', 8) + T(x + 115, 290, 'silicon', 'sm mid');
      g += R(x + 14, 160, 54, 34, 'k1', 4) + T(x + 41, 182, 'source', 'sm mid') + R(x + 162, 160, 54, 34, 'k1', 4) + T(x + 189, 182, 'drain', 'sm mid');
      g += R(x + 74, 124, 82, 30, on ? 'acb' : 'bx', 4) + T(x + 115, 144, 'gate', 'h mid') + R(x + 74, 154, 82, 6, 'bk', 1);
      g += P('M' + (x + 115) + ' 124 V96', 'ln') + T(x + 115, 88, on ? 'gate at 0.7 V' : 'gate at 0 V', 'h mid' + (on ? ' acc' : ''));
      if (on) { g += R(x + 68, 161, 94, 8, 'acb', 2) + T(x + 115, 214, 'a channel forms', 'sm mid acc'); }
      else g += T(x + 115, 214, 'no channel', 'sm mid');
      g += T(x + 115, 326, on ? 'ON: current flows' : 'OFF: no current', 'lg mid' + (on ? ' acc' : ''));
      g += T(x + 115, 348, on ? 'the switch is closed' : 'the switch is open', 'ui mid');
      return G(g, d);
    }
    s += tr(60, false, .1) + tr(350, true, .6);
    s += dot('M378 168 L566 168', 1.2, .9, 3.5);
    s += G(T(320, 36, 'A bit is a voltage on a wire: about 0 V means 0, about 0.7 V means 1.', 'h mid'), 0);
    s += G(T(320, 390, 'Every chip is billions of these switches, wired so that switches flip other switches.', 'ui mid'), 1.4);
    s += G(T(320, 410, 'This is the bottom. Everything above is built from it — now zoom back out.', 'sm mid acc'), 1.8);
    return s;
  } });
  // ---------------- Act II: zoom out
  S.push({ act: 1, title: 'Registers and logic, ticking together: RTL', scale: 'a description, not a drawing', draw: function () {
    var s = '', xs = [40, 220, 400];
    xs.forEach(function (x, i) { s += G(R(x, 70, 34, 150, 'acb', 4) + P('M' + (x + 6) + ' 220 l11 -10 l11 10', 'ac') + T(x + 17, 62, 'register', 'sm mid'), .1 + i * .2); });
    [[74, 'logic', '× then +'], [254, 'logic', 'compare, mux']].forEach(function (c, i) { s += G('<path d="M' + (c[0] + 18) + ' 110 q 0 -28 34 -28 q 18 -24 52 -6 q 40 -6 36 30 q 22 22 -6 46 q 4 34 -36 30 q -26 24 -56 4 q -30 6 -30 -30 q -18 -24 6 -46z" class="k4"/>' + T(c[0] + 73, 140, c[1], 'h mid') + T(c[0] + 73, 158, c[2], 'sm mid'), .5 + i * .2); });
    s += G(P('M20 260 H470', 'ln') + T(20, 280, 'clock', 'sm'), .8);
    for (var t = 0; t < 8; t++) s += G(P('M' + (60 + t * 52) + ' 260 v-10 h26 v10', 'ln'), .8);
    s += dot('M57 145 L238 145', 2, 1, 5) + dot('M237 145 L418 145', 2, 1, 5) + dot('M417 145 L480 145', 2, 1, 5);
    s += G(code(470, 60, 160, [kw('always') + ' @(' + kw('posedge') + ' clk)', '  acc <= acc + w*x;'], 'Verilog'), 1.3);
    s += G(T(470, 150, 'Writing down, for each', 'sm') + T(470, 166, 'register, what it takes', 'sm') + T(470, 182, 'in at the next tick =', 'sm') + T(470, 202, 'register-transfer level', 'h acc'), 1.6);
    s += G(T(320, 330, 'Every digital chip is this picture repeated: registers hold values; logic between them computes;', 'ui mid'), 2);
    s += G(T(320, 352, 'on each tick of the clock, every register takes in what its logic produced — all at once.', 'ui mid'), 2.2);
    s += G(T(320, 384, 'Engineers write it in a hardware description language (Verilog); tools turn it into gates.', 'sm mid'), 2.5);
    return s;
  } });
  S.push({ act: 1, title: 'Copy the MAC thousands of times: the MAC array', scale: '4,096 MACs ≈ ' + arrMm2.toFixed(2) + ' mm² at 7 nm', draw: function () {
    var s = '', n = 8, c = 34, x0 = 180, y0 = 60;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) s += '<g class="in" style="--d:' + ((i + j) * .05).toFixed(2) + 's">' + R(x0 + j * c, y0 + i * c, c - 6, c - 6, 'acb pulse', 4) + '</g>';
    s += G(T(x0 + n * c / 2, 46, 'weights, loaded once and kept in place', 'sm mid'), .5);
    for (var r = 0; r < n; r++) s += G(A(110, y0 + r * c + 14, x0 - 6, y0 + r * c + 14, 'ln'), .6 + r * .03);
    s += G(T(100, 50, 'activations', 'sm end') + T(100, 64, 'stream in →', 'sm end'), .6);
    for (var q = 0; q < n; q++) s += G(A(x0 + q * c + 14, y0 + n * c, x0 + q * c + 14, y0 + n * c + 26, 'ac'), .9 + q * .03);
    s += G(T(x0 + n * c / 2, y0 + n * c + 44, 'sums flow out', 'sm mid acc'), 1);
    for (var k = 0; k < n; k++) s += dot('M110 ' + (y0 + k * c + 14) + ' L' + (x0 + n * c) + ' ' + (y0 + k * c + 14), 3, k * .15, 3);
    s += G(T(462, 90, 'Each square is one MAC.', 'h') + T(462, 112, 'All tick on one clock:', 'sm') + T(462, 128, '64 here = 64 multiply-', 'sm') + T(462, 144, 'adds per tick. Real NPUs', 'sm') + T(462, 160, 'have thousands.', 'sm') + T(462, 196, '4,096 × 2 ops × 1 GHz', 'code') + T(462, 214, '≈ 8 TOPS', 'lg acc'), 1.2);
    s += G(T(320, 400, 'This grid is where every matrix multiply and convolution in your model physically happens.', 'ui mid'), 1.6);
    return s;
  } });
  S.push({ act: 1, title: 'Feed it: memories around the array', scale: 'the accelerator (NPU) · a few mm²', draw: function () {
    var s = '', E = C.EYERISS || { mac: 1, rf: 1, buf: 6, dram: 200 };
    s += G(R(200, 120, 150, 120, 'k4', 8) + T(275, 175, 'MAC array', 'h mid'), 0);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 5; j++) s += G(R(216 + j * 24, 190 + i * 10, 18, 7, 'acb', 1), .05);
    s += G(R(40, 120, 130, 120, 'k2', 8) + T(105, 170, 'weight buffer', 'h mid') + T(105, 188, 'SRAM', 'sm mid') + A(170, 180, 198, 180, 'ac'), .3);
    s += G(R(200, 40, 150, 52, 'k2', 8) + T(275, 62, 'activation buffer', 'h mid') + T(275, 80, 'SRAM + line buffer', 'sm mid') + A(275, 92, 275, 118, 'ac'), .5);
    s += G(R(380, 120, 130, 120, 'k6', 8) + T(445, 165, 'accumulators', 'h mid') + T(445, 183, '→ requantize', 'sm mid') + T(445, 199, '→ 8-bit output', 'sm mid') + A(352, 180, 378, 180, 'ac'), .7);
    s += G(R(40, 290, 470, 34, 'k5', 8) + T(275, 312, 'DMA engine: moves blocks between the chip and DRAM', 'h mid'), .9);
    s += G(P('M275 324 V350', 'ln dash') + R(140, 350, 270, 40, 'bk', 8) + T(275, 375, 'DRAM — off the chip', 'h mid'), 1.1);
    s += G(P('M105 240 V288 M445 240 V288 M275 92 C 275 100, 160 100, 160 288', 'ln2'), 1);
    var bars = [['MAC', E.mac], ['register', E.rf], ['SRAM', E.buf], ['DRAM', E.dram]];
    s += G(T(540, 40, 'energy per access', 'h') + T(540, 56, '(one MAC = 1)', 'sm'), 1.3);
    bars.forEach(function (b, k) { var h = Math.max(3, Math.log10(b[1] * 10) * 70); s += G(R(540 + k * 24, 330 - h, 18, h, k === 3 ? 'acb' : 'k1', 2) + T(549 + k * 24, 322 - h, b[1] + '×', 'sm mid') + '<text x="' + (553 + k * 24) + '" y="342" class="sm" transform="rotate(50 ' + (553 + k * 24) + ' 342)">' + b[0] + '</text>', 1.5 + k * .15); });
    s += G(T(320, 412, 'Moving a number costs far more energy than computing with it — so accelerators are mostly memory.', 'sm mid'), 2.1);
    return s;
  } });
  S.push({ act: 1, title: 'The accelerator is one block on a system-on-chip', scale: 'the die · ≈ 10 × 10 mm', draw: function () {
    var s = G(R(20, 20, 600, 380, 'bk', 14), 0);
    for (var i = 0; i < 28; i++) s += G(R(36 + i * 20.5, 26, 10, 7, 'ln2', 1) + R(36 + i * 20.5, 387, 10, 7, 'ln2', 1), .05);
    function blk(x, y, w, h, c, a, b, d) { return G(R(x, y, w, h, c, 6) + T(x + 8, y + 16, a, 'h') + (b ? T(x + 8, y + 31, b, 'sm') : ''), d); }
    s += blk(44, 44, 150, 130, 'k1', 'CPU cluster (AP)', 'runs Linux + driver', .2);
    for (var c = 0; c < 4; c++) s += G(R(56 + (c % 2) * 66, 86 + Math.floor(c / 2) * 40, 58, 32, 'bx', 3) + T(85 + (c % 2) * 66, 106 + Math.floor(c / 2) * 40, 'core', 'sm mid'), .3);
    s += blk(214, 44, 260, 170, 'k4', 'NPU', 'MAC array + buffers', .4);
    for (var a = 0; a < 10; a++) for (var b = 0; b < 5; b++) s += '<g class="in" style="--d:.5s">' + R(230 + a * 22, 92 + b * 22, 16, 16, 'acb pulse', 2) + '</g>';
    s += blk(214, 226, 260, 70, 'k2', 'SRAM', 'megabytes of on-chip memory', .6);
    s += blk(44, 188, 150, 70, 'k5', 'camera / DSP', '', .7);
    s += blk(44, 270, 70, 50, 'k3', 'OTP', 'trims', .8) + blk(124, 270, 70, 50, 'k1', 'PLL', 'clocks', .8);
    s += blk(44, 334, 430, 40, 'k5', 'DRAM controller + PHY', 'the door to off-chip memory', .9);
    s += blk(492, 44, 104, 330, 'k6', 'IO', 'PCIe, USB…', 1);
    s += G(P('M44 181 H204 M204 44 V328 M204 220 H480 M204 315 H480', 'ln dash'), 1.1) + G(T(214, 328, 'on-chip network (NoC) connects every block', 'sm'), 1.2);
    s += dot('M44 181 H204 V220 H480', 3, 1.2) + dot('M480 315 H204 V44', 3.4, 1.4);
    return s;
  } });
  S.push({ act: 1, title: 'The die goes into a package — next to its memory', scale: 'a package · ≈ 50 mm across', draw: function () {
    var s = '';
    s += G(R(30, 330, 580, 22, 'k3', 4) + T(320, 345, 'circuit board', 'sm mid'), 0);
    for (var i = 0; i < 26; i++) s += G(Cc(60 + i * 20.8, 322, 6, 'k4'), .2);
    s += G(R(50, 280, 540, 36, 'k1', 4) + T(320, 302, 'package substrate', 'h mid'), .3);
    s += G(R(90, 236, 460, 38, 'k2', 3) + T(320, 259, 'silicon interposer: thousands of short wires', 'sm mid'), .6);
    for (var b = 0; b < 40; b++) s += G(Cc(96 + b * 11.4, 278, 2.2, 'k4'), .7);
    s += G(R(240, 140, 160, 92, 'acb', 4) + T(320, 182, 'compute die', 'h mid') + T(320, 200, '(the SoC)', 'sm mid'), .9);
    [110, 430].forEach(function (x, k) {
      var g = '';
      for (var l = 0; l < 8; l++) g += R(x, 210 - l * 13, 100, 11, l === 0 ? 'k5' : 'k6', 2);
      g += P('M' + (x + 30) + ' 106 V220 M' + (x + 70) + ' 106 V220', 'ln dash');
      g += T(x + 50, 92, 'HBM stack', 'h mid') + T(x + 50, 76, 'DRAM dies, stacked', 'sm mid');
      s += G(g, 1.1 + k * .2);
    });
    s += G(T(160, 231, 'through-silicon vias', 'sm mid'), 1.6);
    s += G(P('M80 130 H560', 'ln dash') + T(320, 122, 'lid / heat spreader above', 'sm mid'), 1.4);
    s += G(T(320, 384, 'Placing memory millimetres from the compute die gives terabytes per second of bandwidth.', 'ui mid'), 1.8);
    s += G(T(320, 404, 'This side-by-side arrangement on an interposer is what TSMC calls CoWoS.', 'sm mid'), 2.1);
    return s;
  } });
  S.push({ act: 1, title: 'Software drives it: the compiler and the firmware', scale: 'software again — full circle', draw: function () {
    var s = '', g = ['Conv 3×3', 'ReLU', 'Conv 1×1', 'Softmax'];
    g.forEach(function (n, i) { s += G(R(40, 60 + i * 64, 120, 40, 'k6', 8) + T(100, 85 + i * 64, n, 'h mid') + (i ? A(100, 40 + i * 64 + 22, 100, 58 + i * 64) : ''), i * .15); });
    s += G(T(100, 44, 'your model graph', 'sm mid'), 0);
    s += G(A(166, 170, 214, 170, 'ac') + R(214, 140, 110, 60, 'acb', 10) + T(269, 166, 'compiler', 'h mid') + T(269, 184, 'tiles + schedules', 'sm mid'), .7);
    s += G(A(330, 170, 368, 170, 'ac'), .9);
    var cmd = ['DMA  load  W[0:64] → SRAM', 'DMA  load  x tile 0', 'MATMUL  tile 0', 'REQUANT  ×m >> s', 'DMA  store y tile 0', '… 4,812 more'];
    s += G(R(368, 70, 220, 26 + cmd.length * 22, 'bk', 8) + T(378, 86, 'command stream', 'sm'), 1);
    cmd.forEach(function (c, i) { s += G(T(380, 108 + i * 22, c, 'code'), 1.1 + i * .12); });
    s += G(A(478, 232, 478, 290, 'ac') + R(398, 290, 160, 50, 'k4', 8) + T(478, 320, 'NPU executes', 'h mid'), 1.9);
    s += G(R(214, 290, 150, 50, 'k1', 8) + T(289, 312, 'CPU firmware', 'h mid') + T(289, 328, 'writes "start"', 'sm mid') + A(364, 315, 396, 315), 2.1);
    s += G(T(320, 380, 'A compiler turns the graph into a list of commands sized to fit the on-chip memory;', 'ui mid') + T(320, 400, 'a small CPU program starts the accelerator and waits for it to finish.', 'ui mid'), 2.4);
    return s;
  } });
  // ---------------- Act III: how it is made
  S.push({ act: 2, title: 'It starts as a specification', scale: 'months 0–6 · architecture', draw: function () {
    var s = G(R(40, 40, 280, 300, 'bx', 10) + T(60, 70, 'NPU specification v0.3', 'h') + P('M60 80 H300', 'ln2'), 0);
    ['4,096 INT8 MACs at 1 GHz (≈ 8 TOPS)', '8 MB on-chip SRAM', 'weights INT8, per-channel scales', 'accumulate in INT32', 'round half away from zero', 'saturate to [−128, 127]', 'power ≤ 5 W', 'area ≤ 30 mm² at 5 nm'].forEach(function (l, i) { s += G(T(64, 104 + i * 26, '▸ ' + l, i >= 2 && i <= 5 ? 'ui acc' : 'ui'), .2 + i * .15); });
    s += G('<path d="M470 70 L590 280 L350 280 Z" class="k2"/>' + T(470, 60, 'Performance', 'h mid') + T(612, 298, 'Power', 'h end') + T(330, 298, 'Area', 'h'), 1.4);
    s += G(Cc(478, 210, 9, 'acb blink') + T(470, 330, 'every choice moves the point:', 'sm mid') + T(470, 346, 'power, performance, area — PPA', 'sm mid acc'), 1.8);
    s += G(T(180, 368, 'the highlighted lines come from the ML team', 'sm mid acc'), 2.2);
    s += flowBar(0);
    return s;
  } });
  S.push({ act: 2, title: 'Engineers write the RTL and simulate it', scale: 'hundreds of thousands of lines', draw: function () {
    var s = G(code(30, 40, 290, [kw('module') + ' mac(', '  ' + kw('input') + '  clk,', '  ' + kw('input') + '  [7:0]  w, x,', '  ' + kw('output') + ' [25:0] acc);', '  ' + kw('always') + ' @(' + kw('posedge') + ' clk)', '    acc <= acc + w * x;', kw('endmodule')], 'mac.v — Verilog'), 0);
    s += G(A(326, 150, 360, 150, 'ac') + T(343, 140, 'run', 'sm mid acc'), .6);
    var x0 = 420, cw = 46, rows = [['clk', null], ['w', W[ROW]], ['x', X], ['acc', [0].concat(ACC)]];
    s += G(R(364, 40, 260, 230, 'bk', 8) + T(374, 58, 'simulator waveform', 'sm'), .8);
    rows.forEach(function (r, i) {
      var y = 80 + i * 44, g = T(372, y + 16, r[0], 'h');
      if (!r[1]) { var d = 'M' + x0 + ' ' + (y + 22); for (var k = 0; k < 4; k++) d += ' v-18 h' + cw / 2 + ' v18 h' + cw / 2; g += P(d, 'ac'); }
      else r[1].forEach(function (v, k) { if (k < 4 || r[0] === 'acc') { var xx = x0 + k * cw + (r[0] === 'acc' ? cw / 2 : 0); if (xx + cw - 4 > 620) return; g += R(xx, y + 2, cw - 4, 22, r[0] === 'acc' ? 'acb' : 'k1', 3) + T(xx + cw / 2 - 2, y + 17, v, 'sm mid'); } });
      s += G(g, 1 + i * .25);
    });
    s += G(T(320, 312, 'A simulator computes what the circuit would do, tick by tick, before it exists.', 'ui mid'), 2.2);
    s += G(T(320, 334, 'It is exact and lets you see every wire — and it is slow (thousands of ticks per second).', 'sm mid'), 2.5);
    s += flowBar(2);
    return s;
  } });
  S.push({ act: 2, title: 'Synthesis turns the code into gates', scale: 'a netlist · millions of gates', draw: function () {
    var s = G(code(24, 60, 160, ['acc <= acc + w*x;']), 0) + G(A(190, 82, 236, 82, 'ac') + T(213, 72, 'synthesis', 'sm mid acc'), .3);
    var cols = 7, rows = 6, gx = 250, gy = 40, k = 0;
    for (var c = 0; c < cols; c++) for (var r = 0; r < rows; r++) { if ((c * 7 + r * 3) % 5 === 0) continue; var on = r === (c % 3) + 1; s += G(R(gx + c * 52, gy + r * 44, 30, 22, on ? 'acb' : 'k1', 6) + T(gx + c * 52 + 15, gy + r * 44 + 15, ['AND', 'XOR', 'OR', 'NAND', 'FA'][(c + r) % 5], 'sm mid'), .4 + (k++) * .02); }
    var path = 'M' + (gx + 30) + ' ' + (gy + 55); for (var p = 1; p < cols; p++) path += ' L' + (gx + p * 52) + ' ' + (gy + ((p % 3) + 1) * 44 + 11);
    s += G(P(path, 'ac') + T(gx + 200, gy + 280, 'critical path: the slowest chain of gates', 'h mid acc'), 1.4);
    s += G(T(24, 150, 'out comes a netlist:', 'ui') + T(24, 168, 'standard cells and wires', 'ui') + T(24, 206, 'one INT8 MAC ≈', 'sm') + T(24, 224, fmt(MAC.total) + ' gate-equivalents', 'h acc') + T(24, 240, '(with library cells)', 'sm') + T(24, 272, 'the slowest path between', 'sm') + T(24, 288, 'two registers sets how fast', 'sm') + T(24, 304, 'the clock can tick', 'sm'), 1.7);
    s += G(T(320, 362, 'Gate count measures size; the critical path measures speed.', 'ui mid'), 2.1);
    s += flowBar(3);
    return s;
  } });
  S.push({ act: 2, title: 'Physical design places and wires every gate', scale: 'the layout · polygons for the masks', draw: function () {
    var s = G(R(30, 30, 580, 330, 'bk', 8), 0);
    s += G(R(44, 44, 170, 120, 'k2', 4) + T(129, 108, 'SRAM macro', 'h mid') + R(44, 176, 170, 120, 'k2', 4) + T(129, 240, 'SRAM macro', 'h mid'), .2);
    for (var r = 0; r < 12; r++) { var x = 230, w0 = 0, g = ''; while (x < 590) { var w = 8 + ((r * 7 + x) % 5) * 6; g += R(x, 44 + r * 21, Math.min(w, 594 - x), 15, ['k1', 'k4', 'k3', 'k5'][(r + x) % 4], 1); x += w + 3; w0++; } s += G(g, .3 + r * .06); }
    var wires = ''; for (var h = 0; h < 9; h++) wires += P('M230 ' + (59 + h * 28) + ' H' + (380 + (h * 37) % 210), 's1 ln'); for (var v = 0; v < 10; v++) wires += P('M' + (250 + v * 35) + ' 50 V' + (180 + (v * 53) % 140), 's4 ln');
    s += G(wires, 1.2);
    s += G(T(320, 338, 'rows of standard cells · wires on stacked metal layers', 'sm mid'), 1.5);
    s += G(T(320, 380, 'Output: a GDSII file — the exact shapes to print. Sending it to the factory is “tape-out”.', 'ui mid'), 1.8);
    s += flowBar(4);
    return s;
  } });
  S.push({ act: 2, title: 'The fab makes wafers of dies; some are bad', scale: 'a 300 mm wafer', draw: function () {
    var s = '', cx = 190, cy = 200, rad = 165, step = 20, k = 0;
    s += G(Cc(cx, cy, rad, 'k3'), 0);
    var bad = 0, tot = 0;
    for (var x = cx - rad; x < cx + rad; x += step) for (var y = cy - rad; y < cy + rad; y += step) {
      var fx = x + step / 2, fy = y + step / 2, dx = Math.max(Math.abs(fx - cx) + step / 2, 0), dy = Math.abs(fy - cy) + step / 2;
      if (dx * dx + dy * dy > rad * rad) continue;
      var isBad = ((k * 37 + 11) % 100) / 100 > die.yield; tot++; if (isBad) bad++;
      s += '<g class="in" style="--d:' + (.2 + k * .006).toFixed(3) + 's">' + R(x + 1, y + 1, step - 2, step - 2, isBad ? 'bad' : 'good', 1) + '</g>'; k++;
    }
    s += G(T(390, 70, 'One wafer → hundreds of dies.', 'h') + T(390, 96, 'A 150 mm² die, 5 nm-class:', 'sm') + T(390, 116, die.dpw + ' dies per wafer', 'ui') + T(390, 136, Math.round(die.yield * 100) + ' % come out working', 'ui acc') + T(390, 156, '≈ $' + Math.round(die.cost) + ' per good die', 'ui'), 1.4);
    s += G(T(390, 198, 'Red = a defect landed there.', 'sm') + T(390, 216, 'Bigger dies catch more defects,', 'sm') + T(390, 232, 'so cost grows faster than area.', 'sm'), 1.8);
    s += G(T(390, 280, 'Then: cut, test, package.', 'h'), 2.1);
    s += flowBar(6);
    return s;
  } });
  S.push({ act: 2, title: 'Bring-up: first silicon wakes up', scale: 'months after tape-out', draw: function () {
    var s = G(R(40, 70, 260, 210, 'k3', 12) + T(170, 60, 'test board', 'sm mid') + R(120, 130, 100, 100, 'bk', 6) + R(140, 150, 60, 60, 'acb', 4) + T(170, 185, 'chip', 'h mid'), 0);
    for (var i = 0; i < 8; i++) s += G(P('M' + (128 + i * 12) + ' 130 v-20 M' + (128 + i * 12) + ' 230 v20', 'ln'), .3);
    var lines = ['$ boot', 'pll locked · ddr trained', 'npu self-test …', 'vectors: 10,000 / 10,000 match', 'resnet50 top-1: same as C model', 'PASS'];
    s += G(R(330, 70, 280, 210, 'bk', 10), .5);
    lines.forEach(function (l, k) { s += G(T(344, 98 + k * 28, l, k === 5 ? 'lg acc' : 'code'), .8 + k * .4); });
    s += G(T(320, 330, 'The same test vectors used before silicon are run on the real chip and must match.', 'ui mid'), 3.2);
    s += G(T(320, 352, 'A bug found now means new masks and months: a re-spin.', 'sm mid'), 3.5);
    s += flowBar(7);
    return s;
  } });
  // ---------------- Act IV: numbers
  S.push({ act: 3, title: 'Numbers become integers: fixed point', scale: 'bits per number', draw: function () {
    var s = '';
    s += G(R(30, 50, 140, 50, 'k6', 8) + T(100, 72, 'weight (float)', 'sm mid') + T(100, 90, '0.7316', 'lg mid'), 0);
    s += G(A(172, 75, 222, 75, 'ac') + T(197, 66, '÷ 0.0058', 'sm mid'), .4);
    s += G(R(224, 50, 140, 50, 'acb', 8) + T(294, 72, 'round → INT8 code', 'sm mid') + T(294, 90, '126', 'lg mid acc'), .7);
    s += G(T(380, 70, 'the chip stores only the integer;', 'sm') + T(380, 86, 'the scale lives in the spec', 'sm'), 1);
    var steps = [[8, 'INT8 × INT8', 'k1'], [16, 'product: 16 bit', 'k4'], [32, 'running sum: 32 bit', 'k5'], [8, 'requantize → INT8', 'acb']];
    steps.forEach(function (st, i) {
      var x = 40 + i * 150, h = st[0] * 5.4;
      s += G(R(x, 300 - h, 90, h, st[2], 4) + T(x + 45, 292 - h, st[0] + ' bits', 'h mid') + T(x + 45, 322, st[1], 'sm mid'), 1.3 + i * .4);
      if (i) s += G(A(x - 56, 250, x - 4, 250, 'ac'), 1.3 + i * .4);
    });
    s += G(T(320, 362, 'Requantize = multiply by an integer, shift right, round, clip to [−128, 127].', 'ui mid'), 3);
    s += G(T(320, 384, 'Every one of those steps — especially how ties round — is written into the spec.', 'sm mid acc'), 3.3);
    return s;
  } });
  S.push({ act: 3, title: 'Four models of the same layer, compared step by step', scale: 'four implementations', draw: function () {
    var M = [['FP32 reference', 'PyTorch, float', 'k6'], ['Quantized model (QM)', 'INT8 values, float maths', 'k6'], ['C model', 'integers only, exact rules', 'k4'], ['RTL', 'the Verilog itself', 'k1']], s = '';
    var cmp = [['close? (accuracy)', 'statistical'], ['same integers?', 'within 1 LSB'], ['identical bits?', 'bit-exact']];
    M.forEach(function (m, i) {
      var y = 40 + i * 92;
      s += G(R(60, y, 220, 58, m[2], 10) + T(170, y + 26, m[0], 'h mid') + T(170, y + 44, m[1], 'sm mid'), i * .45);
      if (i < 3) s += G(A(170, y + 60, 170, y + 90, 'ac') + R(300, y + 58, 210, 34, i === 2 ? 'acb' : 'bx', 17) + T(405, y + 72, cmp[i][0], 'h mid' + (i === 2 ? ' acc' : '')) + T(405, y + 86, cmp[i][1], 'sm mid'), i * .45 + .3);
    });
    s += G(T(545, 140, 'each pair is', 'sm') + T(545, 156, 'compared with', 'sm') + T(545, 172, 'its own rule', 'sm'), 1.8);
    s += G(T(320, 412, 'The C model is written by (or with) the ML team. The RTL must match it bit for bit.', 'ui mid'), 2);
    return s;
  } });
  S.push({ act: 3, title: 'Verification: prove it before it exists', scale: 'simulators: ~10²–10⁵ ticks/s', draw: function () {
    var s = '';
    s += G(R(30, 150, 120, 60, 'k6', 8) + T(90, 175, 'random', 'h mid') + T(90, 193, 'tensors', 'h mid'), 0);
    s += G(A(150, 170, 220, 110, 'ac') + A(150, 190, 220, 250, 'ac'), .3);
    s += G(R(222, 80, 140, 56, 'k1', 8) + T(292, 104, 'RTL', 'h mid') + T(292, 122, 'in a simulator', 'sm mid'), .5);
    s += G(R(222, 224, 140, 56, 'k4', 8) + T(292, 248, 'C model', 'h mid') + T(292, 266, 'the golden answer', 'sm mid'), .6);
    s += G(A(362, 108, 430, 165, 'ac') + A(362, 252, 430, 195, 'ac'), .8);
    s += G(Cc(462, 180, 32, 'acb') + T(462, 186, '= ?', 'lg mid') + T(462, 232, 'scoreboard', 'h mid'), 1);
    s += G(T(520, 176, '✓ match', 'lg acc') + T(520, 196, 'millions of times', 'sm'), 1.3);
    s += G(R(60, 316, 520, 18, 'bx', 9) + '<rect x="60" y="316" height="18" rx="9" class="acb"><animate attributeName="width" from="0" to="520" dur="4s" fill="freeze" begin="1.4s"/></rect>' + T(320, 354, 'coverage: which situations have been exercised? Done when it reaches the plan.', 'sm mid'), 1.4);
    var sp = C.SIMS || [];
    s += G(T(320, 388, 'Speed: RTL simulator ~' + (sp[0] ? sp[0].hz : 100) + '–' + (sp[1] ? fmt(sp[1].hz) : '100,000') + ' ticks/s · emulator ~' + (sp[3] ? (sp[3].hz / 1e6) : 1.5) + ' M · FPGA ~' + (sp[4] ? sp[4].hz / 1e6 : 30) + ' M · silicon 1,000 M', 'sm mid'), 1.8);
    return s;
  } });
  // ---------------- Act V: the room
  S.push({ act: 4, title: 'The room: who does each part — and where you fit', scale: 'six teams, one chip', draw: function () {
    var L = [['You — ML / quantization', 'number formats · C model · test vectors', 'acb'], ['Architecture', 'the spec: MACs, SRAM, PPA targets', 'k2'], ['RTL design', 'writes the Verilog', 'k1'], ['Design verification', 'testbenches, coverage, sign-off', 'k1'], ['Physical design', 'synthesis, layout, timing', 'k3'], ['Foundry + bring-up', 'wafers, packaging, first silicon', 'k5']], s = '';
    L.forEach(function (l, i) { var y = 24 + i * 58; s += G(R(30 + i * 22, y, 330, 46, l[2], 10) + T(44 + i * 22, y + 20, l[0], 'h') + T(44 + i * 22, y + 37, l[1], 'sm'), i * .3); if (i) s += G(A(30 + i * 22 + 10, y - 12, 30 + i * 22 + 10, y - 2), i * .3); });
    s += G(P('M360 46 C 520 46, 520 260, 360 236', 'ac dash') + T(500, 120, 'your C model', 'sm acc') + T(500, 136, 'checks their RTL', 'sm acc'), 2);
    s += G(T(320, 390, 'Now learn each piece properly, in order: the pathway starts at Step 1, the switch.', 'h mid acc'), 2.4);
    return s;
  } });

  // ------------------------------------------------------------ stage
  var stage = root.querySelector('.sc-stage'), view = root.querySelector('.sc-view');
  var titleEl = root.querySelector('.sc-title'), actEl = root.querySelector('.sc-act'), scaleEl = root.querySelector('.sc-scale'), numEl = root.querySelector('.sc-num');
  var strip = root.querySelector('.sc-strip'), legend = root.querySelector('.sc-legend');
  var steps = Array.prototype.slice.call(root.querySelectorAll('.sc-step'));
  var cur = -1, stop = null, layer = null;
  if (strip) {
    S.forEach(function (sc, i) {
      if (i && S[i - 1].act !== sc.act) { var gp = document.createElement('span'); gp.className = 'gap'; strip.appendChild(gp); }
      var b = document.createElement('button'); b.type = 'button'; b.title = (i + 1) + ' · ' + sc.title; b.setAttribute('aria-label', 'Scene ' + (i + 1) + ': ' + sc.title);
      b.addEventListener('click', function () { var t = steps.filter(function (x) { return +x.getAttribute('data-scene') === i; })[0]; if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      strip.appendChild(b);
    });
  }
  if (legend) legend.innerHTML = ACTS.map(function (a, i) { return '<span data-a="' + i + '">' + a + '</span>'; }).join('');
  function show(i) {
    if (i === cur || !S[i]) return;
    var sc = S[i], back = i < cur, prevAct = cur >= 0 ? S[cur].act : sc.act;
    var mode = sc.act === 0 && prevAct === 0 ? 'in' : sc.act === 1 && prevAct === 1 ? 'out' : 'side';
    if (back) mode = mode === 'in' ? 'out' : mode === 'out' ? 'in' : 'side';
    if (stop) { stop(); stop = null; }
    var old = layer;
    layer = document.createElement('div');
    layer.className = 'sc-layer ' + (mode === 'in' ? 'zin' : mode === 'out' ? 'zout' : 'zside');
    layer.innerHTML = '<svg class="fg sc-fg" viewBox="0 0 640 420" role="img" aria-label="' + esc(sc.title) + '">' + sc.draw() + '</svg>';
    view.appendChild(layer);
    if (sc.run) stop = sc.run(layer.querySelector('svg'));
    void layer.offsetWidth;
    layer.classList.remove('zin', 'zout', 'zside');
    if (old) {
      old.classList.add(mode === 'in' ? 'gone-in' : mode === 'out' ? 'gone-out' : 'gone-side');
      setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 800);
    }
    cur = i;
    if (titleEl) titleEl.textContent = sc.title;
    if (actEl) actEl.textContent = 'Act ' + ['I', 'II', 'III', 'IV', 'V'][sc.act] + ' · ' + ACTS[sc.act];
    if (scaleEl) scaleEl.textContent = sc.scale;
    if (numEl) numEl.textContent = 'scene ' + (i + 1) + ' / ' + S.length;
    if (strip) Array.prototype.forEach.call(strip.querySelectorAll('button'), function (b, k) { b.classList.toggle('on', k === i); b.classList.toggle('past', k < i); });
    if (legend) Array.prototype.forEach.call(legend.children, function (sp) { sp.classList.toggle('on', +sp.getAttribute('data-a') === sc.act); });
    steps.forEach(function (st) { st.classList.toggle('on', +st.getAttribute('data-scene') === i); });
  }
  // the reading line: middle of the window on wide screens, below the sticky stage on phones
  var ticking = false;
  function pick() {
    ticking = false;
    var narrow = window.innerWidth <= 900, line = window.innerHeight * (narrow ? .72 : .5), best = null, bd = Infinity;
    steps.forEach(function (st) {
      var r = st.querySelector('.sc-card') ? st.querySelector('.sc-card').getBoundingClientRect() : st.getBoundingClientRect();
      var d = r.top <= line && r.bottom >= line ? 0 : Math.min(Math.abs(r.top - line), Math.abs(r.bottom - line));
      if (d < bd) { bd = d; best = st; }
    });
    if (best) show(+best.getAttribute('data-scene'));
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(pick); } }, { passive: true });
  window.addEventListener('resize', pick);
  stage.classList.add('ready');
  var ns = root.querySelector('.sc-noscript'); if (ns) ns.parentNode.removeChild(ns);
  pick(); if (cur < 0) show(0);
  window.HWScrolly = { scenes: S.length, show: show };
})();
